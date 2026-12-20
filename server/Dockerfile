# syntax=docker/dockerfile:1.25.0

ARG SRN_DEPLOY_REVISION=""
ARG SRN_DEPLOY_VERSION=""

FROM alpine:3.23 AS deployment-identity

ARG SRN_DEPLOY_REVISION
ARG SRN_DEPLOY_VERSION
# The public marker at /.well-known/srn-deployment.json exists to answer exactly
# one question during an incident: WHICH COMMIT IS LIVE? An empty string answers
# nothing and is indistinguishable from a serialization bug, so an unstamped
# build records the explicit `unstamped` sentinel instead of "". Same fail-closed
# contract as the CSP inline-script hash: the value is either real or
# unmistakably absent, and never silently blank.
#
# The build contexts deliberately exclude .git (see .dockerignore), so the
# revision CANNOT be derived here and MUST be passed in — scripts/setup.sh and
# CI do this, or pass `--build-arg SRN_DEPLOY_REVISION=$(git rev-parse HEAD)`.
# When a revision IS supplied but no version is, the version is derived from the
# revision, so the two images of one build always agree (mirrors setup.sh).
#
# Alpine's /bin/sh is busybox ash, whose default pipeline status is the LAST
# command's — so a failing `printf` feeding `cut` below would be swallowed and
# the marker would be stamped from truncated input. pipefail makes the whole
# pipeline fail-closed, matching the rest of this stage (hadolint DL4006).
SHELL ["/bin/ash", "-o", "pipefail", "-c"]
RUN set -eu; \
  revision="${SRN_DEPLOY_REVISION}"; \
  version="${SRN_DEPLOY_VERSION}"; \
  [ -n "${revision}" ] || revision='unstamped'; \
  if [ "${revision}" != 'unstamped' ]; then \
    [ "${#revision}" -eq 40 ] && case "${revision}" in *[!0-9a-f]*) false ;; *) true ;; esac \
      || { echo 'SRN_DEPLOY_REVISION must be unset or exactly 40 lowercase hexadecimal characters.' >&2; exit 64; }; \
  fi; \
  if [ -z "${version}" ]; then \
    if [ "${revision}" = 'unstamped' ]; then \
      version='unstamped'; \
    else \
      version="src-$(printf '%s' "${revision}" | cut -c1-12)"; \
    fi; \
  fi; \
  [ "${#version}" -le 128 ] && case "${version}" in [0-9A-Za-z]*) true ;; *) false ;; esac \
    && case "${version}" in *[!0-9A-Za-z._+-]*) false ;; *) true ;; esac \
    || { echo 'SRN_DEPLOY_VERSION must be unset or a 1-128 character safe ASCII version token.' >&2; exit 64; }; \
  install -d -m 0555 /srn-deployment; \
  printf '{"revision":"%s","version":"%s"}\n' "${revision}" "${version}" > /srn-deployment/deployment.json; \
  chmod 0444 /srn-deployment/deployment.json

# =============================================================================
# BUILD STAGE — carries the C/C++ toolchain (g++/make/python3) needed to compile
# native node addons during `yarn install` and to build the TS workspace. NONE
# of these compilers ship in the runtime image below, shrinking the attack
# surface of the network-facing container (no in-container compiler for an
# attacker to abuse).
# =============================================================================
FROM node:26.13.1-alpine AS build

ENV NODE_ENV=production

RUN apk add --update --no-cache \
  bash \
  g++ \
  make \
  py3-pip \
  python3

RUN npm install -g corepack@0.36.0 && corepack enable

WORKDIR /opt/server

# --- Dependency layer ---------------------------------------------------------
# Copy ONLY what Yarn (PnP) needs to resolve + install: the lockfile, Yarn config
# + releases/plugins, the PnP map, and EVERY package's manifest. Isolating this
# means a source-only change reuses the cached install layer.
COPY .yarnrc.yml yarn.lock .pnp.cjs .pnp.loader.mjs ./
COPY .yarn/ ./.yarn/
COPY package.json ./
COPY packages/analytics/package.json packages/analytics/
COPY packages/api-gateway/package.json packages/api-gateway/
COPY packages/auth/package.json packages/auth/
COPY packages/common/package.json packages/common/
COPY packages/domain-core/package.json packages/domain-core/
COPY packages/domain-events/package.json packages/domain-events/
COPY packages/domain-events-infra/package.json packages/domain-events-infra/
COPY packages/files/package.json packages/files/
COPY packages/grpc/package.json packages/grpc/
COPY packages/home-server/package.json packages/home-server/
COPY packages/inversify-express-utils/package.json packages/inversify-express-utils/
COPY packages/predicates/package.json packages/predicates/
COPY packages/revisions/package.json packages/revisions/
COPY packages/scheduler/package.json packages/scheduler/
COPY packages/security/package.json packages/security/
COPY packages/settings/package.json packages/settings/
COPY packages/sncrypto-node/package.json packages/sncrypto-node/
COPY packages/syncing-server/package.json packages/syncing-server/
COPY packages/time/package.json packages/time/
COPY packages/websocket-gateway/package.json packages/websocket-gateway/
COPY packages/websockets/package.json packages/websockets/

