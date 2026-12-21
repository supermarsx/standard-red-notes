#!/bin/bash

# Every generated per-service dotenv contains credentials. A restrictive umask
# protects newly created files, while the explicit chmod calls below also repair
# modes retained by files created by older images.
umask 077

# Keep the bearer out of child processes and the printenv projections.
export -n AUTHENTIK_SCIM_TOKEN
unset AUTH_SERVER_AUTHENTIK_SCIM_TOKEN API_GATEWAY_AUTHENTIK_SCIM_TOKEN API_GATEWAY_AUTHENTIK_SCIM_ENFORCE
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
export AUTH_SERVER_AUTHENTIK_SCIM_ENFORCE="$AUTHENTIK_SCIM_ENFORCE"

# usage: file_env VAR [DEFAULT]
#    ie: file_env 'XYZ_DB_PASSWORD' 'example'
# (will allow for "$XYZ_DB_PASSWORD_FILE" to fill in the value of
#  "$XYZ_DB_PASSWORD" from a file, especially for Docker's secrets feature)
file_env() {
	local var="$1"
	local fileVar="${var}_FILE"
	local def="${2:-}"
	if [ "${!var:-}" ] && [ "${!fileVar:-}" ]; then
		echo >&2 "error: both $var and $fileVar are set (but are exclusive)"
		exit 1
	fi
	local val="$def"
	if [ "${!var:-}" ]; then
		val="${!var}"
	elif [ "${!fileVar:-}" ]; then
		val="$(< "${!fileVar}")"
	fi
	export "$var"="$val"
	unset "$fileVar"
}

# Setup environment variables

export MODE="self-hosted"

#########
# PORTS #
#########

export API_GATEWAY_PORT=3000

if [ -z "$SYNCING_SERVER_PORT" ]; then
  export SYNCING_SERVER_PORT=3101
fi

if [ -z "$SYNCING_SERVER_GRPC_PORT" ]; then
  export SYNCING_SERVER_GRPC_PORT=50052
fi

if [ -z "$AUTH_SERVER_PORT" ]; then
  export AUTH_SERVER_PORT=3103
fi

if [ -z "$AUTH_SERVER_GRPC_PORT" ]; then
  export AUTH_SERVER_GRPC_PORT=50051
fi

export FILES_SERVER_PORT=3104

if [ -z "$REVISIONS_SERVER_PORT" ]; then
  export REVISIONS_SERVER_PORT=3105
fi

######
# DB #
######

if [ -z "$DB_HOST" ]; then
  echo "DB_HOST is not set. Please set it in your .env file."
  exit 1
fi
if [ -z "$DB_PORT" ]; then
  echo "DB_PORT is not set. Please set it in your .env file."
  exit 1
fi
file_env 'DB_USERNAME'
if [ -z "$DB_USERNAME" ]; then
  echo "DB_USERNAME is not set. Please set it in your .env file."
  exit 1
fi
file_env 'DB_PASSWORD'
if [ -z "$DB_PASSWORD" ]; then
  echo "DB_PASSWORD is not set. Please set it in your .env file."
  exit 1
fi
if [ -z "$DB_DATABASE" ]; then
  echo "DB_DATABASE is not set. Please set it in your .env file."
  exit 1
fi
if [ -z "$DB_DEBUG_LEVEL" ]; then
  export DB_DEBUG_LEVEL="error,warn"
fi
if [ -z "$DB_TYPE" ]; then
  export DB_TYPE="mysql"
fi
if [ -z "$CACHE_TYPE" ]; then
  export CACHE_TYPE="redis"
fi
export DB_MIGRATIONS_PATH="dist/migrations/*.js"

#########
# CACHE #
#########

if [ -z "$REDIS_PORT" ]; then
  echo "REDIS_PORT is not set. Please set it in your .env file."
  exit 1
fi

if [ -z "$REDIS_HOST" ]; then
  echo "REDIS_HOST is not set. Please set it in your .env file."
  exit 1
fi

if [ -z "$REDIS_URL" ]; then
  export REDIS_URL="redis://$REDIS_HOST"
fi

##########
# SHARED #
##########

file_env 'AUTH_JWT_SECRET'
if [ -z "$AUTH_JWT_SECRET" ]; then
  echo "AUTH_JWT_SECRET is not set. Please set it in your .env file. You can run 'openssl rand -hex 32' to generate a random string."
  exit 1
fi

file_env 'VALET_TOKEN_SECRET'
if [ -z "$VALET_TOKEN_SECRET" ]; then
  echo "VALET_TOKEN_SECRET is not set. Please set it in your .env file. You can run 'openssl rand -hex 32' to generate a random string."
  exit 1
fi

# Standard Red Notes: runtime-configurable server settings (admin pane).
# The api-gateway persists admin-set overrides (AI provider config, update-check
# URL, security policy, and runtime log level) to this JSON file; PRECEDENCE:
# persisted wins over env. Every supervisord server/worker process reads the
# SAME file, so every generated per-package .env must carry the exact path.
# Mount/point a custom path at a volume if it should survive recreation.
if [ -z "$SERVER_SETTINGS_PATH" ]; then
  export SERVER_SETTINGS_PATH=/opt/server/packages/api-gateway/data/server-settings.json
