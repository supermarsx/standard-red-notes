#!/bin/sh
set -eu

# ---------------------------------------------------------------------------
# Runtime config templating for the static web app.
#
# Installed as a /docker-entrypoint.d/ drop-in: the stock nginx image runs every
# script there (in name order) before starting nginx, then launches the server
# itself — so this script only templates and returns (it must NOT exec).
#
# The web app is built into a static bundle whose index.html carries
# server/operator runtime config as `window.*` globals. Because the build is
# baked at image-build time, we rewrite the relevant globals here, at CONTAINER
# START, from environment variables so operators can flip them without
# rebuilding the image.
#
# Currently handled:
#   OCR_ENABLED          -> window.ocrEnabled        (default: false)
#   OCR_DEFAULT_LANGUAGE -> window.ocrDefaultLanguage (default: eng)
#   SYNC_SERVER          -> window.defaultSyncServer  (default: window.location.origin)
#
# OCR runs CLIENT-SIDE (files are end-to-end encrypted, so the server never sees
# decrypted PDF bytes). These flags only gate whether the client offers the
# "Extract text (OCR)" action and which tesseract language it defaults to.
# ---------------------------------------------------------------------------

# The overrides are used by the contract test to exercise two consecutive
# starts against the same files. Production containers leave them unset.
INDEX_HTML="${SRN_ENTRYPOINT_INDEX_HTML:-/usr/share/nginx/html/index.html}"

normalize_bool() {
  case "$(printf '%s' "${1:-}" | tr '[:upper:]' '[:lower:]')" in
    1|true|yes|on) printf 'true' ;;
    *) printf 'false' ;;
  esac
}

if [ -f "$INDEX_HTML" ]; then
  # Every language URL uses the same inline bootstrap and CSP as the main entry.
  set -- "$INDEX_HTML"
  for locale_shell in "${INDEX_HTML%.html}".*.html; do
    [ -f "$locale_shell" ] || continue
    set -- "$@" "$locale_shell"
  done

  OCR_ENABLED_VALUE="$(normalize_bool "${OCR_ENABLED:-false}")"
  OCR_LANG_VALUE="${OCR_DEFAULT_LANGUAGE:-eng}"
  # Guard the language against quote/HTML breakage: allow [a-zA-Z0-9_+-] only.
  OCR_LANG_VALUE="$(printf '%s' "$OCR_LANG_VALUE" | tr -cd 'a-zA-Z0-9_+-')"
  [ -n "$OCR_LANG_VALUE" ] || OCR_LANG_VALUE="eng"

  # Replace the whole assignment line so re-runs are idempotent.
  sed -i \
    -e "s|window\.ocrEnabled = [^;]*|window.ocrEnabled = ${OCR_ENABLED_VALUE}|" \
    -e "s|window\.ocrDefaultLanguage = '[^']*'|window.ocrDefaultLanguage = '${OCR_LANG_VALUE}'|" \
    "$@"

  echo "[entrypoint] OCR config: enabled=${OCR_ENABLED_VALUE} language=${OCR_LANG_VALUE}"

  # Default sync server. When SYNC_SERVER is unset, the app keeps its built-in
  # default of window.location.origin, so a self-hosted deploy syncs to ITSELF
  # (never the hosted api.standardnotes.com). Operators fronting the API on a
  # different host set SYNC_SERVER (e.g. https://sync.example.com) to make that
  # the default the app loads with.
  if [ -n "${SYNC_SERVER:-}" ]; then
    # Sanitize to a plausible URL (scheme/host/port/path chars only) so the
    # value can't break out of the JS string assignment.
    SYNC_SERVER_VALUE="$(printf '%s' "${SYNC_SERVER}" | tr -cd 'a-zA-Z0-9:/._-')"
    if [ -n "$SYNC_SERVER_VALUE" ]; then
      sed -i \
        -e "s|window\.defaultSyncServer = [^;]*|window.defaultSyncServer = '${SYNC_SERVER_VALUE}'|" \
        "$@"
      echo "[entrypoint] default sync server: ${SYNC_SERVER_VALUE}"
    fi
  fi
fi

