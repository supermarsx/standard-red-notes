import http from 'k6/http'
import exec from 'k6/execution'
import { SharedArray } from 'k6/data'
import { Counter, Rate } from 'k6/metrics'
import { sha256 } from 'k6/crypto'

// Each iteration makes exactly one request. Run one profile against one instance.
const profile = __ENV.PROFILE || 'asset'
const origin = (__ENV.ORIGIN || 'http://127.0.0.1:3001').replace(/\/$/, '')
if (!/^https?:\/\/[\w.\-:[\]]+$/.test(origin)) throw Error('ORIGIN must be an HTTP(S) origin')
if (!['asset', 'sync'].includes(profile)) throw Error('PROFILE must be asset or sync')

function integer(name, fallback) {
  const value = Number(__ENV[name] || fallback)
  if (!Number.isSafeInteger(value) || value < 1) throw Error(name + ' must be a positive integer')
  return value
}

const rps = integer('RPS', 100)
const seconds = integer('SECONDS_AT_RATE', 60)
const vus = integer('VUS', Math.max(16, Math.ceil(rps / 4)))
const asset = __ENV.ASSET || ''
const digest = __ENV.ASSET_SHA256 || ''
if (profile === 'asset' && !/^\/[\w-]+\.[a-f0-9]{20}\.app\.js$/.test(asset)) {
  throw Error('ASSET must be a deployed content-hashed JavaScript chunk path')
}
if (profile === 'asset' && !/^[0-9a-f]{64}$/.test(digest)) throw Error('Supply ASSET_SHA256 from the built chunk')
const accounts = new SharedArray('sync fixtures', () => {
  if (profile !== 'sync') return []
  const fixture = JSON.parse(open(__ENV.SESSIONS_FILE))
  if (fixture.origin !== origin || !Array.isArray(fixture.accounts) || !fixture.accounts.length) {
    throw Error('Supply accounts for the exact test origin')
  }
  for (const account of fixture.accounts) {
    if (!account.uuid || !account.accessToken || !account.syncToken) throw Error('Incomplete sync fixture')
  }
  if (new Set(fixture.accounts.map((account) => account.uuid)).size !== fixture.accounts.length) {
    throw Error('Use a distinct account for each sync fixture')
  }
  return fixture.accounts
})

const successes = new Counter('valid_responses')
const invalid = new Rate('invalid_responses')
const throttled = new Counter('http_429')
const unavailable = new Counter('http_503')
export const options = {
  discardResponseBodies: profile === 'asset',
  maxRedirects: 0,
  scenarios: {
    capacity: {
      executor: 'constant-arrival-rate',
      rate: rps,
      duration: seconds + 's',
      timeUnit: '1s',
      preAllocatedVUs: vus,
      maxVUs: vus,
      gracefulStop: '6s',
    },
  },
  thresholds: {
    dropped_iterations: ['count==0'],
    valid_responses: ['count>=' + rps * seconds],
    invalid_responses: ['rate==0'],
    'http_req_duration{scenario:capacity}': ['p(99)<' + integer('P99_MS', 250)],
  },
  summaryTrendStats: ['avg', 'med', 'p(95)', 'p(99)', 'max'],
}

export function setup() {
  if (profile !== 'asset') return
  for (const encoding of ['identity', 'gzip']) {
    const res = http.get(origin + asset, {
      responseType: 'binary',
      timeout: '5s',
      headers: { 'Accept-Encoding': encoding },
    })
    if (res.status !== 200 || !res.body?.byteLength || sha256(res.body, 'hex') !== digest) {
      throw Error('The ' + encoding + ' representation does not match the build')
    }
  }
}

export default function () {
  let valid = false
  if (profile === 'asset') {
    const res = http.get(origin + asset, { timeout: '5s', headers: { 'Accept-Encoding': 'gzip' } })
    valid =
      res.status === 200 &&
      /javascript/i.test(res.headers['Content-Type']) &&
      /immutable/.test(res.headers['Cache-Control']) &&
      res.headers['Content-Encoding'] === 'gzip'
  } else {
    const account = accounts[exec.scenario.iterationInTest % accounts.length]
    const res = http.post(
      origin + '/v1/items',
      JSON.stringify({
        api: '20200115',
        items: [],
        sync_token: account.syncToken,
        limit: 100,
      }),
      {
        timeout: '5s',
        headers: {
          'Content-Type': 'application/json',
          'x-snjs-version': __ENV.SNJS_VERSION || '2.211.7',
          'x-application-version': __ENV.APP_VERSION || '3.201.28',
          Authorization: 'Bearer ' + account.accessToken,
          ...(account.cookie ? { Cookie: account.cookie } : {}),
        },
      },
    )
    throttled.add(res.status === 429 ? 1 : 0)
    unavailable.add(res.status === 503 ? 1 : 0)
    if (res.status === 200) {
      try {
        const body = res.json()
        valid =
          body.meta?.auth?.userUuid === account.uuid &&
          typeof body.data?.sync_token === 'string' &&
          body.data.sync_token.length > 0 &&
          !body.data.cursor_token &&
          [body.data.retrieved_items, body.data.saved_items, body.data.conflicts].every(
            (items) => Array.isArray(items) && items.length === 0,
          )
      } catch {
        // Count malformed successful HTTP responses against the capacity gate.
      }
    }
  }
  invalid.add(!valid)
  successes.add(valid ? 1 : 0)
}