fi
export API_GATEWAY_SERVER_SETTINGS_PATH="$SERVER_SETTINGS_PATH"
export AUTH_SERVER_SERVER_SETTINGS_PATH="$SERVER_SETTINGS_PATH"
export SYNCING_SERVER_SERVER_SETTINGS_PATH="$SERVER_SETTINGS_PATH"
export FILES_SERVER_SERVER_SETTINGS_PATH="$SERVER_SETTINGS_PATH"
export REVISIONS_SERVER_SERVER_SETTINGS_PATH="$SERVER_SETTINGS_PATH"

########
# AUTH #
########

if [ -z "$AUTH_SERVER_LOG_LEVEL" ]; then
  export AUTH_SERVER_LOG_LEVEL="${LOG_LEVEL:-info}"
fi
export AUTH_SERVER_NODE_ENV="production"
export AUTH_SERVER_VERSION="local"

if [ -z "$AUTH_SERVER_AUTH_JWT_TTL" ]; then
  export AUTH_SERVER_AUTH_JWT_TTL=60000
fi

export AUTH_SERVER_JWT_SECRET=$AUTH_JWT_SECRET
export AUTH_SERVER_LEGACY_JWT_SECRET=$(openssl rand -hex 32)

if [ -z "$AUTH_SERVER_DISABLE_USER_REGISTRATION" ]; then
  export AUTH_SERVER_DISABLE_USER_REGISTRATION=false
fi

file_env 'AUTH_SERVER_PSEUDO_KEY_PARAMS_KEY'
if [ -z "$AUTH_SERVER_PSEUDO_KEY_PARAMS_KEY" ]; then
  export AUTH_SERVER_PSEUDO_KEY_PARAMS_KEY=$(openssl rand -hex 32)
fi

if [ -z "$AUTH_SERVER_ACCESS_TOKEN_AGE" ]; then
  export AUTH_SERVER_ACCESS_TOKEN_AGE=5184000
fi
if [ -z "$AUTH_SERVER_REFRESH_TOKEN_AGE" ]; then
  export AUTH_SERVER_REFRESH_TOKEN_AGE=31556926
fi

if [ -z "$AUTH_SERVER_MAX_LOGIN_ATTEMPTS" ]; then
  export AUTH_SERVER_MAX_LOGIN_ATTEMPTS=6
fi
if [ -z "$AUTH_SERVER_FAILED_LOGIN_LOCKOUT" ]; then
  export AUTH_SERVER_FAILED_LOGIN_LOCKOUT=3600
fi

if [ -z "$AUTH_SERVER_EPHEMERAL_SESSION_AGE" ]; then
  export AUTH_SERVER_EPHEMERAL_SESSION_AGE=259200
fi

file_env 'AUTH_SERVER_ENCRYPTION_SERVER_KEY'
if [ -z "$AUTH_SERVER_ENCRYPTION_SERVER_KEY" ]; then
  echo "AUTH_SERVER_ENCRYPTION_SERVER_KEY is not set. Please set it in your .env file. You can run 'openssl rand -hex 32' to generate a random string."
  exit 1
fi

# Outbound-email relay credentials and queued message bodies use independent
# HKDF contexts derived from the already-required server encryption key. Give
# the gateway only the narrowly named input it needs; this avoids another
# operator-managed secret while keeping the auth service's dotenv contract
# unchanged. The value is written to api-gateway/.env below and never logged.
export API_GATEWAY_EMAIL_DELIVERY_ENCRYPTION_KEY="$AUTH_SERVER_ENCRYPTION_SERVER_KEY"
export AUTH_SERVER_EMAIL_DELIVERY_ENCRYPTION_KEY="$AUTH_SERVER_ENCRYPTION_SERVER_KEY"

########################
# INSECURE-DEFAULT GUARD #
########################
#
# Hardening: refuse to start if a PUBLISHED default secret is still in use.
# These values ship in docker-compose.yml / docs as placeholders so the stack
# boots on localhost out of the box, but they are PUBLIC: anyone can read this
# repo. A self-hoster who exposes the stack without overriding them would be
# signing JWTs / valet tokens and encrypting MFA secrets with keys the whole
# internet knows. We hard-fail here so that can't happen silently.
#
# Local dev that intentionally wants the defaults can opt out by setting
# ALLOW_INSECURE_DEFAULTS=true (e.g. on localhost behind no public exposure).
INSECURE_ENCRYPTION_DEFAULT="deadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef"
INSECURE_JWT_DEFAULT="dev-auth-jwt-secret-change-me"
INSECURE_VALET_DEFAULT="dev-valet-token-secret-change-me"
# Same published defaults for the realtime-gateway signing keys and the DB
# password (all shipped in docker-compose.yml). WEB_SOCKET_CONNECTION_TOKEN_SECRET
# signs the short-lived tokens the browser presents to open the realtime socket,
# so a known value lets anyone forge realtime access; WEBSOCKET_GATEWAY_INTERNAL_
# SECRET authenticates the in-process gateway bridge; MYSQL_PASSWORD is the
# database account password. They are just as public as the three above.
INSECURE_WS_CONN_TOKEN_DEFAULT="dev-ws-conn-token-secret-change-me"
INSECURE_WS_INTERNAL_DEFAULT="dev-ws-internal-secret-change-me"
INSECURE_MYSQL_PASSWORD_DEFAULT="changeme123"

