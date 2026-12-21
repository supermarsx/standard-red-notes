import { createHash, randomBytes } from 'node:crypto'
import type { Request, Response } from 'express'
import type Redis from 'ioredis'
import { readDirectory } from './Directory'
import type { AuthentikConfig } from './Provider'

export const cookieName = '__Host-srn-authentik'
export const lifetime = 300
export const randomValue = () => randomBytes(32).toString('base64url')
const digest = (value: string) => createHash('sha256').update(value).digest('hex')

export function configuration(env = process.env) {
  const setting = env.AUTHENTIK_MODE?.trim().toLowerCase() || 'off'
  const mode = setting === 'off' || setting === 'optional' ? setting : 'required'
  const scim = env.AUTHENTIK_SCIM_ENFORCE ?? 'false'
  if (scim !== 'false' && (scim !== 'true' || mode !== 'required' || !env.SERVER_SETTINGS_PATH?.trim())) {
    return { mode: 'required' } as const
  }
  if (mode === 'off') {
    return { mode } as const
  }
  try {
    const issuer = new URL(env.AUTHENTIK_ISSUER ?? '')
    const callback = new URL(env.AUTHENTIK_REDIRECT_URI ?? '')
    const clientId = env.AUTHENTIK_CLIENT_ID?.trim()
    const clientSecret = env.AUTHENTIK_CLIENT_SECRET?.trim()
    const list = (value?: string) => {
      if (!value?.trim()) {
        return []
      }
      const entries = value.split(',').map((entry) => entry.trim())
      if (entries.some((entry) => !entry || /\p{Cc}/u.test(entry))) {
        throw new Error('Invalid Authentik filter')
      }
      return entries
    }
    const allowedGroups = list(env.AUTHENTIK_ALLOWED_GROUPS)
    const allowedDomains = list(env.AUTHENTIK_ALLOWED_DOMAINS?.toLowerCase())
    const deniedGroups = list(env.AUTHENTIK_DENIED_GROUPS)
    const registrationGroups = list(env.AUTHENTIK_REGISTRATION_GROUPS)
    const recoveryGroups = list(env.AUTHENTIK_RECOVERY_GROUPS)
    if (
      setting !== mode ||
      !clientId ||
      !clientSecret ||
      allowedDomains.some(
        (domain) =>
          domain.length > 253 ||
          domain.split('.').some((label) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)),
      ) ||
      [issuer, callback].some(
        (url) => url.protocol !== 'https:' || url.username || url.password || url.search || url.hash,
      ) ||
      !/^\/application\/o\/[\w.-]+\/$/.test(issuer.pathname) ||
      callback.pathname !== '/v1/authentik/callback'
    ) {
      return { mode } as const
    }
    const config: AuthentikConfig = {
      issuer: issuer.href,
      scimEnforced: scim === 'true',
      clientId,
      clientSecret,
      redirectUri: callback.href,
      allowedGroups,
      allowedDomains,
      deniedGroups,
      registrationGroups,
      recoveryGroups,
    }
    // A changed identity policy invalidates every outstanding browser grant.
    return { mode, config, prefix: 'srn:authentik:' + digest(JSON.stringify([mode, config])) + ':' } as const
  } catch {
    return { mode } as const
  }
}

export function browserKey(request: Request, prefix: string) {
  const token: unknown = request.cookies?.[cookieName]
  return typeof token === 'string' && /^[\w-]{43}$/.test(token) ? prefix + digest(token) : undefined
}

export function trustedBrowser(request: Request, config: AuthentikConfig) {
  const callback = new URL(config.redirectUri)
  const origin = request.get('origin')
  const host = request.get('host')?.toLowerCase()
  // The bundled Nginx forwards $host without the external port.
  return (host === callback.host || host === callback.hostname) && (!origin || origin === callback.origin)
}

export function setBrowser(response: Response, token: string, pending = false) {
  response.cookie(cookieName, token, {
    httpOnly: true,
    secure: true,
    sameSite: pending ? 'lax' : 'strict',
    path: '/',
    maxAge: lifetime * 1000,
  })
}

export const keyFor = (prefix: string, token: string) => prefix + digest(token)

export async function provisioned(config: AuthentikConfig, email: string, subject: string, startedAt: number) {
  if (!config.scimEnforced) {
    return true
  }
  const directory = await readDirectory()
  return directory.users.some(
    (user) => user.active && user.email === email && user.externalId === subject && startedAt > user.validAfter,
  )
}

// The provider proves access to an email address. Local password, MFA, workspace,
// registration and recovery policy still run in the auth service as usual.
export async function allowIdentity(
  request: Request,
  response: Response,
  redis?: Redis,
  action: 'login' | 'registration' | 'recovery' = 'login',
) {
  const settings = configuration()
  if (settings.mode === 'off') {
    return true
  }
  const required = settings.mode === 'required'
  if (!required && !request.cookies?.[cookieName]) {
    return true
  }
  const deny = (status: number) => {
    response
      .status(status)
      .json({ error: { tag: 'authentik-required', message: 'Verify your email with Authentik before continuing.' } })
    return false
  }
  if (!settings.config || !redis) {
    return required ? deny(503) : true
  }
  if (!trustedBrowser(request, settings.config)) {
    return required ? deny(403) : true
  }
  const key = browserKey(request, settings.prefix)
  const email: unknown = request.body?.[action === 'recovery' ? 'username' : 'email']
  if (!key || typeof email !== 'string') {
    return required ? deny(403) : true
  }
  try {
    const value = await redis.get(key)
    const identity = value && JSON.parse(value)
    if (!identity?.email || identity.email !== email.trim().toLowerCase()) {
      return required ? deny(403) : true
    }
    if (
      (action === 'registration' && settings.config.registrationGroups?.length && identity.registration !== true) ||
      (action === 'recovery' && settings.config.recoveryGroups?.length && identity.recovery !== true)
    ) {
      return deny(403)
    }
    if (!(await provisioned(settings.config, identity.email, identity.sub, identity.startedAt))) {
      return deny(403)
    }
    if ((await redis.getdel(key)) !== value) {
      return deny(403)
    }
    response.clearCookie(cookieName, { path: '/', secure: true, httpOnly: true, sameSite: 'strict' })
    return true
  } catch {
    return required ? deny(503) : true
  }
}
