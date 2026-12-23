import { createCipheriv, randomBytes, randomUUID, webcrypto } from 'node:crypto'
import { TextDecoder } from 'node:util'
import type { WebApplication } from '@/Application/WebApplication'
import { observeMcpRelay, saveRelayGrant, forgetRelayGrant } from './McpRelay'
import { applyRelayEdit } from './McpRelayEdits'

jest.mock('./McpRelayEdits', () => ({ applyRelayEdit: jest.fn() }))

const original = Object.getOwnPropertyDescriptor(globalThis, 'crypto')
const decoder = Object.getOwnPropertyDescriptor(globalThis, 'TextDecoder')
beforeEach(() => {
  jest.useFakeTimers()
  Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true })
  Object.defineProperty(globalThis, 'TextDecoder', { value: TextDecoder, configurable: true })
})
afterEach(() => {
  jest.useRealTimers()
  if (original) Object.defineProperty(globalThis, 'crypto', original)
  if (decoder) Object.defineProperty(globalThis, 'TextDecoder', decoder)
})

function fixture() {
  const storage = new Map<string, unknown>()
  const secret = randomBytes(32)
  const id = randomUUID()
  const tokenUuid = randomUUID()
  const uuid = randomUUID()
  const grant = {
    tokenUuid,
    key: secret.toString('base64'),
    folderUuids: [randomUUID()],
    tagUuids: [],
    tools: ['notes.update'],
  }
  const edit = {
    id,
    tokenUuid,
    uuid,
    issuedAt: Date.now(),
    tool: 'notes.update',
    changeTitle: 'Fix title',
    patch: { title: 'secret text' },
  }
  const tokens = [{ uuid: tokenUuid, scope: 'write', relay: true, expiresAt: null }]
  const job = { id, tokenUuid, ciphertext: '' }
  const finish = jest.fn()
  let done: () => void
  const serverJsonRequest = jest.fn(async (_path, body) => {
    if (body.action === 'take') return { ok: true, data: { job } }
    finish(body)
    done()
    return { ok: true }
  })
  const application = {
    sessions: { getUser: () => ({ uuid: 'owner' }), isSignedIn: () => true },
    isLaunched: () => true,
    getHost: { execute: () => ({ getValue: () => 'https://example.test' }) },
    storage: {
      getValue: (k: string) => storage.get(k),
      isStorageContextCurrent: async () => true,
      setValuesAtomicallyAndAwaitPersist: async (values: Record<string, unknown>) =>
        Object.entries(values).forEach(([k, v]) => storage.set(k, v)),
      setValueAndAwaitPersist: async (k: string, v: unknown) => storage.set(k, v),
    },
    serverJsonRequest,
    legacyApi: { listMcpTokens: async () => ({ data: { mcpTokens: tokens } }) },
    addEventObserver: () => jest.fn(),
  } as unknown as WebApplication
  const stop = observeMcpRelay(application)
  jest.mocked(applyRelayEdit).mockResolvedValue(uuid)
  async function submit(ms = 0) {
    const iv = randomBytes(12)
    const cipher = createCipheriv('aes-256-gcm', secret, iv)
    job.ciphertext = Buffer.concat([
      iv,
      cipher.update(JSON.stringify(edit)),
      cipher.final(),
      cipher.getAuthTag(),
    ]).toString('base64')
    const result = new Promise<void>((resolve) => {
      done = resolve
    })
    await jest.advanceTimersByTimeAsync(ms)
    await result
  }
  return { application, grant, edit, tokens, job, submit, finish, serverJsonRequest, stop }
}

it('uses HTTP only after a bounded poll explicitly leaves a large job unclaimed', async () => {
  const f = fixture()
  await saveRelayGrant(f.application, f.grant)
  f.serverJsonRequest.mockResolvedValueOnce({ ok: true, data: { requiresHttp: true, job: null } } as never)
  const take = jest.fn().mockResolvedValue({ ok: true, data: { job: f.job } })
  f.application.httpOnlyJsonRequest = take
  await f.submit()
  expect(take).toHaveBeenCalledTimes(1)
  expect(f.serverJsonRequest.mock.calls[0][1]).toMatchObject({ bounded: true, action: 'take' })
  expect(applyRelayEdit).toHaveBeenCalledTimes(1)
  f.stop()
})