RUN yarn install --immutable

# --- Source + build -----------------------------------------------------------
COPY . .

RUN CI=true yarn build

# =============================================================================
# RUNTIME STAGE — no compiler toolchain. Carries node + supervisord (its python
# runtime) + the few CLI tools the entrypoint / healthcheck need, plus the fully
# built, PnP-installed workspace copied from the build stage. The native addons
# compiled in the build stage (under .yarn/unplugged) are ABI-compatible because
# both stages share the same node:26.13.1-alpine base. Runs as an unprivileged user.
# =============================================================================
FROM node:26.13.1-alpine AS runtime

ENV NODE_ENV=production

RUN apk add --update --no-cache \
  bash \
  curl \
  netcat-openbsd \
  openssl \
  py3-pip \
  python3 \
  && pip install --no-cache-dir --upgrade --break-system-packages supervisor==4.3.0

RUN npm install -g corepack@0.36.0 && corepack enable

WORKDIR /opt/server

# Create the runtime identity/directories in a stable layer. Assign workspace
# ownership while copying it, avoiding a recursive ownership rewrite of the
# entire source/dependency tree on every server source change.
RUN addgroup -g 10001 -S srn \
  && adduser -u 10001 -S srn -G srn \
  && mkdir -p /var/lib/server/logs /opt/shared/uploads \
  && chown -R srn:srn /var/lib/server/logs /opt/shared/uploads

# Supervisor config + entrypoint (rarely change).
COPY docker/supervisord.conf /etc/supervisord.conf
COPY docker/docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
COPY docker/deployment-identity-env.sh /usr/local/bin/deployment-identity-env.sh
# Sourced by BOTH the entrypoint (to resolve the durable sync command secret)
# and the api-gateway's supervisor wrapper (to resolve SERVICE_PROXY_TYPE once
# the gRPC listeners are up), hence the shared /usr/local/bin location.
COPY docker/internal-grpc-lane-env.sh /usr/local/bin/internal-grpc-lane-env.sh
COPY docker/srn-admin.sh /usr/local/bin/srn-admin

# The fully built workspace (sources, per-package dist, .yarn cache + unplugged
# native addons, the PnP map). PnP loads packages from .yarn at runtime, so the
# whole tree comes across from the build stage rather than re-installing.
COPY --from=build --chown=10001:10001 /opt/server /opt/server

# Normalize line endings (a CRLF checkout leaves `#!/bin/bash\r`), create the
# writable runtime dirs. The copied workspace already belongs to `srn`.
# All service ports are >1024 so no CAP_NET_BIND_SERVICE is needed.
RUN sed -i 's/\r$//' /usr/local/bin/docker-entrypoint.sh /usr/local/bin/deployment-identity-env.sh /usr/local/bin/internal-grpc-lane-env.sh /usr/local/bin/srn-admin /etc/supervisord.conf \
  && find /opt/server -path '*/supervisor/*.sh' -exec sed -i 's/\r$//' {} + \
  && find /opt/server/docker -name '*.sh' -exec sed -i 's/\r$//' {} + \
  && mkdir -p /var/lib/server/logs /opt/shared/uploads /opt/server/packages/api-gateway/data \
  && chmod +x /usr/local/bin/docker-entrypoint.sh /usr/local/bin/deployment-identity-env.sh /usr/local/bin/internal-grpc-lane-env.sh /usr/local/bin/srn-admin \
  && find /opt/server -path '*/supervisor/*.sh' -exec chmod +x {} + \
  && chown srn:srn /opt/server /opt/server/packages/api-gateway/data

USER srn:srn

# Identity changes independently of package installs and built workspace
# artifacts. Consume its arguments last so those expensive runtime layers are
# reusable when only the deployment revision/version changes.
ARG SRN_DEPLOY_REVISION
ARG SRN_DEPLOY_VERSION
COPY --from=deployment-identity --chown=0:0 --chmod=0555 /srn-deployment /usr/share/srn-deployment
COPY --from=deployment-identity --chown=0:0 --chmod=0444 /srn-deployment/deployment.json /usr/share/srn-deployment/deployment.json
LABEL org.opencontainers.image.revision="${SRN_DEPLOY_REVISION}"
LABEL org.opencontainers.image.version="${SRN_DEPLOY_VERSION}"
LABEL org.opencontainers.image.title="Standard Red Notes Server"
LABEL org.opencontainers.image.source="https://github.com/supermarsx/standard-red-notes"

EXPOSE 3000 3104

HEALTHCHECK --interval=30s --timeout=5s --start-period=90s --retries=10 \
  CMD curl -fsS http://localhost:3000/healthcheck/readiness >/dev/null || exit 1

ENTRYPOINT ["docker-entrypoint.sh"]
