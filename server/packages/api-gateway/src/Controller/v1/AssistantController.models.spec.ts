import 'reflect-metadata'
import type { Request, Response as ExpressResponse } from 'express'
import { RoleName, SettingName } from '@standardrednotes/domain-core'
import { AssistantController } from './AssistantController'

const owner = '11111111-1111-4111-8111-111111111111'
const originalFetch = global.fetch
const remote = jest.fn()
const entry = {
  slug: 'gpt-test',
  display_name: ' GPT Test ',
  visibility: 'list',
  priority: 2,
  supported_reasoning_levels: [{ effort: 'low' }, { effort: 'high' }, { effort: 'high' }, { effort: 'unknown' }],
  default_reasoning_level: 'high',
  base_instructions: 'never expose this',
}
const expected = {
  model: 'gpt-test',
  label: 'GPT Test',
  efforts: ['low', 'high'],
  defaultEffort: 'high',
  isDefault: true,
}
const catalog = (...models: unknown[]) => new Response(JSON.stringify({ models }))

function fixture(overrides = {}) {
  const personal = {
    getFreshCredential: jest.fn().mockResolvedValue({ token: 'personal-secret', accountId: 'owner-id' }),
  }
  const server = { getFreshCredential: jest.fn().mockResolvedValue({ token: 'server-secret' }) }
  const controller = new AssistantController(
    {
      openaiAuthMode: 'subscription',
      openaiSubscriptionBaseURL: 'https://other.invalid',
      openaiExtraHeaders: '{"X-Custom":"untrusted"}',
      openaiSubscriptionToken: 'environment-secret',
    },
    '',
    '',
    0,
    [],
    undefined,
    undefined,
    server as never,
    0,
    0,
    personal as never,
  )
  const response = {
    locals: {
      user: { uuid: owner },
      session: { uuid: 'session', readonly_access: false },
      roles: [{ name: RoleName.NAMES.AdminUser }],
      ...overrides,
    },
    setHeader: jest.fn(),
    vary: jest.fn(),
    status: jest.fn().mockReturnThis(),
    json: jest.fn(),
  }
  const res = response as unknown as ExpressResponse
  const mine = () =>
    controller.personalPairing(
      {
        body: {
          action: 'models',
          subscriptionId: 'other',
          userUuid: 'other',
          url: 'https://other.invalid',
        },
      } as Request,
      res,
    )
  const shared = (subscriptionId: unknown) =>
    controller.subscriptionModels({ body: { subscriptionId, userUuid: 'other' } } as Request, res)
  return { personal, server, response, mine, shared }
}

beforeEach(() => {
  global.fetch = remote.mockReset()
})
afterEach(() => {
  global.fetch = originalFetch
  jest.useRealTimers()
})

it('uses only the authenticated owner and the official catalog with no inherited headers or redirects', async () => {
  const { personal, server, response, mine } = fixture({ roles: [] })
  remote.mockResolvedValue(catalog(entry))
  await mine()
  expect(personal.getFreshCredential).toHaveBeenCalledWith(owner)
  expect(server.getFreshCredential).not.toHaveBeenCalled()
  expect(remote).toHaveBeenCalledTimes(1)
  expect(remote).toHaveBeenCalledWith('https://chatgpt.com/backend-api/codex/models?client_version=0.179.0', {
    method: 'GET',
    redirect: 'error',
    signal: expect.any(AbortSignal),
    cache: 'no-store',
    headers: { Authorization: 'Bearer personal-secret', 'ChatGPT-Account-Id': 'owner-id', Accept: 'application/json' },
  })
  expect(response.json).toHaveBeenCalledWith({ models: [expected] })
  expect(response.setHeader).toHaveBeenCalledWith('Cache-Control', 'private, no-store, max-age=0')
  expect(response.vary).toHaveBeenCalledWith('Authorization')
})

it('uses only the specified paired deployment slot, never a personal or environment fallback', async () => {
  const { personal, server, shared, response } = fixture()
  remote.mockResolvedValue(catalog(entry))
  await shared('team-a')
  expect(server.getFreshCredential).toHaveBeenCalledWith('team-a')
  expect(personal.getFreshCredential).not.toHaveBeenCalled()
  expect(remote.mock.calls[0][1].headers).toEqual({ Authorization: 'Bearer server-secret', Accept: 'application/json' })
  expect(response.json).toHaveBeenCalledWith({ models: [expected] })
  server.getFreshCredential.mockResolvedValue(null)
  await shared('team-b')
  expect(remote).toHaveBeenCalledTimes(1)
  expect(response.status).toHaveBeenCalledWith(503)
})

it.each([{}, [], null, undefined, '', '../default', 'constructor', 'team\n'])('rejects invalid IDs %#', async (id) => {
  const { server, response, shared } = fixture()
  await shared(id)
  expect(response.status).toHaveBeenCalledWith(400)
  expect(server.getFreshCredential).not.toHaveBeenCalled()
  expect(remote).not.toHaveBeenCalled()
})

it('requires a verified admin role before accessing deployment pairing', async () => {
  const { response, server, shared } = fixture({ roles: [{ name: RoleName.NAMES.FullUser }] })
  await shared('team-a')
  expect(response.status).toHaveBeenCalledWith(403)
  expect(server.getFreshCredential).not.toHaveBeenCalled()
})

