import 'reflect-metadata'

import { EventEmitter } from 'node:events'
import { Request, Response } from 'express'
import { RoleName, SettingName } from '@standardrednotes/domain-core'

import { AssistantController } from './AssistantController'
import {
  AssistantProviderConfig,
  configuredProviders,
  listProviderModels,
  resolveProvider,
} from '../../Service/Assistant/providers/factory'

// The provider factory is mocked so the controller never reaches a real LLM
// provider: these tests only exercise the per-user gate + metering logic that
// runs BEFORE any proxying.
jest.mock('../../Service/Assistant/providers/factory', () => ({
  isCodexReasoningEffort: jest.fn((value) => value === 'high'),
  configuredProviders: jest.fn().mockReturnValue(['openai']),
  listProviderModels: jest.fn(),
  resolveProvider: jest.fn().mockImplementation(() => {
    throw new Error('provider should not be resolved when the request is gated')
  }),
}))

describe('AssistantController', () => {
  let jsonMock: jest.Mock
  let statusMock: jest.Mock
  let redis: {
    incr: jest.Mock
    expire: jest.Mock
    decr: jest.Mock
    get: jest.Mock
    hget: jest.Mock
    zadd: jest.Mock
    zrangebyscore: jest.Mock
    zremrangebyscore: jest.Mock
    eval: jest.Mock
    set: jest.Mock
  }

  const makeController = (globalLimit = 0, tokenLimits?: { fiveHour?: number; weekly?: number }) =>
    new AssistantController(
      {} as AssistantProviderConfig,
      'openai',
      'gpt-test',
      globalLimit,
      [],
      redis as never,
      undefined,
      undefined,
      tokenLimits?.fiveHour ?? 0,
      tokenLimits?.weekly ?? 0,
    )

  const responseWith = (settings?: Record<string, unknown>): Response => {
    jsonMock = jest.fn()
    statusMock = jest.fn(() => ({ json: jsonMock }))
    const headers = new Map<string, string>([['vary', 'Origin']])
    const setHeader = jest.fn((name: string, value: string) => {
      headers.set(name.toLowerCase(), value)
      return response
    })
    const vary = jest.fn((name: string) => {
      const fields = (headers.get('vary') ?? '')
        .split(',')
        .map((field) => field.trim())
        .filter(Boolean)
      if (!fields.some((field) => field.toLowerCase() === name.toLowerCase())) {
        fields.push(name)
      }
      headers.set('vary', fields.join(', '))
      return response
    })
    const response = {
      locals: {
        user: { uuid: 'user-1', email: 'user@example.test' },
        roles: [{ name: RoleName.NAMES.FullUser }],
        settings,
      },
      status: statusMock,
      json: jsonMock,
      setHeader,
      getHeader: jest.fn((name: string) => headers.get(name.toLowerCase())),
      vary,
      flushHeaders: jest.fn(),
      write: jest.fn(),
      writableEnded: false,
      on: jest.fn(),
      end: jest.fn(() => {
        ;(response as unknown as { writableEnded: boolean }).writableEnded = true
      }),
    } as unknown as Response
    return response
  }

  describe('private ChatGPT pairing', () => {
    const owner = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
    const make = () => {
      const personal = {
        devicePairing: jest.fn().mockResolvedValue({ state: 'test', userCode: 'CODE', paired: false }),
        getFreshCredential: jest.fn().mockResolvedValue({ token: 'personal-access', accountId: 'owner' }),
        unpair: jest.fn(),
      }
      const controller = new AssistantController(
        { openaiBaseURL: 'https://other.invalid' },
        '',
        '',
        0,
        [],
        undefined,
        undefined,
        undefined,
        0,
        0,
        personal as never,
      )
      const response = responseWith()
      response.locals.user.uuid = owner
      response.locals.session = { uuid: 'session' }
      return { controller, response, personal }
    }
    it('binds personal device pairing to the session and rejects scoped sessions', async () => {
      const { controller, response, personal } = make()
      const request = { body: { action: 'device', subscriptionId: 'other', userUuid: 'other' } } as Request
      await controller.personalPairing(request, response)
      expect(personal.devicePairing).toHaveBeenCalledWith(owner, undefined)
      expect(jsonMock).toHaveBeenCalledWith(expect.objectContaining({ subscriptionId: 'personal' }))
      response.locals.mcpScope = { access: 'write' }
      await controller.personalPairing(request, response)
      expect(statusMock).toHaveBeenCalledWith(403)
      expect(personal.devicePairing).toHaveBeenCalledTimes(1)
    })
    it('omits reasoning when the model catalog has no supported effort', async () => {
      const { controller, response } = make()
      const request = streamRequest()
      request.body = { model: 'gpt-test', effort: '', messages: [] }
      await controller.personalStream(request, response)
      expect(resolveProvider).toHaveBeenCalledTimes(1)
      expect(jest.mocked(resolveProvider).mock.calls[0][2]).not.toHaveProperty('openaiReasoningEffort')
    })
    it('keeps the personal grant on the Codex endpoint and rejects arbitrary effort', async () => {
      const { controller, response, personal } = make()
      const request = streamRequest()
      request.body = { model: 'gpt-test', effort: 'high', subscriptionId: 'other', messages: [] }
      await controller.personalStream(request, response)
      expect(personal.getFreshCredential).toHaveBeenCalledWith(owner)
      expect(resolveProvider).toHaveBeenCalledWith('openai', 'gpt-test', {
        openaiAuthMode: 'subscription',
        openaiSubscriptionBaseURL: 'https://chatgpt.com/backend-api/codex',
        openaiSubscriptionToken: 'personal-access',
        openaiAccountId: 'owner',
        openaiReasoningEffort: 'high',
      })
      request.body.effort = 'invalid'
      await controller.personalStream(request, response)
      expect(personal.getFreshCredential).toHaveBeenCalledTimes(1)
      expect(resolveProvider).toHaveBeenCalledTimes(1)
    })
  })

  const streamRequest = (): Request => ({ body: { messages: [] }, headers: {}, on: jest.fn() }) as unknown as Request

  beforeEach(() => {
    jest.clearAllMocks()
    redis = {
      incr: jest.fn().mockResolvedValue(1),
      expire: jest.fn().mockResolvedValue(1),
      decr: jest.fn().mockResolvedValue(0),
      get: jest.fn().mockResolvedValue(null),
      hget: jest.fn().mockResolvedValue(null),
      zadd: jest.fn().mockResolvedValue(1),
      // Default: no prior token usage recorded.
      zrangebyscore: jest.fn().mockResolvedValue([]),
      zremrangebyscore: jest.fn().mockResolvedValue(0),
      eval: jest.fn(async (script: string, keyCount: number, ...raw: Array<string | number>) => {
        const keys = raw.slice(0, keyCount).map(String)
        const args = raw.slice(keyCount).map(Number)

        if (script.includes('__legacy_migrated')) {
          return 1
        }
        if (script.includes('local capacity = prompt + requested_output')) {
          const [fiveLimit, weeklyLimit, , prompt, requestedOutput] = args
          const legacyEntries = await redis.zrangebyscore('', 0, '+inf')
          const legacyTokens = legacyEntries.reduce((total: number, entry: string) => {
            return total + Number(entry.split(':')[1] ?? 0)
          }, 0)
          const legacyFive = legacyTokens
          const legacyWeek = legacyTokens
          let capacity = prompt + requestedOutput
          if (fiveLimit > 0) {
            capacity = Math.min(capacity, fiveLimit - legacyFive)
          }
          if (weeklyLimit > 0) {
            capacity = Math.min(capacity, weeklyLimit - legacyWeek)
          }
          if (capacity <= prompt) {
            const window = fiveLimit > 0 ? 1 : 2
            return [0, window, legacyFive, legacyWeek, Date.now() + 60_000, 0, 0]
          }
          const granted = Math.min(requestedOutput, capacity - prompt)
          return [1, 0, legacyFive + prompt + granted, legacyWeek + prompt + granted, 0, granted, prompt + granted]
        }

        if (script.includes('actual > reserved')) {
          return [1, 0]
        }
        if (script.includes("redis.call('HINCRBY', KEYS[1], tostring(bucket), ARGV[1])")) {
          const tokens = args[0]
          await redis.zadd(keys[0], Date.now(), `${Date.now()}:${tokens}:test`)
          return Date.now()
        }
        if (script.includes('local result = {}')) {
          return redis.zrangebyscore('', 0, '+inf')
        }

        if (script.includes("redis.call('ZRANGEBYSCORE'")) {
          const limit = args[0]
          const count = await redis.incr(keys[0])
          if (count > limit) {
            const used = await redis.decr(keys[0])
            return [0, used]
          }
          return [1, count]
        }
        if (script.includes("redis.call('INCR'")) {
          return [1, 1]
        }
        if (script.includes("redis.call('ZREM'")) {
          return redis.decr(keys[0])
        }
        return 1
      }),
      set: jest.fn().mockResolvedValue('OK'),
    }
  })

  describe('streamCompletion gating', () => {
    it('FAILS CLOSED with 403 when AI is explicitly disabled for the user', async () => {
      const response = responseWith({ [SettingName.NAMES.AiEnabled]: 'false' })

      await makeController().streamCompletion(streamRequest(), response)

      expect(statusMock).toHaveBeenCalledWith(403)
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({ error: expect.objectContaining({ tag: 'ai-disabled' }) }),
      )
      // The provider is never resolved and the meter is never touched.
      expect(redis.incr).not.toHaveBeenCalled()
    })

    it('allows a user whose AI flag is not set (default-on) past the disable gate', async () => {
      const response = responseWith({})

      await makeController().streamCompletion(streamRequest(), response)

      // Not blocked by the disable gate (no 403 ai-disabled); it proceeds to meter
      // (incr) and then hits the mocked provider resolution error path.
      expect(statusMock).not.toHaveBeenCalledWith(403)
    })

    it('enforces the per-user AI_REQUEST_LIMIT ahead of the global cap (429 over limit)', async () => {
      // Per-user limit of 2; this is the 3rd request of the day.
      redis.incr.mockResolvedValue(3)
      const response = responseWith({ [SettingName.NAMES.AiRequestLimit]: 2 })

      // A high global limit must NOT override the lower per-user limit.
      await makeController(1000).streamCompletion(streamRequest(), response)

      expect(statusMock).toHaveBeenCalledWith(429)
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({ error: expect.objectContaining({ tag: 'ai-rate-limited', limit: 2 }) }),
      )
      // The metered request that exceeded the cap is rolled back.
      expect(redis.decr).toHaveBeenCalled()
    })

    it('applies a lower policy cap before sending a request to the provider', async () => {
      redis.incr.mockResolvedValue(3)
      const response = responseWith({ aiPolicyLimits: { aiRequests: 2 } })
      await makeController(50).streamCompletion(streamRequest(), response)
      expect(statusMock).toHaveBeenCalledWith(429)
      expect(jsonMock).toHaveBeenCalledWith(expect.objectContaining({ error: expect.objectContaining({ limit: 2 }) }))
    })

    it('applies the global cap when there is no per-user override', async () => {
      redis.incr.mockResolvedValue(6)
      const response = responseWith({})

      await makeController(5).streamCompletion(streamRequest(), response)

      expect(statusMock).toHaveBeenCalledWith(429)
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({ error: expect.objectContaining({ tag: 'ai-rate-limited', limit: 5 }) }),
      )
    })

    it('fails closed when a configured daily request cap has no durable store', async () => {
      const response = responseWith({})
      const controller = new AssistantController({} as AssistantProviderConfig, 'openai', 'gpt-test', 5, [], undefined)

      await controller.streamCompletion(streamRequest(), response)

      expect(statusMock).toHaveBeenCalledWith(503)
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({ error: expect.objectContaining({ tag: 'ai-request-quota-unavailable' }) }),
      )
    })
  })

  describe('rolling-window token metering', () => {
    const now = Date.now()

    beforeEach(() => {
      ;(resolveProvider as jest.Mock).mockReturnValueOnce({
        id: 'openai',
        async *send() {
          yield { kind: 'finish' as const, stopReason: 'end_turn' as const }
        },
      })
    })

    it('rejects (429) naming the window + reset when the 5h token cap is already reached', async () => {
      // 5000 tokens already spent inside the week; the 5h limit is 1000.
      redis.zrangebyscore.mockResolvedValue([`${now}:5000:abc`])
      const response = responseWith({})

      await makeController(0, { fiveHour: 1000 }).streamCompletion(streamRequest(), response)

      expect(statusMock).toHaveBeenCalledWith(429)
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({
          error: expect.objectContaining({
            tag: 'ai-token-limit-reached',
            window: 'fiveHour',
            limitTokens: 1000,
            resetsAt: expect.any(String),
          }),
        }),
      )
    })

    it('enforces a per-user 5-hour token override independently of the global window', async () => {
      redis.zrangebyscore.mockResolvedValue([`${now}:600:abc`])
      const response = responseWith({ [SettingName.NAMES.AiFiveHourTokenLimit]: 500 })

      await makeController(0, { fiveHour: 10_000, weekly: 20_000 }).streamCompletion(streamRequest(), response)

      expect(statusMock).toHaveBeenCalledWith(429)
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({
          error: expect.objectContaining({ tag: 'ai-token-limit-reached', window: 'fiveHour', limitTokens: 500 }),
        }),
      )
    })

    it('treats a 0 token limit as UNLIMITED (no token 429 even with heavy usage)', async () => {
      redis.zrangebyscore.mockResolvedValue([`${now}:9999999:abc`])
      const response = responseWith({})

      await makeController(0, { fiveHour: 0, weekly: 0 }).streamCompletion(streamRequest(), response)

      // The token gate never fires; the request proceeds to the mocked provider
      // resolution (which fails), so no 429 is produced.
      expect(statusMock).not.toHaveBeenCalledWith(429)
    })

    it('fails closed when an enabled hard token quota cannot be read', async () => {
      redis.zrangebyscore.mockRejectedValue(new Error('redis down'))
      const response = responseWith({})

      await makeController(0, { fiveHour: 1000 }).streamCompletion(streamRequest(), response)

      expect(statusMock).toHaveBeenCalledWith(503)
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({ error: expect.objectContaining({ tag: 'ai-token-quota-unavailable' }) }),
      )
    })
  })

  describe('stream lifecycle', () => {
    const requestWithEvents = (events: EventEmitter): Request =>
      ({
        body: { messages: [] },
        headers: {},
        aborted: false,
        on: events.on.bind(events),
      }) as unknown as Request

    const responseWithEvents = (events: EventEmitter): Response => {
      const response = responseWith({})
      ;(response as unknown as { on: EventEmitter['on'] }).on = events.on.bind(events)
      return response
    }

    const richFallbackRequest = (): Request =>
      ({
        body: {
          messages: [
            {
              role: 'assistant',
              content: '',
              toolCalls: [{ id: 'call-1', name: 'inspect_note', args: { query: 'A'.repeat(400) } }],
              providerReplay: {
                protocol: 'openai-responses',
                version: 1,
                encodedOutput: 'R'.repeat(800),
              },
            },
          ],
          tools: [
            {
              name: 'inspect_note',
              description: 'D'.repeat(400),
              inputSchema: { type: 'object', properties: { query: { type: 'string', description: 'S'.repeat(400) } } },
            },
          ],
        },
        headers: {},
        aborted: false,
        on: jest.fn(),
      }) as unknown as Request

    it('keeps streaming after the normally completed request body emits close', async () => {
      const requestEvents = new EventEmitter()
      const responseEvents = new EventEmitter()
      ;(resolveProvider as jest.Mock).mockReturnValueOnce({
        id: 'openai',
        async *send() {
          requestEvents.emit('close')
          yield { kind: 'text-delta' as const, delta: 'live' }
          yield { kind: 'finish' as const, stopReason: 'end_turn' as const }
        },
      })
      const response = responseWithEvents(responseEvents)

      await makeController().streamCompletion(requestWithEvents(requestEvents), response)

      expect(response.write).toHaveBeenCalledWith(expect.stringContaining('"delta":"live"'))
      expect(response.write).toHaveBeenCalledWith(expect.stringContaining('"stopReason":"end_turn"'))
      expect(response.end).toHaveBeenCalledTimes(1)
    })

    it.each(['aborted request', 'premature response close'])('stops an actual %s', async (event) => {
      const requestEvents = new EventEmitter()
      const responseEvents = new EventEmitter()
      ;(resolveProvider as jest.Mock).mockReturnValueOnce({
        id: 'openai',
        async *send() {
          if (event === 'aborted request') {
            requestEvents.emit('aborted')
          } else {
            responseEvents.emit('close')
          }
          yield { kind: 'text-delta' as const, delta: 'must-not-stream' }
          yield { kind: 'finish' as const, stopReason: 'end_turn' as const }
        },
      })
      const response = responseWithEvents(responseEvents)

      await makeController().streamCompletion(requestWithEvents(requestEvents), response)

      expect(response.write).not.toHaveBeenCalledWith(expect.stringContaining('must-not-stream'))
      expect(response.end).toHaveBeenCalledTimes(1)
    })

    it('actively cancels a blocked provider on disconnect without writing or charging usage', async () => {
      const requestEvents = new EventEmitter()
      const responseEvents = new EventEmitter()
      let signal: AbortSignal | undefined
      let resolveNext: ((result: IteratorResult<never>) => void) | undefined
      let markStarted: (() => void) | undefined
      const started = new Promise<void>((resolve) => {
        markStarted = resolve
      })
      const iterator = {
        next: jest.fn(
          () =>
            new Promise<IteratorResult<never>>((resolve) => {
              resolveNext = resolve
              markStarted?.()
              signal?.addEventListener('abort', () => resolve({ done: true, value: undefined as never }), {
                once: true,
              })
            }),
        ),
        return: jest.fn(async () => {
          resolveNext?.({ done: true, value: undefined as never })
          return { done: true as const, value: undefined as never }
        }),
      }
      ;(resolveProvider as jest.Mock).mockReturnValueOnce({
        id: 'openai',
        send(request: { signal?: AbortSignal }) {
          signal = request.signal
          return { [Symbol.asyncIterator]: () => iterator }
        },
      })
      const response = responseWithEvents(responseEvents)
      const completion = makeController(1).streamCompletion(requestWithEvents(requestEvents), response)
      await started

      responseEvents.emit('close')
      await completion

      expect(signal?.aborted).toBe(true)
      expect(iterator.return).toHaveBeenCalledTimes(1)
      expect(response.write).not.toHaveBeenCalled()
      expect(redis.decr).toHaveBeenCalledTimes(1)
      expect(redis.zadd).not.toHaveBeenCalled()
    })

    it('includes replay state, tool calls, and tool schemas in fallback token accounting', async () => {
      ;(resolveProvider as jest.Mock).mockReturnValueOnce({
        id: 'openai',
        async *send() {
          yield { kind: 'finish' as const, stopReason: 'end_turn' as const }
        },
      })

      await makeController().streamCompletion(richFallbackRequest(), responseWith({}))

      expect(redis.zadd).toHaveBeenCalledTimes(1)
      const member = redis.zadd.mock.calls[0][2] as string
      expect(Number(member.split(':')[1])).toBeGreaterThan(400)
    })

    it('retries a transient reservation release and does not charge a failed request', async () => {
      let dailyCount = 0
      redis.incr.mockImplementation(async () => {
        dailyCount += 1
        return dailyCount
      })
      redis.decr
        .mockImplementationOnce(async () => {
          throw new Error('redis temporarily unavailable')
        })
        .mockImplementation(async () => {
          dailyCount = Math.max(0, dailyCount - 1)
          return dailyCount
        })
      ;(resolveProvider as jest.Mock).mockReturnValueOnce({
        id: 'openai',
        async *send() {
          yield { kind: 'error' as const, message: 'upstream failed' }
          yield { kind: 'finish' as const, stopReason: 'error' as const }
        },
      })

      await makeController(1).streamCompletion(richFallbackRequest(), responseWith({}))

      expect(redis.decr).toHaveBeenCalledTimes(2)
      expect(dailyCount).toBe(0)
      expect(redis.zadd).not.toHaveBeenCalled()
    })
  })

  describe('usage endpoint', () => {
    it('reports the daily request meter plus both token windows', async () => {
      redis.get.mockImplementation(async (key: string) => (key.includes('{') ? null : '3'))
      redis.zrangebyscore.mockResolvedValue([`${Date.now()}:120:abc`])
      const response = responseWith({})

      await makeController(0, { fiveHour: 1000, weekly: 5000 }).usage({ query: {} } as unknown as Request, response)

      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({
          used: 3,
          tokens: expect.objectContaining({
            fiveHour: expect.objectContaining({ usedTokens: 120, limitTokens: 1000 }),
            weekly: expect.objectContaining({ usedTokens: 120, limitTokens: 5000 }),
          }),
        }),
      )
    })

    it('caps inherited limits without raising a stricter default or account override', async () => {
      redis.get.mockResolvedValue(null)
      redis.zrangebyscore.mockResolvedValue([])
      const response = responseWith({
        [SettingName.NAMES.AiWeeklyTokenLimit]: 900,
        aiPolicyLimits: { aiRequests: 20, aiFiveHourTokens: 200, aiWeeklyTokens: 1200 },
      })
      await makeController(5, { fiveHour: 0, weekly: 5000 }).usage({ query: {} } as unknown as Request, response)
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({
          daily: expect.objectContaining({ limitRequests: 5 }),
          tokens: expect.objectContaining({
            fiveHour: expect.objectContaining({ limitTokens: 200 }),
            weekly: expect.objectContaining({ limitTokens: 900 }),
          }),
        }),
      )
    })

    it('reports user-specific token windows while retaining the independent daily request limit', async () => {
      redis.get.mockImplementation(async (key: string) => (key.includes('{') ? null : '3'))
      redis.zrangebyscore.mockResolvedValue([`${Date.now()}:120:abc`])
      const response = responseWith({
        [SettingName.NAMES.AiRequestLimit]: 7,
        [SettingName.NAMES.AiFiveHourTokenLimit]: 300,
        [SettingName.NAMES.AiWeeklyTokenLimit]: 900,
      })

      await makeController(100, { fiveHour: 1_000, weekly: 5_000 }).usage({ query: {} } as unknown as Request, response)

      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({
          daily: expect.objectContaining({ limitRequests: 7 }),
          tokens: expect.objectContaining({
            fiveHour: expect.objectContaining({ limitTokens: 300 }),
            weekly: expect.objectContaining({ limitTokens: 900 }),
          }),
        }),
      )
    })
  })

  describe('assigned/default profile discovery', () => {
    const profile = {
      id: 'assigned-local',
      name: 'Assigned local model',
      provider: 'openai-compatible' as const,
      baseUrl: 'http://127.0.0.1:1234/v1',
      model: 'local-model',
      enabled: true,
      apiKey: 'server-only-secret',
      maxOutputTokens: 512,
    }

    let resolver: {
      resolveAssistantProfiles: jest.Mock
      resolveActiveProfile: jest.Mock
    }

    beforeEach(() => {
      resolver = {
        resolveAssistantProfiles: jest.fn().mockResolvedValue({
          profiles: [profile],
          defaultProfileId: profile.id,
        }),
        resolveActiveProfile: jest.fn().mockResolvedValue(profile),
      }
    })

    const controller = () =>
      new AssistantController(
        {} as AssistantProviderConfig,
        '',
        'fallback-model',
        0,
        [],
        redis as never,
        resolver as never,
      )

    it('returns only the authenticated user assignment and marks it private without exposing connection secrets', async () => {
      const response = responseWith({})

      await controller().config({} as Request, response)

      expect(resolver.resolveActiveProfile).toHaveBeenCalledWith(undefined, {
        userIdentifiers: ['user-1', 'user@example.test'],
        roleNames: [RoleName.NAMES.FullUser],
      })
      expect(response.setHeader).toHaveBeenCalledWith('Cache-Control', 'private, no-store, max-age=0')
      expect(response.setHeader).toHaveBeenCalledWith('Pragma', 'no-cache')
      expect(response.vary).toHaveBeenCalledWith('Authorization')
      expect(response.getHeader('Vary')).toBe('Origin, Authorization')
      expect(jsonMock).toHaveBeenCalledWith({
        internetAccessEnabled: true,
        providers: ['openai'],
        defaultProvider: 'openai',
        defaultModel: 'local-model',
        profileConfigured: true,
        supportsImageInputs: false,
        effectiveProfile: {
          id: 'assigned-local',
          name: 'Assigned local model',
          provider: 'openai-compatible',
          model: 'local-model',
          supportsImageInputs: false,
        },
      })
      const serialized = JSON.stringify(jsonMock.mock.calls[0][0])
      expect(serialized).not.toContain('server-only-secret')
      expect(serialized).not.toContain('127.0.0.1')
    })

    it('returns configured context metadata and streams it even when the upstream omits token counts', async () => {
      resolver.resolveActiveProfile.mockResolvedValue({ ...profile, contextWindowTokens: 128000 })
      await controller().config({} as Request, responseWith({}))
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({ effectiveProfile: expect.objectContaining({ contextWindowTokens: 128000 }) }),
      )
      ;(resolveProvider as jest.Mock).mockReturnValueOnce({
        id: 'openai',
        async *send() {
          yield { kind: 'finish', stopReason: 'end_turn' }
        },
      })
      const response = responseWith({})
      await controller().streamCompletion(
        { body: { messages: [], contextWindowTokens: 999 }, headers: {}, on: jest.fn() } as unknown as Request,
        response,
      )
      expect(response.write).toHaveBeenCalledWith(
        expect.stringContaining('"kind":"usage","contextWindowTokens":128000'),
      )
      expect(response.write).not.toHaveBeenCalledWith(expect.stringContaining('"promptTokens":'))
    })

    it('reports server internet lockdown and refuses an unreadable policy', async () => {
      const policy = jest.fn().mockResolvedValue(false)
      Object.assign(resolver, { resolveAssistantInternetAccessEnabled: policy })
      await controller().config({} as Request, responseWith({}))
      expect(jsonMock).toHaveBeenLastCalledWith(expect.objectContaining({ internetAccessEnabled: false }))
      policy.mockRejectedValueOnce(new Error('sensitive policy failure'))
      await controller().config({} as Request, responseWith({}))
      expect(statusMock).toHaveBeenLastCalledWith(503)
      expect(jsonMock).toHaveBeenLastCalledWith({
        error: { tag: 'internet-access-policy-unavailable', message: 'The internet access policy is unavailable.' },
      })
    })

    it('advertises explicit image support only for the authenticated tested adapter', async () => {
      resolver.resolveActiveProfile.mockResolvedValueOnce({ ...profile, supportsImageInputs: true })
      await controller().config({} as Request, responseWith({}))
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({
          supportsImageInputs: true,
          effectiveProfile: expect.objectContaining({ supportsImageInputs: true }),
        }),
      )
    })

    it('fails closed when the authenticated assignment cannot be resolved', async () => {
      resolver.resolveActiveProfile.mockRejectedValueOnce(new Error('settings unavailable'))
      const response = responseWith({})

      await controller().config({} as Request, response)

      expect(statusMock).toHaveBeenCalledWith(503)
      expect(jsonMock).toHaveBeenCalledWith({
        error: { message: 'Assistant profile configuration is unavailable.' },
      })
      expect(response.setHeader).toHaveBeenCalledWith('Cache-Control', 'private, no-store, max-age=0')
    })

    it('uses the authenticated user assignment for Automatic model discovery', async () => {
      ;(listProviderModels as jest.Mock).mockResolvedValueOnce(['local-model'])
      const response = responseWith({})

      await controller().models({ query: {}, headers: {} } as unknown as Request, response)

      expect(resolver.resolveActiveProfile).toHaveBeenCalledWith(
        undefined,
        expect.objectContaining({ userIdentifiers: ['user-1', 'user@example.test'] }),
      )
      expect(jsonMock).toHaveBeenCalledWith({
        provider: 'openai',
        profileId: 'assigned-local',
        models: ['local-model'],
      })
    })

    it('ignores caller provider, model, profile body, and profile header hints for streams', async () => {
      const assignedProvider = {
        id: 'openai-compatible',
        async *send() {
          yield { kind: 'finish' as const, stopReason: 'end_turn' as const }
        },
      }
      ;(resolveProvider as jest.Mock).mockReturnValueOnce(assignedProvider)
      const response = responseWith({})
      const request = {
        body: {
          messages: [],
          provider: 'anthropic',
          model: 'caller-expensive-model',
          profileId: 'other-users-profile',
        },
        headers: { 'x-assistant-profile': 'header-profile' },
        on: jest.fn(),
      } as unknown as Request

      await controller().streamCompletion(request, response)

      expect(resolver.resolveActiveProfile).toHaveBeenCalledWith(undefined, {
        userIdentifiers: ['user-1', 'user@example.test'],
        roleNames: [RoleName.NAMES.FullUser],
      })
      expect(resolveProvider).toHaveBeenLastCalledWith(
        'openai',
        'local-model',
        expect.objectContaining({ openaiBaseURL: 'http://127.0.0.1:1234/v1' }),
      )
      expect(response.end).toHaveBeenCalled()
    })

    it('refuses image requests without the authoritative profile capability before provider dispatch', async () => {
      const send = jest.fn()
      ;(resolveProvider as jest.Mock).mockReturnValueOnce({ id: 'openai', send })
      const response = responseWith({})
      await controller().streamCompletion(
        {
          body: {
            messages: [
              {
                role: 'user',
                content: 'describe',
                images: [
                  { kind: 'image', name: 'p.jpg', dataUrl: 'data:image/jpeg;base64,/9j/2Q==', width: 1, height: 1 },
                ],
              },
            ],
            supportsImageInputs: true,
          },
          headers: {},
          on: jest.fn(),
        } as unknown as Request,
        response,
      )
      expect(send).not.toHaveBeenCalled()
      expect(response.write).toHaveBeenCalledWith(expect.stringContaining('not enabled'))
      expect(response.end).toHaveBeenCalled()
    })

    it('applies a server-owned narrow output cap to safety reviews', async () => {
      let providerRequest: { maxOutputTokens?: number } | undefined
      const assignedProvider = {
        id: 'openai-compatible',
        async *send(request: { maxOutputTokens?: number }) {
          providerRequest = request
          yield { kind: 'finish' as const, stopReason: 'end_turn' as const }
        },
      }
      ;(resolveProvider as jest.Mock).mockReturnValueOnce(assignedProvider)

      await controller().streamCompletion(
        {
          body: { messages: [], purpose: 'safety-review', maxOutputTokens: 1 },
          headers: {},
          on: jest.fn(),
        } as unknown as Request,
        responseWith({}),
      )

      expect(providerRequest?.maxOutputTokens).toBe(8)
    })
  })

  it('keeps the legacy server default discoverable when no profile resolver is configured', async () => {
    const response = responseWith({})

    await makeController().config({} as Request, response)

    expect(jsonMock).toHaveBeenCalledWith({
      internetAccessEnabled: true,
      providers: ['openai'],
      defaultProvider: 'openai',
      defaultModel: 'gpt-test',
      profileConfigured: false,
      supportsImageInputs: false,
      effectiveProfile: null,
    })
  })

  it('never applies another provider default model to the first configured legacy fallback', async () => {
    const providerConfig = { ollamaUrl: 'http://127.0.0.1:11434' }
    ;(configuredProviders as jest.Mock).mockReturnValue(['ollama'])
    const controller = new AssistantController(
      providerConfig,
      'unavailable-default',
      'fallback-model',
      0,
      [],
      redis as never,
    )
    const configResponse = responseWith({})

    await controller.config({} as Request, configResponse)

    expect(jsonMock).toHaveBeenCalledWith(expect.objectContaining({ defaultProvider: 'ollama', defaultModel: '' }))

    const streamResponse = responseWith({})
    await controller.streamCompletion(streamRequest(), streamResponse)

    expect(resolveProvider).not.toHaveBeenCalled()
    expect(streamResponse.write).toHaveBeenCalledWith(expect.stringContaining('has no model'))
    expect(streamResponse.end).toHaveBeenCalled()
  })

  it('ignores caller provider and model hints in legacy server-managed mode', async () => {
    const providerConfig = { ollamaUrl: 'http://127.0.0.1:11434' }
    ;(configuredProviders as jest.Mock).mockReturnValue(['ollama'])
    ;(resolveProvider as jest.Mock).mockReturnValueOnce({
      id: 'ollama',
      async *send() {
        yield { kind: 'finish' as const, stopReason: 'end_turn' as const }
      },
    })
    const controller = new AssistantController(providerConfig, 'ollama', 'server-model', 0, [], redis as never)
    const request = {
      body: { messages: [], provider: 'anthropic', model: 'caller-model', profileId: 'caller-profile' },
      headers: { 'x-assistant-profile': 'caller-header-profile' },
      on: jest.fn(),
    } as unknown as Request

    await controller.streamCompletion(request, responseWith({}))

    expect(resolveProvider).toHaveBeenLastCalledWith('ollama', 'server-model', providerConfig)
  })

  it('reserves one durable assistant attempt before provider contact and rejects its duplicate', async () => {
    const send = jest.fn(() =>
      (async function* () {
        yield { kind: 'finish' as const, stopReason: 'end_turn' as const }
      })(),
    )
    ;(configuredProviders as jest.Mock).mockReturnValue(['openai'])
    ;(resolveProvider as jest.Mock).mockReturnValue({ id: 'openai', send })
    redis.set.mockResolvedValueOnce('OK').mockResolvedValueOnce(null)
    const controller = makeController()
    const request = () =>
      ({ body: { messages: [] }, headers: { 'idempotency-key': 'attempt-one' }, on: jest.fn() }) as unknown as Request

    await controller.streamCompletion(request(), responseWith({}))
    const duplicateResponse = responseWith({})
    await controller.streamCompletion(request(), duplicateResponse)

    expect(send).toHaveBeenCalledTimes(1)
    expect(redis.set).toHaveBeenCalledTimes(2)
    expect(redis.set.mock.calls[0][0]).toMatch(/^assistant:attempt:v1:[a-f0-9]{64}$/u)
    expect(statusMock).toHaveBeenCalledWith(409)
    expect(jsonMock).toHaveBeenCalledWith(
      expect.objectContaining({ error: expect.objectContaining({ tag: 'assistant-attempt-already-used' }) }),
    )
  })

  it('fails closed before provider contact when an idempotent attempt has no shared store', async () => {
    const send = jest.fn()
    ;(configuredProviders as jest.Mock).mockReturnValue(['openai'])
    ;(resolveProvider as jest.Mock).mockReturnValue({ id: 'openai', send })
    const controller = new AssistantController({} as AssistantProviderConfig, 'openai', 'gpt-test', 0, [], undefined)
    const response = responseWith({})
    const request = {
      body: { messages: [] },
      headers: { 'idempotency-key': 'attempt-without-store' },
      on: jest.fn(),
    } as unknown as Request

    await controller.streamCompletion(request, response)

    expect(send).not.toHaveBeenCalled()
    expect(statusMock).toHaveBeenCalledWith(503)
    expect(jsonMock).toHaveBeenCalledWith(
      expect.objectContaining({ error: expect.objectContaining({ tag: 'assistant-attempt-store-unavailable' }) }),
    )
  })
})
