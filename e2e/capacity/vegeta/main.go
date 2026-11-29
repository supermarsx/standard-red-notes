// Benchmark one deployed public asset with Vegeta's constant-arrival-rate pacer.
package main

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"flag"
	"fmt"
	"net/http"
	"net/url"
	"os"
	"slices"
	"strings"
	"time"

	vegeta "github.com/tsenart/vegeta/v12/lib"
)

type assetContract struct {
	digest [sha256.Size]byte
	size   int64
	mime   string
	cache  string
}

func (asset assetContract) mismatch(result *vegeta.Result) string {
	switch {
	case result.Code != http.StatusOK:
		return fmt.Sprintf("HTTP %d", result.Code)
	case result.Error != "":
		return "HTTP read error"
	case result.Headers.Get("Content-Type") != asset.mime:
		return "Content-Type"
	case result.Headers.Get("Content-Encoding") != "gzip":
		return "Content-Encoding"
	case result.Headers.Get("Cache-Control") != asset.cache:
		return "Cache-Control"
	case result.Headers.Get("Vary") != "Accept-Encoding":
		return "Vary"
	case result.BytesIn != uint64(asset.size):
		return "compressed byte count"
	case sha256.Sum256(result.Body) != asset.digest:
		return "compressed SHA-256"
	}
	return ""
}

type window struct {
	start time.Time
	bins  []int
	count int
}

func (w *window) add(t time.Time) {
	elapsed := t.Sub(w.start)
	if elapsed >= 0 && elapsed < time.Duration(len(w.bins))*time.Second {
		w.bins[int(elapsed/time.Second)]++
		w.count++
	}
}

func percentilesMS(values []time.Duration) map[string]float64 {
	if len(values) == 0 {
		return nil
	}
	slices.Sort(values)
	p := func(percentile int) float64 {
		rank := (len(values)*percentile + 99) / 100
		return float64(values[rank-1]) / float64(time.Millisecond)
	}
	return map[string]float64{"p50": p(50), "p95": p(95), "p99": p(99), "max": p(100)}
}

