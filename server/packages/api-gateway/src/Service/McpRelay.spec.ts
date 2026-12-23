import { randomUUID } from 'node:crypto'
import Redis from 'ioredis'
import type { ResponseLocals } from '../Controller/ResponseLocals'
import { relayMcpJob } from './McpRelay'

const tokenUuid = randomUUID()
const user = { uuid: randomUUID() }
const worker = {
  user,
  session: { uuid: randomUUID(), readonly_access: false },
  readOnlyAccess: false,
  mcpRelayTokens: [tokenUuid],
} as unknown as ResponseLocals
const client = {
  user,
  session: { uuid: randomUUID(), readonly_access: true },
  readOnlyAccess: true,
  mcpScope: { access: 'read', folderScoped: true, relayTokenUuid: tokenUuid },
} as unknown as ResponseLocals
const ciphertext = Buffer.alloc(40, 1).toString('base64')
const id = randomUUID()
const submit = { action: 'submit', id, ciphertext }
const take = { action: 'take', tokenUuids: [tokenUuid] }
const finish = { action: 'finish', id, status: 'applied', tokenUuid, noteUuid: randomUUID() }
const status = { action: 'status', id }
const evaluate = jest.fn()
const fake = { eval: evaluate } as unknown as Redis
beforeEach(() => evaluate.mockReset())

it.each([
  [client, take],
  [client, finish],
  [worker, submit],
  [worker, status],
  [{ ...worker, mcpScope: { access: 'write' } }, take],
  [{ ...worker, readOnlyAccess: true }, take],
  [{ ...worker, session: undefined }, take],
  [{ ...worker, mcpRelayTokens: [] }, finish],
  [{ ...client, mcpScope: { access: 'read' } }, submit],
  [client, { ...submit, tokenUuid: randomUUID() }],
  [client, { ...status, tokenUuid: randomUUID() }],
  [{ ...client, session: worker.session }, submit],
] as const)('rejects unauthorized relay actions before Redis %#', async (locals, body) => {
  expect((await relayMcpJob(fake, locals as ResponseLocals, body)).code).toBe(403)
  expect(evaluate).not.toHaveBeenCalled()
})

it.each(['', 'abc', 'a'.repeat(39), ciphertext + '\n', 'A'.repeat(1572868), Buffer.alloc(28).toString('base64')])(
  'rejects malformed, empty and oversized ciphertext %#',
  async (value) => {
    expect((await relayMcpJob(fake, client, { ...submit, ciphertext: value })).code).toBe(400)
    expect(evaluate).not.toHaveBeenCalled()
  },
)

it('bounds worker requests and accepts a list of exactly 32 token UUIDs', async () => {
  evaluate.mockResolvedValue(['empty'])
  const tokenUuids = [...Array.from({ length: 31 }, () => randomUUID()), tokenUuid]
  expect((await relayMcpJob(fake, worker, { ...take, tokenUuids })).data).toEqual({ job: null })
  expect(evaluate.mock.calls[0].slice(10)).toEqual([tokenUuid])
  expect((await relayMcpJob(fake, worker, { ...take, tokenUuids: [...tokenUuids, randomUUID()] })).code).toBe(400)
  expect(evaluate).toHaveBeenCalledTimes(1)
})

it('requires Redis and never echoes Redis errors', async () => {
  evaluate.mockRejectedValue(new Error(ciphertext))
  for (const redis of [undefined, fake]) {
    expect(await relayMcpJob(redis, client, submit)).toEqual({
      code: 503,
      data: { error: { code: 'RELAY_UNAVAILABLE' } },
    })
  }
})

