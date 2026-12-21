import { randomUUID } from 'node:crypto'
import type { Request, Response } from 'express'
import { inject, optional } from 'inversify'
import { BaseHttpController, controller, httpGet, httpPost } from 'inversify-express-utils'
import type Redis from 'ioredis'
import { RoleName } from '@standardrednotes/domain-core'
import { TYPES } from '../../Bootstrap/Types'
import type { ResponseLocals } from '../ResponseLocals'
import {
  configuration,
  browserKey,
  provisioned,
  keyFor,
  lifetime,
  randomValue,
  setBrowser,
  trustedBrowser,
} from '../../Service/Authentik/Identity'
import { readDirectory, revokeSubject } from '../../Service/Authentik/Directory'
import {
  authorizationUrl,
  exchangeCode,
  checkDiscovery,
  endSessionUrl,
  verifyLogout,
} from '../../Service/Authentik/Provider'

function privateResponse(res: Response) {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Referrer-Policy', 'no-referrer')
}

@controller('/v1/authentik')
export class AuthentikController extends BaseHttpController {
  constructor(@inject(TYPES.ApiGateway_Redis) @optional() private redis?: Redis) {
    super()
  }

  @httpGet('/status')
  async status(req: Request, res: Response) {
    privateResponse(res)
    const { mode, config, prefix } = configuration()
    if (!config || !this.redis || !trustedBrowser(req, config)) {
      res.json({ mode, available: false })
      return
    }
    try {
      const key = browserKey(req, prefix)
      const raw = key && (await this.redis.get(key))
      const record = raw && JSON.parse(raw)
      res.json({
        mode,
        available: true,
        ...(record?.email && record.registration === false ? { registration: false } : {}),
        ...(record?.email && record.recovery === false ? { recovery: false } : {}),
        ...(record?.attempt ? { attempt: record.attempt } : {}),
        ...(record?.email ? { email: record.email } : record?.error ? { error: 'verification_failed' } : {}),
      })
    } catch {
      res.json({ mode, available: false })
    }
  }

  @httpGet('/start')
  async start(req: Request, res: Response) {
    privateResponse(res)
    const { config, prefix } = configuration()
    if (!config || !this.redis || !trustedBrowser(req, config)) {
      res.status(503).send('Authentik sign-in is unavailable.')
      return
    }
    const attempt = randomUUID()
    const token = randomValue()
    const state = randomValue()
    const nonce = randomValue()
    const verifier = randomValue()
    try {
      const url = await authorizationUrl(config, state, nonce, verifier)
      await this.redis.set(
        keyFor(prefix, token),
        JSON.stringify({ state, nonce, verifier, attempt, startedAt: Date.now() }),
        'EX',
        lifetime,
      )
      setBrowser(res, token, true)
      res.redirect(302, url)
    } catch {
      await this.failure(res, prefix, attempt)
    }
  }

  private async failure(res: Response, prefix: string, attempt: string = randomUUID()) {
    try {
      const token = randomValue()
      await this.redis!.set(keyFor(prefix, token), JSON.stringify({ error: true, attempt }), 'EX', 60)
      setBrowser(res, token)
    } catch {
      /* The browser's polling window also has a timeout. */
    }
    res.status(400).send('Authentik verification failed. Return to Standard Red Notes and try again.')
  }

  @httpGet('/callback')
  async callback(req: Request, res: Response) {
    privateResponse(res)
    const { config, prefix } = configuration()
    const invalid = () =>
      res.status(400).send('Invalid or expired sign-in. Return to Standard Red Notes and try again.')
    if (!config || !this.redis || !trustedBrowser(req, config)) {
      invalid()
      return
    }
    const key = browserKey(req, prefix)
    const { state, code } = req.query
    if (!key || typeof state !== 'string') {
      invalid()
      return
    }
    let attempt: string | undefined
    try {
      const raw = await this.redis.get(key)
      const pending = raw && JSON.parse(raw)
      if (!pending?.state || pending.state !== state || (await this.redis.getdel(key)) !== raw) {
        invalid()
        return
      }
      attempt = pending.attempt
      if (req.query.error || typeof code !== 'string' || !code || code.length > 4096) {
        await this.failure(res, prefix, attempt)
        return
      }
      const identity = await exchangeCode(config, code, pending.nonce, pending.verifier)
      const email = identity.email.trim().toLowerCase()
      if (!(await provisioned(config, email, identity.sub, pending.startedAt))) {
        await this.failure(res, prefix, attempt)
        return
      }
      const grant = randomValue()
      await this.redis.set(
        keyFor(prefix, grant),
        JSON.stringify({
          attempt,
          email,
          ...(config.scimEnforced ? { sub: identity.sub, startedAt: pending.startedAt } : {}),
          registration: identity.registration,
          recovery: identity.recovery,
        }),
        'EX',
        lifetime,
      )
      setBrowser(res, grant)
      res.redirect(303, '/v1/authentik/complete')
    } catch {
      await this.failure(res, prefix, attempt)
    }
  }

