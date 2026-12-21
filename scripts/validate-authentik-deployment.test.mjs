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
};
const keys = Object.keys(settings);
const policyKeys = keys.filter((key) => key.endsWith('_GROUPS') || key.endsWith('_DOMAINS'));

for (const [file, backend] of [['docker-compose.yml', 'server'], ['docker-compose.single.yml', 'app']]) {
  test(file + ' forwards Authentik only to the backend at runtime', () => {
    const { services } = parse(read(file), { merge: true });
    for (const key of keys) {
      const expected = '${' + key + ':-' + (key === 'AUTHENTIK_MODE' ? 'off' : '') + '}';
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
        key + '=' + (key === 'AUTHENTIK_MODE' ? 'off' : ''),
      ], file);
    }
  }
});

const bash = process.platform === 'win32' ? 'C:/Program Files/Git/bin/bash.exe' : 'bash';
function run(script, env = settings) {
  const result = spawnSync(bash, ['-eu'], {
    input: script,
    encoding: 'utf8',
    env: { ...process.env, ...env },
  });
  if (result.error) throw result.error;
  assert.ok(!result.stderr.includes(settings.AUTHENTIK_CLIENT_SECRET));
  return result;
}

test('both entrypoints preserve literal values and drop the secret before supervisor starts', () => {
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
      '\ntest -z "${AUTHENTIK_CLIENT_SECRET+x}"\n' +
      keys.map((key) => 'grep -Fxq "' + key + '=\'' + settings[key].replaceAll('$', '\\$') + '\'" "$ENV_FILE"').join('\n');
    const result = run(script);
    assert.equal(result.status, 0);
    assert.equal(result.stdout, '');
    assert.notEqual(run(writeEnv, { ...settings, AUTHENTIK_CLIENT_SECRET: 'bad\nOTHER=1' }).status, 0);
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
    ${policyKeys.map((key) => 'test "$' + key + '" = "$EXPECTED_' + key + '"').join('\n')}
    test "$BACKEND_CACHE" = redis
    test "$REDIS_URL" = redis://cache
  `;
  const sample = Object.entries(settings).map(([key, value]) => key + '=' + value).join('\n') + '\nREDIS_URL=redis://cache';
  const check = (SAMPLE, expected = settings) => run(script, {
    SAMPLE, EXPECTED: settings.AUTHENTIK_CLIENT_SECRET, REDIS_URL: '',
    ...Object.fromEntries(policyKeys.map((key) => ['EXPECTED_' + key, expected[key] ?? ''])),
  });
  const result = check(sample);
  assert.equal(result.status, 0);
  assert.equal(result.stdout, '');
  const withoutPolicies = sample.split('\n').filter((line) => !policyKeys.includes(line.split('=')[0])).join('\n');
  assert.equal(check(withoutPolicies, {}).status, 0);
  for (const key of policyKeys) assert.notEqual(check(sample + '\n' + key + '=' + settings[key]).status, 0, key);
  assert.notEqual(check(sample + '\nAUTHENTIK_MODE=required').status, 0);
  assert.notEqual(check(sample + '\nUNRELATED=on').status, 0);
});
