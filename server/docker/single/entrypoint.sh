#!/bin/sh
set -eu

AUTHENTIK_SCIM_ENFORCE=${AUTHENTIK_SCIM_ENFORCE-false}
case "$AUTHENTIK_SCIM_ENFORCE" in
  false) ;;
  true) [ "${AUTHENTIK_MODE:-off}" = required ] || {
    echo >&2 "AUTHENTIK_SCIM_ENFORCE=true requires AUTHENTIK_MODE=required"; exit 1
  } ;;
  *) echo >&2 "AUTHENTIK_SCIM_ENFORCE must be true or false"; exit 1 ;;
esac
if [ -n "${AUTHENTIK_SCIM_TOKEN:-}" ]; then
  # Count bytes even when the installer runs under a multibyte locale.
  if ! (LC_ALL=C; [ "${#AUTHENTIK_SCIM_TOKEN}" -ge 32 ]) || [ "$AUTHENTIK_SCIM_TOKEN" = "${AUTHENTIK_CLIENT_SECRET:-}" ]; then
    echo >&2 "Use a separate AUTHENTIK_SCIM_TOKEN of at least 32 bytes"; exit 1
  fi
fi

# =============================================================================
# Standard Red Notes — ALL-IN-ONE single container entrypoint (PID 1).
#
# 1. Ensure the persistent data dirs exist (sqlite DB + uploads live on /data).
# 2. Generate (or load) per-instance secrets, PERSISTED to /data so they stay
#    stable across restarts — changing them would invalidate existing sessions
#    and MFA/encryption. Any secret supplied via the environment wins on first
#    boot and is persisted.
# 3. Write the home-server .env the single-process backend reads (dotenv), with
#    sqlite + in-memory cache + in-process events forced on — no external DB or
#    SNS/SQS. Authentik requires an external Redis cache. This
#    mirrors the CI-proven home-server env
#    (server/.github/workflows/e2e-home-server.yml).
# 4. Run the app's CSP self-heal / runtime-config templating (reused VERBATIM
#    from app/docker/docker-entrypoint.sh) against the served index.html + nginx
#    conf, so the served CSP inline-script hash matches the served script.
# 5. Hand off to supervisord, which runs the home-server + nginx.
# =============================================================================

DATA_DIR="${SRN_DATA_DIR:-/data}"
HOME_SERVER_DIR="/opt/server/packages/home-server"
ENV_FILE="${HOME_SERVER_DIR}/.env"
SECRETS_FILE="${DATA_DIR}/secrets.env"

mkdir -p "${DATA_DIR}/database" "${DATA_DIR}/uploads" "${DATA_DIR}/caldav" "${DATA_DIR}/reminder-delivery"

# --- 2. Secrets: persist a stable set per instance -------------------------
if [ ! -f "${SECRETS_FILE}" ]; then
  # `:=` keeps any value supplied via the environment; otherwise generate one.
  # openssl rand -hex 32 => 64 hex chars = 32 bytes, which is exactly what the
  # auth CrypterNode requires for ENCRYPTION_SERVER_KEY.
  : "${AUTH_JWT_SECRET:=$(openssl rand -hex 32)}"
  : "${JWT_SECRET:=$(openssl rand -hex 32)}"
  : "${ENCRYPTION_SERVER_KEY:=$(openssl rand -hex 32)}"
  : "${PSEUDO_KEY_PARAMS_KEY:=$(openssl rand -hex 32)}"
  : "${VALET_TOKEN_SECRET:=$(openssl rand -hex 32)}"
  : "${WEB_SOCKET_CONNECTION_TOKEN_SECRET:=$(openssl rand -hex 32)}"
  : "${WEBSOCKET_GATEWAY_INTERNAL_SECRET:=$(openssl rand -hex 32)}"
  umask 077
  cat > "${SECRETS_FILE}" <<EOF