it('opens a bridge envelope and acknowledges once without sending plaintext', async () => {
  const f = fixture()
  await saveRelayGrant(f.application, f.grant)
  await f.submit()
  expect(f.finish).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'applied', noteUuid: f.edit.uuid }))
  expect(JSON.stringify(f.serverJsonRequest.mock.calls)).not.toContain('secret text')
  await f.submit(100)
  expect(f.finish).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'rejected' }))
  expect(applyRelayEdit).toHaveBeenCalledTimes(1)
  await forgetRelayGrant(f.application, f.grant.tokenUuid)
  await jest.advanceTimersByTimeAsync(5000)
  expect(f.serverJsonRequest).toHaveBeenCalledTimes(4)
  f.stop()
})

it.each(['expired', 'revoked', 'tool', 'substituted', 'wrong key'])('rejects %s jobs before mutation', async (mode) => {
  const f = fixture()
  if (mode === 'expired') f.edit.issuedAt -= 46000
  if (mode === 'revoked') f.tokens.length = 0
  if (mode === 'tool') f.edit.tool = 'notes.delete'
  if (mode === 'substituted') f.edit.id = randomUUID()
  if (mode === 'wrong key') f.grant.key = randomBytes(32).toString('base64')
  await saveRelayGrant(f.application, f.grant)
  await f.submit()
  expect(f.finish).toHaveBeenCalledWith(expect.objectContaining({ status: 'rejected' }))
  expect(applyRelayEdit).not.toHaveBeenCalled()
  f.stop()
})

it('retries a transient failure to report a saved edit without running it again', async () => {
  const f = fixture()
  try {
    await saveRelayGrant(f.application, f.grant)
    let retry!: () => void
    const receipt = new Promise<void>((resolve) => {
      retry = resolve
    })
    f.serverJsonRequest.mockResolvedValueOnce({ ok: true, data: { job: f.job } }).mockImplementationOnce(async () => {
      retry()
      throw new Error('network interrupted')
    })
    const applied = f.submit()
    await receipt
    await jest.advanceTimersByTimeAsync(250)
    await applied
    expect(f.serverJsonRequest.mock.calls[2][1]).toEqual(f.serverJsonRequest.mock.calls[1][1])
    expect(f.finish).toHaveBeenCalledWith(expect.objectContaining({ status: 'applied' }))
    expect(applyRelayEdit).toHaveBeenCalledTimes(1)
  } finally {
    f.stop()
  }
})

it('recovers polling when an operation ignores cancellation and discards a late result', async () => {
  const f = fixture()
  try {
    await saveRelayGrant(f.application, f.grant)
    let release!: () => void
    const blocked = new Promise<void>((resolve) => {
      release = resolve
    })
    f.serverJsonRequest
      .mockImplementationOnce(async () => {
        await blocked
        return { ok: true, data: { job: f.job } }
      })
      .mockResolvedValueOnce({ ok: true })
    await jest.advanceTimersByTimeAsync(45_001)
    expect(f.serverJsonRequest).toHaveBeenCalledTimes(2)
    release()
    await jest.advanceTimersByTimeAsync(1)
    expect(applyRelayEdit).not.toHaveBeenCalled()
    expect(f.finish).not.toHaveBeenCalled()
  } finally {
    f.stop()
  }
})

it('resumes immediately on reconnect, single-flights wakeups and stops listening on disposal', async () => {
  const f = fixture()
  await saveRelayGrant(f.application, f.grant)
  f.serverJsonRequest.mockRejectedValueOnce(new Error('offline'))
  await jest.advanceTimersByTimeAsync(0)
  window.dispatchEvent(new Event('online'))
  window.dispatchEvent(new Event('pageshow'))
  await f.submit()
  expect(f.serverJsonRequest).toHaveBeenCalledTimes(3)
  f.stop()
  window.dispatchEvent(new Event('online'))
  await jest.advanceTimersByTimeAsync(5000)
  expect(f.serverJsonRequest).toHaveBeenCalledTimes(3)
})
