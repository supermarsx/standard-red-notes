import 'reflect-metadata'

import { promises as fs } from 'fs'
import * as os from 'os'
import * as path from 'path'
import { runInNewContext } from 'node:vm'
import { Request, Response } from 'express'
import { RoleName } from '@standardrednotes/domain-core'

import { AdminController, ReadinessFetchLike, ServiceStatusEntry } from './AdminController'
import { AssistantProviderConfig } from '../../Service/Assistant/providers/factory'
import { ServiceProxyInterface } from '../../Service/Proxy/ServiceProxyInterface'
import { EndpointResolverInterface } from '../../Service/Resolver/EndpointResolverInterface'
import { UpdateCheckService } from '../../Service/Updates/UpdateCheckService'
import { AdminLogsService } from '../../Service/AdminLogs/AdminLogsService'
import {
  DEFAULT_EMAIL_CONFIRMATION_BODY,
  DEFAULT_EMAIL_CONFIRMATION_SUBJECT,
  ServerSettingsResolver,
} from '../../Service/ServerSettings/ServerSettingsResolver'
import { ServerSettingsStore } from '../../Service/ServerSettings/ServerSettingsStore'
import { WorkflowsService } from '../../Service/Workflows/WorkflowsService'
import { EmailProvider } from '../../Service/ReminderDelivery/Providers/EmailProvider'
import { AdminEmailDeliveryService } from '../../Service/EmailDelivery/AdminEmailDeliveryService'

const confirmationDefaults = {
  emailConfirmationEnabled: false,
  emailConfirmationGating: 'block_signin' as const,
  emailConfirmationSubject: DEFAULT_EMAIL_CONFIRMATION_SUBJECT,
  emailConfirmationBody: DEFAULT_EMAIL_CONFIRMATION_BODY,
  emailConfirmationBaseUrl: '',
}

/** Signup-cap defaults (unlimited caps, 24h windows), spread into expectations. */
const signupCapDefaults = {
  signupsPerIpMax: 0,
  signupsPerIpWindowHours: 24,
  signupsPerWeekMax: 0,
  signupsPerDeviceMax: 0,
  signupsPerDeviceWindowHours: 24,
}

/** Invite-URL signup control + extended-capability defaults (all OFF/unlimited/open). */
const signupControlDefaults = {
  inviteOnly: false,
  approvalRequired: false,
  maxTotalAccounts: 0,
  signupsOpenAt: null,
  signupsCloseAt: null,
  invitesPerUser: 0,
}

// Only which providers are configured matters for the server-status payload.
jest.mock('../../Service/Assistant/providers/factory', () => ({
  configuredProviders: jest.fn().mockReturnValue(['anthropic']),
}))

/**
 * Standard Red Notes: the gateway-LOCAL /v1/admin/server-status endpoint. The
 * proxied /v1/admin routes are pass-throughs gated inside the auth server (see
 * BaseAdminController.spec.ts); this endpoint is the one gateway-side admin op,
 * so its role gate and degraded-fields behaviour are covered here.
 */
