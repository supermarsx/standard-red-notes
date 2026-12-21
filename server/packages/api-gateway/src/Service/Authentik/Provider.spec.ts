import { generateKeyPairSync } from 'node:crypto'
import { sign } from 'jsonwebtoken'
import {
  endSessionUrl,
  verifyLogout,
  authorizationUrl,
  checkDiscovery,
  exchangeCode,
  type AuthentikConfig,
} from './Provider'

const config: AuthentikConfig = {
  issuer: 'https://id.example/application/o/notes/',
  clientId: 'notes',
  clientSecret: 'client:secret +',
  redirectUri: 'https://notes.example/auth/callback',
  allowedGroups: ['ops', 'Authors'],
}
const discoveryUrl = config.issuer + '.well-known/openid-configuration'
const metadata = {
  issuer: config.issuer,
  authorization_endpoint: 'https://id.example/application/o/authorize/',
  token_endpoint: 'https://id.example/application/o/token/',
  jwks_uri: config.issuer + 'jwks/',
  code_challenge_methods_supported: ['S256'],
  id_token_signing_alg_values_supported: ['RS256'],
}
const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk'
const nonce = 'session-nonce'
const code = 'private-code'
const pair = generateKeyPairSync('rsa', { modulusLength: 2048 })
const jwk = { ...pair.publicKey.export({ format: 'jwk' }), kid: 'primary', use: 'sig', alg: 'RS256' }
const claims = {
  iss: config.issuer,
  aud: config.clientId,
  sub: 'subject-1',
  nonce,
  email: 'Author@Example.org',
  email_verified: true,
  groups: ['Guests', 'Authors'],
  exp: Math.floor(Date.now() / 1000) + 3600,
}
const identity = { sub: claims.sub, email: 'author@example.org' }
const failure = 'Authentik OpenID Connect validation failed'
const exchange = (settings = config) => exchangeCode(settings, code, nonce, verifier)
function signed(overrides: Record<string, unknown> = {}) {
  return sign({ ...claims, ...overrides }, pair.privateKey, { algorithm: 'RS256', keyid: 'primary' })
}

function provider(token = signed(), keys: unknown[] = [jwk], discovery: unknown = metadata) {
  return jest.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
    switch (String(url)) {
      case discoveryUrl:
        return Response.json(discovery)
      case metadata.token_endpoint:
        return Response.json({ id_token: token, access_token: 'private-access' })
      case metadata.jwks_uri:
        return Response.json({ keys })
      default:
        throw new Error('Unexpected request')
    }
  })
}
afterEach(() => {
  jest.restoreAllMocks()
  jest.useRealTimers()
})

const logoutEvent = { 'http://schemas.openid.net/event/backchannel-logout': {} }
const logout = { nonce: undefined, jti: 'event-1', events: logoutEvent }
it('accepts a signed Authentik logout with no exp and uses the signed second as cutoff', async () => {
  const iat = Math.floor(Date.now() / 1000)
  provider()
  const { iss, aud, sub } = claims
  const token = sign({ ...logout, iat, iss, aud, sub }, pair.privateKey, { algorithm: 'RS256', keyid: 'primary' })
  await expect(verifyLogout(config, token)).resolves.toEqual({
    sub: claims.sub,
    issuedAtMs: iat * 1000 + 999,
  })
})
it.each([
  { nonce },
  { events: {} },
  { events: { 'http://schemas.openid.net/event/backchannel-logout': false } },
  { sub: undefined },
  { jti: undefined },
  { aud: 'other' },
  { iss: 'https://other.invalid' },
  { iat: 1 },
  { iat: Math.floor(Date.now() / 1000) + 3600 },
])('rejects invalid logout %j', async (change) => {
  provider()
  await expect(verifyLogout(config, signed({ ...logout, ...change }))).rejects.toThrow(failure)
})
it('uses only the discovered same-provider logout endpoint', async () => {
  provider(signed(), [jwk], { ...metadata, end_session_endpoint: config.issuer + 'end-session/' })
  await expect(endSessionUrl(config)).resolves.toBe(config.issuer + 'end-session/?client_id=notes')
})
it('refuses cross-origin logout routes', async () => {
  provider(signed(), [jwk], { ...metadata, end_session_endpoint: 'https://other.invalid/logout' })
  await expect(endSessionUrl(config)).rejects.toThrow(failure)
})

it('uses issuer-relative discovery and the RFC 7636 S256 example without disclosing credentials', async () => {
  const fetcher = provider()
  const url = new URL(await authorizationUrl(config, 'state+&', nonce, verifier))
  expect(url.origin + url.pathname).toBe(metadata.authorization_endpoint)
  expect(Object.fromEntries(url.searchParams)).toEqual({
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    state: 'state+&',
    nonce,
    code_challenge_method: 'S256',
    code_challenge: 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
  })
  expect(fetcher.mock.calls.map(([url]) => url)).toEqual([discoveryUrl])
})