case "$(printf '%s' "${ALLOW_INSECURE_DEFAULTS:-}" | tr '[:upper:]' '[:lower:]')" in
  1|true|yes|on) ALLOW_INSECURE_DEFAULTS_NORM="true" ;;
  *) ALLOW_INSECURE_DEFAULTS_NORM="false" ;;
esac

if [ "$ALLOW_INSECURE_DEFAULTS_NORM" != "true" ]; then
  insecure_found=""
  if [ "$AUTH_SERVER_ENCRYPTION_SERVER_KEY" = "$INSECURE_ENCRYPTION_DEFAULT" ]; then
    insecure_found="${insecure_found} AUTH_SERVER_ENCRYPTION_SERVER_KEY"
  fi
  if [ "$AUTH_JWT_SECRET" = "$INSECURE_JWT_DEFAULT" ]; then
    insecure_found="${insecure_found} AUTH_JWT_SECRET"
  fi
  if [ "$VALET_TOKEN_SECRET" = "$INSECURE_VALET_DEFAULT" ]; then
    insecure_found="${insecure_found} VALET_TOKEN_SECRET"
  fi
  if [ "${WEB_SOCKET_CONNECTION_TOKEN_SECRET:-}" = "$INSECURE_WS_CONN_TOKEN_DEFAULT" ]; then
    insecure_found="${insecure_found} WEB_SOCKET_CONNECTION_TOKEN_SECRET"
  fi
  if [ "${WEBSOCKET_GATEWAY_INTERNAL_SECRET:-}" = "$INSECURE_WS_INTERNAL_DEFAULT" ]; then
    insecure_found="${insecure_found} WEBSOCKET_GATEWAY_INTERNAL_SECRET"
  fi
  # In the server container the DB password arrives as DB_PASSWORD (compose maps
  # MYSQL_PASSWORD -> DB_PASSWORD). Report it under the MYSQL_PASSWORD name the
  # operator actually sets.
  if [ "${DB_PASSWORD:-}" = "$INSECURE_MYSQL_PASSWORD_DEFAULT" ]; then
    insecure_found="${insecure_found} MYSQL_PASSWORD"
  fi
  if [ -n "$insecure_found" ]; then
    echo >&2 "==============================================================================="
    echo >&2 "FATAL: refusing to start with PUBLISHED default secret(s) still in use:"
    echo >&2 "      ${insecure_found}"
    echo >&2 ""
    echo >&2 "These placeholder values are public (they live in this repo's docker-compose.yml"
    echo >&2 "and docs). Running with them means your signing/encryption keys are known to"
    echo >&2 "anyone. Generate real secrets and set them in your .env, e.g.:"
    echo >&2 "      openssl rand -hex 32"
    echo >&2 ""
    echo >&2 "For a throwaway LOCAL/dev instance that is not publicly exposed, you can bypass"
    echo >&2 "this check by setting ALLOW_INSECURE_DEFAULTS=true."
    echo >&2 "==============================================================================="
    exit 1
  fi
fi

##########################
# SOCKET SYNC_ITEMS LANE #
##########################
#
# Self-configure the durable-command secret the socket SYNC_ITEMS lane needs.
# Placed AFTER the insecure-default guard on purpose: a boot that is about to be
# refused must not leave a freshly minted secret behind on the volume. Placed
# BEFORE every per-service dotenv projection below, so the api-gateway half and
# the syncing-server half are written from the same resolved value.
#
# See server/docker/internal-grpc-lane-env.sh for the rules. In short: an
# operator value of >= 32 bytes is never touched and never copied to disk; a
# shorter or absent one is replaced by a value minted once and persisted to the
# api-gateway's data volume, and ONLY because this image runs both halves under
# one supervisord (a value minted for a syncing-server in a different container
# would be a key the verifier does not share). Nothing below logs the value.
# shellcheck disable=SC1091
. /usr/local/bin/internal-grpc-lane-env.sh
srn_prepare_internal_grpc_secret
case "$SRN_INTERNAL_GRPC_SECRET_STATE" in
  supplied)
    echo "# Durable sync command secret: using the supplied SYNCING_SERVER_INTERNAL_GRPC_AUTH_SECRET."
    ;;
  persisted)
    echo "# Durable sync command secret: reusing the persisted per-instance value."
    ;;
  minted-persisted)
    echo "# Durable sync command secret: generated a per-instance value and persisted it. The socket SYNC_ITEMS lane no longer needs a hand-edited .env."
    ;;
  minted-ephemeral)
    echo >&2 "# WARNING: generated a durable sync command secret but could not persist it (${SRN_INTERNAL_GRPC_SECRET_FILE:-/opt/server/packages/api-gateway/data/internal-grpc-auth-secret} is not writable). It will change on the next start; set SYNCING_SERVER_INTERNAL_GRPC_AUTH_SECRET in your .env to pin it."
    ;;
  mint-failed)
    echo >&2 "# WARNING: could not generate a durable sync command secret. The socket SYNC_ITEMS lane stays closed and clients sync over HTTP."
    ;;
esac

export AUTH_SERVER_SYNCING_SERVER_URL=http://localhost:$SYNCING_SERVER_PORT

# File Uploads
if [ -z "$AUTH_SERVER_VALET_TOKEN_TTL" ]; then
  export AUTH_SERVER_VALET_TOKEN_TTL=7200
