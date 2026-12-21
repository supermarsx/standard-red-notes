import { createHash, createPublicKey } from 'node:crypto'
import { Email } from '@standardrednotes/domain-core'
import { decode, verify } from 'jsonwebtoken'

export type AuthentikConfig = {
  issuer: string
  clientId: string
  clientSecret: string
  redirectUri: string
  scimEnforced?: boolean
  allowedGroups: string[]
  allowedDomains?: string[]
  deniedGroups?: string[]
  registrationGroups?: string[]
  recoveryGroups?: string[]
}

type Json = Record<string, unknown>

function requireValid(condition: unknown): asserts condition {
  if (!condition) {
    throw new Error('Invalid Authentik response')
  }
}

function isObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function nonempty(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

// One deadline covers discovery, exchange, key lookup and reading every body.
// Do not propagate fetch/JWT errors, response text or request URLs to callers.
async function guarded<T>(operation: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 10000)
  try {
    return await operation(controller.signal)
  } catch {
    throw new Error('Authentik OpenID Connect validation failed')
  } finally {
    clearTimeout(timer)
    controller.abort()
  }
}

async function requestJson(url: URL, signal: AbortSignal, limit: number, form?: URLSearchParams, basic?: string) {
  const response = await fetch(url.href, {
    method: form ? 'POST' : 'GET',
    headers: { Accept: 'application/json', ...(basic ? { Authorization: basic } : {}) },
    body: form,
    redirect: 'error',
    credentials: 'omit',
    cache: 'no-store',
    signal,
  })
  requireValid(response.status === 200 && !response.redirected && response.body)
  requireValid(Number(response.headers.get('content-length')) <= limit)
  const reader = response.body.getReader()
  const body = Buffer.alloc(limit)
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) {
      break
    }
    requireValid(size + value.byteLength <= limit)
    body.set(value, size)
    size += value.byteLength
  }
  const result: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(body.subarray(0, size)))
  requireValid(isObject(result))
  return result
}