it('applies exact domain and group rules without returning group names', async () => {
  provider()
  await expect(
    exchange({
      ...config,
      allowedDomains: ['example.org'],
      registrationGroups: ['Authors'],
      recoveryGroups: ['Managers'],
    }),
  ).resolves.toEqual({ ...identity, registration: true, recovery: false })
  await expect(exchange({ ...config, deniedGroups: ['Guests'] })).rejects.toThrow(failure)
  await expect(exchange({ ...config, allowedDomains: ['org'] })).rejects.toThrow(failure)
})

it('requires a valid groups claim even for a deny-only rule', async () => {
  provider(signed({ groups: undefined }))
  await expect(exchange({ ...config, allowedGroups: [], deniedGroups: ['Guests'] })).rejects.toThrow(failure)
})

it('verifies a signed ID token, returning only normalized email and subject', async () => {
  const fetcher = provider()
  await expect(exchange()).resolves.toEqual(identity)
  expect(fetcher.mock.calls.map(([url]) => url)).toEqual([discoveryUrl, metadata.token_endpoint, metadata.jwks_uri])
  for (const [, init] of fetcher.mock.calls) {
    expect(init).toMatchObject({ redirect: 'error', credentials: 'omit', cache: 'no-store', signal: expect.anything() })
    if (init?.method === 'GET') {
      expect(init.headers).toEqual({ Accept: 'application/json' })
      expect(init.body).toBeUndefined()
    }
  }
  const init = fetcher.mock.calls[1][1]!
  expect(init.method).toBe('POST')
  expect(new Headers(init.headers).get('authorization')).toBe(
    'Basic ' + Buffer.from('notes:client%3Asecret+%2B').toString('base64'),
  )
  expect(Object.fromEntries(init.body as URLSearchParams)).toEqual({
    code,
    code_verifier: verifier,
    redirect_uri: config.redirectUri,
    grant_type: 'authorization_code',
  })
})

it('supports advertised client_secret_post and a matching multi-audience authorized party', async () => {
  const fetcher = provider(signed({ aud: ['another', 'notes'], azp: 'notes' }), [jwk], {
    ...metadata,
    token_endpoint_auth_methods_supported: ['client_secret_post'],
  })
  await expect(exchange()).resolves.toEqual(identity)
  const init = fetcher.mock.calls[1][1]!
  expect(new Headers(init.headers).has('Authorization')).toBe(false)
  expect(Object.fromEntries(init.body as URLSearchParams)).toMatchObject({
    client_id: 'notes',
    client_secret: config.clientSecret,
  })
})

it('allows missing groups only without a configured group policy', async () => {
  provider(signed({ groups: undefined }))
  await expect(exchange({ ...config, allowedGroups: [] })).resolves.toEqual(identity)
  await expect(exchange()).rejects.toThrow(failure)
})

it.each([
  { issuer: config.issuer.slice(0, -1) },
  { authorization_endpoint: 'http://id.example/auth' },
  { authorization_endpoint: 'https://user@id.example/auth' },
  { token_endpoint: 'https://id.example.evil.org/token' },
  { token_endpoint: 'https://id.example:9443/token' },
  { jwks_uri: 'https://id.example/keys#fragment' },
  { jwks_uri: '/keys' },
  { token_endpoint_auth_methods_supported: ['none'] },
  { code_challenge_methods_supported: ['plain'] },
  { id_token_signing_alg_values_supported: ['HS256'] },
  { response_types_supported: ['token'] },
])('rejects unsafe or incompatible discovery %j before exchange', async (override) => {
  const fetcher = provider(signed(), [jwk], { ...metadata, ...override })
  await expect(exchange()).rejects.toThrow(failure)
  expect(fetcher).toHaveBeenCalledTimes(1)
})

it('checks discovery without credentials and rejects invalid flow inputs before networking', async () => {
  const fetcher = provider()
  await expect(checkDiscovery(config)).resolves.toBeUndefined()
  await expect(checkDiscovery({ ...config, issuer: 'http://id.example/' })).rejects.toThrow(failure)
  await expect(authorizationUrl(config, '', nonce, verifier)).rejects.toThrow(failure)
  await expect(exchangeCode(config, code, '', verifier)).rejects.toThrow(failure)
  await expect(exchangeCode(config, code, nonce, 'bad')).rejects.toThrow(failure)
  expect(fetcher).toHaveBeenCalledTimes(1)
})