fi
if [ -z "$AUTH_SERVER_FILE_UPLOAD_PATH" ]; then
  export AUTH_SERVER_FILE_UPLOAD_PATH="/opt/shared/uploads"
fi
if [ -z "$AUTH_SERVER_EMAIL_ATTACHMENT_MAX_BYTE_SIZE" ]; then
  export AUTH_SERVER_EMAIL_ATTACHMENT_MAX_BYTE_SIZE=10485760
fi

# Outbound email and optional S3 backup credentials support Docker secrets.
file_env 'AUTH_SERVER_SMTP_PASS'
# Keep both outbound-email consumers on one baseline, including deployments
# upgraded from Compose revisions that only injected AUTH_SERVER_SMTP_*.
if [ -z "${API_GATEWAY_SMTP_HOST:-}" ]; then export API_GATEWAY_SMTP_HOST="${AUTH_SERVER_SMTP_HOST:-}"; fi
if [ -z "${API_GATEWAY_SMTP_PORT:-}" ]; then export API_GATEWAY_SMTP_PORT="${AUTH_SERVER_SMTP_PORT:-}"; fi
if [ -z "${API_GATEWAY_SMTP_USER:-}" ]; then export API_GATEWAY_SMTP_USER="${AUTH_SERVER_SMTP_USER:-}"; fi
if [ -z "${API_GATEWAY_SMTP_PASS:-}" ]; then export API_GATEWAY_SMTP_PASS="${AUTH_SERVER_SMTP_PASS:-}"; fi
if [ -z "${API_GATEWAY_SMTP_FROM:-}" ]; then export API_GATEWAY_SMTP_FROM="${AUTH_SERVER_SMTP_FROM:-}"; fi
if [ -z "${API_GATEWAY_SMTP_SECURE:-}" ]; then export API_GATEWAY_SMTP_SECURE="${AUTH_SERVER_SMTP_SECURE:-}"; fi
if [ -z "${API_GATEWAY_SMTP_ALLOW_INSECURE:-}" ]; then
  export API_GATEWAY_SMTP_ALLOW_INSECURE="${AUTH_SERVER_SMTP_ALLOW_INSECURE:-false}"
fi
file_env 'AUTH_SERVER_S3_ACCESS_KEY_ID'
file_env 'AUTH_SERVER_S3_SECRET_ACCESS_KEY'

# SNS/SQS emulator setup (floci — the compose stack's LocalStack replacement)
if [ -z "$AUTH_SERVER_SNS_TOPIC_ARN" ]; then
  export AUTH_SERVER_SNS_TOPIC_ARN="arn:aws:sns:us-east-1:000000000000:auth-local-topic"
fi
if [ -z "$AUTH_SERVER_NEXTCLOUD_BACKUP_SNS_TOPIC_ARN" ]; then
  export AUTH_SERVER_NEXTCLOUD_BACKUP_SNS_TOPIC_ARN="arn:aws:sns:us-east-1:000000000000:nextcloud-backup-local-topic"
fi
if [ -z "$AUTH_SERVER_SNS_ENDPOINT" ]; then
  export AUTH_SERVER_SNS_ENDPOINT="http://floci:4566"
fi
file_env 'AUTH_SERVER_SNS_SECRET_ACCESS_KEY'
if [ -z "$AUTH_SERVER_SNS_SECRET_ACCESS_KEY" ]; then
  export AUTH_SERVER_SNS_SECRET_ACCESS_KEY="x"
fi
file_env 'AUTH_SERVER_SNS_ACCESS_KEY_ID'
if [ -z "$AUTH_SERVER_SNS_ACCESS_KEY_ID" ]; then
  export AUTH_SERVER_SNS_ACCESS_KEY_ID="x"
fi
if [ -z "$AUTH_SERVER_SNS_AWS_REGION" ]; then
  export AUTH_SERVER_SNS_AWS_REGION="us-east-1"
fi
if [ -z "$AUTH_SERVER_SQS_QUEUE_URL" ]; then
  export AUTH_SERVER_SQS_QUEUE_URL="http://floci:4566/000000000000/auth-local-queue"
fi
if [ -z "$AUTH_SERVER_SQS_AWS_REGION" ]; then
  export AUTH_SERVER_SQS_AWS_REGION="us-east-1"
fi
file_env 'AUTH_SERVER_SQS_ACCESS_KEY_ID'
if [ -z "$AUTH_SERVER_SQS_ACCESS_KEY_ID" ]; then
  export AUTH_SERVER_SQS_ACCESS_KEY_ID="x"
fi
file_env 'AUTH_SERVER_SQS_SECRET_ACCESS_KEY'
if [ -z "$AUTH_SERVER_SQS_SECRET_ACCESS_KEY" ]; then
  export AUTH_SERVER_SQS_SECRET_ACCESS_KEY="x"
fi
if [ -z "$AUTH_SERVER_SQS_ENDPOINT" ]; then
  export AUTH_SERVER_SQS_ENDPOINT="http://floci:4566"
fi

# U2F Setup
if [ -z "$AUTH_SERVER_U2F_RELYING_PARTY_ID" ]; then
  export AUTH_SERVER_U2F_RELYING_PARTY_ID="localhost"
fi
if [ -z "$AUTH_SERVER_U2F_RELYING_PARTY_NAME" ]; then
  export AUTH_SERVER_U2F_RELYING_PARTY_NAME="Standard Red Notes"