# ---------------------------------------------------------------------------
# Self-healing CSP inline-script hash.
#
# nginx.conf's CSP `script-src` pins the single inline bootstrap <script> by its
# sha256. The rewrites ABOVE can change that script's bytes (OCR / SYNC_SERVER),
# which would break any hardcoded hash and WHITE-SCREEN the app. So nginx.conf
# ships the placeholder token `__CSP_INLINE_SCRIPT_HASH__`, and here — AFTER the
# rewrites — we recompute the sha256 of the ACTUAL served inline script body and
# substitute it into the served config. Because we hash the same bytes the
# browser hashes, the served CSP hash always matches the served script.
#
# Byte-exactness is the crux: the browser hashes exactly the characters between
# the inline <script>'s opening `>` and the closing `</script>` — including the
# leading/trailing newlines and indentation. The awk below reconstructs those
# bytes precisely, and it SKIPS any `<script>` that appears inside an HTML
# comment (index.html has comments that literally contain the text "<script>").
#
# Fail closed: if anything goes wrong (missing files, empty/implausible hash),
# refuse to start nginx. Serving without a matching pin would either white-screen
# the app or require weakening script-src with 'unsafe-inline', which would also
# authorize injected code. A configuration error must never lower that boundary.
# ---------------------------------------------------------------------------
CONF="${SRN_ENTRYPOINT_NGINX_CONF:-/etc/nginx/conf.d/default.conf}"

# ---------------------------------------------------------------------------
# Trusted reverse-proxy HTTPS contract.
#
# Raw X-Forwarded-* headers are attacker-controlled whenever the app port is
# exposed directly. Direct mode therefore ignores Proto and overwrites For.
# Operators may preserve a sanitized outer-proxy client chain with the exact
# value ENFORCE_HTTPS_FROM_PROXY=true, but only alongside a loopback bind and a
# canonical HTTPS PUBLIC_URL origin. Invalid explicit secure-mode configuration
# aborts startup rather than silently serving without the requested policy.
# ---------------------------------------------------------------------------
validate_https_public_origin() {
  _transport_url="${1:-}"
  case "$_transport_url" in
    https://*) ;;
    *) return 1 ;;
  esac

  _transport_authority="${_transport_url#https://}"
  [ -n "$_transport_authority" ] || return 1
  # An origin contains only an authority here: no path, query, fragment,
  # credentials, whitespace/control bytes, quotes, or header delimiters.
  case "$_transport_authority" in
    *[!A-Za-z0-9.:-]*|.*|*.|-*|*-|*..*) return 1 ;;
  esac

  _transport_host="$_transport_authority"
  case "$_transport_authority" in
    *:*)
      _transport_host="${_transport_authority%%:*}"
      _transport_port="${_transport_authority#*:}"
      case "$_transport_port" in
        ""|*[!0-9]*|*:*|0|0*) return 1 ;;
      esac
      [ "${#_transport_port}" -le 5 ] || return 1
      [ "$_transport_port" -le 65535 ] 2>/dev/null || return 1
      ;;
  esac

  [ -n "$_transport_host" ] || return 1
  [ "${#_transport_host}" -le 253 ] || return 1
  _transport_old_ifs="$IFS"
  IFS=.
  # shellcheck disable=SC2086 # Deliberately split the validated hostname labels.
  set -- $_transport_host
  IFS="$_transport_old_ifs"
  for _transport_label in "$@"; do
    [ -n "$_transport_label" ] || return 1
    [ "${#_transport_label}" -le 63 ] || return 1
    case "$_transport_label" in
      *[!A-Za-z0-9-]*|-*|*-) return 1 ;;
    esac
  done
  return 0
}

