#!/usr/bin/env bash
# Exercise the update hook and the actual in-container shell probe without Docker.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
fixture="$(mktemp -d)"
trap 'rm -rf -- "$fixture"' EXIT
mkdir "$fixture/scripts" "$fixture/current" "$fixture/target"
cp "$root/scripts/setup.sh" "$fixture/scripts/"
cd "$fixture"
unset ASSISTANT_SUBSCRIPTION_ENCRYPTION_KEY ASSISTANT_SUBSCRIPTION_TOKEN_PATH
export PATH="$fixture:$PATH"
cat >docker <<'DOUBLE'
#!/usr/bin/env bash
set -eu
case "$1 $2" in
  'compose version'|'compose config') exit 0 ;;
  'compose ps') echo gateway; exit 0 ;;
  'inspect --format')
    case "$3" in
      *State.Running*) echo "${RUNNING:-true}" ;;
      *Config.Env*) echo "${STOPPED_ENV:-}" ;;
      *Mounts*) echo /opt/server/packages/api-gateway/data ;;
      *) exit 99 ;;
    esac
    exit 0 ;;
  'exec gateway') dir=current ;;
  'compose run')
    dir=target
    if [ -f concurrent ]; then cp concurrent .env; fi ;;
  *) exit 99 ;;
esac
probe="${!#}"
sh -ec "${probe//\/opt\/server\/packages\/api-gateway\/data/$dir}"
DOUBLE
chmod +x docker
update() { bash scripts/setup.sh --ensure-pairing-key >log 2>&1; }
refuse() {
  cp .env before
  if update; then echo "Unexpected migration success" >&2; exit 1; fi
  cmp .env before
  test ! -e .env.pairing.lock
}
name=ASSISTANT_SUBSCRIPTION_ENCRYPTION_KEY
printf 'AUTH_SERVER_ENCRYPTION_SERVER_KEY=preserve\n%s=\n' "$name" >original
cp original .env
for dir in current target; do
  echo ciphertext >"$dir/assistant-subscription.json"
  refuse
  grep -q 'Restore its original' log
  grep -qx ciphertext "$dir/assistant-subscription.json"
  rm "$dir/assistant-subscription.json"
done
ASSISTANT_SUBSCRIPTION_TOKEN_PATH=/external/tokens refuse
ASSISTANT_SUBSCRIPTION_ENCRYPTION_KEY=override refuse
RUNNING=false STOPPED_ENV="$name=hidden" refuse
grep -q 'stopped gateway' log
if grep -q hidden log; then exit 1; fi
echo "$name=duplicate" >>.env
refuse
echo "$name=malformed" >.env
refuse
cp original .env
update
cmp original .env.bak.*
grep -qx 'AUTH_SERVER_ENCRYPTION_SERVER_KEY=preserve' .env
grep -Eq "^$name=[a-f0-9]{64}$" .env
test "$(wc -l <.env)" -eq 2
if grep -Fq "$(tail -1 .env | cut -d= -f2)" log; then exit 1; fi
cp .env persisted
echo ciphertext >target/assistant-subscription.json
update
cmp persisted .env
grep -qx ciphertext target/assistant-subscription.json
rm target/assistant-subscription.json
cp original .env
echo 'CONCURRENT_EDIT=preserve' >concurrent
if update; then exit 1; fi
cmp concurrent .env
grep -q 'changed during the pairing check' log
echo 'Pairing migration checks passed.'