fi
if [ -z "$AUTH_SERVER_U2F_EXPECTED_ORIGIN" ]; then
  # Self-hosted default: local origins only. Set AUTH_SERVER_U2F_EXPECTED_ORIGIN
  # (and AUTH_SERVER_U2F_RELYING_PARTY_ID) to your own domain in production — do
  # NOT trust security-key assertions for app.standardnotes.com.
  export AUTH_SERVER_U2F_EXPECTED_ORIGIN="http://localhost,http://localhost:3001"
fi
if [ -z "$AUTH_SERVER_U2F_REQUIRE_USER_VERIFICATION" ]; then
  export AUTH_SERVER_U2F_REQUIRE_USER_VERIFICATION=false
fi

# NO `AUTH_SERVER_WEB_SOCKET_CONNECTION_TOKEN_SECRET` PROJECTION, DELIBERATELY.
#
# Auth's gRPC `validateWebsocket` decodes connection tokens with
# `TokenDecoder(WEB_SOCKET_CONNECTION_TOKEN_SECRET)` (auth Container.ts), and the
# anchored projection below only writes `AUTH_SERVER_`-prefixed names, so
# `auth/.env` carries no such key -- which reads like the decoder gets
# `undefined`. It does not. `AbstractEnv.get` consults `process.env` BEFORE the
# dotenv map, docker-compose.yml passes the bare name into this container
# (`server-env` anchor), and every supervisord program inherits this shell's
# environment, so the auth process has the operator's value.
#
# Measured on this image, not inferred: a connection token signed with the real
# secret answers INVALID_ARGUMENT from CreateCrossServiceToken (i.e. it DECODED),
# while one signed with a different secret answers PERMISSION_DENIED "Invalid
# authorization token." The RPC is live and correctly keyed as shipped.
#
# Adding the projection would therefore buy nothing and would write a signing
# secret to a file on disk that currently exists only in process memory. Keep it
# out. (`validateWebsocket` does have no in-repo caller -- the AWS-era `$connect`
# callbacks were deleted, see api-gateway WebSocketsController -- so retiring the
# RPC is arguable, but that is a change to auth.proto and AuthServer, not here,
# and it is not forced by any missing variable.)

# Per-service .env: project every <PREFIX>_FOO into FOO for this service only.
#
# `sed -n 's/^PREFIX_//p'` both selects and strips, ANCHORED and once. The
# previous `grep PREFIX_ | sed 's/PREFIX_//g'` matched the prefix ANYWHERE on the
# line and stripped EVERY occurrence, so a sibling service's variable bled in
# under a name that collides with this service's own:
#   AUTH_SERVER_SYNCING_SERVER_URL=http://localhost:$SYNCING_SERVER_PORT
# matched `grep SYNCING_SERVER_` and became a SECOND `AUTH_SERVER_URL=` line in
# syncing-server/.env (pointing at the syncing port, not auth); dotenv keeps the
# LAST occurrence and printenv's order is not defined, so which value won was a
# coin flip. Likewise `PUBLIC_FILES_SERVER_URL` became `PUBLIC_URL` in
# files/.env. Both were observed on a live compose stack.
printenv | sed -n 's/^AUTH_SERVER_//p' > /opt/server/packages/auth/.env
chmod 600 /opt/server/packages/auth/.env
unset AUTH_SERVER_AUTHENTIK_SCIM_ENFORCE

##################
# SYNCING SERVER #
##################

if [ -z "$SYNCING_SERVER_LOG_LEVEL" ]; then
  export SYNCING_SERVER_LOG_LEVEL="${LOG_LEVEL:-info}"
fi
export SYNCING_SERVER_NODE_ENV=production
export SYNCING_SERVER_VERSION=local

if [ -z "$SYNCING_SERVER_SNS_TOPIC_ARN" ]; then
  export SYNCING_SERVER_SNS_TOPIC_ARN="arn:aws:sns:us-east-1:000000000000:syncing-server-local-topic"
fi
if [ -z "$SYNCING_SERVER_SNS_ENDPOINT" ]; then
  export SYNCING_SERVER_SNS_ENDPOINT="http://floci:4566"
fi
file_env 'SYNCING_SERVER_SNS_SECRET_ACCESS_KEY'
if [ -z "$SYNCING_SERVER_SNS_SECRET_ACCESS_KEY" ]; then
  export SYNCING_SERVER_SNS_SECRET_ACCESS_KEY="x"
fi
file_env 'SYNCING_SERVER_SNS_ACCESS_KEY_ID'
if [ -z "$SYNCING_SERVER_SNS_ACCESS_KEY_ID" ]; then
  export SYNCING_SERVER_SNS_ACCESS_KEY_ID="x"
fi
if [ -z "$SYNCING_SERVER_SNS_AWS_REGION" ]; then
  export SYNCING_SERVER_SNS_AWS_REGION="us-east-1"
fi
if [ -z "$SYNCING_SERVER_SQS_QUEUE_URL" ]; then
  export SYNCING_SERVER_SQS_QUEUE_URL="http://floci:4566/000000000000/syncing-server-local-queue"
fi
if [ -z "$SYNCING_SERVER_SQS_AWS_REGION" ]; then
  export SYNCING_SERVER_SQS_AWS_REGION="us-east-1"