configure_proxy_transport() {
  _transport_mode="disabled"
  _transport_origin="https://invalid.invalid"
  case "${ENFORCE_HTTPS_FROM_PROXY:-false}" in
    false|"") ;;
    true)
      if [ "${APP_BIND_ADDRESS:-0.0.0.0}" != "127.0.0.1" ]; then
        echo "[entrypoint] ERROR: ENFORCE_HTTPS_FROM_PROXY=true requires APP_BIND_ADDRESS=127.0.0.1; when removing the Compose ports mapping, retain that declaration as the trusted-mode safety gate." >&2
        return 1
      fi
      if ! validate_https_public_origin "${PUBLIC_URL:-}"; then
        echo "[entrypoint] ERROR: ENFORCE_HTTPS_FROM_PROXY=true requires PUBLIC_URL to be one canonical HTTPS origin (hostname/IPv4 plus optional port; no path, credentials, query, fragment, or control bytes)." >&2
        return 1
      fi
      _transport_mode="enabled"
      _transport_origin="$PUBLIC_URL"
      ;;
    *)
      echo "[entrypoint] ERROR: ENFORCE_HTTPS_FROM_PROXY must be exactly true or false." >&2
      return 1
      ;;
  esac

  [ -f "$CONF" ] || return 1
  _transport_tmp="$(mktemp "${CONF}.transport.XXXXXX" 2>/dev/null)" || return 1
  if ! awk -v mode="$_transport_mode" -v origin="$_transport_origin" '
    index($0, "$srn_proxy_https_mode {") {
      print "map \"" mode "\" $srn_proxy_https_mode { default " mode "; }"
      mode_count += 1
      next
    }
    index($0, "$srn_https_public_origin {") {
      print "map \"" origin "\" $srn_https_public_origin { default \"" origin "\"; }"
      origin_count += 1
      next
    }
    { print }
    END { if (mode_count != 1 || origin_count != 1) exit 1 }
  ' "$CONF" > "$_transport_tmp"; then
    rm -f "$_transport_tmp"
    return 1
  fi
  chmod 644 "$_transport_tmp" || { rm -f "$_transport_tmp"; return 1; }
  mv -f "$_transport_tmp" "$CONF" || { rm -f "$_transport_tmp"; return 1; }
  grep -Fq "map \"${_transport_mode}\" \$srn_proxy_https_mode { default ${_transport_mode}; }" "$CONF" || return 1
  grep -Fq "map \"${_transport_origin}\" \$srn_https_public_origin { default \"${_transport_origin}\"; }" "$CONF" || return 1

  echo "[entrypoint] trusted proxy HTTPS mode: ${_transport_mode}"
  return 0
}

if ! configure_proxy_transport; then
  echo "[entrypoint] ERROR: failed to configure the trusted reverse-proxy transport contract; refusing to start nginx." >&2
  exit 1
fi

# Emit the byte-exact body of the Nth inline <script> (no src attr), skipping any
# <script> occurring inside an HTML comment. $2 selects which one (1-based,
# default 1); exiting non-zero when there is no Nth inline script is how the
# caller discovers how many the document actually has.
#
# This is ONE forward scan over the ORIGINAL bytes, in the order a browser
# tokenizes them, because every byte it emits has to be a byte nginx serves.
# The three rules that earlier shapes of this function got wrong:
#
#   1. `<!--` is a comment opener ONLY outside a script. Inside a <script> the
#      content is raw text, so `var t = "<!-- x -->"` is script source, not a
#      comment. Pre-stripping comments from the whole document deleted that
#      substring from the body before hashing, so the pin described bytes nginx
#      never served -- a wrong hash that still started nginx and white-screened
#      the app, which is precisely the silent failure this mechanism exists to
#      prevent. Comments are therefore skipped only while outside a script.
#   2. `src` has to be matched as a real attribute, not as a substring of the
#      opening tag. `tag ~ /src/` treated an inline `<script data-srcless>` as
#      external and skipped it, leaving a served inline script unpinned.
#   3. Tag names are case-insensitive and `</script >` closes an element. A
#      lowercase mirror of the buffer drives the matching while the bytes are
#      always cut from the untouched original, so `<SCRIPT>` is found without
#      changing what gets hashed. tolower() is a 1:1 character map, which is why
#      offsets into the mirror are valid offsets into the original.
extract_inline_script() {
  awk -v want="${2:-1}" '
    { buf = buf $0 "\n" }
    END {
      L = length(buf)
      lbuf = tolower(buf)   # position-aligned mirror used only for matching
      i = 1
      seen = 0
      while (i <= L) {
        if (substr(lbuf, i, 4) == "<!--") {
          j = index(substr(lbuf, i + 4), "-->")
          if (j == 0) { exit 1 }   # unterminated comment: refuse to guess
          i = i + 4 + j + 2
          continue
        }
        if (substr(lbuf, i, 7) == "<script") {
          d = substr(lbuf, i + 7, 1)   # the tag name must end here
          if (d == " " || d == "\t" || d == "\r" || d == "\n" || d == "/" || d == ">") {
            gt = index(substr(lbuf, i), ">")
            if (gt == 0) { exit 1 }
            ltag = substr(lbuf, i, gt)        # the whole <script ...> opening tag
            bodystart = i + gt                # first byte after the opening `>`
            ce = index(substr(lbuf, bodystart), "</script")
            if (ce == 0) { exit 1 }
            after = bodystart + ce - 1 + 8    # first byte after `</script`
            gt2 = index(substr(lbuf, after), ">")
            if (gt2 == 0) { exit 1 }
            if (ltag !~ /[ \t\r\n\/]src[ \t\r\n]*=/) {   # inline, not external
              seen = seen + 1
              if (seen == want) {
                printf "%s", substr(buf, bodystart, ce - 1)
                exit 0
              }
            }
            i = after + gt2                   # resume past the closing tag
            continue
          }
        }
        i = i + 1
      }
      exit 1
    }
  ' "$1"
}

