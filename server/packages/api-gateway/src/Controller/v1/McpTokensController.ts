import { inject, optional } from 'inversify'
import type { Redis } from 'ioredis'
import type { ResponseLocals } from '../ResponseLocals'
import { Request, Response } from 'express'
import { controller, BaseHttpController, httpDelete, httpGet, httpPost } from 'inversify-express-utils'

import { TYPES } from '../../Bootstrap/Types'
import { relayMcpJob } from '../../Service/McpRelay'
import { ServiceProxyInterface } from '../../Service/Proxy/ServiceProxyInterface'
import { EndpointResolverInterface } from '../../Service/Resolver/EndpointResolverInterface'

/**
 * Standard Red Notes: gateway routes for MCP scoped tokens. The list/create/
 * delete/keys routes proxy to the auth server's `/mcp-tokens` controller behind
 * the required cross-service token middleware so the auth server receives the
 * authenticated user on `response.locals.user`.
 *
 * The `/authenticate` route is intentionally UNAUTHENTICATED: the MCP token in
 * the request body IS the credential. It proxies to the auth server which mints
 * a real session (bypassing SRP) and returns the session payload plus the
 * client-wrapped key material in one round-trip.
 */
@controller('/v1/mcp-tokens')
export class McpTokensController extends BaseHttpController {
  constructor(
    @inject(TYPES.ApiGateway_ServiceProxy) private httpService: ServiceProxyInterface,
    @inject(TYPES.ApiGateway_EndpointResolver) private endpointResolver: EndpointResolverInterface,
    @inject(TYPES.ApiGateway_Redis) @optional() private redis?: Redis,
  ) {
    super()
  }

  @httpPost('/relay', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async relay(request: Request, response: Response): Promise<void> {
    // Authentication can outlast the poll. Taking a job destroys its ciphertext,
    // so never claim for a worker we already know cannot receive the response.
    // A finish reports a completed edit and must still be recorded.
    const disconnected = () => request.aborted || response.destroyed || response.writableEnded
    if (disconnected() && request.body?.action !== 'finish') {
      return
    }
    const result = await relayMcpJob(this.redis, response.locals as ResponseLocals, request.body ?? {})
    if (disconnected()) {
      return
    }
    response.setHeader('Cache-Control', 'no-store')
    response.status(result.code).send(result.data)
  }

  // A short activity pulse, like a typing indicator. No note text, change title,
  // client-supplied identity or credentials enter the presence store.
  @httpPost('/presence', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async presence(request: Request, response: Response): Promise<void> {
    const { user, readOnlyAccess, mcpScope } = response.locals as ResponseLocals
    const { noteUuid, editing } = request.body ?? {}
    response.setHeader('Cache-Control', 'no-store')
    if (
      typeof noteUuid !== 'string' ||
      !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(noteUuid) ||
      typeof editing !== 'boolean'
    ) {
      response.status(400).send({ error: { code: 'INVALID_ACTIVITY' } })
      return
    }
    if ((editing && readOnlyAccess) || (!editing && mcpScope)) {
      response.status(403).send({ error: { code: 'FORBIDDEN' } })
      return
    }
    const key = 'mcp:editing:' + user.uuid + ':' + noteUuid
    if (!this.redis) {
      response.status(503).send({ active: false })
      return
    }
    if (editing) await this.redis.set(key, '1', 'EX', 10)
    response.send({ active: editing || (await this.redis.exists(key)) === 1 })
  }

  @httpGet('/', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async list(request: Request, response: Response): Promise<void> {
    await this.httpService.callAuthServer(
      request,
      response,
      this.endpointResolver.resolveEndpointOrMethodIdentifier('GET', 'mcp-tokens/'),
      request.body,
    )
  }

  @httpPost('/', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async create(request: Request, response: Response): Promise<void> {
    const { session, mcpScope, readOnlyAccess } = response.locals as ResponseLocals
    if (!session?.uuid || session.readonly_access || readOnlyAccess || mcpScope) {
      response.status(403).send({ error: { code: 'FORBIDDEN' } })
      return
    }
    // Do not advertise delegated writes on a server with no working relay store.
    if (this.redis?.status !== 'ready' && typeof request.body?.wrappedKeys === 'string') {
      try {
        if (JSON.parse(request.body.wrappedKeys)?.relay === true) {
          response.status(503).send({ error: { code: 'RELAY_UNAVAILABLE' } })
          return
        }
      } catch {
        // Auth validates the envelope, including opaque legacy grants.
      }
    }
    await this.httpService.callAuthServer(
      request,
      response,
      this.endpointResolver.resolveEndpointOrMethodIdentifier('POST', 'mcp-tokens/'),
      request.body,
    )
  }

  @httpDelete('/:mcpTokenId', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async delete(request: Request, response: Response): Promise<void> {
    await this.httpService.callAuthServer(
      request,
      response,
      this.endpointResolver.resolveEndpointOrMethodIdentifier(
        'DELETE',
        'mcp-tokens/:mcpTokenId',
        request.params.mcpTokenId as string,
      ),
      request.body,
    )
  }

  @httpGet('/keys/:mcpTokenId', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async getKeys(request: Request, response: Response): Promise<void> {
    await this.httpService.callAuthServer(
      request,
      response,
      this.endpointResolver.resolveEndpointOrMethodIdentifier(
        'GET',
        'mcp-tokens/keys/:mcpTokenId',
        request.params.mcpTokenId as string,
      ),
      request.body,
    )
  }

  // UNAUTHENTICATED on purpose: the MCP token in the body is the credential.
  @httpPost('/authenticate')
  async authenticate(request: Request, response: Response): Promise<void> {
    await this.httpService.callAuthServer(
      request,
      response,
      this.endpointResolver.resolveEndpointOrMethodIdentifier('POST', 'mcp-tokens/authenticate'),
      request.body,
    )
  }
}