describe('AdminController server-status', () => {
  let serviceProxy: ServiceProxyInterface
  let endpointResolver: EndpointResolverInterface
  let updateCheckService: UpdateCheckService
  let redis: { ping: jest.Mock; hget: jest.Mock; eval: jest.Mock; zrangebyscore: jest.Mock }
  let jsonMock: jest.Mock
  let statusMock: jest.Mock

  const makeController = (
    options: {
      withRedis?: boolean
      adminLogsService?: AdminLogsService
      filesServerUrl?: string
      serviceProbeUrls?: Record<string, string>
      serverSettingsResolver?: ServerSettingsResolver
      logger?: { info: jest.Mock }
      workflowsService?: WorkflowsService
      adminEmailDeliveryService?: AdminEmailDeliveryService
    } = {},
  ) =>
    new AdminController(
      serviceProxy,
      endpointResolver,
      true,
      false,
      updateCheckService,
      {} as AssistantProviderConfig,
      // No auth server url in the unit test => auth readiness degrades to
      // { reachable: false } without any network I/O.
      '',
      options.withRedis === false ? undefined : (redis as never),
      // No backend service URLs in the unit test => each service degrades to
      // { reachable: false, status: 'unknown', detail: 'not configured' }.
      undefined,
      options.filesServerUrl,
      undefined,
      undefined,
      options.adminLogsService,
      options.serviceProbeUrls,
      options.serverSettingsResolver,
      options.logger,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      options.workflowsService,
      options.adminEmailDeliveryService,
    )

  const responseWith = (roles: Array<{ name: string }>): Response => {
    jsonMock = jest.fn()
    statusMock = jest.fn(() => ({ json: jsonMock }))
    return {
      locals: { user: { uuid: 'admin-1' }, roles },
      setHeader: jest.fn(),
      status: statusMock,
      json: jsonMock,
    } as unknown as Response
  }

  beforeEach(() => {
    serviceProxy = {} as jest.Mocked<ServiceProxyInterface>
    endpointResolver = {} as jest.Mocked<EndpointResolverInterface>

    updateCheckService = {
      getStatus: jest
        .fn()
        .mockResolvedValue({ configured: true, currentVersion: '1.2.3', currentRevision: 'a'.repeat(40) }),
    } as unknown as UpdateCheckService

    redis = {
      ping: jest.fn().mockResolvedValue('PONG'),
      hget: jest.fn().mockResolvedValue('1'),
      eval: jest.fn().mockResolvedValue([]),
      zrangebyscore: jest.fn().mockResolvedValue([]),
    }
  })

  it('admin-gates the internet lockdown and accepts only booleans or explicit reset', async () => {
    const resolver = {
      applyPatch: jest.fn(),
      view: jest.fn().mockResolvedValue({ settings: { ai: { internetAccessEnabled: false } } }),
    }
    const controller = makeController({ serverSettingsResolver: resolver as unknown as ServerSettingsResolver })
    await controller.setServerSettings(
      { body: { ai: { internetAccessEnabled: false } } } as Request,
      responseWith([{ name: RoleName.NAMES.CoreUser }]),
    )
    expect(statusMock).toHaveBeenLastCalledWith(403)
    expect(resolver.applyPatch).not.toHaveBeenCalled()
    for (const value of [false, true, null]) {
      await controller.setServerSettings(
        { body: { ai: { internetAccessEnabled: value } } } as Request,
        responseWith([{ name: RoleName.NAMES.AdminUser }]),
      )
      expect(resolver.applyPatch).toHaveBeenLastCalledWith({ ai: { internetAccessEnabled: value } })
    }
    resolver.applyPatch.mockClear()
    for (const value of ['false', 0, {}, []]) {
      await controller.setServerSettings(
        { body: { ai: { internetAccessEnabled: value } } } as Request,
        responseWith([{ name: RoleName.NAMES.AdminUser }]),
      )
      expect(statusMock).toHaveBeenLastCalledWith(400)
      expect(resolver.applyPatch).not.toHaveBeenCalled()
    }
  })

  it('admin-gates and validates websocket traffic patches without accepting unknown or disabling values', async () => {
    const resolver = {
      applyPatch: jest.fn(async () => undefined),
      view: jest.fn(async () => ({ settings: { security: { websocketTraffic: { frameCapacity: 2048 } } } })),
    }
    const controller = makeController({ serverSettingsResolver: resolver as unknown as ServerSettingsResolver })
    const request = {
      body: { security: { websocketTraffic: { frameCapacity: 2048, maxQueuedBytes: null } } },
    } as Request
    await controller.setServerSettings(request, responseWith([{ name: RoleName.NAMES.CoreUser }]))
    expect(statusMock).toHaveBeenCalledWith(403)
    expect(resolver.applyPatch).not.toHaveBeenCalled()
    await controller.setServerSettings(request, responseWith([{ name: RoleName.NAMES.AdminUser }]))
    expect(resolver.applyPatch).toHaveBeenCalledWith({
      security: { websocketTraffic: { frameCapacity: 2048, maxQueuedBytes: null } },
    })
    for (const patch of [{ frameCapacity: 0 }, { maxQueuedFrames: 257 }, { byteCapacity: 1.5 }, { arbitrary: 1 }]) {
      resolver.applyPatch.mockClear()
      await controller.setServerSettings(
        { body: { security: { websocketTraffic: patch } } } as Request,
        responseWith([{ name: RoleName.NAMES.AdminUser }]),
      )
      expect(statusMock).toHaveBeenCalledWith(400)
      expect(resolver.applyPatch).not.toHaveBeenCalled()
    }
  })

  it('rejects a non-admin requestor with 403 — NOT 401, which clients treat as an invalid session', async () => {
    const response = responseWith([{ name: RoleName.NAMES.CoreUser }])

    await makeController().getServerStatus({} as Request, response)

    expect(statusMock).toHaveBeenCalledWith(403)
    expect(jsonMock).toHaveBeenCalledWith(expect.objectContaining({ error: expect.anything() }))
    expect(redis.ping).not.toHaveBeenCalled()
  })

  it('returns master switches and health states for an admin requestor', async () => {
    const response = responseWith([{ name: RoleName.NAMES.AdminUser }])

    await makeController().getServerStatus({} as Request, response)

    expect(jsonMock).toHaveBeenCalledWith(
      expect.objectContaining({
        masterSwitches: {
          ocrServerEnabled: true,
          workflowsEnabled: false,
          assistantConfigured: true,
          assistantProviders: ['anthropic'],
          updateCheckConfigured: true,
          currentVersion: '1.2.3',
          currentRevision: 'a'.repeat(40),
        },
        health: {
          gateway: { redis: true },
          auth: { reachable: false },
        },
      }),
    )
  })

  it('reports the read-only forwarded-client-IP config (null when unset)', async () => {
    const response = responseWith([{ name: RoleName.NAMES.AdminUser }])

    // The unit test does not wire TRUST_PROXY / CLIENT_IP_HEADER, so both report null
    // (built-in default / off).
    await makeController().getServerStatus({} as Request, response)

    expect(jsonMock).toHaveBeenCalledWith(
      expect.objectContaining({ network: { trustProxy: null, clientIpHeader: null } }),
    )
  })

  it('reports a services array covering EVERY service, degrading per field (never 5xx)', async () => {
    const response = responseWith([{ name: RoleName.NAMES.AdminUser }])

    await makeController().getServerStatus({} as Request, response)

    const payload = jsonMock.mock.calls[0][0] as {
      services: Array<{ name: string; reachable: boolean; status: string; detail?: string }>
    }

    const byName = Object.fromEntries(payload.services.map((service) => [service.name, service]))

    // The gateway answers, so it is always ok.
    expect(byName['api-gateway']).toMatchObject({ reachable: true, status: 'ok' })
    // No auth URL wired in the unit test => auth is down (unreachable).
    expect(byName['auth']).toMatchObject({ reachable: false, status: 'down' })
    // No backend URLs wired => 'unknown' (not configured), never a throw/5xx.
    for (const name of ['syncing-server', 'files', 'revisions', 'websocket-gateway']) {
      expect(byName[name]).toMatchObject({ reachable: false, status: 'unknown', detail: 'not configured' })
    }
  })

  it('reports gateway redis as null (not configured) when no redis is bound', async () => {
    const response = responseWith([{ name: RoleName.NAMES.AdminUser }])

    await makeController({ withRedis: false }).getServerStatus({} as Request, response)

    expect(jsonMock).toHaveBeenCalledWith(
      expect.objectContaining({ health: expect.objectContaining({ gateway: { redis: null } }) }),
    )
  })

  it('reports gateway redis as unhealthy when the ping fails', async () => {
    redis.ping = jest.fn().mockRejectedValue(new Error('down'))
    const response = responseWith([{ name: RoleName.NAMES.AdminUser }])

    await makeController().getServerStatus({} as Request, response)

    expect(jsonMock).toHaveBeenCalledWith(
      expect.objectContaining({ health: expect.objectContaining({ gateway: { redis: false } }) }),
    )
  })

  describe('per-user assistant usage', () => {
    const targetUuid = '123e4567-e89b-42d3-a456-426614174000'

    it('returns the effective token limits, current rolling windows, and newest retained events', async () => {
      const now = Date.parse('2026-08-13T12:00:00.000Z')
      const oneHourAgo = now - 60 * 60 * 1000
      const sixHoursAgo = now - 6 * 60 * 60 * 1000
      const dateNow = jest.spyOn(Date, 'now').mockReturnValue(now)
      redis.eval.mockResolvedValue([`${sixHoursAgo}:200:bucket`, `${oneHourAgo}:100:bucket`])
      const serverSettingsResolver = {
        resolveAssistantTokenLimits: jest.fn().mockResolvedValue({ fiveHour: 500, weekly: 1_000 }),
      } as unknown as ServerSettingsResolver
      const response = responseWith([{ name: RoleName.NAMES.AdminUser }])

      try {
        await makeController({ serverSettingsResolver }).getUserUsage(
          { params: { userUuid: targetUuid } } as unknown as Request,
          response,
        )
      } finally {
        dateNow.mockRestore()
      }

      expect(redis.hget).toHaveBeenCalledWith(`ai-token-quota:{${targetUuid}}:buckets`, '__legacy_migrated')
      expect(redis.eval).toHaveBeenCalledWith(expect.any(String), 1, `ai-token-quota:{${targetUuid}}:buckets`)
      expect(redis.zrangebyscore).not.toHaveBeenCalled()
      expect(jsonMock).toHaveBeenCalledWith({
        userUuid: targetUuid,
        source: 'srn-local-metering',
        capturedAt: '2026-08-13T12:00:00.000Z',
        meteringAvailable: true,
        tokenMeasurement: 'provider-reported-or-estimated',
        tokens: {
          fiveHour: {
            usedTokens: 100,
            limitTokens: 500,
            resetsAt: '2026-08-13T16:00:00.000Z',
          },
          weekly: {
            usedTokens: 300,
            limitTokens: 1_000,
            resetsAt: '2026-08-20T06:00:00.000Z',
          },
        },
        history: {
          retentionDays: 7,
          completeLifetimeHistory: false,
          totalEvents: 2,
          truncated: false,
          events: [
            { occurredAt: '2026-08-13T11:00:00.000Z', tokens: 100 },
            { occurredAt: '2026-08-13T06:00:00.000Z', tokens: 200 },
          ],
        },
      })
    })

    it('reports unavailable/null usage instead of pretending an unreadable meter is empty', async () => {
      redis.eval.mockRejectedValue(new Error('redis unavailable'))
      const serverSettingsResolver = {
        resolveAssistantTokenLimits: jest.fn().mockResolvedValue({ fiveHour: 50, weekly: 500 }),
      } as unknown as ServerSettingsResolver
      const response = responseWith([{ name: RoleName.NAMES.AdminUser }])

      await makeController({ serverSettingsResolver }).getUserUsage(
        { params: { userUuid: targetUuid } } as unknown as Request,
        response,
      )

      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({
          meteringAvailable: false,
          tokens: {
            fiveHour: { usedTokens: null, limitTokens: 50, resetsAt: null, unavailable: true },
            weekly: { usedTokens: null, limitTokens: 500, resetsAt: null, unavailable: true },
          },
          history: expect.objectContaining({ totalEvents: null, events: [] }),
        }),
      )
    })

    it('rejects non-admins before reading another user meter', async () => {
      const response = responseWith([{ name: RoleName.NAMES.CoreUser }])

      await makeController().getUserUsage({ params: { userUuid: targetUuid } } as unknown as Request, response)

      expect(statusMock).toHaveBeenCalledWith(403)
      expect(redis.hget).not.toHaveBeenCalled()
      expect(redis.eval).not.toHaveBeenCalled()
      expect(redis.zrangebyscore).not.toHaveBeenCalled()
    })
  })

  it('rejects a non-admin requestor for logs with 403 and never reads any logs', async () => {
    const tail = jest.fn()
    const response = responseWith([{ name: RoleName.NAMES.CoreUser }])

    await makeController({ adminLogsService: { tail } as unknown as AdminLogsService }).getLogs(
      { query: {} } as unknown as Request,
      response,
    )

    expect(statusMock).toHaveBeenCalledWith(403)
    expect(tail).not.toHaveBeenCalled()
  })

  it('degrades to an empty result when the logs service is not wired', async () => {
    const response = responseWith([{ name: RoleName.NAMES.AdminUser }])

    await makeController().getLogs({ query: {} } as unknown as Request, response)

    expect(jsonMock).toHaveBeenCalledWith({ entries: [], truncated: false })
  })

  it('degrades to an empty result when the logs service throws', async () => {
    const tail = jest.fn().mockRejectedValue(new Error('log read failed'))
    const response = responseWith([{ name: RoleName.NAMES.AdminUser }])

    await makeController({ adminLogsService: { tail } as unknown as AdminLogsService }).getLogs(
      { query: {} } as unknown as Request,
      response,
    )

    expect(jsonMock).toHaveBeenCalledWith({ entries: [], truncated: false })
  })

  it('clamps the logs limit to the 500 max and forwards the service/level filters', async () => {
    const tail = jest.fn().mockResolvedValue({ entries: [{ message: 'x' }], truncated: true })
    const response = responseWith([{ name: RoleName.NAMES.AdminUser }])

    await makeController({ adminLogsService: { tail } as unknown as AdminLogsService }).getLogs(
      { query: { limit: '9999', service: 'auth', level: 'error' } } as unknown as Request,
      response,
    )

    expect(tail).toHaveBeenCalledWith({ limit: 500, service: 'auth', level: 'error' })
    expect(jsonMock).toHaveBeenCalledWith({ entries: [{ message: 'x' }], truncated: true })
  })
  it('forwards bounded log search, order and normalized since only for admins', async () => {
    const tail = jest.fn().mockResolvedValue({ entries: [], truncated: false })
    await makeController({ adminLogsService: { tail } as unknown as AdminLogsService }).getLogs(
      { query: { order: 'asc', search: ' reconnect ', since: '1720000000' } } as unknown as Request,
      responseWith([{ name: RoleName.NAMES.AdminUser }]),
    )
    expect(tail).toHaveBeenCalledWith({
      limit: 200,
      service: undefined,
      level: undefined,
      order: 'asc',
      search: 'reconnect',
      since: '2024-07-03T09:46:40.000Z',
    })
  })
  it.each([
    { order: 'invalid' },
    { search: 'x'.repeat(257) },
    { since: 'yesterday' },
    { search: ['array'] },
    { service: ['array'] },
  ])('refuses malformed log filters without reading files %j', async (query) => {
    const tail = jest.fn()
    await makeController({ adminLogsService: { tail } as unknown as AdminLogsService }).getLogs(
      { query } as unknown as Request,
      responseWith([{ name: RoleName.NAMES.AdminUser }]),
    )
    expect(statusMock).toHaveBeenCalledWith(400)
    expect(tail).not.toHaveBeenCalled()
  })

  describe('service probe URL resolution', () => {
    type ProbeSpyTarget = {
      probeServiceReadiness: (name: string, url?: string, fetchFn?: ReadinessFetchLike) => Promise<ServiceStatusEntry>
      probeAuthReadiness: (fetchFn?: ReadinessFetchLike) => Promise<{ reachable: boolean }>
    }

    const singleContainerProbeUrls = {
      'syncing-server': 'http://localhost:3101',
      auth: 'http://localhost:3103',
      files: 'http://localhost:3104',
      revisions: 'http://localhost:3105',
    }

    it('probes each service at its internal probe URL — the map WINS over the (public) files URL', async () => {
      const controller = makeController({
        serviceProbeUrls: singleContainerProbeUrls,
        // The env FILES_SERVER_URL is the PUBLIC files URL in this fork's
        // entrypoint; it must NOT be used as the probe target.
        filesServerUrl: 'http://localhost:3001/files',
      })
      const probeSpy = jest
        .spyOn(controller as unknown as ProbeSpyTarget, 'probeServiceReadiness')
        .mockImplementation(async (name: string) => ({ name, reachable: true, status: 'ok' }))
      jest.spyOn(controller as unknown as ProbeSpyTarget, 'probeAuthReadiness').mockResolvedValue({ reachable: true })

      await controller.getServerStatus({} as Request, responseWith([{ name: RoleName.NAMES.AdminUser }]))

      const probed = Object.fromEntries(probeSpy.mock.calls.map((call) => [call[0], call[1]]))
      expect(probed).toEqual({
        'syncing-server': 'http://localhost:3101',
        files: 'http://localhost:3104',
        revisions: 'http://localhost:3105',
        // Not in the map and no env URL => stays unset (reports 'unknown').
        'websocket-gateway': undefined,
      })
    })

    it('probes the auth readiness at the mapped internal URL even when AUTH_SERVER_URL is unset', async () => {
      const controller = makeController({ serviceProbeUrls: singleContainerProbeUrls })
      const fetchFn = jest
        .fn()
        .mockResolvedValue({ status: 200, json: async () => ({ status: 'ready', checks: { db: true } }) })

      const result = await (controller as unknown as ProbeSpyTarget).probeAuthReadiness(fetchFn)

      expect(fetchFn).toHaveBeenCalledWith('http://localhost:3103/healthcheck/readiness', expect.anything())
      expect(result).toEqual({
        reachable: true,
        status: 'ready',
        checks: { db: true },
        responseTimeMs: expect.any(Number),
      })
    })

    it('treats a 404 readiness as "fall back to liveness": /healthcheck 200 => ok (liveness only)', async () => {
      const controller = makeController()
      const fetchFn = jest
        .fn()
        .mockResolvedValueOnce({ status: 404, json: async () => ({}) })
        .mockResolvedValueOnce({ status: 200, json: async () => ({}) })

      const entry = await (controller as unknown as ProbeSpyTarget).probeServiceReadiness(
        'revisions',
        'http://localhost:3105',
        fetchFn,
      )

      expect(fetchFn).toHaveBeenNthCalledWith(1, 'http://localhost:3105/healthcheck/readiness', expect.anything())
      expect(fetchFn).toHaveBeenNthCalledWith(2, 'http://localhost:3105/healthcheck', expect.anything())
      expect(entry).toEqual({
        name: 'revisions',
        reachable: true,
        status: 'ok',
        detail: 'liveness only',
        responseTimeMs: expect.any(Number),
        // The pane refuses to read `detail` — free-form server text is where a
        // probe failure puts an address — so the same distinction is published
        // as a closed value beside it.
        probeDepth: 'liveness',
      })
    })

    it('still reports down when both readiness (404) and liveness fail', async () => {
      const controller = makeController()
      const fetchFn = jest
        .fn()
        .mockResolvedValueOnce({ status: 404, json: async () => ({}) })
        .mockResolvedValueOnce({ status: 500, json: async () => ({}) })

      const entry = await (controller as unknown as ProbeSpyTarget).probeServiceReadiness(
        'revisions',
        'http://localhost:3105',
        fetchFn,
      )

      expect(entry).toMatchObject({ name: 'revisions', reachable: true, status: 'down' })
    })

    it('includes a per-service response time (ms) on the readiness entry (task #66)', async () => {
      const controller = makeController()
      const fetchFn = jest.fn().mockResolvedValue({ status: 200, json: async () => ({}) })

      const entry = await (controller as unknown as ProbeSpyTarget).probeServiceReadiness(
        'syncing-server',
        'http://localhost:3101',
        fetchFn,
      )

      expect(entry).toMatchObject({ name: 'syncing-server', reachable: true, status: 'ok' })
      expect(typeof (entry as { responseTimeMs?: number }).responseTimeMs).toBe('number')
      expect((entry as { responseTimeMs: number }).responseTimeMs).toBeGreaterThanOrEqual(0)
    })

    it('omits response time for a "not configured" service (no probe ran)', async () => {
      const controller = makeController()
      const entry = await (controller as unknown as ProbeSpyTarget).probeServiceReadiness('files', undefined)
      expect(entry).toEqual({
        name: 'files',
        reachable: false,
        status: 'unknown',
        detail: 'not configured',
        probeDepth: 'unknown',
      })
      expect((entry as { responseTimeMs?: number }).responseTimeMs).toBeUndefined()
    })

    it('times the auth readiness probe too', async () => {
      const controller = makeController({ serviceProbeUrls: singleContainerProbeUrls })
      const fetchFn = jest.fn().mockResolvedValue({ status: 200, json: async () => ({ status: 'ready', checks: {} }) })

      const result = await (controller as unknown as ProbeSpyTarget).probeAuthReadiness(fetchFn)

      expect(typeof (result as { responseTimeMs?: number }).responseTimeMs).toBe('number')
    })
  })

  describe('server-settings routes', () => {
    let dir: string
    let resolver: ServerSettingsResolver
    let logger: { info: jest.Mock }
    let workflowsService: WorkflowsService

    beforeEach(async () => {
      dir = await fs.mkdtemp(path.join(os.tmpdir(), 'srn-admin-settings-'))
      resolver = new ServerSettingsResolver(new ServerSettingsStore(path.join(dir, 'server-settings.json')), {
        assistant: { openaiApiKey: 'env-openai-key' },
        updateCheckUrl: 'https://env.update.example.com',
      })
      logger = { info: jest.fn() }
      workflowsService = new WorkflowsService({
        enabled: true,
        publicUrl: null,
        applicationPublicUrl: 'https://notes.srn.test',
        cookieDomain: '.srn.test',
      })
    })

    afterEach(async () => {
      jest.restoreAllMocks()
      await fs.rm(dir, { recursive: true, force: true })
    })

    const settingsController = (adminEmailDeliveryService?: AdminEmailDeliveryService) =>
      makeController({ serverSettingsResolver: resolver, logger, workflowsService, adminEmailDeliveryService })

    describe('access policies', () => {
      const policy = {
        id: '550e8400-e29b-41d4-a716-446655440000',
        name: 'Private policy name',
        enabled: true,
        everyone: false,
        users: ['550e8400-e29b-41d4-a716-446655440001'],
        groups: [],
        roles: ['CORE_USER'],
        domains: ['private.example'],
        deny: ['collaboration', 'liveSync'],
        limits: { aiRequests: 42, aiWeeklyTokens: 2147483647 },
      }
      const admin = () => responseWith([{ name: RoleName.NAMES.AdminUser }])
      const put = async (policies: unknown, previous: unknown = []) =>
        settingsController().setAccessPolicies({ body: { policies, previous } } as Request, admin())
      let file: string
      const open = () =>
        new ServerSettingsResolver(new ServerSettingsStore(file), { assistant: {}, updateCheckUrl: '' })

      beforeEach(() => {
        file = path.join(dir, 'server-settings.json')
        jest.replaceProperty(process, 'env', { ...process.env, SERVER_SETTINGS_PATH: file })
        resolver = open()
      })

      it('requires the admin role on both routes', async () => {
        await settingsController().getAccessPolicies({} as Request, responseWith([]))
        expect(statusMock).toHaveBeenCalledWith(403)
        await settingsController().setAccessPolicies(
          { body: { policies: [policy], previous: [] } } as Request,
          responseWith([]),
        )
        expect(statusMock).toHaveBeenCalledWith(403)
        expect(logger.info).not.toHaveBeenCalled()
        await expect(fs.stat(file)).rejects.toMatchObject({ code: 'ENOENT' })
      })

      it.each(['read', 'write'])('denies both routes to admin MCP tokens with %s access', async (access) => {
        const response = admin()
        response.locals.mcpScope = { access }
        await settingsController().getAccessPolicies({} as Request, response)
        await settingsController().setAccessPolicies({ body: { policies: [policy], previous: [] } } as Request, response)
        expect(statusMock.mock.calls).toEqual([[403], [403]])
        expect(logger.info).not.toHaveBeenCalled()
        await expect(fs.stat(file)).rejects.toMatchObject({ code: 'ENOENT' })
      })

      it('validates cross-realm JSON before checking the previous snapshot', async () => {
        const foreign = (value: unknown): unknown => runInNewContext('JSON.parse(text)', { text: JSON.stringify(value) })
        await put(foreign([policy]), foreign([]))
        expect(jsonMock).toHaveBeenCalledWith({ configured: true, policies: [policy] })
        await put(foreign([{ ...policy, deny: ['unknown'] }]), foreign([policy]))
        expect(statusMock).toHaveBeenCalledWith(400)
        await put(foreign([]), foreign([policy]))
        expect(jsonMock).toHaveBeenCalledWith({ configured: true, policies: [] })
      })

      it('accepts a request larger than the overlay when both snapshots individually fit', async () => {
        const domains = Array.from({ length: 100 }, (_, i) => i + '.' + 'x'.repeat(50) + '.test')
        const previous = Array.from({ length: 100 }, (_, i) => ({
          ...policy,
          id: '550e8400-e29b-41d4-a716-' + String(i).padStart(12, '0'),
          domains,
        }))
        const policies = previous.map((entry) => ({ ...entry, enabled: false }))
        expect(Buffer.byteLength(JSON.stringify({ previous, policies }))).toBeGreaterThan(1024 * 1024)
        await put(previous)
        expect(statusMock).not.toHaveBeenCalled()
        await put(policies, previous)
        expect(statusMock).not.toHaveBeenCalled()
        expect((await open().readAccessPolicies()).policies).toEqual(policies)
      })

      it('reports the local-only fallback as unconfigured and refuses writes', async () => {
        delete process.env.SERVER_SETTINGS_PATH
        resolver = open()
        await settingsController().getAccessPolicies({} as Request, admin())
        expect(jsonMock).toHaveBeenCalledWith({ configured: false, policies: [] })
        await put([policy])
        expect(statusMock).toHaveBeenCalledWith(503)
        expect(logger.info).not.toHaveBeenCalled()
        await expect(fs.stat(file)).rejects.toMatchObject({ code: 'ENOENT' })
      })

      it('round trips the shared overlay, preserves unrelated patches and audits names only', async () => {
        const response = admin()
        await settingsController().getAccessPolicies({} as Request, response)
        expect(response.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store')
        expect(jsonMock).toHaveBeenCalledWith({ policies: [], configured: true })
        await resolver.applyPatch({ editor: { hideSingleTab: true } })
        await put([policy])
        expect(jsonMock).toHaveBeenCalledWith({ policies: [policy], configured: true })
        expect(logger.info).toHaveBeenCalledWith('admin access policies updated', {
          audit: 'admin.access-policies.update',
          adminUuid: 'admin-1',
          changedSettings: ['accessPolicies'],
        })
        await open().applyPatch({ ai: { dailyRequestLimit: 75 } })
        expect(JSON.parse(await fs.readFile(file, 'utf8'))).toEqual({
          accessPolicies: [policy],
          editor: { hideSingleTab: true },
          ai: { dailyRequestLimit: 75 },
        })
        expect(JSON.stringify(await resolver.view())).not.toContain(policy.name)
        await settingsController().getAccessPolicies({} as Request, admin())
        expect(jsonMock).toHaveBeenCalledWith({ policies: [policy], configured: true })
        await put([], [Object.fromEntries(Object.entries(policy).reverse())])
        expect(jsonMock).toHaveBeenCalledWith({ policies: [], configured: true })
        expect(await open().readAccessPolicies()).toEqual({ policies: [], configured: true })
      })

      it('serializes competing writes across stores and rejects a stale previous list without rewriting', async () => {
        const other = { ...policy, name: 'Another policy' }
        const results = await Promise.all([
          resolver.replaceAccessPolicies([policy], []),
          open().replaceAccessPolicies([other], []),
        ])
        expect(results.sort()).toEqual(['conflict', 'updated'])
        const before = await fs.readFile(file, 'utf8')
        await put([])
        expect(statusMock).toHaveBeenCalledWith(409)
        expect(await fs.readFile(file, 'utf8')).toBe(before)
        expect(logger.info).not.toHaveBeenCalled()
      })

      it('rejects invalid policies, stale-check inputs, and unexpected fields before writing', async () => {
        const invalid = [
          { ...policy, everyone: true },
          { ...policy, limits: { aiRequests: 0 } },
          { ...policy, deny: [], limits: {} },
          { ...policy, deny: ['grant'] },
          { ...policy, domains: ['Private.Example'] },
          { ...policy, roles: ['duplicate', 'duplicate'] },
        ]
        for (const body of [
          { policies: [] },
          { policies: [], previous: [], extra: true },
          { policies: [], previous: [invalid[0]] },
          { policies: [policy, policy], previous: [] },
          ...invalid.map((entry) => ({ policies: [entry], previous: [] })),
        ]) {
          await settingsController().setAccessPolicies({ body } as Request, admin())
          expect(statusMock).toHaveBeenCalledWith(400)
        }
        await expect(fs.stat(file)).rejects.toMatchObject({ code: 'ENOENT' })
        expect(logger.info).not.toHaveBeenCalled()
      })

      it('never presents a damaged policy as empty or overwrites it', async () => {
        const raw = JSON.stringify({ accessPolicies: [{ ...policy, name: '' }] })
        await fs.writeFile(file, raw)
        await settingsController().getAccessPolicies({} as Request, admin())
        expect(statusMock).toHaveBeenCalledWith(503)
        await put([])
        expect(statusMock).toHaveBeenCalledWith(503)
        expect(await fs.readFile(file, 'utf8')).toBe(raw)
        expect(logger.info).not.toHaveBeenCalled()
      })

      it('refuses oversized shared settings without replacing the prior document', async () => {
        const domains = Array.from({ length: 100 }, (_, i) => i + '.' + 'x'.repeat(60) + '.' + 'y'.repeat(60) + '.test')
        const policies = Array.from({ length: 100 }, (_, i) => ({
          ...policy,
          id: '550e8400-e29b-41d4-a716-' + String(i).padStart(12, '0'),
          domains,
        }))
        await put(policies)
        expect(statusMock).toHaveBeenCalledWith(413)
        await expect(fs.stat(file)).rejects.toMatchObject({ code: 'ENOENT' })
      })
    })

    it('serves only public branding defaults without authentication or cache reuse', async () => {
      await resolver.applyPatch({ ai: { openaiApiKey: 'saved-private-key' } })
      const response = responseWith([])
      await settingsController().getBranding({} as Request, response)
      expect(response.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store')
      expect(jsonMock).toHaveBeenLastCalledWith({ name: 'Standard Red Notes', shortName: 'Red Notes' })
    })

    it('persists and fully replaces branding, then resets it without clearing other settings', async () => {
      const controller = settingsController()
      const admin = () => responseWith([{ name: RoleName.NAMES.AdminUser }])
      const put = async (body: object) => controller.setBranding({ body } as Request, admin())
      await resolver.applyPatch({ editor: { hideSingleTab: true } })
      const branding = {
        name: '  Studio Notes  ',
        shortName: 'Studio',
        lightLogo: '/assets/logo.svg',
        darkLogo: 'https://cdn.example.test/render?appearance=dark',
        lightFavicon: '/images/favicon',
        darkFavicon: 'https://cdn.example.test/fav.ico',
        lightAppIcon: '/icons/installation.png',
        darkAppIcon: '/icons/installation-dark.svg',
        lightAccent: '#bb2244',
        darkAccent: '#FEADC4',
      }
      await put(branding)
      expect(jsonMock).toHaveBeenLastCalledWith({ ...branding, name: 'Studio Notes', lightAccent: '#BB2244' })
      const persisted = new ServerSettingsStore(path.join(dir, 'server-settings.json'))
      expect((await persisted.read()).branding).toEqual({ ...branding, name: 'Studio Notes', lightAccent: '#BB2244' })
      expect(logger.info).toHaveBeenLastCalledWith(
        'admin instance branding updated',
        expect.objectContaining({ audit: 'admin.branding.update' }),
      )

      await put({ name: 'Replacement' })
      await controller.getBranding({} as Request, responseWith([]))
      expect(jsonMock).toHaveBeenLastCalledWith({ name: 'Replacement', shortName: 'Red Notes' })

      await put({})
      expect(jsonMock).toHaveBeenLastCalledWith({ name: 'Standard Red Notes', shortName: 'Red Notes' })
      expect(await persisted.read()).toEqual({ editor: { hideSingleTab: true } })
    })

    it('serves an unauthenticated, non-cacheable install manifest with an unchanging root identity', async () => {
      const controller = settingsController()
      const response = responseWith([])
      await controller.getBrandingManifest({ query: {} } as Request, response)
      expect(response.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store')
      expect(response.setHeader).toHaveBeenCalledWith('Content-Type', 'application/manifest+json')
      expect(jsonMock).toHaveBeenLastCalledWith(
        expect.objectContaining({
          name: 'Standard Red Notes',
          short_name: 'Red Notes',
          id: '/',
          scope: '/',
          start_url: '/',
          display: 'standalone',
          icons: [
            { src: '/favicon/android-chrome-192x192.png', sizes: '192x192', type: 'image/png' },
            {
              src: '/favicon/android-chrome-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any maskable',
            },
          ],
        }),
      )
      await controller.getBrandingManifest({ query: { theme: 'dark' } } as unknown as Request, response)
      expect(jsonMock).toHaveBeenLastCalledWith(
        expect.objectContaining({
          id: '/',
          scope: '/',
          start_url: '/',
          theme_color: '#20191E',
          background_color: '#20191E',
          icons: [
            { src: '/favicon/android-chrome-192x192-dark.png', sizes: '192x192', type: 'image/png' },
            {
              src: '/favicon/android-chrome-512x512-dark.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any maskable',
            },
          ],
        }),
      )
    })

    it('uses the specific appearance install icon independently of favicon, logo, or the other appearance', async () => {
      const controller = settingsController()
      await resolver.replaceBranding({
        name: 'Studio Notes',
        shortName: 'Studio',
        darkLogo: '/assets/logo.svg',
        darkFavicon: '/assets/favicon.ico',
        darkAppIcon: 'https://cdn.example.test/app.svg?version=1',
        lightAppIcon: '/icon?source=file.svg',
        darkAccent: '#feadc4',
      })
      await controller.getBrandingManifest({ query: {} } as Request, responseWith([]))
      expect(jsonMock).toHaveBeenLastCalledWith(
        expect.objectContaining({
          name: 'Studio Notes',
          short_name: 'Studio',
          theme_color: '#FFFFFF',
          icons: [{ src: '/icon?source=file.svg', sizes: '192x192 512x512', purpose: 'any' }],
        }),
      )
      await controller.getBrandingManifest({ query: { theme: 'dark' } } as unknown as Request, responseWith([]))
      expect(jsonMock).toHaveBeenLastCalledWith(
        expect.objectContaining({
          theme_color: '#FEADC4',
          icons: [
            { src: 'https://cdn.example.test/app.svg?version=1', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
          ],
        }),
      )
      await resolver.replaceBranding({ lightAppIcon: '/light.png' })
      await controller.getBrandingManifest({ query: { theme: 'dark' } } as unknown as Request, responseWith([]))
      expect(jsonMock).toHaveBeenLastCalledWith(
        expect.objectContaining({
          icons: expect.arrayContaining([expect.objectContaining({ src: '/favicon/android-chrome-512x512-dark.png' })]),
        }),
      )
    })

    it('serves the requested install description and language with the same app identity', async () => {
      const controller = settingsController()
      const response = responseWith([])
      await controller.getBrandingManifest({ query: { locale: 'ar' } } as unknown as Request, response)
      expect(response.setHeader).toHaveBeenLastCalledWith('Content-Language', 'ar')
      expect(jsonMock).toHaveBeenLastCalledWith(
        expect.objectContaining({
          id: '/',
          lang: 'ar',
          dir: 'rtl',
          description: 'تطبيق ملاحظات مشفّر مصمّم أساسًا للاستضافة الذاتية للملاحظات والمستندات والملفات الخاصة.',
        }),
      )
      await controller.getBrandingManifest({ query: { locale: 'constructor' } } as unknown as Request, response)
      expect(response.setHeader).toHaveBeenLastCalledWith('Content-Language', 'en-US')
    })

    it('denies branding changes without the admin role', async () => {
      await settingsController().setBranding(
        { body: { name: 'Denied' } } as Request,
        responseWith([{ name: RoleName.NAMES.CoreUser }]),
      )
      expect(statusMock).toHaveBeenCalledWith(403)
      expect(await resolver.resolveBranding()).toEqual({ name: 'Standard Red Notes', shortName: 'Red Notes' })
    })

    it.each([
      null,
      [],
      { unexpected: 'field' },
      { name: '' },
      { name: 'a'.repeat(81) },
      { shortName: null },
      { shortName: 'a'.repeat(33) },
      { darkAccent: '#123' },
      { darkLogo: 'data:image/svg+xml,<svg/>' },
      { darkLogo: '<svg/>' },
      { darkLogo: 'http://example.test/mark.png' },
      { darkLogo: 'https://token@example.test/mark.png' },
      { darkLogo: 'https://@example.test/mark.png' },
      { darkAppIcon: 'javascript:alert(1)' },
      { lightFavicon: '//example.test/mark.ico' },
      { lightFavicon: '/\\example.test/mark.ico' },
      { lightFavicon: '/%5cexample.test/mark.ico' },
      { lightFavicon: '/%2fexample.test/mark.ico' },
      { lightFavicon: 'https:///example.test/mark.ico' },
      { lightFavicon: 'https://example.test/mark.ico#fragment' },
      { lightFavicon: '/%0aexample.test/mark.ico' },
      { lightFavicon: `/${'x'.repeat(2048)}` },
    ])('rejects invalid branding %j with no persisted change', async (body) => {
      await settingsController().setBranding({ body } as Request, responseWith([{ name: RoleName.NAMES.AdminUser }]))
      expect(statusMock).toHaveBeenCalledWith(400)
      expect(await resolver.resolveBranding()).toEqual({ name: 'Standard Red Notes', shortName: 'Red Notes' })
    })

    it('applies and clears survivor policies at server and account scope without exposing the overrides', async () => {
      const controller = settingsController()
      const userUuid = '92baf048-f44a-462c-902b-07440aec0344'
      const admin = () => responseWith([{ name: RoleName.NAMES.AdminUser }])
      const account = (uuid: string) => {
        const response = responseWith([{ name: RoleName.NAMES.CoreUser }])
        response.locals.user = { uuid }
        return response
      }
      const request = (body?: unknown) => ({ params: { userUuid }, body }) as Request
      await controller.getEditorPolicy({} as Request, account(userUuid))
      expect(jsonMock).toHaveBeenCalledWith(expect.objectContaining({ showMissingSurvivorAlert: undefined }))

      await controller.setUserEditorPolicy(request({ showMissingSurvivorAlert: true }), account(userUuid))
      expect(statusMock).toHaveBeenCalledWith(403)
      await controller.getUserEditorPolicy(request(), account(userUuid))
      expect(statusMock).toHaveBeenCalledWith(403)
      await controller.setUserEditorPolicy(request({ contactDiscovery: true }), admin())
      expect(statusMock).toHaveBeenCalledWith(400)

      await controller.setServerSettings({ body: { editor: { showMissingSurvivorAlert: false } } } as Request, admin())
      await controller.setUserEditorPolicy(request({ showMissingSurvivorAlert: true, hideSingleTab: false }), admin())
      expect(jsonMock).toHaveBeenCalledWith({ showMissingSurvivorAlert: true, hideSingleTab: false })
      await controller.getUserEditorPolicy(request(), admin())
      expect(jsonMock).toHaveBeenCalledWith({ showMissingSurvivorAlert: true, hideSingleTab: false })

      await controller.getEditorPolicy({} as Request, account(userUuid))
      expect(jsonMock).toHaveBeenCalledWith(expect.objectContaining({ showMissingSurvivorAlert: true }))
      expect(jsonMock.mock.calls[0][0]).not.toHaveProperty('instanceAppearance')
      await controller.getEditorPolicy({} as Request, account('another-account'))
      expect(jsonMock).toHaveBeenCalledWith(expect.objectContaining({ showMissingSurvivorAlert: false }))

      const adminWithOverride = admin()
      adminWithOverride.locals.user = { uuid: userUuid }
      await controller.getEditorPolicy({} as Request, adminWithOverride)
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({
          showMissingSurvivorAlert: true,
          instanceAppearance: expect.objectContaining({ showMissingSurvivorAlert: false }),
        }),
      )

      await controller.setUserEditorPolicy(request({ showMissingSurvivorAlert: null }), admin())
      expect(jsonMock).toHaveBeenCalledWith({ hideSingleTab: false })
      await controller.getEditorPolicy({} as Request, account(userUuid))
      expect(jsonMock).toHaveBeenCalledWith(expect.objectContaining({ showMissingSurvivorAlert: false }))
    })

    it('persists, validates and independently clears trash alert defaults for accounts', async () => {
      const controller = settingsController()
      const save = (editor: unknown) =>
        controller.setServerSettings({ body: { editor } } as Request, responseWith([{ name: RoleName.NAMES.AdminUser }]))
      await save({ trashAlertItems: 0, trashAlertMiB: 120 })
      await controller.getEditorPolicy({} as Request, responseWith([{ name: RoleName.NAMES.CoreUser }]))
      expect(jsonMock).toHaveBeenLastCalledWith(expect.objectContaining({ trashAlertItems: 0, trashAlertMiB: 120 }))
      for (const value of [-1, 0.1, '12', false, 1_000_001]) {
        statusMock.mockClear()
        await save({ trashAlertItems: 22, trashAlertMiB: value })
        expect(statusMock).toHaveBeenCalledWith(400)
      }
      expect(await resolver.resolveEditorPolicy()).toEqual({ trashAlertItems: 0, trashAlertMiB: 120 })
      await save({ trashAlertItems: null })
      expect(await resolver.resolveEditorPolicy()).toEqual({ trashAlertMiB: 120 })
    })

    it('serves the current multi-cursor policy to accounts, including the default after an admin clears it', async () => {
      const controller = settingsController()
      const read = async (expected: boolean) => {
        const response = responseWith([{ name: RoleName.NAMES.CoreUser }])
        await controller.getEditorPolicy({} as Request, response)
        expect(response.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store')
        expect(jsonMock).toHaveBeenCalledWith(expect.objectContaining({ localMultiCursorEnabled: expected }))
      }
      await read(true)
      for (const value of [false, true, false, null]) {
        await controller.setServerSettings(
          { body: { editor: { localMultiCursorEnabled: value } } } as Request,
          responseWith([{ name: RoleName.NAMES.AdminUser }]),
        )
        await read(value ?? true)
      }
      expect(await resolver.resolveEditorPolicy()).toEqual({})
    })

    it('lets the admin force either loading style and clear the override for accounts', async () => {
      const controller = settingsController()
      for (const useSkeletonLoaders of [false, true, null]) {
        await controller.setServerSettings(
          { body: { editor: { useSkeletonLoaders } } } as Request,
          responseWith([{ name: RoleName.NAMES.AdminUser }]),
        )
        await controller.getEditorPolicy({} as Request, responseWith([{ name: RoleName.NAMES.CoreUser }]))
        expect(jsonMock).toHaveBeenLastCalledWith(
          expect.objectContaining({ useSkeletonLoaders: useSkeletonLoaders ?? undefined }),
        )
      }
      expect(await resolver.resolveEditorPolicy()).toEqual({})
    })

    it('keeps contact discovery pictures disabled until an admin explicitly allows them', async () => {
      const controller = settingsController()
      const read = async (allowed: boolean) => {
        await controller.getEditorPolicy({} as Request, responseWith([{ name: RoleName.NAMES.CoreUser }]))
        expect(jsonMock).toHaveBeenLastCalledWith(expect.objectContaining({ allowContactDiscoveryAvatars: allowed }))
      }
      await read(false)
      for (const allowContactDiscoveryAvatars of [true, null]) {
        await controller.setServerSettings(
          { body: { editor: { allowContactDiscoveryAvatars } } } as Request,
          responseWith([{ name: RoleName.NAMES.AdminUser }]),
        )
        await read(allowContactDiscoveryAvatars === true)
      }
    })

    it('lets administrators show legacy note types, hide them, or defer to the user', async () => {
      const controller = settingsController()
      for (const showLegacyNoteTypes of [true, false, null]) {
        await controller.setServerSettings(
          { body: { editor: { showLegacyNoteTypes } } } as Request,
          responseWith([{ name: RoleName.NAMES.AdminUser }]),
        )
        await controller.getEditorPolicy({} as Request, responseWith([{ name: RoleName.NAMES.CoreUser }]))
        expect(jsonMock).toHaveBeenLastCalledWith(
          expect.objectContaining({ showLegacyNoteTypes: showLegacyNoteTypes ?? undefined }),
        )
      }
    })

    it.each(['formBuilderEnabled', 'notesPanelEnabled'])(
      'supports instance and per-account %s policies and restores inheritance',
      async (key) => {
        const controller = settingsController()
        const userUuid = '00000000-0000-4000-8000-000000000001'
        const admin = () => responseWith([{ name: RoleName.NAMES.AdminUser }])
        const read = async (expected: boolean | undefined) => {
          const response = responseWith([{ name: RoleName.NAMES.CoreUser }])
          response.locals.user = { uuid: userUuid }
          await controller.getEditorPolicy({} as Request, response)
          expect(jsonMock).toHaveBeenLastCalledWith(expect.objectContaining({ [key]: expected }))
        }
        await read(undefined)
        await controller.setServerSettings({ body: { editor: { [key]: true } } } as Request, admin())
        await read(true)
        for (const [value, expected] of [
          [false, false],
          [null, true],
        ] as const) {
          await controller.setUserEditorPolicy(
            { params: { userUuid }, body: { [key]: value } } as unknown as Request,
            admin(),
          )
          await read(expected)
        }
        await controller.setServerSettings({ body: { editor: { [key]: null } } } as Request, admin())
        await read(undefined)
      },
    )

    it.each([
      'localMultiCursorEnabled',
      'useSkeletonLoaders',
      'allowContactDiscoveryAvatars',
      'showLegacyNoteTypes',
      'formBuilderEnabled',
      'notesPanelEnabled',
    ])('rejects unauthorized and malformed %s policy changes before persistence', async (policy) => {
      const controller = settingsController()
      await controller.setServerSettings(
        { body: { editor: { [policy]: false } } } as Request,
        responseWith([{ name: RoleName.NAMES.CoreUser }]),
      )
      expect(statusMock).toHaveBeenCalledWith(403)
      await controller.setServerSettings(
        { body: { editor: { [policy]: 'false' } } } as Request,
        responseWith([{ name: RoleName.NAMES.AdminUser }]),
      )
      expect(statusMock).toHaveBeenCalledWith(400)
      expect(await resolver.resolveEditorPolicy()).toEqual({})
    })

    it('persists revision caps and scoped user overrides through the admin route', async () => {
      const user = '00000000-0000-4000-8000-000000000001'
      await settingsController().setServerSettings(
        {
          body: {
            revisions: {
              maxCountPerItem: 200,
              retentionDays: 900,
              maxCountPerUser: 5000,
              maxCountTotal: 10000,
              maxBytesPerUser: 1048576,
              maxBytesTotal: 10485760,
              users: { [user]: { maxCount: 50, maxBytes: 1024 } },
            },
          },
        } as unknown as Request,
        responseWith([{ name: RoleName.NAMES.AdminUser }]),
      )
      expect((await resolver.view()).settings.revisions).toMatchObject({
        maxCountPerItem: 200,
        retentionDays: 900,
        maxCountPerUser: 5000,
        maxBytesTotal: 10485760,
        users: { [user]: { maxCount: 50, maxBytes: 1024 } },
      })
      await settingsController().setServerSettings(
        { body: { revisions: { users: { [user]: null } } } } as unknown as Request,
        responseWith([{ name: RoleName.NAMES.AdminUser }]),
      )
      expect((await resolver.view()).settings.revisions.users).toEqual({})
    })

    it.each([
      { maxCountPerItem: -1 },
      { retentionDays: 1.5 },
      { maxBytesTotal: '100' },
      { unknown: 20 },
      { users: { invalid: { maxCount: 5 } } },
    ])('rejects invalid revision caps %p', async (revisions) => {
      await settingsController().setServerSettings(
        { body: { revisions } } as unknown as Request,
        responseWith([{ name: RoleName.NAMES.AdminUser }]),
      )
      expect(statusMock).toHaveBeenCalledWith(400)
      expect((await resolver.view()).settings.revisions).toMatchObject({
        maxCountPerItem: 200,
        retentionDays: 900,
        users: {},
      })
    })

    it('rejects a non-admin requestor with 403 on both GET and PUT', async () => {
      await settingsController().getServerSettings({} as Request, responseWith([{ name: RoleName.NAMES.CoreUser }]))
      expect(statusMock).toHaveBeenCalledWith(403)

      await settingsController().setServerSettings(
        { body: { ai: { anthropicApiKey: 'x' } } } as unknown as Request,
        responseWith([{ name: RoleName.NAMES.CoreUser }]),
      )
      expect(statusMock).toHaveBeenCalledWith(403)
      expect((await resolver.resolveAssistantConfig()).anthropicApiKey).toBeUndefined()
    })

    it('degrades to 503 when the resolver is not wired', async () => {
      await makeController().getServerSettings({} as Request, responseWith([{ name: RoleName.NAMES.AdminUser }]))
      expect(statusMock).toHaveBeenCalledWith(503)
    })

    it('GET returns the masked view (configured booleans, NEVER key material) with sources', async () => {
      await resolver.applyPatch({ ai: { anthropicApiKey: 'persisted-secret' } })

      await settingsController().getServerSettings({} as Request, responseWith([{ name: RoleName.NAMES.AdminUser }]))

      const payload = jsonMock.mock.calls[0][0]
      expect(JSON.stringify(payload)).not.toContain('persisted-secret')
      expect(JSON.stringify(payload)).not.toContain('env-openai-key')
      expect(payload.settings.ai).toMatchObject({ anthropicConfigured: true, openaiConfigured: true })
      expect(payload.sources).toMatchObject({
        'ai.anthropicApiKey': 'persisted',
        'ai.openaiApiKey': 'env',
        'updateCheck.url': 'env',
        'nextcloudBackups.enabled': 'default',
      })
    })

    it('PUT persists a write-only email password, preserves it on partial updates, and never returns or audits it', async () => {
      const password = 'smtp-write-only-secret'
      await settingsController().setServerSettings(
        {
          body: {
            emailDelivery: {
              host: 'smtp.example.com',
              port: 587,
              username: 'mailer',
              password,
              from: 'notes@example.com',
              tlsMode: 'starttls',
            },
          },
        } as unknown as Request,
        responseWith([{ name: RoleName.NAMES.AdminUser }]),
      )

      expect((await resolver.resolveEmailDeliveryConfig()).password).toBe(password)
      expect(JSON.stringify(jsonMock.mock.calls)).not.toContain(password)
      expect(JSON.stringify(logger.info.mock.calls)).not.toContain(password)

      await settingsController().setServerSettings(
        { body: { emailDelivery: { host: 'smtp2.example.com' } } } as unknown as Request,
        responseWith([{ name: RoleName.NAMES.AdminUser }]),
      )
      expect(await resolver.resolveEmailDeliveryConfig()).toMatchObject({
        host: 'smtp2.example.com',
        password,
      })
      expect(jsonMock.mock.calls[0][0].settings.emailDelivery).toMatchObject({
        passwordConfigured: true,
        configured: true,
      })
      expect(jsonMock.mock.calls[0][0].settings.emailDelivery).not.toHaveProperty('password')
    })

    it('PUT rejects header injection, unpaired credentials, and insecure unresolved/public relays', async () => {
      for (const body of [
        {
          emailDelivery: {
            host: 'smtp.example.com\r\nX-Bad: yes',
            from: 'notes@example.com',
            tlsMode: 'starttls',
          },
        },
        {
          emailDelivery: {
            host: 'smtp.example.com',
            username: 'unpaired',
            from: 'notes@example.com',
            tlsMode: 'starttls',
          },
        },
        {
          emailDelivery: { host: 'mail-relay', from: 'notes@example.com', tlsMode: 'insecure' },
        },
      ]) {
        await settingsController().setServerSettings(
          { body } as unknown as Request,
          responseWith([{ name: RoleName.NAMES.AdminUser }]),
        )
        expect(statusMock).toHaveBeenCalledWith(400)
      }
      expect((await resolver.resolveEmailDeliveryConfig()).host).toBe('')
    })

    it('test delivery is admin-only and returns a redacted failure without recipient or provider details', async () => {
      const sendTest = jest
        .spyOn(EmailProvider.prototype, 'sendTest')
        .mockResolvedValue({ ok: false, reason: '550 raw-provider-detail' })
      const recipient = 'operator-secret@example.com'

      await settingsController().testEmailDelivery(
        { body: { recipient } } as unknown as Request,
        responseWith([{ name: RoleName.NAMES.CoreUser }]),
      )
      expect(statusMock).toHaveBeenCalledWith(403)
      expect(sendTest).not.toHaveBeenCalled()

      await settingsController().testEmailDelivery(
        { body: { recipient, locale: 'pt-PT' } } as unknown as Request,
        responseWith([{ name: RoleName.NAMES.AdminUser }]),
      )
      expect(statusMock).toHaveBeenCalledWith(502)
      expect(sendTest).toHaveBeenCalledWith(recipient, 'pt-PT')
      expect(JSON.stringify(jsonMock.mock.calls)).not.toContain(recipient)
      expect(JSON.stringify(jsonMock.mock.calls)).not.toContain('raw-provider-detail')
      expect(JSON.stringify(logger.info.mock.calls)).not.toContain(recipient)
      expect(JSON.stringify(logger.info.mock.calls)).not.toContain('raw-provider-detail')
      expect(logger.info).toHaveBeenLastCalledWith(
        'admin email-delivery test completed',
        expect.objectContaining({ audit: 'admin.email-delivery.test', outcome: 'failed' }),
      )
    })

    it('rejects unsupported test email locales before attempting delivery', async () => {
      const sendTest = jest.spyOn(EmailProvider.prototype, 'sendTest')
      await settingsController().testEmailDelivery(
        { body: { recipient: 'operator@example.com', locale: 'unsupported' } } as unknown as Request,
        responseWith([{ name: RoleName.NAMES.AdminUser }]),
      )
      expect(statusMock).toHaveBeenCalledWith(400)
      expect(sendTest).not.toHaveBeenCalled()
    })

    it('dispatches the stable test route through the selected advanced relay without leaking the recipient', async () => {
      const advanced = {
        testDelivery: jest.fn().mockResolvedValue({
          accepted: true,
          relayId: 'ses-primary',
          relayKind: 'aws-ses',
          outcome: 'sent',
        }),
      } as unknown as AdminEmailDeliveryService
      const recipient = 'operator-secret@example.com'

      await settingsController(advanced).testEmailDelivery(
        { body: { recipient, relayId: 'ses-primary', locale: 'ja' } } as unknown as Request,
        responseWith([{ name: RoleName.NAMES.AdminUser }]),
      )

      expect(advanced.testDelivery).toHaveBeenCalledWith({ recipient, relayId: 'ses-primary', locale: 'ja' })
      expect(jsonMock).toHaveBeenCalledWith({
        accepted: true,
        relayId: 'ses-primary',
        relayKind: 'aws-ses',
        outcome: 'sent',
      })
      expect(JSON.stringify(logger.info.mock.calls)).not.toContain(recipient)
      expect(logger.info).toHaveBeenLastCalledWith(
        'admin email-delivery test completed',
        expect.objectContaining({ audit: 'admin.email-delivery.test', outcome: 'sent' }),
      )
    })

    it('GET warns about an ignored legacy inline Codex token and PUT removes it without exposing it', async () => {
      const legacySecret = 'LEGACY_PLAINTEXT_SUBSCRIPTION_SECRET'
      const profile = {
        id: 'legacy-codex',
        name: 'Legacy Codex',
        provider: 'codex-subscription' as const,
        enabled: true,
      }
      await resolver.applyPatch({ ai: { profiles: [{ ...profile, apiKey: legacySecret }] } })

      await settingsController().getServerSettings({} as Request, responseWith([{ name: RoleName.NAMES.AdminUser }]))

      const getPayload = jsonMock.mock.calls[0][0]
      expect(JSON.stringify(getPayload)).not.toContain(legacySecret)
      expect(getPayload.settings.ai.profiles).toEqual([
        expect.objectContaining({
          id: profile.id,
          keyConfigured: false,
          legacyInlineCredentialIgnored: true,
        }),
      ])

      await settingsController().setServerSettings(
        { body: { ai: { profiles: [profile] } } } as unknown as Request,
        responseWith([{ name: RoleName.NAMES.AdminUser }]),
      )

      expect(await resolver.getPersistedAiProfiles()).toEqual([profile])
      const putPayload = jsonMock.mock.calls[0][0]
      expect(JSON.stringify(putPayload)).not.toContain(legacySecret)
      expect(putPayload.settings.ai.profiles).toEqual([
        expect.objectContaining({
          id: profile.id,
          keyConfigured: false,
          legacyInlineCredentialIgnored: false,
        }),
      ])
      expect(JSON.stringify(logger.info.mock.calls)).not.toContain(legacySecret)
    })

    it('PUT rejects a new inline Codex token without persisting or logging it', async () => {
      const secret = 'NEW_PLAINTEXT_SUBSCRIPTION_SECRET'

      await settingsController().setServerSettings(
        {
          body: {
            ai: {
              profiles: [
                {
                  id: 'codex',
                  name: 'Codex',
                  provider: 'codex-subscription',
                  enabled: true,
                  apiKey: secret,
                },
              ],
            },
          },
        } as unknown as Request,
        responseWith([{ name: RoleName.NAMES.AdminUser }]),
      )

      expect(statusMock).toHaveBeenCalledWith(400)
      expect(await resolver.getPersistedAiProfiles()).toBeUndefined()
      expect(JSON.stringify(jsonMock.mock.calls)).not.toContain(secret)
      expect(JSON.stringify(logger.info.mock.calls)).not.toContain(secret)
    })

    it('PUT validates: bad URL, negative limit, empty key and empty body are 400s that persist nothing', async () => {
      const cases = [
        { updateCheck: { url: 'not-a-url' } },
        { ai: { openaiBaseUrl: 'ftp://nope.example.com' } },
        { ai: { dailyRequestLimit: -1 } },
        { ai: { dailyRequestLimit: 1.5 } },
        { ai: { anthropicApiKey: '' } },
        { nextcloudBackups: { enabled: 'yes' } },
        {},
      ]
      for (const body of cases) {
        await settingsController().setServerSettings(
          { body } as unknown as Request,
          responseWith([{ name: RoleName.NAMES.AdminUser }]),
        )
        expect(statusMock).toHaveBeenCalledWith(400)
      }
      expect(await resolver.resolveUpdateCheckUrl()).toEqual('https://env.update.example.com')
      expect(logger.info).not.toHaveBeenCalled()
    })

    it('PUT persists a partial patch (persisted WINS over env), audit-logs NAMES only, and returns the view', async () => {
      await settingsController().setServerSettings(
        {
          body: {
            ai: { anthropicApiKey: 'sk-new-secret', dailyRequestLimit: 25 },
            updateCheck: { url: 'https://persisted.update.example.com' },
            nextcloudBackups: { enabled: true },
          },
        } as unknown as Request,
        responseWith([{ name: RoleName.NAMES.AdminUser }]),
      )

      // Precedence: the persisted values now win over env on the next resolve.
      expect((await resolver.resolveAssistantConfig()).anthropicApiKey).toEqual('sk-new-secret')
      expect(await resolver.resolveUpdateCheckUrl()).toEqual('https://persisted.update.example.com')
      expect(await resolver.resolveNextcloudBackupsEnabled()).toBe(true)

      // Audit line: setting NAMES only — never values.
      expect(logger.info).toHaveBeenCalledWith(
        'admin server-settings updated',
        expect.objectContaining({
          audit: 'admin.server-settings.update',
          adminUuid: 'admin-1',
          changedSettings: [
            'ai.anthropicApiKey',
            'ai.dailyRequestLimit',
            'updateCheck.url',
            'nextcloudBackups.enabled',
          ],
        }),
      )
      expect(JSON.stringify(logger.info.mock.calls)).not.toContain('sk-new-secret')

      // The response is the masked GET view.
      const payload = jsonMock.mock.calls[0][0]
      expect(JSON.stringify(payload)).not.toContain('sk-new-secret')
      expect(payload.settings.ai).toMatchObject({ anthropicConfigured: true, dailyRequestLimit: 25 })
      expect(payload.settings.updateCheck).toEqual({ url: 'https://persisted.update.example.com' })
      expect(payload.settings.nextcloudBackups).toEqual({ enabled: true })
    })

    it('PUT validates the registration policy: bad role, bad mode and bad list are 400s that persist nothing', async () => {
      const cases = [
        { registration: { defaultRole: 'ADMIN_USER' } },
        { registration: { defaultRole: 'NOT_A_ROLE' } },
        { registration: { domainMode: 'sometimes' } },
        { registration: { domainList: 'example.com' } },
        { registration: { domainList: [1, 2] } },
      ]
      for (const body of cases) {
        await settingsController().setServerSettings(
          { body } as unknown as Request,
          responseWith([{ name: RoleName.NAMES.AdminUser }]),
        )
        expect(statusMock).toHaveBeenCalledWith(400)
      }
      expect((await resolver.resolveRegistrationConfig()).defaultRole).toEqual('CORE_USER')
    })

    it('PUT persists the registration policy (normalizing the domain list) and auth resolves it', async () => {
      await settingsController().setServerSettings(
        {
          body: {
            registration: {
              defaultRole: 'PRO_USER',
              domainMode: 'allowlist',
              domainList: ['Company.com', 'company.com', '@partner.com'],
            },
          },
        } as unknown as Request,
        responseWith([{ name: RoleName.NAMES.AdminUser }]),
      )

      expect(await resolver.resolveRegistrationConfig()).toEqual({
        defaultRole: 'PRO_USER',
        domainMode: 'allowlist',
        domainList: ['company.com', 'partner.com'],
        ...confirmationDefaults,
        ...signupCapDefaults,
        ...signupControlDefaults,
      })
      expect(logger.info).toHaveBeenCalledWith(
        'admin server-settings updated',
        expect.objectContaining({
          changedSettings: ['registration.defaultRole', 'registration.domainMode', 'registration.domainList'],
        }),
      )
    })

    it('PUT persists email confirmation settings and rejects a bad gating mode / base URL', async () => {
      // Bad gating + bad base URL must 400 and persist nothing.
      for (const bad of [
        { registration: { emailConfirmationGating: 'nope' } },
        { registration: { emailConfirmationBaseUrl: 'notaurl' } },
      ]) {
        statusMock.mockClear()
        await settingsController().setServerSettings(
          { body: bad } as unknown as Request,
          responseWith([{ name: RoleName.NAMES.AdminUser }]),
        )
        expect(statusMock).toHaveBeenCalledWith(400)
      }
      expect((await resolver.resolveRegistrationConfig()).emailConfirmationEnabled).toBe(false)

      // A valid payload persists and auth resolves it.
      await settingsController().setServerSettings(
        {
          body: {
            registration: {
              emailConfirmationEnabled: true,
              emailConfirmationGating: 'warn',
              emailConfirmationBaseUrl: 'https://notes.example.com',
              emailConfirmationSubject: 'Verify',
            },
          },
        } as unknown as Request,
        responseWith([{ name: RoleName.NAMES.AdminUser }]),
      )
      const resolved = await resolver.resolveRegistrationConfig()
      expect(resolved.emailConfirmationEnabled).toBe(true)
      expect(resolved.emailConfirmationGating).toBe('warn')
      expect(resolved.emailConfirmationBaseUrl).toBe('https://notes.example.com')
      expect(resolved.emailConfirmationSubject).toBe('Verify')
    })

    it('PUT validates signup caps: out-of-range / non-integer values are 400s that persist nothing', async () => {
      for (const bad of [
        { registration: { signupsPerIpMax: -1 } },
        { registration: { signupsPerIpMax: 1.5 } },
        { registration: { signupsPerIpMax: 100001 } },
        { registration: { signupsPerIpWindowHours: 0 } },
        { registration: { signupsPerIpWindowHours: 169 } },
        { registration: { signupsPerWeekMax: 1000001 } },
        { registration: { signupsPerDeviceWindowHours: 0 } },
        { registration: { signupsPerDeviceMax: 'lots' } },
      ]) {
        statusMock.mockClear()
        await settingsController().setServerSettings(
          { body: bad } as unknown as Request,
          responseWith([{ name: RoleName.NAMES.AdminUser }]),
        )
        expect(statusMock).toHaveBeenCalledWith(400)
      }
      const resolved = await resolver.resolveRegistrationConfig()
      expect(resolved.signupsPerIpMax).toBe(0)
      expect(resolved.signupsPerWeekMax).toBe(0)
      expect(logger.info).not.toHaveBeenCalled()
    })

    it('PUT persists valid signup caps (audit NAMES only) and auth resolves them; null clears', async () => {
      await settingsController().setServerSettings(
        {
          body: {
            registration: {
              signupsPerIpMax: 10,
              signupsPerIpWindowHours: 6,
              signupsPerWeekMax: 500,
              signupsPerDeviceMax: 2,
              signupsPerDeviceWindowHours: 48,
            },
          },
        } as unknown as Request,
        responseWith([{ name: RoleName.NAMES.AdminUser }]),
      )

      expect(await resolver.resolveRegistrationConfig()).toMatchObject({
        signupsPerIpMax: 10,
        signupsPerIpWindowHours: 6,
        signupsPerWeekMax: 500,
        signupsPerDeviceMax: 2,
        signupsPerDeviceWindowHours: 48,
      })
      expect(logger.info).toHaveBeenCalledWith(
        'admin server-settings updated',
        expect.objectContaining({
          changedSettings: [
            'registration.signupsPerIpMax',
            'registration.signupsPerIpWindowHours',
            'registration.signupsPerWeekMax',
            'registration.signupsPerDeviceMax',
            'registration.signupsPerDeviceWindowHours',
          ],
        }),
      )

      // null clears a persisted cap → resolves back to the unlimited default.
      await settingsController().setServerSettings(
        { body: { registration: { signupsPerIpMax: null } } } as unknown as Request,
        responseWith([{ name: RoleName.NAMES.AdminUser }]),
      )
      expect((await resolver.resolveRegistrationConfig()).signupsPerIpMax).toBe(0)
    })

    it('PUT validates invite-URL signup control: bad boolean/int/datetime values are 400s that persist nothing', async () => {
      for (const bad of [
        { registration: { inviteOnly: 'yes' } },
        { registration: { approvalRequired: 1 } },
        { registration: { maxTotalAccounts: -1 } },
        { registration: { maxTotalAccounts: 1.5 } },
        { registration: { maxTotalAccounts: 1000001 } },
        { registration: { invitesPerUser: 100001 } },
        { registration: { signupsOpenAt: 'not-a-date' } },
        { registration: { signupsCloseAt: 12345 } },
      ]) {
        statusMock.mockClear()
        await settingsController().setServerSettings(
          { body: bad } as unknown as Request,
          responseWith([{ name: RoleName.NAMES.AdminUser }]),
        )
        expect(statusMock).toHaveBeenCalledWith(400)
      }
      const resolved = await resolver.resolveRegistrationConfig()
      expect(resolved.inviteOnly).toBe(false)
      expect(resolved.maxTotalAccounts).toBe(0)
      expect(resolved.signupsOpenAt).toBeNull()
      expect(logger.info).not.toHaveBeenCalled()
    })

    it('PUT persists invite-URL signup control (normalizing the window to UTC), audit NAMES only, view shows source', async () => {
      await settingsController().setServerSettings(
        {
          body: {
            registration: {
              inviteOnly: true,
              approvalRequired: true,
              maxTotalAccounts: 250,
              invitesPerUser: 3,
              signupsOpenAt: '2030-01-01T00:00:00+02:00',
              signupsCloseAt: '2030-12-31T23:59:59Z',
            },
          },
        } as unknown as Request,
        responseWith([{ name: RoleName.NAMES.AdminUser }]),
      )

      const resolved = await resolver.resolveRegistrationConfig()
      expect(resolved).toMatchObject({
        inviteOnly: true,
        approvalRequired: true,
        maxTotalAccounts: 250,
        invitesPerUser: 3,
        signupsOpenAt: '2029-12-31T22:00:00.000Z',
        signupsCloseAt: '2030-12-31T23:59:59.000Z',
      })

      const payload = jsonMock.mock.calls[jsonMock.mock.calls.length - 1][0]
      expect(payload.sources['registration.inviteOnly']).toBe('persisted')
      expect(payload.sources['registration.maxTotalAccounts']).toBe('persisted')
      expect(payload.sources['registration.invitesPerUser']).toBe('persisted')
      expect(logger.info).toHaveBeenCalledWith(
        'admin server-settings updated',
        expect.objectContaining({
          changedSettings: [
            'registration.inviteOnly',
            'registration.approvalRequired',
            'registration.maxTotalAccounts',
            'registration.invitesPerUser',
            'registration.signupsOpenAt',
            'registration.signupsCloseAt',
          ],
        }),
      )

      // null clears a persisted knob → resolves back to the OFF default.
      await settingsController().setServerSettings(
        { body: { registration: { inviteOnly: null } } } as unknown as Request,
        responseWith([{ name: RoleName.NAMES.AdminUser }]),
      )
      expect((await resolver.resolveRegistrationConfig()).inviteOnly).toBe(false)
    })

    it('PUT validates logging.level: an unknown level is a 400 that persists nothing', async () => {
      await settingsController().setServerSettings(
        { body: { logging: { level: 'chatty' } } } as unknown as Request,
        responseWith([{ name: RoleName.NAMES.AdminUser }]),
      )
      expect(statusMock).toHaveBeenCalledWith(400)
      expect(await resolver.resolveLoggingLevel()).toBe('info')
      expect(logger.info).not.toHaveBeenCalled()
    })

    it('PUT persists logging.level and the view + resolver report it; null clears back to default', async () => {
      await settingsController().setServerSettings(
        { body: { logging: { level: 'debug' } } } as unknown as Request,
        responseWith([{ name: RoleName.NAMES.AdminUser }]),
      )
      expect(await resolver.resolveLoggingLevel()).toBe('debug')
      const payload = jsonMock.mock.calls[jsonMock.mock.calls.length - 1][0]
      expect(payload.settings.logging.level).toBe('debug')
      expect(payload.sources['logging.level']).toBe('persisted')
      expect(logger.info).toHaveBeenCalledWith(
        'admin server-settings updated',
        expect.objectContaining({ changedSettings: ['logging.level'] }),
      )

      await settingsController().setServerSettings(
        { body: { logging: { level: null } } } as unknown as Request,
        responseWith([{ name: RoleName.NAMES.AdminUser }]),
      )
      expect(await resolver.resolveLoggingLevel()).toBe('info')
    })

    it('PUT with an explicit null CLEARS the persisted override (source falls back to env)', async () => {
      await resolver.applyPatch({ updateCheck: { url: 'https://persisted.update.example.com' } })

      await settingsController().setServerSettings(
        { body: { updateCheck: { url: null } } } as unknown as Request,
        responseWith([{ name: RoleName.NAMES.AdminUser }]),
      )

      expect(await resolver.resolveUpdateCheckUrl()).toEqual('https://env.update.example.com')
      const payload = jsonMock.mock.calls[0][0]
      expect(payload.sources['updateCheck.url']).toEqual('env')
    })

    it('PUT accepts valid proof-of-work settings, persists them, and audit-logs the NAMES', async () => {
      await settingsController().setServerSettings(
        {
          body: {
            security: {
              proofOfWork: {
                registerEnabled: true,
                registerDifficulty: 12,
                signInEnabled: true,
                signInMode: 'adaptive',
                signInDifficulty: 16,
                signInAdaptiveThreshold: 3,
              },
            },
          },
        } as unknown as Request,
        responseWith([{ name: RoleName.NAMES.AdminUser }]),
      )

      const config = await resolver.resolveProofOfWorkConfig()
      expect(config).toEqual({
        registerEnabled: true,
        registerDifficulty: 12,
        signInEnabled: true,
        signInMode: 'adaptive',
        signInDifficulty: 16,
        signInAdaptiveThreshold: 3,
      })
      expect(logger.info).toHaveBeenCalledWith(
        'admin server-settings updated',
        expect.objectContaining({
          audit: 'admin.server-settings.update',
          changedSettings: expect.arrayContaining([
            'security.proofOfWork.registerEnabled',
            'security.proofOfWork.registerDifficulty',
            'security.proofOfWork.signInMode',
            'security.proofOfWork.signInAdaptiveThreshold',
          ]),
        }),
      )
      const payload = jsonMock.mock.calls[0][0]
      expect(payload.settings.security.proofOfWork.signInDifficulty).toBe(16)
      expect(payload.sources['security.proofOfWork.signInMode']).toBe('persisted')
    })

    it('PUT rejects out-of-range difficulty and a bad signInMode as 400s that persist nothing', async () => {
      const cases = [
        { security: { proofOfWork: { registerDifficulty: 33 } } },
        { security: { proofOfWork: { signInDifficulty: -1 } } },
        { security: { proofOfWork: { signInAdaptiveThreshold: 101 } } },
        { security: { proofOfWork: { registerDifficulty: 4.5 } } },
        { security: { proofOfWork: { signInMode: 'sometimes' } } },
        { security: { proofOfWork: { registerEnabled: 'yes' } } },
      ]
      for (const body of cases) {
        await settingsController().setServerSettings(
          { body } as unknown as Request,
          responseWith([{ name: RoleName.NAMES.AdminUser }]),
        )
        expect(statusMock).toHaveBeenCalledWith(400)
      }
      // Nothing persisted — the resolver still returns the hardcoded defaults.
      expect(await resolver.resolveProofOfWorkConfig()).toMatchObject({
        registerDifficulty: 12,
        signInMode: 'adaptive',
      })
      expect(logger.info).not.toHaveBeenCalled()
    })

    it('PUT persists the OCR config (server + browser) and audit-logs NAMES only', async () => {
      await settingsController().setServerSettings(
        {
          body: {
            ocr: { serverEnabled: true, defaultLanguage: 'eng+deu', maxPages: 20, clientEnabled: true },
          },
        } as unknown as Request,
        responseWith([{ name: RoleName.NAMES.AdminUser }]),
      )

      const config = await resolver.resolveOcrConfig()
      expect(config.serverEnabled).toBe(true)
      expect(config.defaultLanguage).toBe('eng+deu')
      expect(config.maxPages).toBe(20)
      expect(config.clientEnabled).toBe(true)

      expect(logger.info).toHaveBeenCalledWith(
        'admin server-settings updated',
        expect.objectContaining({
          changedSettings: ['ocr.serverEnabled', 'ocr.clientEnabled', 'ocr.defaultLanguage', 'ocr.maxPages'],
        }),
      )
      const payload = jsonMock.mock.calls[0][0]
      expect(payload.settings.ocr).toMatchObject({ serverEnabled: true, clientEnabled: true })
      expect(payload.sources['ocr.serverEnabled']).toBe('persisted')
    })

    it('PUT rejects a bad OCR language, out-of-range bound and non-boolean as 400s that persist nothing', async () => {
      const cases = [
        { ocr: { defaultLanguage: 'not a lang' } },
        { ocr: { clientDefaultLanguage: '123' } },
        { ocr: { maxPages: 0 } },
        { ocr: { maxPages: 99999 } },
        { ocr: { maxImageBytes: 100 } },
        { ocr: { serverEnabled: 'yes' } },
      ]
      for (const body of cases) {
        await settingsController().setServerSettings(
          { body } as unknown as Request,
          responseWith([{ name: RoleName.NAMES.AdminUser }]),
        )
        expect(statusMock).toHaveBeenCalledWith(400)
      }
      expect(await resolver.resolveOcrConfig()).toMatchObject({ serverEnabled: false, defaultLanguage: 'eng' })
      expect(logger.info).not.toHaveBeenCalled()
    })

    it('PUT persists the workflows config (persisted WINS over env) and returns the view', async () => {
      await settingsController().setServerSettings(
        {
          body: { workflows: { enabled: true, publicUrl: 'https://n8n.example.com' } },
        } as unknown as Request,
        responseWith([{ name: RoleName.NAMES.AdminUser }]),
      )

      const config = await resolver.resolveWorkflowsConfig()
      expect(config).toEqual({
        enabled: true,
        publicUrl: 'https://n8n.example.com/',
        legacyConfigurationPresent: false,
      })

      const payload = jsonMock.mock.calls[0][0]
      expect(payload.settings.workflows).toMatchObject({
        enabled: true,
        publicUrl: 'https://n8n.example.com/',
        legacyConfigurationPresent: false,
      })
      expect(payload.sources['workflows.enabled']).toBe('persisted')
      expect(payload.sources['workflows.publicUrl']).toBe('persisted')
    })

    it('PUT rejects unsafe public URLs and every proxy-era setting without persisting', async () => {
      const cases = [
        { workflows: { publicUrl: 'ftp://nope' } },
        { workflows: { publicUrl: 'http://n8n.example.test' } },
        { workflows: { publicUrl: 'https://user:secret@n8n.example.test' } },
        { workflows: { publicUrl: 'https://n8n.example.test/?token=secret' } },
        { workflows: { publicUrl: 'https://n8n.example.test/#workflow' } },
        { workflows: { publicUrl: 'https://notes.srn.test:8443' } },
        { workflows: { publicUrl: 'https://automation.srn.test' } },
        { workflows: { n8nUrl: 'https://n8n.example.test' } },
        { workflows: { uiBasePath: 'no-leading-slash' } },
        { workflows: { uiTokenTtlSeconds: 10 } },
        { workflows: { enabled: 'yes' } },
      ]
      for (const body of cases) {
        await settingsController().setServerSettings(
          { body } as unknown as Request,
          responseWith([{ name: RoleName.NAMES.AdminUser }]),
        )
        expect(statusMock).toHaveBeenCalledWith(400)
      }
      expect(await resolver.resolveWorkflowsConfig()).toEqual({
        enabled: false,
        publicUrl: null,
        legacyConfigurationPresent: false,
      })
      expect(logger.info).not.toHaveBeenCalled()
    })

    it('PUT persists the plugins repo URL (persisted WINS over default) and returns the view', async () => {
      await settingsController().setServerSettings(
        { body: { plugins: { repoUrl: 'https://mirror.example.com/plugins' } } } as unknown as Request,
        responseWith([{ name: RoleName.NAMES.AdminUser }]),
      )

      expect(await resolver.resolvePluginsRepoUrl()).toBe('https://mirror.example.com/plugins')

      const payload = jsonMock.mock.calls[0][0]
      expect(payload.settings.plugins).toEqual({
        repoUrl: 'https://mirror.example.com/plugins',
        sameOriginRendering: false,
      })
      expect(payload.sources['plugins.repoUrl']).toBe('persisted')
    })

    it('PUT persists the same-origin rendering opt-in and returns it in the view', async () => {
      await settingsController().setServerSettings(
        { body: { plugins: { sameOriginRendering: true } } } as unknown as Request,
        responseWith([{ name: RoleName.NAMES.AdminUser }]),
      )

      expect(await resolver.resolvePluginsSameOriginRendering()).toBe(true)

      const payload = jsonMock.mock.calls[0][0]
      expect(payload.settings.plugins.sameOriginRendering).toBe(true)
      expect(payload.sources['plugins.sameOriginRendering']).toBe('persisted')
    })

    it('PUT rejects a non-boolean same-origin rendering value as a 400 that persists nothing', async () => {
      await settingsController().setServerSettings(
        { body: { plugins: { sameOriginRendering: 'yes' } } } as unknown as Request,
        responseWith([{ name: RoleName.NAMES.AdminUser }]),
      )
      expect(statusMock).toHaveBeenCalledWith(400)
      expect(await resolver.resolvePluginsSameOriginRendering()).toBe(false)
      expect(logger.info).not.toHaveBeenCalled()
    })

    it('PUT rejects a non-http plugins repo URL as a 400 that persists nothing', async () => {
      for (const body of [{ plugins: { repoUrl: 'ftp://nope' } }, { plugins: { repoUrl: 'not a url' } }]) {
        await settingsController().setServerSettings(
          { body } as unknown as Request,
          responseWith([{ name: RoleName.NAMES.AdminUser }]),
        )
        expect(statusMock).toHaveBeenCalledWith(400)
      }
      // Unchanged: still the hardcoded Standard Notes default.
      expect(await resolver.resolvePluginsRepoUrl()).toBe(
        'https://raw.githubusercontent.com/standardnotes/plugins/main/cdn/dist',
      )
      expect(logger.info).not.toHaveBeenCalled()
    })
  })
})

describe('AdminLogsService', () => {
  const makeService = (files: Record<string, string>) => {
    const fileSystem = {
      readdir: jest.fn().mockResolvedValue(Object.keys(files)),
      readFile: jest.fn((filePath: string) => {
        const name = filePath.split(/[/\\]/).pop() as string

        return Promise.resolve(files[name])
      }),
    }

    return new AdminLogsService('/var/lib/server/logs', fileSystem)
  }

  it('parses winston JSON lines and infers service from the file name for plain lines', async () => {
    const service = makeService({
      'auth.log': '{"level":"info","message":"started","service":"auth","timestamp":"2026-07-02T10:00:00.000Z"}',
      'files.err': 'plain crash line',
    })

    const result = await service.tail({ limit: 100 })

    const auth = result.entries.find((entry: { service: string | null }) => entry.service === 'auth')
    expect(auth).toMatchObject({ level: 'info', message: 'started', service: 'auth' })

    const files = result.entries.find((entry: { message: string }) => entry.message === 'plain crash line')
    expect(files).toMatchObject({ timestamp: null, level: null, service: 'files', message: 'plain crash line' })
  })

  it('filters by level and caps at the limit, reporting truncated', async () => {
    const lines = Array.from({ length: 5 }, (_unused, index) =>
      JSON.stringify({ level: index % 2 === 0 ? 'error' : 'info', message: `m${index}`, service: 'auth' }),
    ).join('\n')

    const service = makeService({ 'auth.log': lines })

    const result = await service.tail({ limit: 2, level: 'error' })

    expect(result.entries).toHaveLength(2)
    expect(result.entries.every((entry: { level: string }) => entry.level === 'error')).toBe(true)
    expect(result.truncated).toBe(true)
  })

  it('degrades to an empty result when the log directory cannot be read', async () => {
    const fileSystem = {
      readdir: jest.fn().mockRejectedValue(new Error('ENOENT')),
      readFile: jest.fn(),
    }
    const result = await new AdminLogsService('/nope', fileSystem).tail({ limit: 10 })

    expect(result).toEqual({ entries: [], truncated: false })
  })

  it('uses the bounded tail reader when one is available', async () => {
    const fileSystem = {
      readdir: jest.fn().mockResolvedValue(['auth.log']),
      readFile: jest.fn(),
      readTail: jest.fn().mockResolvedValue('{"level":"info","message":"bounded","service":"auth"}'),
    }
    const result = await new AdminLogsService('/var/lib/server/logs', fileSystem).tail({ limit: 10 })

    expect(fileSystem.readTail).toHaveBeenCalledWith(expect.stringMatching(/[\\/]auth\.log$/), 512 * 1024)
    expect(fileSystem.readFile).not.toHaveBeenCalled()
    expect(result.entries[0]).toMatchObject({ service: 'auth', level: 'info', message: 'bounded' })
  })
})

/**
 * Standard Red Notes: the gateway-LOCAL anti-abuse admin surface — the live view
 * plus the four IP-list mutations. Admin-gated + audited on mutations, validated
 * (only a valid IP/CIDR is ever stored), and degrading to 503 when the Redis-
 * backed store is not bound.
 */
describe('AdminController anti-abuse', () => {
  let jsonMock: jest.Mock
  let statusMock: jest.Mock

  const buildController = (
    ipAccessListStore?: unknown,
    rateLimitMetricsStore?: unknown,
    serverSettingsResolver?: ServerSettingsResolver,
    logger?: { info: jest.Mock },
  ): AdminController =>
    new AdminController(
      {} as ServiceProxyInterface,
      {} as EndpointResolverInterface,
      undefined,
      undefined,
      undefined,
      undefined,
      '',
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      serverSettingsResolver,
      logger as never,
      undefined,
      ipAccessListStore as never,
      rateLimitMetricsStore as never,
    )

  const responseWith = (roles: Array<{ name: string }>): Response => {
    jsonMock = jest.fn()
    statusMock = jest.fn(() => ({ json: jsonMock }))
    return {
      locals: { user: { uuid: 'admin-1' }, roles },
      status: statusMock,
      json: jsonMock,
    } as unknown as Response
  }

  const admin = [{ name: RoleName.NAMES.AdminUser }]
  const nonAdmin = [{ name: RoleName.NAMES.CoreUser }]

  it('rejects a non-admin with 403 on the view', async () => {
    await buildController().getAntiAbuse({} as Request, responseWith(nonAdmin))
    expect(statusMock).toHaveBeenCalledWith(403)
  })

  it('returns config + lists + metrics for an admin, degrading when the store is absent', async () => {
    const resolver = { resolveRateLimitConfig: jest.fn().mockResolvedValue({ enabled: true, loginMax: 10 }) }
    const response = responseWith(admin)
    await buildController(undefined, undefined, resolver as unknown as ServerSettingsResolver).getAntiAbuse(
      {} as Request,
      response,
    )
    expect(jsonMock).toHaveBeenCalledWith(
      expect.objectContaining({
        available: false,
        config: { enabled: true, loginMax: 10 },
        ipLists: { allow: [], block: [] },
        metrics: { tierHits: {}, blockHits: 0, recent: [] },
      }),
    )
  })

  it('blocks an IP, validates it, and audits the mutation', async () => {
    const store = {
      add: jest.fn().mockResolvedValue({ ok: true, value: '10.0.0.0/8' }),
      remove: jest.fn(),
      list: jest.fn().mockResolvedValue([]),
    }
    const logger = { info: jest.fn() }
    const response = responseWith(admin)
    const request = { body: { entry: ' 10.0.0.0/8 ' } } as unknown as Request
    await buildController(store, undefined, undefined, logger).blockIp(request, response)

    expect(store.add).toHaveBeenCalledWith('block', ' 10.0.0.0/8 ')
    expect(jsonMock).toHaveBeenCalledWith(
      expect.objectContaining({ list: 'block', action: 'add', entry: '10.0.0.0/8' }),
    )
    expect(logger.info).toHaveBeenCalledWith(
      'admin anti-abuse ip-list update',
      expect.objectContaining({ audit: 'admin.anti-abuse.ip-list', list: 'block', action: 'add', entry: '10.0.0.0/8' }),
    )
  })

  it('rejects an invalid IP entry with 400', async () => {
    const store = {
      add: jest.fn().mockResolvedValue({ ok: false, error: '"bad" is not a valid IP or CIDR.' }),
      remove: jest.fn(),
      list: jest.fn().mockResolvedValue([]),
    }
    const response = responseWith(admin)
    await buildController(store).blockIp({ body: { entry: 'bad' } } as unknown as Request, response)
    expect(statusMock).toHaveBeenCalledWith(400)
  })

  it('requires a non-empty entry', async () => {
    const store = { add: jest.fn(), remove: jest.fn(), list: jest.fn() }
    const response = responseWith(admin)
    await buildController(store).allowIp({ body: {} } as unknown as Request, response)
    expect(statusMock).toHaveBeenCalledWith(400)
    expect(store.add).not.toHaveBeenCalled()
  })

  it('returns 503 for a mutation when the store is not bound', async () => {
    const response = responseWith(admin)
    await buildController().unblockIp({ body: { entry: '1.2.3.4' } } as unknown as Request, response)
    expect(statusMock).toHaveBeenCalledWith(503)
  })
})

/**
 * Standard Red Notes: the OPT-IN, OFF-BY-DEFAULT container-restart surface (Redis
 * cache + MariaDB via the locked-down docker-socket-proxy). Admin-gated + audited
 * + allowlisted; degrades to 503 when disabled/unreachable — never a 500.
 */
describe('AdminController container-restart (docker)', () => {
  let jsonMock: jest.Mock
  let statusMock: jest.Mock

  // The docker service is the LAST constructor arg; everything between is left
  // undefined so the controller degrades all other surfaces gracefully.
  const buildController = (docker?: unknown, logger?: { info: jest.Mock }): AdminController =>
    new AdminController(
      {} as ServiceProxyInterface,
      {} as EndpointResolverInterface,
      undefined,
      undefined,
      undefined,
      undefined,
      '',
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      logger as never,
      undefined,
      undefined,
      undefined,
      docker as never,
    )

  const responseWith = (roles: Array<{ name: string }>): Response => {
    jsonMock = jest.fn()
    statusMock = jest.fn(() => ({ json: jsonMock }))
    return {
      locals: { user: { uuid: 'admin-1' }, roles },
      status: statusMock,
      json: jsonMock,
    } as unknown as Response
  }

  const admin = [{ name: RoleName.NAMES.AdminUser }]
  const nonAdmin = [{ name: RoleName.NAMES.CoreUser }]

  const enabledDocker = (overrides: Record<string, unknown> = {}) => ({
    isEnabled: jest.fn().mockReturnValue(true),
    isAvailable: jest.fn().mockResolvedValue(true),
    isAllowed: jest.fn((name: string) => name === 'cache' || name === 'db'),
    getAllowedContainers: jest.fn().mockReturnValue(['cache', 'db']),
    restart: jest.fn().mockResolvedValue({ kind: 'ok', container: 'cache', name: 'srn-cache-1' }),
    ...overrides,
  })

  it('rejects a non-admin with 403 and never touches docker', async () => {
    const docker = enabledDocker()
    await buildController(docker).restartContainer(
      { params: { name: 'cache' } } as unknown as Request,
      responseWith(nonAdmin),
    )
    expect(statusMock).toHaveBeenCalledWith(403)
    expect(docker.restart).not.toHaveBeenCalled()
  })

  it('returns 503 (disabled) when the capability is OFF by default (service unbound)', async () => {
    await buildController(undefined).restartContainer(
      { params: { name: 'cache' } } as unknown as Request,
      responseWith(admin),
    )
    expect(statusMock).toHaveBeenCalledWith(503)
  })

  it('returns 503 (disabled) when the service is bound but not enabled', async () => {
    const docker = enabledDocker({ isEnabled: jest.fn().mockReturnValue(false) })
    await buildController(docker).restartContainer(
      { params: { name: 'cache' } } as unknown as Request,
      responseWith(admin),
    )
    expect(statusMock).toHaveBeenCalledWith(503)
    expect(docker.restart).not.toHaveBeenCalled()
  })

  it('rejects a non-allowlisted container with 400 BEFORE any restart call (injection-safe)', async () => {
    const docker = enabledDocker()
    const logger = { info: jest.fn() }
    for (const evil of ['server', 'cache; rm -rf /', '$(whoami)']) {
      await buildController(docker, logger).restartContainer(
        { params: { name: evil } } as unknown as Request,
        responseWith(admin),
      )
      expect(statusMock).toHaveBeenCalledWith(400)
    }
    expect(docker.restart).not.toHaveBeenCalled()
    expect(logger.info).toHaveBeenCalledWith(
      'admin container-control',
      expect.objectContaining({ audit: 'admin.container-control', outcome: 'invalid-container', action: 'restart' }),
    )
  })

  it('restarts an allowlisted container and audits the attempt', async () => {
    const docker = enabledDocker()
    const logger = { info: jest.fn() }
    await buildController(docker, logger).restartContainer(
      { params: { name: 'cache' } } as unknown as Request,
      responseWith(admin),
    )
    expect(docker.restart).toHaveBeenCalledWith('cache')
    expect(jsonMock).toHaveBeenCalledWith({ container: 'cache', action: 'restart', status: 'restarting' })
    expect(logger.info).toHaveBeenCalledWith(
      'admin container-control',
      expect.objectContaining({ audit: 'admin.container-control', container: 'cache', outcome: 'ok' }),
    )
  })

  it('degrades to 503 when the proxy is unreachable (unavailable outcome)', async () => {
    const docker = enabledDocker({
      restart: jest.fn().mockResolvedValue({ kind: 'unavailable', message: 'proxy unreachable' }),
    })
    await buildController(docker).restartContainer(
      { params: { name: 'db' } } as unknown as Request,
      responseWith(admin),
    )
    expect(statusMock).toHaveBeenCalledWith(503)
  })

  it('surfaces a docker error (e.g. no such container) as 502', async () => {
    const docker = enabledDocker({
      restart: jest.fn().mockResolvedValue({ kind: 'error', container: 'db', message: 'No such container' }),
    })
    await buildController(docker).restartContainer(
      { params: { name: 'db' } } as unknown as Request,
      responseWith(admin),
    )
    expect(statusMock).toHaveBeenCalledWith(502)
  })

  it('reports the docker capability block in GET /services (enabled + available + allowlist)', async () => {
    const docker = enabledDocker()
    await buildController(docker).listControllableServices({} as Request, responseWith(admin))
    expect(jsonMock).toHaveBeenCalledWith(
      expect.objectContaining({ docker: { enabled: true, available: true, containers: ['cache', 'db'] } }),
    )
  })

  it('reports docker disabled in GET /services when the capability is off (default)', async () => {
    await buildController(undefined).listControllableServices({} as Request, responseWith(admin))
    expect(jsonMock).toHaveBeenCalledWith(
      expect.objectContaining({ docker: { enabled: false, available: false, containers: [] } }),
    )
  })
})