it.each([
  { user: { uuid: 'bad' } },
  { session: undefined },
  { session: { uuid: 'session', readonly_access: true } },
  { mcpScope: { access: 'write' } },
  { readOnlyAccess: true },
  { settings: { [SettingName.NAMES.AiEnabled]: 'false' } },
])('denies both routes before touching credentials %#', async (overrides) => {
  const { response, personal, server, shared, mine } = fixture(overrides)
  await shared('team')
  await mine()
  expect(response.status.mock.calls).toEqual([[403], [403]])
  expect(server.getFreshCredential).not.toHaveBeenCalled()
  expect(personal.getFreshCredential).not.toHaveBeenCalled()
  expect(remote).not.toHaveBeenCalled()
})

it('orders visible unique models and keeps each model’s validated efforts and default independent', async () => {
  const { response, mine } = fixture()
  remote.mockResolvedValue(
    catalog(
      null,
      { ...entry, visibility: 'hide' },
      { ...entry, slug: '../other' },
      { ...entry, slug: 'personal-secret' },
      { ...entry, slug: 'off', disabled: true },
      { ...entry, slug: 'private', visibility: 'none' },
      entry,
      { ...entry, display_name: 'duplicate' },
      {
        ...entry,
        slug: 'fast',
        display_name: 'owner-id',
        priority: 0,
        supported_reasoning_levels: ['minimal', 'medium'],
      },
      { ...entry, slug: 'slow', display_name: '<bad>', priority: 1, supported_reasoning_levels: [{ effort: 'xhigh' }] },
      { ...entry, slug: 'plain', display_name: 'Plain', supported_reasoning_levels: [], default_reasoning_level: null },
      {
        ...entry,
        slug: 'explicit',
        display_name: 'Explicit',
        supported_reasoning_levels: ['none'],
        default_reasoning_level: 'none',
      },
    ),
  )
  await mine()
  expect(response.json).toHaveBeenCalledWith({
    models: [
      { model: 'fast', label: 'fast', efforts: ['minimal', 'medium'], defaultEffort: 'medium', isDefault: true },
      { model: 'slow', label: 'slow', efforts: ['xhigh'], defaultEffort: 'xhigh', isDefault: false },
      { ...expected, isDefault: false },
      { model: 'plain', label: 'Plain', efforts: [], defaultEffort: '', isDefault: false },
      { model: 'explicit', label: 'Explicit', efforts: ['none'], defaultEffort: 'none', isDefault: false },
    ],
  })
})

it('does not echo upstream, network or credential errors and rejects oversized or unusable catalogs', async () => {
  const { response, mine, personal } = fixture()
  const secret = 'personal-secret owner-id private-error'
  personal.getFreshCredential
    .mockRejectedValueOnce(new Error(secret))
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce({ token: 'bad\r\nheader' })
    .mockResolvedValueOnce({ token: 'ok', accountId: 'bad\n' })
  const failures = [
    new Response(secret, { status: 401 }),
    new Response(secret, { status: 302 }),
    new Response(secret),
    new Response('{}'),
    catalog(),
    catalog({ ...entry, supported_reasoning_levels: ['unknown'] }),
    new Response('{}', { headers: { 'content-length': '999999999' } }),
    new Response(' '.repeat(8 * 1024 * 1024) + JSON.stringify({ models: [entry] })),
  ]
  remote.mockRejectedValueOnce(new Error(secret))
  for (const failure of failures) {
    remote.mockResolvedValueOnce(failure)
  }
  for (let i = 0; i < failures.length + 5; i++) {
    await mine()
  }
  expect(remote).toHaveBeenCalledTimes(failures.length + 1)
  expect(response.status.mock.calls).toEqual(Array(failures.length + 5).fill([503]))
  expect(response.json.mock.calls).toEqual(
    Array(failures.length + 5).fill([
      { error: { message: 'ChatGPT models are unavailable. Check your pairing and retry.' } },
    ]),
  )
})

it('bounds credential refresh and never starts a late request after timeout', async () => {
  jest.useFakeTimers()
  const { response, personal, mine } = fixture()
  let release!: () => void
  personal.getFreshCredential.mockImplementation(
    () =>
      new Promise((resolve) => {
        release = () => resolve({ token: 'late' })
      }),
  )
  const pending = mine()
  await jest.advanceTimersByTimeAsync(15_000)
  await pending
  release()
  await Promise.resolve()
  expect(response.status).toHaveBeenCalledWith(503)
  expect(remote).not.toHaveBeenCalled()
})

it('aborts stalled network discovery and returns a sanitized error', async () => {
  jest.useFakeTimers()
  const { response, shared } = fixture()
  remote.mockImplementation(() => new Promise(() => undefined))
  const pending = shared('team')
  await jest.advanceTimersByTimeAsync(15_000)
  await pending
  expect(remote.mock.calls[0][1].signal.aborted).toBe(true)
  expect(response.status).toHaveBeenCalledWith(503)
  expect(response.setHeader).toHaveBeenCalledWith('Cache-Control', 'private, no-store, max-age=0')
})
