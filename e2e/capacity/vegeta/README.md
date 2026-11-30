# Fixed-rate static origin benchmark

Run this Vegeta probe from a load generator against a disposable deployment. Select a built, content-hashed JavaScript chunk and its matching precompressed `.gz` artifact. The URL names the JavaScript file. The hash and size come from the gzip file.

The probe requires Go 1.26 or later.

```sh
cd e2e/capacity/vegeta
gz=/path/to/web/dist/101.562f71658c46d2497014.app.js.gz
asset=$(basename "$gz" .gz)
go run . -url "http://YOUR-ORIGIN:8080/$asset" \
  -bytes "$(wc -c < "$gz")" -sha256 "$(sha256sum "$gz" | cut -d' ' -f1)" \
  -rps 10000 -warmup 2 -seconds 60 -tail 2 -max-p99 250ms
```

Vegeta schedules arrivals independently of completed responses. Each request sends `Accept-Encoding: gzip` and reads the entire body. The probe checks HTTP 200, the compressed size and SHA-256, and the exact `Content-Type`, `Content-Encoding`, `Vary` and `Cache-Control` headers. The default header values are `application/javascript`, `gzip`, `Accept-Encoding` and `public, max-age=31536000, immutable`. Use `-mime` and `-cache-control` to match another deployment's contract.

The JSON report includes actual starts and completions in each measured wall-clock second, all responses scheduled in the measurement interval, HTTP latency and scheduled-arrival-to-completion latency. Requests already in flight at either boundary can make the two wall-clock counts differ. A nonzero exit indicates an invalid response anywhere in the run, a missing measured response or a missed scheduled p99 target. Add `-min-wall-rps 10000` to also require at least 600,000 actual starts and completions inside the 60-second wall-clock window.

The generator uses 128 initial and up to 1,024 Vegeta workers, 256 idle and up to 512 connections per host, keep-alive, a three-second timeout and disabled redirects. Record the generator and origin CPU allocations, image digest, chunk size and network path alongside the report. A direct HTTP origin test measures server delivery of one immutable asset. Browser cache hits, TLS at the public edge and authenticated sync have separate costs.