# Compute + substitute the hashes. Returns 0 on success, non-zero on any failure.
apply_csp_inline_hash() {
  [ -f "$INDEX_HTML" ] || return 1
  [ -f "$CONF" ] || return 1

  # Pin EVERY inline <script>, not just the first one. Pinning only the first
  # means the day a second inline script is added to index.html the browser
  # silently refuses to execute it, while the build, the bundle assertions and
  # the whole test suite stay green -- an afternoon of debugging for a policy
  # that looks correct. The loop stops at the first index with no script; 32 is
  # a runaway guard, not an expected shape.
  _sources=""
  _hashes=""
  _count=0
  _index=1
  while [ "$_index" -le 32 ]; do
    _tmp="$(mktemp 2>/dev/null)" || return 1
    if ! extract_inline_script "$INDEX_HTML" "$_index" > "$_tmp" 2>/dev/null; then
      rm -f "$_tmp"
      break
    fi

    _hex="$(sha256sum < "$_tmp" | awk '{print $1}')"
    rm -f "$_tmp"
    printf '%s' "$_hex" | grep -Eq '^[0-9a-fA-F]{64}$' || return 1

    # hex -> raw bytes -> base64 (the form CSP expects), single line.
    _b64="$(printf '%s' "$_hex" | xxd -r -p | base64 | tr -d '\n')" || return 1
    printf '%s' "$_b64" | grep -Eq '^[A-Za-z0-9+/]{43}=$' || return 1

    _sources="${_sources}${_sources:+ }'sha256-${_b64}'"
    _hashes="${_hashes}${_hashes:+ }${_b64}"
    _count=$((_count + 1))
    _index=$((_index + 1))
  done

  # Fail closed when index.html carries no inline script at all, and when the
  # runaway guard tripped: serving an unpinned bootstrap, or a policy we did not
  # fully derive, is exactly the silent breakage this whole mechanism exists to
  # prevent.
  [ "$_count" -ge 1 ] || return 1
  [ "$_index" -le 32 ] || return 1

  # Replace the app-shell source list following its unique self/wasm prefix,
  # bounded by the `;` that ends the directive. The bound is what keeps this from
  # ever reaching the sandbox runner's distinct fixed hash or the script-src-attr
  # policy that follows, and it is also what makes restarts idempotent: every
  # hash an earlier container start wrote is consumed here instead of
  # accumulating next to the new ones. It accepts the image placeholder equally.
  [ "$(grep -F -c "script-src 'self' 'wasm-unsafe-eval' " "$CONF")" -eq 1 ] || return 1
  sed -i \
    "s|script-src 'self' 'wasm-unsafe-eval'[^;]*;|script-src 'self' 'wasm-unsafe-eval' ${_sources};|" \
    "$CONF" || return 1
  grep -Fq "script-src 'self' 'wasm-unsafe-eval' ${_sources};" "$CONF" || return 1

  for _hash in $_hashes; do
    echo "[entrypoint] CSP inline-script hash: sha256-${_hash}"
  done
  return 0
}