function endpoint(raw: unknown, origin?: string): URL {
  requireValid(nonempty(raw) && /^https:\/\//i.test(raw) && !/[\s\\#]/.test(raw))
  const url = new URL(raw)
  requireValid(!url.username && !url.password && (!origin || url.origin === origin))
  return url
}

function supports(values: unknown, value: string): boolean {
  return values === undefined || (Array.isArray(values) && values.includes(value))
}

async function discover(config: AuthentikConfig, signal: AbortSignal) {
  const issuer = endpoint(config.issuer)
  requireValid(!config.issuer.includes('?'))
  issuer.pathname = issuer.pathname.replace(/\/?$/, '/.well-known/openid-configuration')
  const metadata = await requestJson(issuer, signal, 128 * 1024)
  requireValid(metadata.issuer === config.issuer)
  requireValid(supports(metadata.response_types_supported, 'code'))
  requireValid(supports(metadata.code_challenge_methods_supported, 'S256'))
  requireValid(supports(metadata.id_token_signing_alg_values_supported, 'RS256'))
  const methods = metadata.token_endpoint_auth_methods_supported
  const basic = supports(methods, 'client_secret_basic')
  requireValid(basic || supports(methods, 'client_secret_post'))
  return {
    endSession: metadata.end_session_endpoint,
    authorization: endpoint(metadata.authorization_endpoint, issuer.origin),
    token: endpoint(metadata.token_endpoint, issuer.origin),
    jwks: endpoint(metadata.jwks_uri, issuer.origin),
    basic,
  }
}

export async function checkDiscovery(config: AuthentikConfig): Promise<void> {
  await guarded((signal) => discover(config, signal))
}

function validateFlow(config: AuthentikConfig, nonce: string, verifier: string) {
  requireValid(nonempty(config.clientId) && nonempty(config.clientSecret) && nonempty(nonce))
  requireValid(typeof verifier === 'string' && /^[A-Za-z0-9._~-]{43,128}$/.test(verifier))
}

export async function authorizationUrl(
  config: AuthentikConfig,
  state: string,
  nonce: string,
  verifier: string,
): Promise<string> {
  return guarded(async (signal) => {
    validateFlow(config, nonce, verifier)
    requireValid(nonempty(state))
    const { authorization } = await discover(config, signal)
    authorization.search = new URLSearchParams({
      response_type: 'code',
      client_id: config.clientId,
      redirect_uri: config.redirectUri,
      scope: 'openid email profile',
      state,
      nonce,
      code_challenge_method: 'S256',
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    }).toString()
    return authorization.href
  })
}

// RFC 6749 section 2.3.1 requires form encoding each credential before Basic encoding.
function basicAuth(config: AuthentikConfig) {
  const encode = (value: string) => new URLSearchParams([['', value]]).toString().slice(1)
  return 'Basic ' + Buffer.from(encode(config.clientId) + ':' + encode(config.clientSecret)).toString('base64')
}

async function signedClaims(token: unknown, jwks: URL, config: AuthentikConfig, signal: AbortSignal, nonce?: string) {
  requireValid(nonempty(token) && token.length <= 65536)
  // The unverified header selects a key only from the pinned issuer's JWKS.
  const header = decode(token, { complete: true })?.header
  requireValid(header?.alg === 'RS256' && nonempty(header.kid) && header.crit === undefined)
  const { keys } = await requestJson(jwks, signal, 256 * 1024)
  requireValid(Array.isArray(keys) && keys.length <= 64)
  const matches = keys.filter((key: unknown): key is Json => isObject(key) && key.kid === header.kid)
  const key = matches[0]
  requireValid(matches.length === 1 && key.kty === 'RSA')
  requireValid((key.use === undefined || key.use === 'sig') && (key.alg === undefined || key.alg === 'RS256'))
  requireValid(supports(key.key_ops, 'verify'))
  requireValid(nonempty(key.n) && /^[A-Za-z0-9_-]{342,1366}$/.test(key.n))
  requireValid(nonempty(key.e) && /^[A-Za-z0-9_-]{1,8}$/.test(key.e))
  const publicKey = createPublicKey({ format: 'jwk', key: { kty: 'RSA', n: key.n, e: key.e } })
  requireValid((publicKey.asymmetricKeyDetails?.modulusLength ?? 0) >= 2048)
  const claims = verify(token, publicKey, {
    algorithms: ['RS256'],
    issuer: config.issuer,
    audience: config.clientId,
    ...(nonce ? { nonce } : {}),
  })
  requireValid(typeof claims !== 'string')
  return claims
}

export async function endSessionUrl(config: AuthentikConfig): Promise<string> {
  return guarded(async (signal) => {
    const { endSession } = await discover(config, signal)
    const url = endpoint(endSession, new URL(config.issuer).origin)
    url.search = new URLSearchParams({ client_id: config.clientId }).toString()
    return url.href
  })
}

export async function verifyLogout(config: AuthentikConfig, token: string) {
  return guarded(async (signal) => {
    requireValid(token.length <= 65536 && token.split('.').length === 3)
    const { jwks } = await discover(config, signal)
    const claims = await signedClaims(token, jwks, config, signal)
    const { sub, iat, jti, events } = claims
    requireValid(nonempty(sub) && /^[\x20-\x7e]{1,255}$/.test(sub))
    requireValid(nonempty(jti) && jti.length <= 512 && !('nonce' in claims))
    requireValid(isObject(events) && isObject(events['http://schemas.openid.net/event/backchannel-logout']))
    const now = Math.floor(Date.now() / 1000)
    requireValid(typeof iat === 'number' && Number.isSafeInteger(iat) && iat >= now - 300 && iat <= now + 30)
    return { sub, issuedAtMs: iat * 1000 + 999 }
  })
}

async function verifyIdToken(token: unknown, jwks: URL, config: AuthentikConfig, nonce: string, signal: AbortSignal) {
  const claims = await signedClaims(token, jwks, config, signal, nonce)
  const { exp, iat } = claims
  requireValid(typeof exp === 'number' && Number.isSafeInteger(exp))
  requireValid(typeof iat === 'number' && Number.isSafeInteger(iat) && iat > 0 && iat < exp)
  requireValid(iat <= Math.floor(Date.now() / 1000) + 60)
  requireValid(nonempty(claims.sub) && /^[\x20-\x7e]{1,255}$/.test(claims.sub))
  const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud]
  requireValid(audiences.every(nonempty) && audiences.includes(config.clientId))
  if (audiences.length > 1 || claims.azp !== undefined) {
    requireValid(claims.azp === config.clientId)
  }
  requireValid(claims.email_verified === true && nonempty(claims.email) && claims.email.length <= 254)
  requireValid(!/[\s\p{Cc}]/u.test(claims.email))
  const email = Email.create(claims.email)
  requireValid(!email.isFailed())
  const normalized = email.getValue().value
  const separator = normalized.lastIndexOf('@')
  const domain = normalized.slice(separator + 1)
  requireValid(
    Buffer.byteLength(normalized.slice(0, separator)) <= 64 &&
      domain.split('.').every((label) => label.length <= 63 && !label.startsWith('-') && !label.endsWith('-')),
  )
  if (config.allowedDomains?.length) {
    requireValid(config.allowedDomains.includes(domain.toLowerCase()))
  }
  const groups: unknown = claims.groups
  const filters = [config.allowedGroups, config.deniedGroups, config.registrationGroups, config.recoveryGroups]
  if (filters.some((filter) => filter?.length)) {
    requireValid(Array.isArray(groups) && groups.every(nonempty))
  }
  const membership = new Set(Array.isArray(groups) ? groups : [])
  const belongsTo = (group: string) => membership.has(group)
  requireValid(!config.deniedGroups?.some(belongsTo))
  requireValid(!config.allowedGroups.length || config.allowedGroups.some(belongsTo))
  // Retain decisions only. Group names never leave the verification step.
  return {
    email: normalized,
    sub: claims.sub,
    ...(config.registrationGroups?.length ? { registration: config.registrationGroups.some(belongsTo) } : {}),
    ...(config.recoveryGroups?.length ? { recovery: config.recoveryGroups.some(belongsTo) } : {}),
  }
}

export async function exchangeCode(
  config: AuthentikConfig,
  code: string,
  nonce: string,
  verifier: string,
): Promise<{ email: string; sub: string; registration?: boolean; recovery?: boolean }> {
  return guarded(async (signal) => {
    validateFlow(config, nonce, verifier)
    requireValid(nonempty(code) && code.length <= 8192)
    const { token, jwks, basic } = await discover(config, signal)
    const form = new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: config.redirectUri,
      code_verifier: verifier,
    })
    if (!basic) {
      form.set('client_id', config.clientId)
      form.set('client_secret', config.clientSecret)
    }
    const result = await requestJson(token, signal, 128 * 1024, form, basic ? basicAuth(config) : undefined)
    requireValid(result.error === undefined)
    return verifyIdToken(result.id_token, jwks, config, nonce, signal)
  })
}