fi
file_env 'SYNCING_SERVER_SQS_ACCESS_KEY_ID'
if [ -z "$SYNCING_SERVER_SQS_ACCESS_KEY_ID" ]; then
  export SYNCING_SERVER_SQS_ACCESS_KEY_ID="x"
fi
file_env 'SYNCING_SERVER_SQS_SECRET_ACCESS_KEY'
if [ -z "$SYNCING_SERVER_SQS_SECRET_ACCESS_KEY" ]; then
  export SYNCING_SERVER_SQS_SECRET_ACCESS_KEY="x"
fi
if [ -z "$SYNCING_SERVER_SQS_ENDPOINT" ]; then
  export SYNCING_SERVER_SQS_ENDPOINT="http://floci:4566"
fi

export SYNCING_SERVER_AUTH_SERVER_URL=http://localhost:$AUTH_SERVER_PORT

if [ -z "$SYNCING_SERVER_EMAIL_ATTACHMENT_MAX_BYTE_SIZE" ]; then
  export SYNCING_SERVER_EMAIL_ATTACHMENT_MAX_BYTE_SIZE=10485760
fi

if [ -z "$SYNCING_SERVER_REVISIONS_FREQUENCY" ]; then
  export SYNCING_SERVER_REVISIONS_FREQUENCY=300
fi

if [ -z "$SYNCING_SERVER_FILE_UPLOAD_PATH" ]; then
  export SYNCING_SERVER_FILE_UPLOAD_PATH="/opt/shared/uploads"
fi
file_env 'SYNCING_SERVER_S3_ACCESS_KEY_ID'
file_env 'SYNCING_SERVER_S3_SECRET_ACCESS_KEY'

# Anchored projection - see the AUTH_SERVER block above for why.
printenv | sed -n 's/^SYNCING_SERVER_//p' > /opt/server/packages/syncing-server/.env
chmod 600 /opt/server/packages/syncing-server/.env


################
# FILES SERVER #
################

if [ -z "$FILES_SERVER_LOG_LEVEL" ]; then
  export FILES_SERVER_LOG_LEVEL="${LOG_LEVEL:-info}"
fi
export FILES_SERVER_NODE_ENV="production"
export FILES_SERVER_VERSION="local"

# The TypeScript fallback resolves relative to dist/src/Bootstrap at runtime,
# which points inside the compiled tree rather than at the shared uploads
# volume. Keep the files service on the same durable, writable path used by
# auth and syncing, while preserving an operator-supplied override.
if [ -z "$FILES_SERVER_FILE_UPLOAD_PATH" ]; then
  export FILES_SERVER_FILE_UPLOAD_PATH="/opt/shared/uploads"
fi

if [ -z "$FILES_SERVER_MAX_CHUNK_BYTES" ]; then
  export FILES_SERVER_MAX_CHUNK_BYTES=100000000
fi

if [ -z "$FILES_SERVER_SNS_TOPIC_ARN" ]; then
  export FILES_SERVER_SNS_TOPIC_ARN="arn:aws:sns:us-east-1:000000000000:files-local-topic"
fi
if [ -z "$FILES_SERVER_SNS_ENDPOINT" ]; then
  export FILES_SERVER_SNS_ENDPOINT="http://floci:4566"
fi
file_env 'FILES_SERVER_SNS_SECRET_ACCESS_KEY'
if [ -z "$FILES_SERVER_SNS_SECRET_ACCESS_KEY" ]; then
  export FILES_SERVER_SNS_SECRET_ACCESS_KEY="x"
fi
file_env 'FILES_SERVER_SNS_ACCESS_KEY_ID'
if [ -z "$FILES_SERVER_SNS_ACCESS_KEY_ID" ]; then
  export FILES_SERVER_SNS_ACCESS_KEY_ID="x"
fi
if [ -z "$FILES_SERVER_SNS_AWS_REGION" ]; then
  export FILES_SERVER_SNS_AWS_REGION="us-east-1"
fi
if [ -z "$FILES_SERVER_SQS_QUEUE_URL" ]; then
  export FILES_SERVER_SQS_QUEUE_URL="http://floci:4566/000000000000/files-local-queue"
fi
if [ -z "$FILES_SERVER_SQS_AWS_REGION" ]; then
  export FILES_SERVER_SQS_AWS_REGION="us-east-1"
fi
file_env 'FILES_SERVER_SQS_ACCESS_KEY_ID'
if [ -z "$FILES_SERVER_SQS_ACCESS_KEY_ID" ]; then
  export FILES_SERVER_SQS_ACCESS_KEY_ID="x"
fi
file_env 'FILES_SERVER_SQS_SECRET_ACCESS_KEY'
if [ -z "$FILES_SERVER_SQS_SECRET_ACCESS_KEY" ]; then
  export FILES_SERVER_SQS_SECRET_ACCESS_KEY="x"
fi
if [ -z "$FILES_SERVER_SQS_ENDPOINT" ]; then
  export FILES_SERVER_SQS_ENDPOINT="http://floci:4566"
fi

# Anchored projection - see the AUTH_SERVER block above for why.
printenv | sed -n 's/^FILES_SERVER_//p' > /opt/server/packages/files/.env
chmod 600 /opt/server/packages/files/.env

#############
# REVISIONS #
#############

if [ -z "$REVISIONS_SERVER_LOG_LEVEL" ]; then
  export REVISIONS_SERVER_LOG_LEVEL="${LOG_LEVEL:-info}"