AUTH_JWT_SECRET=${AUTH_JWT_SECRET}
JWT_SECRET=${JWT_SECRET}
ENCRYPTION_SERVER_KEY=${ENCRYPTION_SERVER_KEY}
PSEUDO_KEY_PARAMS_KEY=${PSEUDO_KEY_PARAMS_KEY}
VALET_TOKEN_SECRET=${VALET_TOKEN_SECRET}
WEB_SOCKET_CONNECTION_TOKEN_SECRET=${WEB_SOCKET_CONNECTION_TOKEN_SECRET}
WEBSOCKET_GATEWAY_INTERNAL_SECRET=${WEBSOCKET_GATEWAY_INTERNAL_SECRET}
EOF
  echo "[entrypoint] generated per-instance secrets at ${SECRETS_FILE}"
fi
# shellcheck disable=SC1090
. "${SECRETS_FILE}"

# Existing installations predate these in-process gateway secrets. Append each
# key once without rotating any established secret.
if ! grep -q '^WEB_SOCKET_CONNECTION_TOKEN_SECRET=' "${SECRETS_FILE}"; then
  : "${WEB_SOCKET_CONNECTION_TOKEN_SECRET:=$(openssl rand -hex 32)}"
  printf 'WEB_SOCKET_CONNECTION_TOKEN_SECRET=%s\n' "${WEB_SOCKET_CONNECTION_TOKEN_SECRET}" >> "${SECRETS_FILE}"
fi
if ! grep -q '^WEBSOCKET_GATEWAY_INTERNAL_SECRET=' "${SECRETS_FILE}"; then
  : "${WEBSOCKET_GATEWAY_INTERNAL_SECRET:=$(openssl rand -hex 32)}"
  printf 'WEBSOCKET_GATEWAY_INTERNAL_SECRET=%s\n' "${WEBSOCKET_GATEWAY_INTERNAL_SECRET}" >> "${SECRETS_FILE}"
fi

# Upgrade single-container installations that predate subscription pairing.
# Never invent a replacement key for existing or externally managed storage.
pairing_store="${ASSISTANT_SUBSCRIPTION_TOKEN_PATH:-${DATA_DIR}/assistant-subscription.json}"
if ! grep -q '^ASSISTANT_SUBSCRIPTION_ENCRYPTION_KEY=' "${SECRETS_FILE}"; then
  if [ -z "${ASSISTANT_SUBSCRIPTION_ENCRYPTION_KEY:-}" ] &&
     [ "${pairing_store}" = "${DATA_DIR}/assistant-subscription.json" ] &&
     [ ! -e "${pairing_store}" ] && [ ! -L "${pairing_store}" ]; then
    ASSISTANT_SUBSCRIPTION_ENCRYPTION_KEY="$(openssl rand -hex 32)"
  fi
  if [ -n "${ASSISTANT_SUBSCRIPTION_ENCRYPTION_KEY:-}" ]; then
    printf '%s\n' "${ASSISTANT_SUBSCRIPTION_ENCRYPTION_KEY}" | grep -Eq '^[0-9a-fA-F]{64}$' &&
      [ "${#ASSISTANT_SUBSCRIPTION_ENCRYPTION_KEY}" -eq 64 ] || {
        echo '[entrypoint] Invalid subscription encryption key format' >&2
        exit 1
      }
    pairing_secrets="$(mktemp "${SECRETS_FILE}.XXXXXX")"
    cat "${SECRETS_FILE}" > "${pairing_secrets}"
    printf '\nASSISTANT_SUBSCRIPTION_ENCRYPTION_KEY=%s\n' "${ASSISTANT_SUBSCRIPTION_ENCRYPTION_KEY}" >> "${pairing_secrets}"
    mv "${pairing_secrets}" "${SECRETS_FILE}"
  fi
fi