  @httpGet('/complete')
  complete(_req: Request, res: Response) {
    privateResponse(res)
    res.type('text/plain').send('Return to Standard Red Notes to finish signing in. You can close this tab.')
  }

  @httpPost('/end-session')
  async logout(req: Request, res: Response) {
    privateResponse(res)
    const { config, prefix } = configuration()
    if (!config || !trustedBrowser(req, config) || req.get('origin') !== new URL(config.redirectUri).origin) {
      res.status(403).end()
      return
    }
    try {
      const key = browserKey(req, prefix)
      if (key) {
        await this.redis?.del(key)
      }
      // Commit the same-origin form navigation first. A cross-origin 303
      // directly from the form can be blocked by the app's form-action CSP.
      const target = (await endSessionUrl(config))
        .replaceAll('&', '&amp;')
        .replaceAll('"', '&quot;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
      res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'; base-uri 'none'")
      res
        .type('html')
        .send(
          `<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=${target}"><title>Authentik</title><a href="${target}" rel="noreferrer">Continue to Authentik</a>`,
        )
    } catch {
      res.status(503).send('Authentik sign-out is unavailable. Sign out directly at your identity provider.')
    }
  }

  @httpPost('/backchannel-logout')
  async backchannel(req: Request, res: Response) {
    privateResponse(res)
    const { config } = configuration()
    if (!config?.scimEnforced) {
      res.status(404).end()
      return
    }
    const tokens =
      typeof req.body === 'string' && req.is('application/x-www-form-urlencoded')
        ? new URLSearchParams(req.body).getAll('logout_token')
        : []
    if (tokens.length !== 1 || !tokens[0]) {
      res.status(400).end()
      return
    }
    const logout = await verifyLogout(config, tokens[0]).catch(() => undefined)
    if (!logout) {
      res.status(400).end()
      return
    }
    try {
      // The cutoff is the signed event time, never the arrival time. Retried
      // notifications therefore cannot sign out a later login.
      await revokeSubject(logout.sub, logout.issuedAtMs)
      res.status(200).end()
    } catch {
      res.status(503).end()
    }
  }

  @httpGet('/groups', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async groups(_req: Request, res: Response) {
    privateResponse(res)
    const { roles, mcpScope } = res.locals as ResponseLocals
    if (mcpScope || !roles?.some((role) => role.name === RoleName.NAMES.AdminUser)) {
      res.status(403).end()
      return
    }
    if (!configuration().config?.scimEnforced) {
      res.json({ groups: [], enforced: false })
      return
    }
    try {
      const directory = await readDirectory()
      res.json({
        groups: directory.groups.map(({ id, displayName }) => ({ uuid: id, name: displayName })),
        enforced: true,
      })
    } catch {
      res.status(503).end()
    }
  }

  @httpGet('/diagnostics', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async diagnostics(_req: Request, res: Response) {
    privateResponse(res)
    const { roles, mcpScope } = res.locals as ResponseLocals
    if (mcpScope || !roles?.some((role) => role.name === RoleName.NAMES.AdminUser)) {
      res.status(403).end()
      return
    }
    const { mode, config } = configuration()
    let storage = false
    let discovery = false
    if (config) {
      try {
        storage = (await this.redis?.ping()) === 'PONG'
      } catch {
        /* closed result */
      }
      try {
        await checkDiscovery(config)
        discovery = true
      } catch {
        /* never expose raw provider errors */
      }
    }
    const scimConfigured =
      !/\s/.test(process.env.AUTHENTIK_SCIM_TOKEN ?? '') &&
      process.env.AUTHENTIK_SCIM_TOKEN !== process.env.AUTHENTIK_CLIENT_SECRET?.trim() &&
      !!process.env.SERVER_SETTINGS_PATH?.trim() &&
      Buffer.byteLength(process.env.AUTHENTIK_SCIM_TOKEN ?? '') >= 32
    const directory = scimConfigured || config?.scimEnforced ? await readDirectory().catch(() => undefined) : undefined
    res.json({
      mode,
      scimConfigured,
      scimEnforced: !!config?.scimEnforced,
      directoryReadable: !!directory,
      userCount: directory?.users.length ?? 0,
      activeCount: directory?.users.filter((user) => user.active).length ?? 0,
      groupCount: directory?.groups.length ?? 0,
      logoutAvailable: discovery && !!config?.scimEnforced && !!directory,
      configured: !!config,
      storage,
      discovery,
      groupFilter: !!config?.allowedGroups.length,
      domainFilter: !!config?.allowedDomains?.length,
      denyFilter: !!config?.deniedGroups?.length,
      registrationFilter: !!config?.registrationGroups?.length,
      recoveryFilter: !!config?.recoveryGroups?.length,
    })
  }
}
