import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';

const { parse } = createRequire(new URL('../app/package.json', import.meta.url))('yaml');
const read = (file) => readFileSync(new URL('../' + file, import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const settings = {
  AUTHENTIK_MODE: 'required',
  AUTHENTIK_ISSUER: 'https://auth.example/application/o/red-notes/',
  AUTHENTIK_CLIENT_ID: 'test-client',
  AUTHENTIK_CLIENT_SECRET: 'test-only#literal$marker',
  AUTHENTIK_REDIRECT_URI: 'https://notes.example/v1/authentik/callback',
  AUTHENTIK_ALLOWED_GROUPS: 'Notes Users,Editors',
  AUTHENTIK_ALLOWED_DOMAINS: 'example.com,notes.example.org',
  AUTHENTIK_DENIED_GROUPS: 'Former Users,Blocked',
  AUTHENTIK_REGISTRATION_GROUPS: 'New Users,Staff',
  AUTHENTIK_RECOVERY_GROUPS: 'Help Desk,Recovery Team',
  AUTHENTIK_SCIM_TOKEN: 'test-only#scim$marker-0123456789abcdef',
  AUTHENTIK_SCIM_ENFORCE: 'true',
};
const keys = Object.keys(settings);
const defaults = { AUTHENTIK_MODE: 'off', AUTHENTIK_SCIM_ENFORCE: 'false' };
const policyKeys = keys.filter((key) => key.endsWith('_GROUPS') || key.endsWith('_DOMAINS'));

for (const [file, backend] of [['docker-compose.yml', 'server'], ['docker-compose.single.yml', 'app']]) {
  test(file + ' forwards Authentik only to the backend at runtime', () => {
    const { services } = parse(read(file), { merge: true });
    for (const key of keys) {
      const expected = '${' + key + (key === 'AUTHENTIK_SCIM_ENFORCE' ? '-' : ':-') + (defaults[key] ?? '') + '}';
      assert.equal(services[backend].environment[key], expected);
      for (const [name, service] of Object.entries(services)) {
        assert.ok(!JSON.stringify(name === backend ? service.build ?? {} : service).includes(key));
      }
    }
    if (backend === 'app') assert.equal(services.app.environment.REDIS_URL, '${REDIS_URL:-}');
  });
}

test('fresh installer templates and backend samples ship disabled with empty credentials', () => {
  for (const file of [
    '.env.example', '.env.single.example', 'scripts/setup.sh', 'scripts/setup.ps1',
    'server/.env.sample', 'server/packages/api-gateway/.env.sample', 'server/packages/home-server/.env.sample',
  ]) {
    const lines = read(file).split('\n');
    for (const key of keys) {
      assert.deepEqual(lines.filter((line) => line.startsWith(key + '=')), [
        key + '=' + (defaults[key] ?? ''),
      ], file);
    }
  }
});

const bash = process.platform === 'win32' ? 'C:/Program Files/Git/bin/bash.exe' : 'bash';
function run(script, env = settings) {
  const result = spawnSync(bash, ['-eu'], {
    input: script,
    encoding: 'utf8',
    env: { ...process.env, ...Object.fromEntries(keys.map((key) => [key, undefined])), ...env },
  });
  if (result.error) throw result.error;
  assert.ok(!result.stderr.includes(settings.AUTHENTIK_CLIENT_SECRET));
  assert.ok(!result.stderr.includes(settings.AUTHENTIK_SCIM_TOKEN));
  return result;
}

test('distributed services share the directory and enforcement flag but only the gateway receives the bearer', () => {
  const multi = read('server/docker/docker-entrypoint.sh');
  const auth = read('server/packages/auth/.env.sample');
  assert.match(auth, /^AUTHENTIK_SCIM_ENFORCE=false$/m);
  assert.ok(!auth.includes('AUTHENTIK_SCIM_TOKEN'));
  const example = parse(read('server/docker-compose.example.yml'));
  assert.equal(example.services.server.env_file, '.env');
  assert.ok(example.services.server.volumes.includes('server-data:/opt/server/packages/api-gateway/data'));
  const projection = [
    multi.slice(multi.indexOf('export -n AUTHENTIK_SCIM_TOKEN'), multi.indexOf('# usage: file_env')),
    multi.slice(multi.indexOf('if [ -z "$SERVER_SETTINGS_PATH"'), multi.indexOf('export SYNCING_SERVER_SERVER_SETTINGS_PATH')),
    multi.slice(multi.indexOf("printenv | sed -n 's/^AUTH_SERVER_"), multi.indexOf('unset AUTH_SERVER_AUTHENTIK_SCIM_ENFORCE'))
      .replaceAll('/opt/server/packages/auth/.env', '"$AUTH_FILE"'),
    multi.slice(multi.indexOf("printenv | sed -n 's/^API_GATEWAY_"), multi.indexOf('unset key value'))
      .replaceAll('/opt/server/packages/api-gateway/.env', '"$GATEWAY_FILE"'),
  ].join('\n');
  const script = `
    AUTH_FILE=$(mktemp)
    GATEWAY_FILE=$(mktemp)
    trap 'rm -f "$AUTH_FILE" "$GATEWAY_FILE"' EXIT
    ${projection}
    grep -Fxq "SERVER_SETTINGS_PATH=$EXPECTED_PATH" "$AUTH_FILE"
    grep -Fxq "SERVER_SETTINGS_PATH=$EXPECTED_PATH" "$GATEWAY_FILE"
    grep -Fxq "AUTHENTIK_SCIM_ENFORCE=$EXPECTED_FLAG" "$AUTH_FILE"
    grep -Fxq "AUTHENTIK_SCIM_ENFORCE='$EXPECTED_FLAG'" "$GATEWAY_FILE"
    grep -Fxq "AUTHENTIK_SCIM_TOKEN='$EXPECTED_TOKEN'" "$GATEWAY_FILE"
    if grep -q '^AUTHENTIK_SCIM_TOKEN=' "$AUTH_FILE"; then exit 1; fi
    test -z "\${AUTHENTIK_SCIM_TOKEN+x}"
  `;
  for (const env of [settings, {}]) {
    const result = run(script, {
      ...env,
      AUTH_SERVER_AUTHENTIK_SCIM_TOKEN: 'must-not-pass',
      AUTH_SERVER_AUTHENTIK_SCIM_ENFORCE: 'invalid',
      SERVER_SETTINGS_PATH: env.AUTHENTIK_MODE ? '/data/custom.json' : '',
      EXPECTED_PATH: env.AUTHENTIK_MODE ? '/data/custom.json' : '/opt/server/packages/api-gateway/data/server-settings.json',
      EXPECTED_FLAG: env.AUTHENTIK_SCIM_ENFORCE ?? 'false',
      EXPECTED_TOKEN: env.AUTHENTIK_SCIM_TOKEN ?? '',
    });
    assert.equal(result.status, 0);
    assert.equal(result.stdout, '');
  }
});

test('SCIM provisioning is independent of enforcement and invalid settings fail closed', () => {
  for (const file of ['server/docker/docker-entrypoint.sh', 'server/docker/single/entrypoint.sh', 'deploy/lxc/install.sh']) {
    const source = read(file);
    const start = source.indexOf('AUTHENTIK_SCIM_ENFORCE=${AUTHENTIK_SCIM_ENFORCE-false}');
    assert.ok(start >= 0, file);
    const validation = source.slice(start, source.indexOf('\nfi\n', start) + 4);
    for (const env of [
      {},
      { AUTHENTIK_SCIM_TOKEN: 'x'.repeat(32), AUTHENTIK_SCIM_ENFORCE: 'false' },
      { AUTHENTIK_SCIM_TOKEN: 'é'.repeat(16) },
      { AUTHENTIK_MODE: 'required', AUTHENTIK_SCIM_ENFORCE: 'true' },
    ]) assert.equal(run(validation, env).status, 0, file);
    for (const env of [
      ...['', '1', 'TRUE', 'yes', 'true'].map((AUTHENTIK_SCIM_ENFORCE) => ({ AUTHENTIK_SCIM_ENFORCE })),
      { AUTHENTIK_MODE: 'optional', AUTHENTIK_SCIM_ENFORCE: 'true' },
      { AUTHENTIK_SCIM_TOKEN: 'x'.repeat(31) },
      { AUTHENTIK_SCIM_TOKEN: settings.AUTHENTIK_SCIM_TOKEN, AUTHENTIK_CLIENT_SECRET: settings.AUTHENTIK_SCIM_TOKEN },
    ]) assert.notEqual(run(validation, env).status, 0, file);
  }
});

test('both entrypoints preserve literal values and drop the secrets before supervisor starts', () => {
  const multi = read('server/docker/docker-entrypoint.sh');
  const single = read('server/docker/single/entrypoint.sh');
  const scripts = [
    multi.slice(multi.indexOf('for key in AUTHENTIK_MODE'), multi.indexOf('unset key value'))
      .replaceAll('/opt/server/packages/api-gateway/.env', '"$ENV_FILE"'),
    single.slice(single.indexOf('put() {'), single.indexOf('put_opt() {')) +
      single.slice(single.indexOf('put_authentik() {'), single.indexOf('put WEB_APP_INTERNAL_ORIGIN')),
  ];
  for (const projection of scripts) {
    const writeEnv = 'ENV_FILE=$(mktemp)\ntrap \'rm -f "$ENV_FILE"\' EXIT\n' + projection;
    const script = writeEnv +
      '\ntest -z "${AUTHENTIK_CLIENT_SECRET+x}"\ntest -z "${AUTHENTIK_SCIM_TOKEN+x}"\n' +
      keys.map((key) => 'grep -Fxq "' + key + '=\'' + settings[key].replaceAll('$', '\\$') + '\'" "$ENV_FILE"').join('\n');
    const result = run(script);
    assert.equal(result.status, 0);
    assert.equal(result.stdout, '');
    assert.notEqual(run(writeEnv, { ...settings, AUTHENTIK_CLIENT_SECRET: 'bad\nOTHER=1' }).status, 0);
    assert.notEqual(run(writeEnv, { ...settings, AUTHENTIK_SCIM_TOKEN: settings.AUTHENTIK_SCIM_TOKEN + '\nOTHER=1' }).status, 0);
    for (const key of policyKeys) {
      assert.notEqual(run(writeEnv, { ...settings, [key]: "unsafe'group" }).status, 0, key);
    }
  }
});

test('single container keeps memory by default and requires an explicit Redis URL when enabled', () => {
  const source = read('server/docker/single/entrypoint.sh');
  const script = 'put() { echo "$2"; }\n' +
    source.slice(source.indexOf('case "${AUTHENTIK_MODE'), source.indexOf('put DB_SQLITE_DATABASE_PATH'));
  assert.equal(run(script, { AUTHENTIK_MODE: 'off', REDIS_URL: '' }).stdout.trim(), 'memory');
  for (const mode of ['optional', 'required']) {
    assert.notEqual(run(script, { AUTHENTIK_MODE: mode, REDIS_URL: '' }).status, 0);
    assert.equal(run(script, { AUTHENTIK_MODE: mode, REDIS_URL: 'redis://cache' }).stdout.trim(), 'redis');
  }
});

test('LXC reads only private data, persists the policy and refuses silent downgrade', () => {
  const source = read('deploy/lxc/install.sh');
  assert.ok(source.includes('AUTHENTIK_FILE="${SECRETS_DIR}/authentik.env"'));
  assert.ok(source.includes('authentik.env must be root-owned mode 600'));
  assert.ok(source.includes('Restore authentik.env'));
  assert.ok(source.includes('CACHE_TYPE=${BACKEND_CACHE}'));
  assert.ok(source.includes('SERVER_SETTINGS_PATH=${DATA_DIR}/server-settings.json'));
  assert.ok(source.includes("AUTHENTIK_SCIM_TOKEN='${AUTHENTIK_SCIM_TOKEN}'"));
  assert.ok(source.includes('AUTHENTIK_SCIM_ENFORCE=${AUTHENTIK_SCIM_ENFORCE}'));
  const env = source.slice(source.indexOf('cat > "${HS_DIR}/.env"'));
  for (const key of keys) assert.ok(env.includes('${' + key + '}'));
  for (const key of policyKeys) {
    assert.deepEqual(env.split('\n').filter((line) => line.startsWith(key + '=')), [
      key + "='${" + key + "}'",
    ]);
  }
});

test('LXC parses literal private values without running shell expansions or accepting arbitrary keys', () => {
  const source = read('deploy/lxc/install.sh');
  const parser = source.slice(source.indexOf('AUTHENTIK_FILE='), source.indexOf('install -m 0600 /dev/null "${HS_DIR}/.env"'));
  const script = `
    SECRETS_DIR=$(mktemp -d)
    trap 'rm -f "$SECRETS_DIR/authentik.env"; rmdir "$SECRETS_DIR"' EXIT
    die() { exit 1; }
    stat() { echo 0:600; }
    printf '%s' "$SAMPLE" > "$SECRETS_DIR/authentik.env"
    ${parser}
    test "$AUTHENTIK_CLIENT_SECRET" = "$EXPECTED"
    test "$AUTHENTIK_SCIM_TOKEN" = "$EXPECTED_TOKEN"
    test "$AUTHENTIK_SCIM_ENFORCE" = "$EXPECTED_ENFORCE"
    ${policyKeys.map((key) => 'test "$' + key + '" = "$EXPECTED_' + key + '"').join('\n')}
    test "$BACKEND_CACHE" = redis
    test "$REDIS_URL" = redis://cache
  `;
  const sample = Object.entries(settings).map(([key, value]) => key + '=' + value).join('\n') + '\nREDIS_URL=redis://cache';
  const check = (SAMPLE, expected = settings) => run(script, {
    SAMPLE, EXPECTED: settings.AUTHENTIK_CLIENT_SECRET, REDIS_URL: '',
    EXPECTED_TOKEN: expected.AUTHENTIK_SCIM_TOKEN ?? '', EXPECTED_ENFORCE: expected.AUTHENTIK_SCIM_ENFORCE ?? 'false',
    ...Object.fromEntries(policyKeys.map((key) => ['EXPECTED_' + key, expected[key] ?? ''])),
  });
  const result = check(sample);
  assert.equal(result.status, 0);
  assert.equal(result.stdout, '');
  const withoutPolicies = sample.split('\n').filter((line) =>
    !policyKeys.includes(line.split('=')[0]) && !line.startsWith('AUTHENTIK_SCIM_')).join('\n');
  assert.equal(check(withoutPolicies, {}).status, 0);
  for (const key of policyKeys) assert.notEqual(check(sample + '\n' + key + '=' + settings[key]).status, 0, key);
  assert.notEqual(check(sample + '\nAUTHENTIK_MODE=required').status, 0);
  assert.notEqual(check(sample + '\nUNRELATED=on').status, 0);
});
