# Standard Red Notes in an LXC system container

Run the whole app as native systemd services inside a Debian/Ubuntu **LXC system
container** (Proxmox or `lxd`/`incus`) — no Docker required. Uses the same
single-process backend as the all-in-one container image: the **home-server**
(auth + syncing + files + revisions + api-gateway in one Node process) with
**embedded sqlite + in-memory cache + in-process events**, fronted by **nginx**
serving the web app. The baseline needs no MySQL and no Redis, and the
realtime plane is part of that baseline: push, live collaboration, presence,
comments, realtime invites and push-approved multi-factor prompts all run on
in-process state, because one process holds every socket. Multi-replica realtime
and optional Authentik login require external Redis.

## Authentik web login

Follow the [provider and claim setup](../../docs/self-hosting.md#authentik-web-login).
Before installing or upgrading, create `/etc/standard-red-notes/private` as root
with mode `0700`. Use a private editor to create `authentik.env` there as root
with mode `0600`. Enter the Authentik settings and `REDIS_URL` using one
literal `KEY=value` per line, LF endings, no quotes or shell expansion.
The optional `AUTHENTIK_ALLOWED_GROUPS`, `AUTHENTIK_ALLOWED_DOMAINS`,
`AUTHENTIK_DENIED_GROUPS`, `AUTHENTIK_REGISTRATION_GROUPS` and
`AUTHENTIK_RECOVERY_GROUPS` settings take comma-separated values. Keep
`PUBLIC_URL` separate and pass it to the installer as described below.

To enable SCIM provisioning, add `AUTHENTIK_SCIM_TOKEN` to the same private
file. Use a separate bearer secret of at least 32 bytes. Provisioning can
run with `AUTHENTIK_SCIM_ENFORCE=false` (the default). Set it to `true`
only with `AUTHENTIK_MODE=required`. Back up the private directory file
`server-settings.json.authentik.json` alongside the server settings.

Run `install.sh` again to apply changes. The installer reads this file on
every upgrade. To disable login gating explicitly, set `AUTHENTIK_SCIM_ENFORCE=false` and `AUTHENTIK_MODE=off`
in the file and reinstall. Protect backups and previous releases containing
credentials. Check their login policy before rolling back.

## What the installer does

`install.sh` is idempotent (`set -euo pipefail`) and, run as root inside the
container:

1. Installs Node.js, Yarn (corepack), nginx, git, openssl, build tools.
2. Resolves an explicit Git ref to a full commit (or pins an existing checkout's
   current `HEAD`) and fails closed on fetch/ref errors.
3. Builds and boots the server plus web SPA in an isolated staging release.
4. Generates + persists per-instance secrets under the data dir.
5. Writes the home-server `.env` (sqlite + in-memory cache) and installs a
   **systemd** unit (`standard-red-notes.service`) that runs it.
6. Writes a root-owned/read-only deployment marker, requires staged readiness to
   report the exact revision and version, and switches one `current` symlink only after the
   check passes. nginx and systemd both use that link; `previous` is retained
   for an explicit rollback. Live activation also requires the public app marker
   and server readiness identity to match before the release is accepted.

The version comes from the selected commit's root `VERSION` file. An explicit
`SRN_DEPLOY_VERSION` overrides it. Releases predating that file use `src-`
followed by the first 12 commit characters. Rollback uses the saved release marker.

The home-server backend is pinned to `127.0.0.1:3000` in both the generated
environment and launcher. nginx is the only network-facing listener.

### Optional realtime (WebSocket) plane

WebSocket sync is default-on at the application level, but it deliberately
fails closed unless the HomeServer has a connection-token secret, the kill
switch is off, and shared Redis state is bound. The installer creates and
preserves the two WebSocket secrets automatically, so Redis is the one thing
you have to add. An admissible browser origin is checked per upgrade rather than
at negotiation: with `WEBSOCKET_SYNC_ALLOWED_ORIGINS` and `PUBLIC_URL` both
empty, the server falls back to accepting an origin equal to the request's own
`Host`. That fallback works over plain HTTP, but behind the LXC nginx the
forwarded scheme is `http`, so on an HTTPS site the browser's `https://` origin
will not match and `PUBLIC_URL` becomes mandatory. Provide Redis and the
canonical public URL when installing or upgrading:

```sh
PUBLIC_URL=https://notes.example.com \
REDIS_HOST=10.0.0.20 REDIS_PORT=6379 \
./install.sh
```

When `WEBSOCKET_SYNC_ALLOWED_ORIGINS` is empty, the server derives the one exact
HTTP(S) origin from `PUBLIC_URL`. Set a comma-separated list only when clients
really use multiple exact origins. Wildcards, `null`, `file:` URLs, URL paths,
credentials, queries, and fragments are rejected at startup. The only disable
value is exact `WEBSOCKET_SYNC_ENABLED=false`; misspellings also fail startup
instead of silently changing transport policy.

With `REDIS_HOST` unset the gateway attaches anyway and keeps its realtime
state in the service process: both socket lanes negotiate, and the boot line
`Realtime WebSocket gateway attached to the HomeServer HTTP server` reports
`pushBridge: in-process`. Two consequences of that plane: the realtime state is
lost on restart (clients re-discover their rooms and re-sync; nothing durable is
at stake, since every note has already been written through the normal sync
path), and the invite-event stream is memory-resident, so a client offline
across a restart catches up over HTTP rather than over the socket.

Set `REDIS_HOST` only to run more than one gateway replica against one database.
The installer does not install or expose Redis. This integration supports only a
host and port, without Redis authentication or TLS, so the Redis endpoint must
stay on the same private trusted network as the LXC. Do not publish it or route
it across a trust boundary.

File downloads have one request-wide 30-second deadline by default, covering
metadata lookup, stream acquisition, and the response body. Set a positive
whole-millisecond `FILE_DOWNLOAD_DEADLINE_MS` during install or upgrade to tune
it; the installer rejects zero, negative, fractional, or unsafe integer values.

LXC runs the syncing service in the same HomeServer process, so its durable
adapter calls the journal directly. It intentionally does not generate or use
the multi-process `SYNCING_SERVER_INTERNAL_GRPC_AUTH_SECRET`; no fake gRPC
credential crosses that in-process boundary.

The staged boot uses an isolated fresh SQLite database. It verifies startup and
schema creation without reading or changing the production database.

The NodeSource setup script is not piped into a shell. The installer downloads
the repository signing key, verifies its pinned fingerprint, and then lets APT
verify signed Node.js packages.

## Proxmox — create the container

On the Proxmox host (adjust storage/bridge/IDs):

```sh
# Download a template if you don't have one
pveam update && pveam available | grep debian-12
pveam download local debian-12-standard_12.7-1_amd64.tar.zst

# Create an unprivileged container (2 vCPU, 2 GiB RAM, 8 GiB disk)
pct create 200 local:vztmpl/debian-12-standard_12.7-1_amd64.tar.zst \
  --hostname notes --cores 2 --memory 2048 --swap 512 \
  --rootfs local-lvm:8 --net0 name=eth0,bridge=vmbr0,ip=dhcp \
  --features nesting=1 --unprivileged 1

pct start 200
pct enter 200
```

> `nesting=1` is recommended (lets systemd + user-namespaced services behave).
> A plain unprivileged container is fine — this stack needs no Docker-in-LXC.

## lxd / incus — create the container

```sh
incus launch images:debian/12 notes -c security.nesting=true
incus exec notes -- bash
```

## Install (inside the container)

```sh
apt-get update && apt-get install -y git
git clone https://github.com/<owner>/standard-red-notes.git /opt/standard-red-notes
cd /opt/standard-red-notes/deploy/lxc

# Build + install + start exactly the checked-out commit
REPO_REF="$(git rev-parse HEAD)" ./install.sh
```

If no checkout exists, set both `REPO_URL` and `REPO_REF`. A full 40-character
commit SHA is accepted directly. Every symbolic branch or tag also requires
`EXPECTED_COMMIT=<full-sha>`, and deployment stops if resolution differs.
Omitting `REPO_REF` is allowed only with an existing checkout and deploys its
already-concrete current `HEAD` without fetching.

Optional overrides, e.g. bind to port 8080 and a custom data dir:

```sh
HTTP_PORT=8080 DATA_DIR=/srv/notes-data ./install.sh
```

## Access

```sh
# From the host or another machine on the network:
curl -fsS http://<container-ip>/healthcheck/readiness # -> aggregate 200 only when ready
curl -fsS http://<container-ip>/.well-known/srn-deployment.json # -> active sealed release
curl -fsS http://<container-ip>/v1/sockets/sync/capabilities # -> enabled only with Redis + exact origin
# Browser:
http://<container-ip>/
```

Register a user in the web UI, then persist its administrator role locally:

```sh
srn-admin roles grant you@example.com ADMIN_USER
```

## Operate

```sh
systemctl status standard-red-notes
journalctl -u standard-red-notes -f      # backend logs
systemctl restart standard-red-notes
nginx -t && systemctl reload nginx
```

## Upgrade and rollback

Fetch deliberately, inspect the commit, then deploy that exact SHA. Fetch,
build, staging health, and the live health check are fail-closed. Secrets and
data under `DATA_DIR` are preserved:

```sh
cd /opt/standard-red-notes
git fetch --all --tags --prune
commit="$(git rev-parse origin/main^{commit})"
REPO_REF="$commit" EXPECTED_COMMIT="$commit" ./deploy/lxc/install.sh
```

The prior successful release remains at `previous`. Roll back with the copy of
the installer in the live release (custom `APP_DIR` values must be exported):

```sh
/opt/standard-red-notes/current/deploy/lxc/install.sh --rollback
```

Rollback switches `current`, updates `previous` with immediate link recovery on
partial failure, restarts both services, and switches back automatically if the
rollback target does not become healthy.

## Back up

Application state lives under `DATA_DIR` (default
`/var/lib/standard-red-notes`): `database/home_server.sqlite`, `uploads/`, and
the encrypted `assistant-subscription.json` pairing store. Root-only installation
secrets live separately at `/etc/standard-red-notes/private/secrets.env` so the
service account can never alter content a future root installer reads. Stop the
service and back up both locations:

```sh
systemctl stop standard-red-notes
tar czf notes-backup.tgz -C /var/lib standard-red-notes
install -m 600 /etc/standard-red-notes/private/secrets.env notes-secrets.env
systemctl start standard-red-notes
```

> Keep `secrets.env` with the backup — without the same secrets, existing
> sessions, encrypted MFA data, and assistant subscription pairings cannot be
> recovered.

The same root-only file also preserves the WebSocket connection-token and
internal gateway secrets. Upgrading an older five/six-key installation adds
those keys atomically without rotating any existing secret.

The installer creates the assistant pairing-encryption key internally on first
install and persists it in the root-only secrets file; administrators never need to invent or
paste one. Upgrades validate and reuse that exact key. An older keyless install
is migrated automatically only when the durable pairing store is empty, or when
the previous release still contains the matching key. If ciphertext exists but
the matching key cannot be recovered, installation stops with a restore
instruction instead of generating a replacement that would orphan the pairing.

## HTTPS

Terminate TLS at a reverse proxy in front (Caddy/nginx/Traefik on the host or
another container) pointing at `http://<container-ip>:<HTTP_PORT>`. The outer
proxy must redirect its public HTTP listener to HTTPS, overwrite forwarded
headers, and emit `Strict-Transport-Security: max-age=31536000` on HTTPS
responses. The LXC nginx deliberately does not trust client-supplied
`X-Forwarded-Proto` and always replaces `X-Forwarded-For` with its immediate
peer. This prevents spoofing in the default public-HTTP topology; behind an
outer proxy, gateway IP-based limits therefore see that proxy address. Restrict
the LXC HTTP port to the proxy with the host/LXC firewall.

Pass the canonical public origin on install and every intentional change:

```sh
PUBLIC_URL=https://notes.example.com ./install.sh
```

The installer validates it as one pathless HTTP(S) origin, persists it in the
root-only `/etc/standard-red-notes/public-url`, reloads it automatically on
upgrades, and writes it into the staged home-server `.env`. Also set
`COOKIE_SECURE=true`, `COOKIE_DOMAIN=notes.example.com`, and
`PUBLIC_FILES_SERVER_URL=https://notes.example.com/files` for the service.

## Verification

```sh
bash -n deploy/lxc/install.sh          # syntax check (run in this repo)
bash -n deploy/lxc/release.sh
shellcheck deploy/lxc/install.sh       # if shellcheck is installed
node --test scripts/validate-lxc-deploy.test.mjs # fail-closed mutation checks

# After install, inside the container:
systemctl is-active standard-red-notes # -> active
curl -fsS http://127.0.0.1/healthcheck/readiness # -> aggregate 200 only when ready
curl -fsSI http://127.0.0.1/ | grep -i content-security-policy   # served CSP
# Confirm the served CSP hash matches the served inline script (self-heal):
#   see docs/DEPLOYMENT.md "Verifying the CSP self-heal".
```