func main() {
	assetURL := flag.String("url", "", "absolute URL of the deployed immutable asset")
	digest := flag.String("sha256", "", "SHA-256 of the precompressed .gz build artifact")
	size := flag.Int64("bytes", 0, "size of the precompressed .gz build artifact")
	mime := flag.String("mime", "application/javascript", "expected Content-Type header")
	cache := flag.String("cache-control", "public, max-age=31536000, immutable", "expected Cache-Control header")
	rate := flag.Int("rps", 10000, "constant scheduled arrivals per second")
	seconds := flag.Int("seconds", 60, "number of measured whole seconds")
	warm := flag.Int("warmup", 2, "whole seconds at the same rate before measurement")
	tail := flag.Int("tail", 2, "whole seconds at the same rate after measurement")
	maxP99 := flag.Duration("max-p99", 250*time.Millisecond, "maximum scheduled-arrival-to-completion p99")
	minWall := flag.Float64("min-wall-rps", 0, "optional minimum actual starts/s and completions/s in the wall-clock window")
	flag.Parse()

	u, err := url.Parse(*assetURL)
	hash, hashErr := hex.DecodeString(*digest)
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" || u.Path == "" || u.User != nil || hashErr != nil || len(hash) != sha256.Size {
		fmt.Fprintln(os.Stderr, "Supply an absolute public asset URL and the hexadecimal SHA-256 of its compressed bytes.")
		os.Exit(2)
	}
	if *size <= 0 || *rate <= 0 || *rate > int(time.Second) || *seconds <= 0 || *warm < 0 || *tail < 1 || *maxP99 <= 0 || *minWall < 0 {
		fmt.Fprintln(os.Stderr, "Use a positive byte count, rate, measurement, tail and p99, and a nonnegative warmup and minimum wall rate.")
		os.Exit(2)
	}
	contract := assetContract{digest: [sha256.Size]byte(hash), size: *size, mime: *mime, cache: *cache}
	target := vegeta.NewStaticTargeter(vegeta.Target{
		Method: http.MethodGet, URL: u.String(),
		// Setting this explicitly disables Go's transparent decompression so
		// the count and digest describe the exact representation on the wire.
		Header: http.Header{"Accept-Encoding": {"gzip"}},
	})
	attacker := vegeta.NewAttacker(
		vegeta.Workers(128), vegeta.MaxWorkers(1024),
		vegeta.Connections(256), vegeta.MaxConnections(512),
		vegeta.Timeout(3*time.Second), vegeta.Redirects(-1), vegeta.MaxBody(*size+1),
	)

	expected := *rate * *seconds
	firstMeasured := uint64(*rate * *warm)
	latency := make([]time.Duration, 0, expected)
	scheduled := make([]time.Duration, 0, expected)
	sendLag := make([]time.Duration, 0, expected)
	failures := make(map[string]int)
	var total, invalid, cohortInvalid int
	var bytesIn uint64
	var last, cohortFirst, cohortLast time.Time
	// Anchor immediately before Attack, including time to create initial workers.
	// Sequence numbers are assigned in timestamp order by Vegeta.
	start := time.Now()
	starts := window{start: start.Add(time.Duration(*warm) * time.Second), bins: make([]int, *seconds)}
	completions := window{start: starts.start, bins: make([]int, *seconds)}
	duration := time.Duration(*warm+*seconds+*tail) * time.Second
	for result := range attacker.Attack(target, vegeta.Rate{Freq: *rate, Per: time.Second}, duration, "static") {
		total++
		reason := contract.mismatch(result)
		if reason != "" {
			invalid++
			failures[reason]++
		}
		finished := result.End()
		if finished.After(last) {
			last = finished
		}
		starts.add(result.Timestamp)
		completions.add(finished)
		if result.Seq < firstMeasured || result.Seq >= firstMeasured+uint64(expected) {
			continue
		}
		if reason != "" {
			cohortInvalid++
		}
		bytesIn += result.BytesIn
		if cohortFirst.IsZero() || result.Timestamp.Before(cohortFirst) {
			cohortFirst = result.Timestamp
		}
		if finished.After(cohortLast) {
			cohortLast = finished
		}
		slot := result.Seq + 1
		wholeSeconds := time.Duration(slot/uint64(*rate)) * time.Second
		fraction := time.Duration(slot%uint64(*rate)) * time.Second / time.Duration(*rate)
		due := start.Add(wholeSeconds + fraction)
		latency = append(latency, result.Latency)
		scheduled = append(scheduled, finished.Sub(due))
		sendLag = append(sendLag, result.Timestamp.Sub(due))
	}

	scheduledMS := percentilesMS(scheduled)
	startRPS := float64(starts.count) / float64(*seconds)
	completeRPS := float64(completions.count) / float64(*seconds)
	maxP99MS := float64(*maxP99) / float64(time.Millisecond)
	validCohort := invalid == 0 && len(scheduled) == expected
	passed := validCohort && scheduledMS["p99"] <= maxP99MS && startRPS >= *minWall && completeRPS >= *minWall
	report := map[string]any{
		"passed":                   passed,
		"offered_rps":              *rate,
		"window_seconds":           *seconds,
		"warmup_seconds":           *warm,
		"tail_seconds":             *tail,
		"asset_path":               u.EscapedPath(),
		"gzip_sha256":              strings.ToLower(*digest),
		"expected_gzip_bytes":      *size,
		"expected_mime":            *mime,
		"expected_cache_control":   *cache,
		"max_scheduled_p99_ms":     maxP99MS,
		"min_wall_rps":             *minWall,
		"total_sent":               total,
		"total_invalid":            invalid,
		"errors":                   failures,
		"expected_in_cohort":       expected,
		"cohort":                   len(scheduled),
		"cohort_invalid":           cohortInvalid,
		"cohort_bytes":             bytesIn,
		"starts_in_window":         starts.count,
		"completions_in_window":    completions.count,
		"starts_per_second":        starts.bins,
		"completions_per_second":   completions.bins,
		"start_rps_in_window":      startRPS,
		"completion_rps_in_window": completeRPS,
		"latency_ms":               percentilesMS(latency),
		"schedule_to_start_ms":     percentilesMS(sendLag),
		"scheduled_to_complete_ms": scheduledMS,
	}
	if last.After(start) {
		report["total_wall_rps"] = float64(total) / last.Sub(start).Seconds()
	}
	if cohortLast.After(cohortFirst) {
		report["cohort_span_rps"] = float64(len(scheduled)) / cohortLast.Sub(cohortFirst).Seconds()
		report["last_cohort_completion_minus_window_end_ms"] = float64(cohortLast.Sub(starts.start.Add(time.Duration(*seconds)*time.Second))) / float64(time.Millisecond)
	}
	if err := json.NewEncoder(os.Stdout).Encode(report); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	if !passed {
		os.Exit(1)
	}
}
