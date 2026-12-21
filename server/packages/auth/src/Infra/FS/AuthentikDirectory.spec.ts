import { promises as fs } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Env } from '../../Bootstrap/Env'
import { mcpAccessCheck } from '../../Domain/AccessPolicies'
import { GetUserEffectivePermissions } from '../../Domain/UseCase/GetUserEffectivePermissions/GetUserEffectivePermissions'
import { AuthentikDirectory, scimAllows } from './AuthentikDirectory'

describe('Authentik directory enforcement', () => {
  const id = '11111111-1111-4111-8111-111111111111'
  const group = '22222222-2222-4222-8222-222222222222'
  const user = {
    id,
    userName: 'Alice',
    email: 'alice@example.org',
    externalId: 'CaseSensitive',
    active: true,
    validAfter: 0,
  }
  const groups = [{ id: group, displayName: 'ADMIN_USER', members: [id] }]
  let root: string
  let path: string
  let directory: AuthentikDirectory
  async function write(data: unknown = { users: [user], groups }) {
    await fs.writeFile(path + '.tmp', JSON.stringify(data))
    await fs.rename(path + '.tmp', path)
  }
  beforeEach(async () => {
    root = await fs.mkdtemp(join(tmpdir(), 'auth-scim-'))
    const settings = join(root, 'settings')
    path = settings + '.authentik.json'
    jest.replaceProperty(process, 'env', { ...process.env, AUTHENTIK_SCIM_ENFORCE: 'false', SERVER_SETTINGS_PATH: '' })
    directory = AuthentikDirectory.fromEnv(new Env({ AUTHENTIK_SCIM_ENFORCE: 'true', SERVER_SETTINGS_PATH: settings }))
    await write()
  })
  afterEach(async () => {
    jest.restoreAllMocks()
    await fs.rm(path, { force: true })
    await fs.rmdir(root)
  })

  it('only disables enforcement when absent or explicitly false', async () => {
    expect(await new AuthentikDirectory().member(user.email)).toBeUndefined()
    delete process.env.AUTHENTIK_SCIM_ENFORCE
    expect(AuthentikDirectory.fromEnv(new Env()).enforced).toBe(false)
    process.env.AUTHENTIK_SCIM_ENFORCE = 'true'
    delete process.env.SERVER_SETTINGS_PATH
    expect(await AuthentikDirectory.fromEnv(new Env()).member(user.email)).toBeNull()
  })
  it('resolves generated settings but rejects explicit blank overrides', async () => {
    delete process.env.AUTHENTIK_SCIM_ENFORCE
    delete process.env.SERVER_SETTINGS_PATH
    class GeneratedEnv extends Env {
      override load() {
        this.env = { AUTHENTIK_SCIM_ENFORCE: 'true', SERVER_SETTINGS_PATH: join(root, 'settings') }
      }
    }
    const resolve = (overrides = {}) => {
      const env = new GeneratedEnv(overrides)
      env.load()
      return AuthentikDirectory.fromEnv(env).member(user.email)
    }
    expect(await resolve()).toMatchObject({ active: true })
    expect(await resolve({ AUTHENTIK_SCIM_ENFORCE: '' })).toBeNull()
    expect(await resolve({ SERVER_SETTINGS_PATH: '' })).toBeNull()
    expect(await resolve({ AUTHENTIK_SCIM_ENFORCE: 'false' })).toBeUndefined()
  })

  it.each(['', '0', 'off', 'TRUE', ' false ', 'junk'])('denies malformed mode %j with a valid file', async (mode) => {
    process.env.AUTHENTIK_SCIM_ENFORCE = mode
    process.env.SERVER_SETTINGS_PATH = join(root, 'settings')
    expect(await AuthentikDirectory.fromEnv(new Env()).member(user.email)).toBeNull()
  })
  it('shares reads, detects replacement, and never serves stale data on failure', async () => {
    const open = jest.spyOn(fs, 'open')
    const lookup = () => directory.member(' ALICE@example.org ')
    const [member] = await Promise.all([lookup(), lookup()])
    expect(member).toMatchObject({ active: true, groups: [group] })
    expect(await lookup()).toEqual(member)
    expect(open).toHaveBeenCalledTimes(1)
    expect(await directory.member('other@example.org')).toBeNull()
    await write({ users: [{ ...user, active: false, validAfter: 100 }], groups })
    expect(scimAllows(await lookup(), new Date(201))).toBe(false)
    await write({ users: [{ ...user, validAfter: 200 }], groups })
    const enabled = await lookup()
    for (const time of [199, 200, 201]) {
      expect(scimAllows(enabled, new Date(time))).toBe(time > 200)
      expect(scimAllows(enabled, new Date(time).toISOString())).toBe(time > 200)
    }
    expect(scimAllows(enabled, undefined)).toBe(false)
    await write()
    expect(await lookup()).toBeNull()
    await fs.writeFile(path, '{')
    expect(await lookup()).toBeNull()
    await fs.unlink(path)
    expect(await lookup()).toBeNull()
  })
  it.each([
    { email: 'other@example.org' },
    { externalId: 'casesensitive' },
    { active: false },
    { validAfter: -1 },
    { validAfter: 1.5 },
    { active: 'true' },
  ])('rejects invalid changes %j', async (changes) => {
    expect(await directory.member(user.email)).toBeTruthy()
    const changed = { ...user, ...changes }
    await write({ users: [changed], groups })
    expect(await directory.member(changed.email)).toBeNull()
  })
  it.each([
    { users: [user, user], groups },
    { users: [user], groups: [{ ...groups[0], members: [group] }] },
    { users: [user], groups: [{ ...groups[0], roles: ['Admin'] }] },
  ])('rejects malformed directories %j', async (data) => {
    await write(data)
    expect(await directory.member(user.email)).toBeNull()
  })
  it('checks MCP credentials even without policies, and uses group IDs only for restrictions', async () => {
    const uuid = '33333333-3333-4333-8333-333333333333'
    const users = {
      findOneByUuid: jest.fn().mockResolvedValue({ uuid, email: user.email, roles: Promise.resolve([]) }),
    } as never
    const local = { findByUserUuid: jest.fn().mockResolvedValue([]) } as never
    const policies = jest.fn().mockResolvedValue([])
    const allowed = mcpAccessCheck(policies, users, local, directory)
    await write({ users: [{ ...user, validAfter: 100 }], groups })
    expect(await allowed(uuid, undefined, { createdAt: new Date(100) })).toBe(false)
    expect(await allowed(uuid, undefined, { createdAt: new Date(101) })).toBe(true)
    policies.mockResolvedValue([
      {
        id: group,
        name: 'MCP',
        enabled: true,
        everyone: false,
        groups: [group],
        roles: [],
        users: [],
        domains: [],
        deny: ['mcp'],
        limits: {},
      },
    ])
    expect(await allowed(uuid)).toBe(false)
    const permissions = await new GetUserEffectivePermissions(users, local, {} as never, directory).execute({
      userUuid: uuid,
    })
    expect(permissions.getValue()).toMatchObject({
      policySubject: { groups: [group] },
      groupRoleNames: [],
      effectiveRoleNames: [],
      effectivePermissionNames: [],
    })
    policies.mockResolvedValue([])
    await write({ users: [{ ...user, active: false, validAfter: 200 }], groups })
    expect(await allowed(uuid)).toBe(false)
    await fs.unlink(path)
    expect(await allowed(uuid)).toBe(false)
  })
})