// Set MCP_RELAY_TEST_REDIS_URL to a disposable Redis instance. Every test uses a unique account slot.
const integration = process.env.MCP_RELAY_TEST_REDIS_URL ? describe : describe.skip
integration('atomic relay on Redis', () => {
  let redis: Redis
  const prefix = 'mcp:relay:{' + user.uuid + '}:'
  const run = (locals: ResponseLocals, body: Record<string, unknown>) => relayMcpJob(redis, locals, body)
  beforeAll(async () => {
    redis = new Redis(process.env.MCP_RELAY_TEST_REDIS_URL as string)
    await redis.ping()
  })
  afterEach(async () => {
    await redis.del(prefix + 'jobs', prefix + 'deadlines', prefix + 'seen', prefix + 'receipt:' + id)
  })
  afterAll(() => redis.disconnect())

  it('allows exactly one claim, binds the finishing session and refuses replay', async () => {
    expect((await run(client, submit)).data).toEqual({ status: 'pending' })
    expect((await run(client, submit)).code).toBe(409)
    expect((await run(client, { ...submit, id: randomUUID() })).code).toBe(409)
    expect((await run(client, { ...submit, ciphertext: Buffer.alloc(40, 2).toString('base64') })).code).toBe(409)
    const ttl = await redis.pttl(prefix + 'jobs')
    expect(ttl).toBeGreaterThan(0)
    expect(ttl).toBeLessThanOrEqual(45000)
    expect((await run(worker, finish)).code).toBe(409)
    const other = { ...worker, session: { ...worker.session!, uuid: randomUUID() } }
    const claims = await Promise.all([run(worker, take), run(other, take)])
    const winner = 'job' in claims[0].data && claims[0].data.job ? 0 : 1
    expect(claims[winner].data).toEqual({ job: { id, tokenUuid, ciphertext } })
    expect(claims[1 - winner].data).toEqual({ job: null })
    expect(await redis.hget(prefix + 'jobs', id + ':body')).toBeNull()
    expect((await run(client, status)).data).toEqual({ status: 'pending' })
    const sessions = [worker, other]
    expect((await run(sessions[1 - winner], finish)).code).toBe(409)
    expect((await run(sessions[winner], finish)).code).toBe(200)
    expect((await run(sessions[winner], { ...finish, status: 'rejected', noteUuid: undefined })).code).toBe(409)
    expect((await run(client, status)).data).toEqual({ status: 'applied', noteUuid: finish.noteUuid })
  })

  it('keeps a timely result readable after the original job expires, without making it claimable again', async () => {
    await run(client, submit)
    await run(worker, take)
    expect((await run(worker, finish)).code).toBe(200)
    // Simulate the jobs key reaching its deadline before the next status poll.
    await redis.del(prefix + 'jobs', prefix + 'deadlines')
    expect((await run(client, status)).data).toEqual({ status: 'applied', noteUuid: finish.noteUuid })
    expect((await run(worker, take)).data).toEqual({ job: null })
    expect((await run(client, submit)).code).toBe(409)
    const receipt = prefix + 'receipt:' + id
    const ttl = await redis.pttl(receipt)
    expect(ttl).toBeGreaterThan(0)
    expect(ttl).toBeLessThanOrEqual(45000)
    await redis.del(receipt)
    expect((await run(client, status)).data).toEqual({ status: 'expired' })
  })

  it('binds a lost finish acknowledgment to the original worker, token and exact result', async () => {
    await run(client, submit)
    await run(worker, take)
    const result = await run(worker, finish)
    expect(result.code).toBe(200)
    const receipt = prefix + 'receipt:' + id
    await redis.pexpire(receipt, 10000)
    expect(await run(worker, finish)).toEqual(result)
    expect(await redis.pttl(receipt)).toBeLessThanOrEqual(10000)
    expect(await redis.hget(receipt, 'body')).toBeNull()
    const other = randomUUID()
    const stranger = { ...worker, session: { ...worker.session!, uuid: other } }
    expect((await run(stranger, finish)).code).toBe(409)
    expect((await run(worker, { ...finish, noteUuid: other })).code).toBe(409)
    expect((await run({ ...worker, mcpRelayTokens: [other] }, { ...finish, tokenUuid: other })).code).toBe(409)
    expect((await run({ ...client, mcpScope: { ...client.mcpScope!, relayTokenUuid: other } }, status)).data).toEqual({
      status: 'expired',
    })
    expect((await run({ ...client, user: { ...client.user, uuid: other } }, status)).data).toEqual({
      status: 'expired',
    })
    expect((await run(client, status)).data).toEqual({ status: 'applied', noteUuid: finish.noteUuid })
  })

  it('isolates accounts, tokens and expired jobs even after claiming', async () => {
    await run(client, submit)
    const other = randomUUID()
    expect((await run({ ...worker, user: { ...worker.user, uuid: other } }, take)).data).toEqual({ job: null })
    expect((await run({ ...worker, mcpRelayTokens: [other] }, { ...take, tokenUuids: [other] })).data).toEqual({
      job: null,
    })
    expect((await run({ ...client, mcpScope: { ...client.mcpScope!, relayTokenUuid: other } }, status)).data).toEqual({
      status: 'expired',
    })
    await run(worker, take)
    await redis.zadd(prefix + 'deadlines', 0, id)
    expect((await run(worker, finish)).code).toBe(409)
    expect((await run(client, status)).data).toEqual({ status: 'expired' })
    expect((await run(client, submit)).code).toBe(409)
  })

  it('bounds submissions per account and propagates rejections without note identifiers', async () => {
    await run(client, submit)
    await run(worker, take)
    await run(worker, { ...finish, status: 'rejected', noteUuid: undefined })
    expect((await run(client, status)).data).toEqual({ status: 'rejected' })
    const another = (n: number) => ({ ...submit, id: randomUUID(), ciphertext: Buffer.alloc(40, n).toString('base64') })
    // The completed job consumes no pending queue capacity.
    for (let i = 2; i <= 17; i++) {
      expect((await run(client, another(i))).code).toBe(200)
    }
    expect((await run(client, another(18))).code).toBe(429)
    expect((await run(client, status)).data).toEqual({ status: 'rejected' })
  })
})

it('leaves oversized relay jobs unclaimed for a larger transport', async () => {
  evaluate.mockResolvedValueOnce(['unclaimed-large'])
  await expect(relayMcpJob(fake, worker, { ...take, bounded: true })).resolves.toEqual({
    code: 200,
    data: { job: null, requiresHttp: true },
  })
  expect(evaluate.mock.calls[0]).toContain('take-bounded')
})