# --- 3. Write the home-server .env -----------------------------------------
# Helper: append KEY=VALUE only when VALUE is non-empty, so operators can leave
# any optional feature var unset and it simply falls back to the code default.
umask 077
: > "${ENV_FILE}"
chmod 600 "${ENV_FILE}"
put() { printf '%s=%s\n' "$1" "$2" >> "${ENV_FILE}"; }
put_opt() { [ -n "${2:-}" ] && printf '%s=%s\n' "$1" "$2" >> "${ENV_FILE}" || true; }
put_deploy_revision() {
  [ "${#1}" -eq 40 ] || return 0
  case "$1" in *[!0-9a-f]*) return 0 ;; esac
  put SRN_DEPLOY_REVISION "$1"
}
put_deploy_version() {
  [ -n "$1" ] && [ "${#1}" -le 128 ] || return 0
  case "$1" in [0-9A-Za-z]*) ;; *) return 0 ;; esac
  case "$1" in *[!0-9A-Za-z._+-]*) return 0 ;; esac
  put SRN_DEPLOY_VERSION "$1"
}

# The marker path is fixed in application code; discard attempts to redirect
# the verifier to a runtime-controlled file.
unset SRN_DEPLOY_MARKER_PATH

put NODE_ENV production
put LOG_LEVEL "${LOG_LEVEL:-info}"
put_deploy_revision "${SRN_DEPLOY_REVISION:-}"
put_deploy_version "${SRN_DEPLOY_VERSION:-}"
put E2E_TESTING false
put PORT 3000
# nginx is the only public edge in this single-host topology. Do not inherit an
# operator-supplied wildcard address into the backend process.
put BIND_ADDRESS 127.0.0.1
put APPLICATION_VERSION_THRESHOLD_FOR_TOKEN_VERSION_2 "${APPLICATION_VERSION_THRESHOLD_FOR_TOKEN_VERSION_2:-0.0.0}"
put APPLICATION_VERSION_THRESHOLD_FOR_TOKEN_VERSION_3 "${APPLICATION_VERSION_THRESHOLD_FOR_TOKEN_VERSION_3:-0.0.0}"

# Keep the embedded cache by default. REDIS_HOST alone enables the realtime
# bridge but does not bind the Redis client required by the gateway.
put DB_TYPE sqlite
case "${AUTHENTIK_MODE:-off}" in
  off) put CACHE_TYPE memory ;;
  optional|required)
    : "${REDIS_URL:?Authentik requires a private REDIS_URL}"
    put CACHE_TYPE redis ;;
  *) echo >&2 "Invalid AUTHENTIK_MODE"; exit 1 ;;
esac
put DB_SQLITE_DATABASE_PATH "${DATA_DIR}/database/home_server.sqlite"
put FILE_UPLOAD_PATH "${DATA_DIR}/uploads"
# Required as a config string by some services' bootstrap even under
# CACHE_TYPE=memory (the in-memory cache adapter is used; no Redis is contacted).
# Matches the home-server CI env (e2e-home-server.yml).
put REDIS_URL "${REDIS_URL:-redis://localhost:6379}"
put_opt REDIS_HOST "${REDIS_HOST:-}"
put REDIS_PORT "${REDIS_PORT:-6379}"

# Secrets (loaded above).
put AUTH_JWT_SECRET "${AUTH_JWT_SECRET}"
put JWT_SECRET "${JWT_SECRET}"
put ENCRYPTION_SERVER_KEY "${ENCRYPTION_SERVER_KEY}"
put PSEUDO_KEY_PARAMS_KEY "${PSEUDO_KEY_PARAMS_KEY}"
put VALET_TOKEN_SECRET "${VALET_TOKEN_SECRET}"
put WEB_SOCKET_CONNECTION_TOKEN_SECRET "${WEB_SOCKET_CONNECTION_TOKEN_SECRET}"
put WEBSOCKET_GATEWAY_INTERNAL_SECRET "${WEBSOCKET_GATEWAY_INTERNAL_SECRET}"

# Public URL the browser uses to reach the files service, served same-origin
# through nginx at /files. Defaults to this container's published origin.
put FILES_SERVER_URL "${PUBLIC_FILES_SERVER_URL:-http://localhost:${APP_PORT:-3001}/files}"