fi

export REVISIONS_SERVER_NODE_ENV="production"
export REVISIONS_SERVER_VERSION="local"

if [ -z "$REVISIONS_SERVER_SNS_TOPIC_ARN" ]; then
  export REVISIONS_SERVER_SNS_TOPIC_ARN="arn:aws:sns:us-east-1:000000000000:revisions-server-local-topic"
fi
if [ -z "$REVISIONS_SERVER_SNS_ENDPOINT" ]; then
  export REVISIONS_SERVER_SNS_ENDPOINT="http://floci:4566"
fi
file_env 'REVISIONS_SERVER_SNS_SECRET_ACCESS_KEY'
if [ -z "$REVISIONS_SERVER_SNS_SECRET_ACCESS_KEY" ]; then
  export REVISIONS_SERVER_SNS_SECRET_ACCESS_KEY="x"
fi
file_env 'REVISIONS_SERVER_SNS_ACCESS_KEY_ID'
if [ -z "$REVISIONS_SERVER_SNS_ACCESS_KEY_ID" ]; then
  export REVISIONS_SERVER_SNS_ACCESS_KEY_ID="x"
fi
if [ -z "$REVISIONS_SERVER_SNS_AWS_REGION" ]; then
  export REVISIONS_SERVER_SNS_AWS_REGION="us-east-1"
fi
if [ -z "$REVISIONS_SERVER_SQS_QUEUE_URL" ]; then
  export REVISIONS_SERVER_SQS_QUEUE_URL="http://floci:4566/000000000000/revisions-server-local-queue"
fi
if [ -z "$REVISIONS_SERVER_SQS_AWS_REGION" ]; then
  export REVISIONS_SERVER_SQS_AWS_REGION="us-east-1"
fi
file_env 'REVISIONS_SERVER_SQS_ACCESS_KEY_ID'
if [ -z "$REVISIONS_SERVER_SQS_ACCESS_KEY_ID" ]; then
  export REVISIONS_SERVER_SQS_ACCESS_KEY_ID="x"
fi
file_env 'REVISIONS_SERVER_SQS_SECRET_ACCESS_KEY'
if [ -z "$REVISIONS_SERVER_SQS_SECRET_ACCESS_KEY" ]; then
  export REVISIONS_SERVER_SQS_SECRET_ACCESS_KEY="x"
fi
if [ -z "$REVISIONS_SERVER_SQS_ENDPOINT" ]; then
  export REVISIONS_SERVER_SQS_ENDPOINT="http://floci:4566"
fi

# Anchored projection - see the AUTH_SERVER block above for why.
printenv | sed -n 's/^REVISIONS_SERVER_//p' > /opt/server/packages/revisions/.env
chmod 600 /opt/server/packages/revisions/.env

###############
# API GATEWAY #
###############

if [ -z "$API_GATEWAY_LOG_LEVEL" ]; then
  export API_GATEWAY_LOG_LEVEL="${LOG_LEVEL:-info}"
fi
export API_GATEWAY_NODE_ENV=production
export API_GATEWAY_VERSION=local
export API_GATEWAY_WEB_APP_INTERNAL_ORIGIN="${WEB_APP_INTERNAL_ORIGIN:-http://app:8080}"

# Optional public deployment identity. The sourced helper first removes direct
# API_GATEWAY_* injection, then validates the unprefixed Compose expectation.
# shellcheck disable=SC1091
. /usr/local/bin/deployment-identity-env.sh

export API_GATEWAY_SYNCING_SERVER_JS_URL=http://localhost:$SYNCING_SERVER_PORT
export API_GATEWAY_SYNCING_SERVER_GRPC_URL=0.0.0.0:$SYNCING_SERVER_GRPC_PORT
export API_GATEWAY_AUTH_SERVER_URL=http://localhost:$AUTH_SERVER_PORT
export API_GATEWAY_AUTH_SERVER_GRPC_URL=0.0.0.0:$AUTH_SERVER_GRPC_PORT
export API_GATEWAY_REVISIONS_SERVER_URL=http://localhost:$REVISIONS_SERVER_PORT
# Public files URL the gateway advertises to clients (meta.server.filesServerUrl).
# docker-compose.yml always sets this (default http://localhost:3001/files — the
# app front door's /files/ prefix-strip proxy; the files service publishes no
# host port there). The fallback below only applies when this image is run BARE
# (no compose / no app nginx), where publishing 3125:3104 yourself is the
# simplest way to reach the files service directly.
if [ -z "$PUBLIC_FILES_SERVER_URL" ]; then
  export PUBLIC_FILES_SERVER_URL=http://localhost:3125
fi
export API_GATEWAY_FILES_SERVER_URL=$PUBLIC_FILES_SERVER_URL
# Container-INTERNAL files service URL for the FILES_V1 socket transport. The
# gateway never advertises the lane without it (files then fall back to HTTP).
# docker-compose.yml sets it too; this fallback covers a bare image run.
if [ -z "${API_GATEWAY_WEBSOCKET_SYNC_FILES_URL:-}" ]; then
  export API_GATEWAY_WEBSOCKET_SYNC_FILES_URL=http://localhost:$FILES_SERVER_PORT
