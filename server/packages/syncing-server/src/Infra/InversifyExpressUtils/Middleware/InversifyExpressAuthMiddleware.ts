import { NextFunction, Request, Response } from 'express'
import { BaseMiddleware } from 'inversify-express-utils'
import { verify } from 'jsonwebtoken'
import { CrossServiceTokenData } from '@standardrednotes/security'
import * as winston from 'winston'
import { safeErrorLogMetadata, RoleName } from '@standardrednotes/domain-core'
import { ResponseLocals } from '../ResponseLocals'

export class InversifyExpressAuthMiddleware extends BaseMiddleware {
  constructor(
    private authJWTSecret: string,
    private logger: winston.Logger,
  ) {
    super()
  }

  async handler(request: Request, response: Response, next: NextFunction): Promise<void> {
    try {
      if (!request.header('X-Auth-Token')) {
        this.logger.debug('Missing X-Auth-Token header')

        return this.sendInvalidAuthResponse(response)
      }

      const authToken = request.header('X-Auth-Token') as string

      const decodedToken = verify(authToken, this.authJWTSecret, { algorithms: ['HS256'] }) as CrossServiceTokenData

      // Standard Red Notes: an MCP scoped token with access=read must be hard
      // enforced as read-only server-side (writes are rejected at SaveItems).
      // Tag-scope is carried for the client-side bridge only; not enforced here.
      const mcpScope = decodedToken.mcp_scope
      if (
        (mcpScope?.vaultUuid || mcpScope?.folderScoped) &&
        (request.method !== 'POST' || !/^\/items\/sync\/?$/.test(request.originalUrl?.split('?')[0]))
      ) {
        response.status(403).send({ error: { code: 'FORBIDDEN' } })
        return
      }
      const readOnlyAccess = (decodedToken.session?.readonly_access ?? false) || mcpScope?.access === 'read'

      // Standard Red Notes: per-user collaboration + live-sync gating. The flags
      // are optional on the token; an absent flag means ENABLED (default-on).
      const collaborationEnabled = decodedToken.collaboration_enabled !== false
      const liveSyncEnabled = decodedToken.live_sync_enabled !== false

      // Standard Red Notes: SHADOW-BAN. The flag is optional on the token; absent
      // means NOT shadow-banned. When true the sync path silently degrades this
      // user's service (see GetItems + SyncItems). Never surfaced to the client.
      const shadowBanned = decodedToken.shadow_banned === true

      Object.assign(response.locals, {
        user: decodedToken.user,
        roles: decodedToken.roles,
        isFreeUser: decodedToken.roles.length === 1 && decodedToken.roles[0].name === RoleName.NAMES.CoreUser,
        session: decodedToken.session,
        readOnlyAccess,
        mcpScope,
        collaborationEnabled,
        liveSyncEnabled,
        shadowBanned,
        sharedVaultOwnerContext: decodedToken.shared_vault_owner_context,
        hasContentLimit: decodedToken.hasContentLimit,
      } as ResponseLocals)

      return next()
    } catch (error) {
      this.logger.error('Could not verify JWT Auth Token.', safeErrorLogMetadata(error))

      return this.sendInvalidAuthResponse(response)
    }
  }

  private sendInvalidAuthResponse(response: Response) {
    response.status(401).send({
      error: {
        tag: 'invalid-auth',
        message: 'Invalid login credentials.',
      },
    })
  }
}