# Verify the policy we just wrote actually AUTHORISES the document we serve.
#
# This exists because nothing did. `apply_csp_inline_hash` ends with
# `grep -Fq "script-src 'self' 'wasm-unsafe-eval' ${_sources};"`, which asserts
# that the string it just wrote is present -- true by construction of the `sed`
# that wrote it. The earlier `grep -F -c` likewise asserts only that there is
# exactly one directive to rewrite. So BOTH checks pass over a hash that does
# not match the script it is supposed to authorise, which is the one failure the
# whole mechanism exists to prevent: the browser silently refuses the bootstrap,
# the page comes up with `window.defaultSyncServer` undefined, sync has no host,
# and the stale-service-worker recovery handler that would have rescued a blank
# page is itself in the blocked script.
#
# So this re-derives the digests from `$INDEX_HTML` as it stands at this moment
# -- a fresh read, not the values computed above -- reads the source list back
# out of the served config, and requires the two to be EQUAL. Set equality, not
# containment: containment is what the old check did. Equality is also what
# catches a hash left behind by an earlier container start, and a `sed` that
# matched a span other than the one intended.
#
# Fails closed, and prints both lists, so the operator is handed the hash the
# page needs instead of a white screen.
verify_csp_inline_hash() {
  [ -f "$INDEX_HTML" ] || return 1
  [ -f "$CONF" ] || return 1

  # An unsubstituted placeholder is not a hash: a CSP carrying one authorises
  # nothing and blocks every inline script on the page. Comments are stripped
  # first -- nginx.conf DOCUMENTS the placeholder a few lines above the directive
  # that uses it, and that copy is still there after a correct substitution.
  if sed 's/#.*//' "$CONF" | grep -Fq '__CSP_INLINE_SCRIPT_HASH__'; then
    echo "[entrypoint] ERROR: the served CSP still carries the __CSP_INLINE_SCRIPT_HASH__ placeholder." >&2
    return 1
  fi

  _served="$(sed -n "s|.*script-src 'self' 'wasm-unsafe-eval' \([^;]*\);.*|\1|p" "$CONF" | head -n 1)"
  if [ -z "$_served" ]; then
    echo "[entrypoint] ERROR: could not read the app-shell script-src back out of $CONF." >&2
    return 1
  fi

  _needed=""
  _vindex=1
  while [ "$_vindex" -le 32 ]; do
    _vtmp="$(mktemp 2>/dev/null)" || return 1
    if ! extract_inline_script "$INDEX_HTML" "$_vindex" > "$_vtmp" 2>/dev/null; then
      rm -f "$_vtmp"
      break
    fi
    _vb64="$(sha256sum < "$_vtmp" | awk '{print $1}' | xxd -r -p | base64 | tr -d '\n')" || {
      rm -f "$_vtmp"
      return 1
    }
    rm -f "$_vtmp"
    printf '%s' "$_vb64" | grep -Eq '^[A-Za-z0-9+/]{43}=$' || return 1
    _needed="${_needed}${_needed:+ }'sha256-${_vb64}'"
    _vindex=$((_vindex + 1))
  done

  [ -n "$_needed" ] || return 1
  [ "$_vindex" -le 32 ] || return 1

  if [ "$_served" != "$_needed" ]; then
    echo "[entrypoint] ERROR: the served CSP does not authorise the served inline scripts." >&2
    echo "[entrypoint]   policy:   script-src 'self' 'wasm-unsafe-eval' ${_served};" >&2
    echo "[entrypoint]   document: script-src 'self' 'wasm-unsafe-eval' ${_needed};" >&2
    echo "[entrypoint]   The page's bootstrap would be refused. Not starting nginx." >&2
    return 1
  fi

  echo "[entrypoint] CSP inline-script pin verified against the served index.html"
  return 0
}

if ! apply_csp_inline_hash; then
  echo "[entrypoint] ERROR: failed to compute and install the CSP inline-script hash; refusing to start nginx with an unpinned app bootstrap." >&2
  exit 1
fi

if ! verify_csp_inline_hash; then
  echo "[entrypoint] ERROR: the CSP inline-script pin does not match the served index.html; refusing to start nginx with a policy that would block the app bootstrap." >&2
  exit 1
fi