fi
# SERVICE_PROXY_TYPE is still not set here, but the reason has changed and it is
# no longer "empty means HTTP forever".
#
# It used to read "deliberately NOT defaulted; do not auto-enable gRPC from the
# secret", and the consequence was that the socket SYNC_ITEMS lane could only be
# switched on by hand-editing .env — which nothing told the operator to do.
#
# It is now defaulted, just not from here. This script runs BEFORE supervisord
# has started anything, and supervisord (nodaemon) never returns to it, so at
# this point in the boot no gRPC listener exists yet and none can be probed.
# That matters because GRPCServiceProxy has NO HTTP fallback: validateSession
# runs on every authenticated request and, over gRPC, retries three times on
# UNAVAILABLE and then throws, and items/sync rejects outright. A `grpc` setting
# aimed at a listener that is not answering is a dead API, not a slow one. So
# the decision belongs to the first moment it is knowable, which is the
# api-gateway's own launcher: see
# server/packages/api-gateway/supervisor/supervisor-server.sh, which calls
# srn_resolve_service_proxy_type from internal-grpc-lane-env.sh after the
# backends are up and exports SERVICE_PROXY_TYPE for the gateway process only
# (an inherited variable wins over the dotenv written below, so no file is
# rewritten and no other service is affected).
#
# API_GATEWAY_SERVICE_PROXY_TYPE therefore stays exactly as docker-compose.yml
# passed it through from the operator's .env — an explicit value always wins and
# is never overwritten here. validate-docker-hardening.mjs enforces that this
# script does not force it.

# The api-gateway SIGNS durable sync commands with this secret and the
# syncing-server VERIFIES them, so both halves need the same value. Only one
# half ever got it. The syncing-server's .env is written from
# `printenv | sed -n 's/^SYNCING_SERVER_//p'`, which matches the bare name compose
# passes; the api-gateway's is written from the `API_GATEWAY_` projection below,
# which
# matched nothing. So `InternalGrpcServiceAuth.ready()` (it wants >= 32 bytes)
# was permanently false in the gateway, `SyncWebSocketCommandAdapter.ready()`
# with it, and SYNC_ITEMS was never advertised on this topology no matter what
# SERVICE_PROXY_TYPE said: clients silently synced over HTTP, while
# single-container and LXC bind DirectCallSyncCommandPort unconditionally and
# served the lane. Measured before this line: AUTHENTICATED advertised
# [AUTHORIZE_COLLABORATION, API_RPC, STREAM_ASSISTANT, INVITE_EVENTS, FILES_V1]
# and e2e/sync-items-oversized.e2e.mjs exited 1 under REQUIRE_SYNC_ITEMS=1.
#
# PROJECT it, never invent it HERE. The rule that a value minted for a
# syncing-server in a DIFFERENT container would be a key the verifier does not
# share still holds; what changed is that the SOCKET SYNC_ITEMS LANE section
# above now resolves the source value once, and mints one only after proving
# from /etc/supervisord.conf that this image runs both halves itself. That
# section exports both names already, so this line is the unchanged projection
# it has always been: it re-states the contract that the gateway's name tracks
# the syncing-server's, and still leaves the gateway empty when no secret could
# be resolved at all.
export API_GATEWAY_SYNCING_SERVER_INTERNAL_GRPC_AUTH_SECRET="${SYNCING_SERVER_INTERNAL_GRPC_AUTH_SECRET:-}"

# Anchored projection - see the AUTH_SERVER block above for why.
printenv | sed -n 's/^API_GATEWAY_//p' > /opt/server/packages/api-gateway/.env
chmod 600 /opt/server/packages/api-gateway/.env

# Give only the gateway the confidential OIDC settings. Reject line breaks
# and quote delimiters rather than letting a value introduce dotenv keys.
for key in AUTHENTIK_MODE AUTHENTIK_ISSUER AUTHENTIK_CLIENT_ID AUTHENTIK_CLIENT_SECRET AUTHENTIK_REDIRECT_URI \
  AUTHENTIK_ALLOWED_GROUPS AUTHENTIK_ALLOWED_DOMAINS AUTHENTIK_DENIED_GROUPS \
  AUTHENTIK_REGISTRATION_GROUPS AUTHENTIK_RECOVERY_GROUPS AUTHENTIK_SCIM_TOKEN AUTHENTIK_SCIM_ENFORCE; do
  value="${!key:-}"
  if [[ "$value" == *[$'\r\n']* || "$value" == *"'"* ]]; then
    echo >&2 "Invalid character in $key."
    exit 1
  fi
  printf "%s='%s'\n" "$key" "$value" >> /opt/server/packages/api-gateway/.env || exit 1
  unset "$key"
done
unset key value

# Every supervisord program inherits THIS shell's environment, and dotenv never
# overrides a variable that is already set. A bare SQS_*/SNS_* left here would
# therefore win over every per-service .env written above: all four workers
# would poll the gateway's websocket queue instead of their own, swallowing
# most realtime pushes and starving their own event streams. Each service
# reads its queue from the <SERVICE>_SQS_* projection in its own .env (the
# api-gateway from API_GATEWAY_SQS_*), so nothing needs a bare value: drop
# every one of them before supervisord starts.
for realtime_queue_variable in $(printenv | grep -oE '^(SQS|SNS)_[A-Za-z0-9_]*' | sort -u); do
  unset "$realtime_queue_variable"
done

# Run supervisor

supervisord -c /etc/supervisord.conf

exec "$@"