# Persist admin overrides + feature JSON stores on the data volume. Honor an
# explicit operator path; persistence then requires mounting that path too.
put SERVER_SETTINGS_PATH "${SERVER_SETTINGS_PATH:-${DATA_DIR}/server-settings.json}"
put CALDAV_DATA_PATH "${DATA_DIR}/caldav"
# The CalDAV feed and its due-date EVENT projection are OFF unless the
# operator asks for them. Without these two lines the api-gateway never
# sees CALDAV_ENABLED at all, so the router 404s whatever the operator sets
# and the whole feature is unreachable on this topology.
put_opt CALDAV_ENABLED "${CALDAV_ENABLED:-}"
# nginx proxies the DEFAULT base path (/dav) only; a custom one needs a
# matching nginx location, so it is projected but not advertised as
# self-service.
put_opt CALDAV_BASE_PATH "${CALDAV_BASE_PATH:-}"
put REMINDER_DELIVERY_DATA_PATH "${DATA_DIR}/reminder-delivery"
# The DAV bridge (two-way sync with a user's own Nextcloud/CalDAV account).
# Its account files live on the data volume. As with CALDAV_ENABLED above, a
# variable that is not written here never reaches the api-gateway on this
# topology, however it is set on the container: every DAV_BRIDGE_* name the
# gateway reads has to be listed, or that setting is silently dead here.
put DAV_BRIDGE_DATA_PATH "${DATA_DIR}/dav-bridge"
put_opt DAV_BRIDGE_ENABLED "${DAV_BRIDGE_ENABLED:-}"
put_opt DAV_BRIDGE_MODE "${DAV_BRIDGE_MODE:-}"
put_opt DAV_BRIDGE_ALLOW_ALL_USERS "${DAV_BRIDGE_ALLOW_ALL_USERS:-}"
put_opt DAV_BRIDGE_ALLOWED_PRIVATE_ORIGINS "${DAV_BRIDGE_ALLOWED_PRIVATE_ORIGINS:-}"
put_opt DAV_BRIDGE_ALLOWLIST_ENV_ONLY "${DAV_BRIDGE_ALLOWLIST_ENV_ONLY:-}"
put_opt DAV_BRIDGE_MAX_ACCOUNTS_PER_USER "${DAV_BRIDGE_MAX_ACCOUNTS_PER_USER:-}"

# Cookies: defaults suit an http://localhost self-host (host-only cookie).
put COOKIE_DOMAIN "${COOKIE_DOMAIN:-}"
put COOKIE_SAME_SITE "${COOKIE_SAME_SITE:-Lax}"
put COOKIE_SECURE "${COOKIE_SECURE:-false}"

