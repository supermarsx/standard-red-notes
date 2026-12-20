import { randomBytes } from 'node:crypto'
import { promises as fs } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildDefaultOAuthConfig } from './oauthConfig'
import { SubscriptionCredentialProvider } from './SubscriptionCredentialProvider'
import { SubscriptionTokenStore } from './SubscriptionTokenStore'
import { UserSubscriptionCredentialProvider } from './UserSubscriptionCredentialProvider'

const alice = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const bob = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const key = randomBytes(32).toString('hex')

describe('personal ChatGPT device pairing', () => {
  let directory: string
  let path: string
  let now: number
  const create = () => new UserSubscriptionCredentialProvider(path, key, () => now)
  const upstream = jest.fn()
  const originalFetch = global.fetch

  beforeEach(async () => {
    directory = await fs.mkdtemp(join(tmpdir(), 'personal-chatgpt-'))
    path = join(directory, 'deployment.json')
    now = Date.now()
    global.fetch = upstream.mockReset()
  })

  afterEach(async () => {
    global.fetch = originalFetch
    await fs.rm(directory, { recursive: true, force: true })
  })

  async function begin(uuid: string) {
    upstream.mockResolvedValueOnce(Response.json({ device_auth_id: 'private-id', user_code: 'TEST-CODE' }))
    const result = await create().devicePairing(uuid)
    expect(result).toEqual({ paired: false, state: expect.any(String), userCode: 'TEST-CODE' })
    return result.state
  }

  async function approve(uuid: string, state: string, token: string) {
    now += 5_000
    upstream
      .mockResolvedValueOnce(Response.json({ authorization_code: 'approved', code_verifier: 'x'.repeat(43) }))
      .mockResolvedValueOnce(Response.json({ access_token: token, refresh_token: 'secret-refresh', expires_in: 3600 }))
    await expect(create().devicePairing(uuid, state)).resolves.toEqual({ state, paired: true })
  }

  it('binds polling and credentials to one canonical UUID across restarts, including replay and revocation', async () => {
    const state = await begin(alice.toUpperCase())
    const users = create()
    await expect(users.devicePairing(bob, state)).rejects.toThrow()
    await expect(users.devicePairing(alice, state)).resolves.toEqual({ state, paired: false })
    expect(upstream).toHaveBeenCalledTimes(1)
    await approve(alice, state, 'alice-secret')
    await expect(users.devicePairing(alice, state)).rejects.toThrow()
    expect(await users.getStatus(alice)).toEqual({ paired: true, expiresAt: now + 3_600_000, needsRepair: false })
    expect(await users.getFreshCredential(bob)).toBeNull()
    expect(await users.getStatus(bob)).toEqual({ paired: false })
    await approve(bob, await begin(bob), 'bob-secret')
    await users.unpair(alice.toUpperCase())
    expect(await users.getFreshCredential(alice)).toBeNull()
    expect(await users.getFreshCredential(bob)).toEqual({ token: 'bob-secret' })
    const raw = await fs.readFile(`${path}.users.json`, 'utf8')
    expect(raw).not.toMatch(/bob-secret|secret-refresh|bbbbbbbb-bbbb/)
  })

  it('keeps admin listing, selection and cleanup separate even with an identically named slot', async () => {
    const store = new SubscriptionTokenStore(path, key)
    const admin = new SubscriptionCredentialProvider(
      store,
      buildDefaultOAuthConfig(() => undefined),
    )
    const users = create()
    await approve(alice, await begin(alice), 'personal-secret')
    expect(await admin.listStatuses()).toEqual([])
    expect(await admin.getFreshCredential(alice)).toBeNull()
    await store.saveRecord(alice, { accessToken: 'deployment-secret', pairedAt: now, expiresAt: now + 3_600_000 })
    const deploymentBytes = await fs.readFile(path)
    expect(await admin.getFreshCredential(alice)).toEqual({ token: 'deployment-secret' })
    expect(await users.getFreshCredential(alice)).toEqual({ token: 'personal-secret' })
    await users.unpair(alice)
    expect(await users.getFreshCredential(alice)).toBeNull()
    await approve(alice, await begin(alice), 'personal-secret')
    expect(await fs.readFile(path)).toEqual(deploymentBytes)
    await admin.unpairAll()
    expect(await users.getFreshCredential(alice)).toEqual({ token: 'personal-secret' })
    await fs.copyFile(`${path}.users.json`, path)
    await expect(admin.listStatuses()).rejects.toThrow()
    expect(await admin.getFreshCredential(alice)).toBeNull()
  })

  it('fails closed with an incorrect key and keeps the original personal pairing recoverable', async () => {
    await approve(alice, await begin(alice), 'personal-secret')
    const wrongKey = new UserSubscriptionCredentialProvider(path, randomBytes(32).toString('hex'))
    expect(await wrongKey.getStatus(alice)).toEqual({ paired: false, needsRepair: true, storeUnreadable: true })
    expect(await wrongKey.getFreshCredential(alice)).toBeNull()
    await expect(wrongKey.unpair(alice)).rejects.toThrow()
    expect(await create().getFreshCredential(alice)).toEqual({ token: 'personal-secret' })
  })

  it('supersedes prior attempts and revokes pending grants without affecting a different user', async () => {
    const old = await begin(alice)
    const other = await begin(bob)
    const current = await begin(alice)
    await expect(create().devicePairing(alice, old)).rejects.toThrow()
    await create().unpair(alice)
    await expect(create().devicePairing(alice, current)).rejects.toThrow()
    await approve(bob, other, 'still-valid')
    expect(await create().getFreshCredential(bob)).toEqual({ token: 'still-valid' })
  })

  it('refreshes only the requesting user and persists the rotated token', async () => {
    await approve(alice, await begin(alice), 'first')
    now += 3_600_000
    upstream.mockResolvedValueOnce(Response.json({ access_token: 'rotated', expires_in: 3600 }))
    const users = create()
    expect(await users.getFreshCredential(bob)).toBeNull()
    expect(await users.getFreshCredential(alice)).toEqual({ token: 'rotated' })
    expect(await create().getFreshCredential(alice)).toEqual({ token: 'rotated' })
    expect(upstream).toHaveBeenCalledTimes(4)
    expect(upstream.mock.calls[3][0].toString()).toBe('https://auth.openai.com/oauth/token')
  })

  it('rejects invalid keys, principals and poll state before touching disk or the network', async () => {
    expect(() => new UserSubscriptionCredentialProvider(path, 'bad')).toThrow()
    const users = create()
    for (const id of ['', 'default', '../other', '00000000-0000-0000-0000-000000000000']) {
      await expect(users.getStatus(id)).rejects.toThrow()
      await expect(users.devicePairing(id)).rejects.toThrow()
      await expect(users.unpair(id)).rejects.toThrow()
      await expect(users.getFreshCredential(id)).rejects.toThrow()
    }
    await expect(users.devicePairing(alice, '')).rejects.toThrow()
    expect(upstream).not.toHaveBeenCalled()
    expect(await fs.readdir(directory)).toEqual([])
  })
})