it.each([
  { iss: 'https://id.example/' },
  { aud: 'another' },
  { aud: ['notes', 'more'] },
  { azp: 'another' },
  { aud: ['notes', 3], azp: 'notes' },
  { nonce: 'other' },
  { nonce: undefined },
  { sub: '' },
  { sub: ' ' },
  { sub: 12 },
  { sub: 'x'.repeat(256) },
  { exp: 1 },
  { iat: Math.floor(Date.now() / 1000) + 300 },
  { nbf: Math.floor(Date.now() / 1000) + 300 },
  { email_verified: 'true' },
  { email_verified: false },
  { email_verified: undefined },
  { email: 'invalid' },
  { email: 'name@-invalid.example' },
  { email: 'a..b@example.org' },
  { email: 'a@b.org\n' },
  { groups: 'Authors' },
  { groups: ['authors'] },
  { groups: ['Authors-Other'] },
  { groups: [1, 'Authors'] },
])('rejects invalid signed claims %j', async (override) => {
  provider(signed(override))
  await expect(exchange()).rejects.toThrow(failure)
})

it('requires an explicit expiry', async () => {
  const { exp, ...withoutExpiry } = claims
  expect(exp).toBeGreaterThan(0)
  provider(sign(withoutExpiry, pair.privateKey, { algorithm: 'RS256', keyid: 'primary' }))
  await expect(exchange()).rejects.toThrow(failure)
})

it.each(
  [
    [],
    [jwk, jwk],
    [{ ...jwk, kid: 'unknown' }],
    [{ ...jwk, use: 'enc' }],
    [{ ...jwk, alg: 'RS512' }],
    [{ ...jwk, key_ops: ['encrypt'] }],
    [{ ...jwk, kty: 'EC' }],
    [{ ...jwk, n: 'invalid!' }],
    [{ ...jwk, e: 'bad!' }],
    [{ ...jwk, n: 'AQAB' }],
  ].map((keys) => ({ keys })),
)('rejects missing, ambiguous or inappropriate signing keys %#', async ({ keys }) => {
  provider(signed(), keys)
  await expect(exchange()).rejects.toThrow(failure)
})

it('rejects missing or malformed ID tokens, provider errors, and oversized token responses', async () => {
  const fetcher = provider()
  for (const result of [
    {},
    { id_token: 'invalid' },
    { error: code, id_token: signed() },
    { id_token: 'x'.repeat(140000) },
  ]) {
    fetcher.mockResolvedValueOnce(Response.json(metadata)).mockResolvedValueOnce(Response.json(result))
    await expect(exchange()).rejects.toEqual(new Error(failure))
  }
  expect(fetcher).toHaveBeenCalledTimes(8)
})

it('rejects a signature from a different key', async () => {
  const other = generateKeyPairSync('rsa', { modulusLength: 2048 })
  provider(sign(claims, other.privateKey, { algorithm: 'RS256', keyid: 'primary' }))
  await expect(exchange()).rejects.toThrow(failure)
})

it('rejects symmetric signatures before requesting keys', async () => {
  const fetcher = provider(sign(claims, config.clientSecret, { algorithm: 'HS256', keyid: 'primary' }))
  await expect(exchange()).rejects.toThrow(failure)
  expect(fetcher).toHaveBeenCalledTimes(2)
})

it('does not expose provider errors or follow redirects', async () => {
  const fetcher = provider()
  fetcher.mockResolvedValueOnce(Response.json(metadata)).mockRejectedValueOnce(new Error(config.clientSecret + code))
  await expect(exchange()).rejects.toEqual(new Error(failure))
  fetcher.mockResolvedValueOnce(
    new Response(code, { status: 302, headers: { Location: 'https://untrusted.example/' } }),
  )
  await expect(checkDiscovery(config)).rejects.toEqual(new Error(failure))
  expect(fetcher).toHaveBeenCalledTimes(3)
})

it('limits declared and streamed response sizes and rejects invalid JSON', async () => {
  const fetcher = provider()
  for (const body of [
    Response.json(metadata, { headers: { 'content-length': '9999999' } }),
    Response.json({ ...metadata, padding: 'x'.repeat(140000) }),
    new Response('{'),
  ]) {
    fetcher.mockResolvedValueOnce(body)
    await expect(checkDiscovery(config)).rejects.toThrow(failure)
  }
})

it('aborts stalled provider requests', async () => {
  jest.useFakeTimers()
  jest.spyOn(globalThis, 'fetch').mockImplementation(
    (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new Error('timeout')))
      }),
  )
  const result = expect(checkDiscovery(config)).rejects.toThrow(failure)
  await jest.advanceTimersByTimeAsync(10000)
  await result
})