# Optional passthroughs — appended only when set (see put_opt).
put_opt TRUST_PROXY "${TRUST_PROXY:-}"
put_opt CORS_ORIGIN_STRICT_MODE_ENABLED "${CORS_ORIGIN_STRICT_MODE_ENABLED:-}"
put_opt CORS_ALLOWED_ORIGINS "${CORS_ALLOWED_ORIGINS:-}"
put_opt RATE_LIMIT_ENABLED "${RATE_LIMIT_ENABLED:-}"
put_opt RATE_LIMIT_WINDOW_SECONDS "${RATE_LIMIT_WINDOW_SECONDS:-}"
put_opt RATE_LIMIT_LOGIN_MAX "${RATE_LIMIT_LOGIN_MAX:-}"
put_opt RATE_LIMIT_REGISTRATION_MAX "${RATE_LIMIT_REGISTRATION_MAX:-}"
put_opt SHARED_SERVER_ACCESS_KEY "${SHARED_SERVER_ACCESS_KEY:-}"
put_opt SHARED_SERVER_ACCESS_KEY_MODE "${SHARED_SERVER_ACCESS_KEY_MODE:-}"
put_opt STANDARD_RED_FEATURES_MODE "${STANDARD_RED_FEATURES_MODE:-}"
put_opt STANDARD_RED_ENTITLEMENT_MODE "${STANDARD_RED_ENTITLEMENT_MODE:-}"
put_opt STANDARD_RED_FULL_FEATURE_DURATION_DAYS "${STANDARD_RED_FULL_FEATURE_DURATION_DAYS:-}"
put_opt STANDARD_RED_FULL_FEATURE_FILE_UPLOAD_BYTES_LIMIT "${STANDARD_RED_FULL_FEATURE_FILE_UPLOAD_BYTES_LIMIT:-}"
put_opt REVISIONS_RETENTION_DAYS "${REVISIONS_RETENTION_DAYS:-}"
put_opt REVISIONS_MAX_COUNT_PER_ITEM "${REVISIONS_MAX_COUNT_PER_ITEM:-}"
put_opt ASSISTANT_ANTHROPIC_API_KEY "${ASSISTANT_ANTHROPIC_API_KEY:-}"
put_opt ASSISTANT_OPENAI_API_KEY "${ASSISTANT_OPENAI_API_KEY:-}"
put_opt ASSISTANT_OPENAI_BASE_URL "${ASSISTANT_OPENAI_BASE_URL:-}"
put_opt ASSISTANT_OPENAI_MODEL "${ASSISTANT_OPENAI_MODEL:-}"
put_opt ASSISTANT_OLLAMA_URL "${ASSISTANT_OLLAMA_URL:-}"
put_opt ASSISTANT_DEFAULT_PROVIDER "${ASSISTANT_DEFAULT_PROVIDER:-}"
put_opt ASSISTANT_DEFAULT_MODEL "${ASSISTANT_DEFAULT_MODEL:-}"
put_opt PDF_EXTRACTOR_URL "${PDF_EXTRACTOR_URL:-}"
put_opt TELEGRAM_ASSISTANT_BOT_TOKEN "${TELEGRAM_ASSISTANT_BOT_TOKEN:-}"
put_opt TELEGRAM_ASSISTANT_WEBHOOK_SECRET "${TELEGRAM_ASSISTANT_WEBHOOK_SECRET:-}"
put_opt TELEGRAM_ASSISTANT_STORE_PATH "${TELEGRAM_ASSISTANT_STORE_PATH:-}"
put_opt SEARCH_PROVIDER "${SEARCH_PROVIDER:-}"
put_opt SEARCH_SEARXNG_URL "${SEARCH_SEARXNG_URL:-}"
put_opt SEARCH_API_URL "${SEARCH_API_URL:-}"
put_opt SEARCH_API_KEY "${SEARCH_API_KEY:-}"
put_opt WEB_FETCH_MAX_CHARS "${WEB_FETCH_MAX_CHARS:-}"
put_opt WEB_FETCH_MAX_BYTES "${WEB_FETCH_MAX_BYTES:-}"
put_opt WEB_SEARCH_MAX_BYTES "${WEB_SEARCH_MAX_BYTES:-}"
put_opt WEB_FETCH_TIMEOUT_MS "${WEB_FETCH_TIMEOUT_MS:-}"
put_opt WEB_SEARCH_TIMEOUT_MS "${WEB_SEARCH_TIMEOUT_MS:-}"
put_opt ASSISTANT_DAILY_REQUEST_LIMIT "${ASSISTANT_DAILY_REQUEST_LIMIT:-}"
put_opt ASSISTANT_SUBSCRIPTION_ENCRYPTION_KEY "${ASSISTANT_SUBSCRIPTION_ENCRYPTION_KEY:-}"
put ASSISTANT_SUBSCRIPTION_TOKEN_PATH "${ASSISTANT_SUBSCRIPTION_TOKEN_PATH:-${DATA_DIR}/assistant-subscription.json}"
put_opt ASSISTANT_CHATGPT_OAUTH_AUTHORIZE_URL "${ASSISTANT_CHATGPT_OAUTH_AUTHORIZE_URL:-}"
put_opt ASSISTANT_CHATGPT_OAUTH_TOKEN_URL "${ASSISTANT_CHATGPT_OAUTH_TOKEN_URL:-}"
put_opt ASSISTANT_CHATGPT_OAUTH_CLIENT_ID "${ASSISTANT_CHATGPT_OAUTH_CLIENT_ID:-}"
put_opt ASSISTANT_CHATGPT_OAUTH_REDIRECT_URI "${ASSISTANT_CHATGPT_OAUTH_REDIRECT_URI:-}"
put_opt ASSISTANT_CHATGPT_OAUTH_SCOPES "${ASSISTANT_CHATGPT_OAUTH_SCOPES:-}"
put_opt ASSISTANT_CHATGPT_OAUTH_ACCOUNT_ID_CLAIM "${ASSISTANT_CHATGPT_OAUTH_ACCOUNT_ID_CLAIM:-}"
put_opt ASSISTANT_OPENAI_AUTH_MODE "${ASSISTANT_OPENAI_AUTH_MODE:-}"
put_opt ASSISTANT_OPENAI_SUBSCRIPTION_TOKEN "${ASSISTANT_OPENAI_SUBSCRIPTION_TOKEN:-}"
put_opt ASSISTANT_OPENAI_SUBSCRIPTION_BASE_URL "${ASSISTANT_OPENAI_SUBSCRIPTION_BASE_URL:-}"
put_opt ASSISTANT_OPENAI_ACCOUNT_ID "${ASSISTANT_OPENAI_ACCOUNT_ID:-}"
put_opt ASSISTANT_OPENAI_BETA "${ASSISTANT_OPENAI_BETA:-}"
put_opt ASSISTANT_OPENAI_EXTRA_HEADERS "${ASSISTANT_OPENAI_EXTRA_HEADERS:-}"
put_opt OCR_SERVER_ENABLED "${OCR_SERVER_ENABLED:-}"
put_opt OCR_SERVER_DEFAULT_LANGUAGE "${OCR_SERVER_DEFAULT_LANGUAGE:-}"
put_opt UPDATE_CHECK_URL "${UPDATE_CHECK_URL:-}"
put_opt UPDATE_CHECK_CURRENT_VERSION "${UPDATE_CHECK_CURRENT_VERSION:-}"
put_opt PUBLIC_URL "${PUBLIC_URL:-}"
put_authentik() {
  case "$2" in
    *"'"*|*"$(printf '\r')"*|*'
'*) echo >&2 "Invalid character in $1"; exit 1 ;;
  esac
  put "$1" "'$2'"
}
put_authentik AUTHENTIK_MODE "${AUTHENTIK_MODE:-off}"
put_authentik AUTHENTIK_ISSUER "${AUTHENTIK_ISSUER:-}"
put_authentik AUTHENTIK_CLIENT_ID "${AUTHENTIK_CLIENT_ID:-}"
put_authentik AUTHENTIK_CLIENT_SECRET "${AUTHENTIK_CLIENT_SECRET:-}"
put_authentik AUTHENTIK_REDIRECT_URI "${AUTHENTIK_REDIRECT_URI:-}"
put_authentik AUTHENTIK_ALLOWED_GROUPS "${AUTHENTIK_ALLOWED_GROUPS:-}"
put_authentik AUTHENTIK_ALLOWED_DOMAINS "${AUTHENTIK_ALLOWED_DOMAINS:-}"
put_authentik AUTHENTIK_DENIED_GROUPS "${AUTHENTIK_DENIED_GROUPS:-}"
put_authentik AUTHENTIK_REGISTRATION_GROUPS "${AUTHENTIK_REGISTRATION_GROUPS:-}"
put_authentik AUTHENTIK_RECOVERY_GROUPS "${AUTHENTIK_RECOVERY_GROUPS:-}"
put_authentik AUTHENTIK_SCIM_TOKEN "${AUTHENTIK_SCIM_TOKEN:-}"
put_authentik AUTHENTIK_SCIM_ENFORCE "$AUTHENTIK_SCIM_ENFORCE"
unset AUTHENTIK_CLIENT_SECRET AUTHENTIK_SCIM_TOKEN
put WEB_APP_INTERNAL_ORIGIN "${WEB_APP_INTERNAL_ORIGIN:-http://127.0.0.1:8080}"
put WEBSOCKET_SYNC_ENABLED "${WEBSOCKET_SYNC_ENABLED:-true}"
put_opt WEBSOCKET_SYNC_ALLOWED_ORIGINS "${WEBSOCKET_SYNC_ALLOWED_ORIGINS:-}"
put WEBSOCKET_SYNC_MAX_SOCKETS_PER_USER "${WEBSOCKET_SYNC_MAX_SOCKETS_PER_USER:-4}"
put_opt WEBSOCKET_SYNC_INGRESS_FRAME_BURST "${WEBSOCKET_SYNC_INGRESS_FRAME_BURST:-}"
put_opt WEBSOCKET_SYNC_INGRESS_FRAMES_PER_SECOND "${WEBSOCKET_SYNC_INGRESS_FRAMES_PER_SECOND:-}"
put_opt WEBSOCKET_SYNC_INGRESS_BYTE_BURST "${WEBSOCKET_SYNC_INGRESS_BYTE_BURST:-}"
put_opt WEBSOCKET_SYNC_INGRESS_BYTES_PER_SECOND "${WEBSOCKET_SYNC_INGRESS_BYTES_PER_SECOND:-}"
put_opt WEBSOCKET_SYNC_QUEUE_FRAMES "${WEBSOCKET_SYNC_QUEUE_FRAMES:-}"
put_opt WEBSOCKET_SYNC_QUEUE_BYTES "${WEBSOCKET_SYNC_QUEUE_BYTES:-}"
put WEBSOCKET_SYNC_REDIS_KEY_PREFIX "${WEBSOCKET_SYNC_REDIS_KEY_PREFIX:-srn:ws-sync:v1}"
put WEBSOCKET_SYNC_REDIS_OPERATION_TIMEOUT_MS "${WEBSOCKET_SYNC_REDIS_OPERATION_TIMEOUT_MS:-1500}"
put WEBSOCKET_SYNC_COMMAND_LEASE_TTL_MS "${WEBSOCKET_SYNC_COMMAND_LEASE_TTL_MS:-30000}"
put WEBSOCKET_SYNC_SOCKET_LEASE_TTL_MS "${WEBSOCKET_SYNC_SOCKET_LEASE_TTL_MS:-75000}"
put_opt WORKFLOWS_ENABLED "${WORKFLOWS_ENABLED:-}"
put_opt WORKFLOWS_PUBLIC_URL "${WORKFLOWS_PUBLIC_URL:-}"

echo "[entrypoint] wrote ${ENV_FILE} (DB=sqlite, data=${DATA_DIR})"

# --- 4. App runtime-config templating + CSP inline-script self-heal ---------
# Reuse the app image's entrypoint UNMODIFIED. It rewrites window.* runtime flags
# (OCR_ENABLED / OCR_DEFAULT_LANGUAGE / SYNC_SERVER) in the served index.html,
# then recomputes and substitutes the CSP inline-script sha256 in the served
# nginx conf so the two always match. It operates on the standard paths
# (/usr/share/nginx/html/index.html and /etc/nginx/conf.d/default.conf).
CSP_RUNTIME_CONFIG_HELPER=/usr/local/bin/csp-runtime-config.sh
if [ ! -f "${CSP_RUNTIME_CONFIG_HELPER}" ]; then
  echo "[entrypoint] ERROR: required CSP/runtime-config helper is missing: ${CSP_RUNTIME_CONFIG_HELPER}; refusing to start supervisord." >&2
  exit 1
fi
if ! sh "${CSP_RUNTIME_CONFIG_HELPER}"; then
  echo "[entrypoint] ERROR: CSP/runtime-config templating failed; refusing to start supervisord." >&2
  exit 1
fi

# --- 5. Hand off to supervisord --------------------------------------------
exec supervisord -c /etc/supervisord.conf
