import { type AccessPolicy, RoleName } from '@standardrednotes/domain-core'
import { mcpAccessCheck } from './AccessPolicies'
import type { GroupRepositoryInterface } from './Group/GroupRepositoryInterface'
import type { User } from './User/User'
import type { UserRepositoryInterface } from './User/UserRepositoryInterface'

describe('MCP policy check', () => {
  const uuid = '11111111-1111-4111-8111-111111111111'
  const group = '22222222-2222-4222-8222-222222222222'
  const user = { uuid, email: 'member@Example.com', roles: Promise.resolve([{ name: 'Direct' }]) } as User
  const rule: AccessPolicy = {
    id: group,
    name: 'Restrict MCP',
    enabled: true,
    everyone: false,
    users: [],
    groups: [],
    roles: [],
    domains: [],
    deny: ['mcp'],
    limits: {},
  }
  const policies = jest.fn()
  const findOneByUuid = jest.fn()
  const findByUserUuid = jest.fn()
  const allowed = mcpAccessCheck(
    policies,
    { findOneByUuid } as unknown as UserRepositoryInterface,
    { findByUserUuid } as unknown as GroupRepositoryInterface,
  )

  beforeEach(() => {
    findOneByUuid.mockReset().mockResolvedValue(user)
    findByUserUuid.mockReset().mockResolvedValue([{ id: group, props: { roleNames: ['Inherited'] } }])
    policies.mockReset()
  })

  it.each([
    { everyone: true },
    { users: [uuid] },
    { domains: ['example.com'] },
    { groups: [group] },
    { roles: ['Inherited'] },
    { roles: ['Direct'] },
    { roles: [RoleName.NAMES.FullUser] },
  ])('matches effective token subjects for %j', async (selector) => {
    policies.mockResolvedValue([{ ...rule, ...selector }])
    expect(await allowed(uuid)).toBe(false)
    expect(findByUserUuid).toHaveBeenCalledTimes(1)
  })

  it('rechecks policy changes while reusing an existing user and avoiding reads without restrictions', async () => {
    policies.mockResolvedValueOnce([]).mockResolvedValueOnce([{ ...rule, roles: ['other'] }])
    expect(await allowed(uuid)).toBe(true)
    expect(findByUserUuid).not.toHaveBeenCalled()
    expect(await allowed(uuid, user)).toBe(true)
    expect(findOneByUuid).not.toHaveBeenCalled()
  })

  it('fails closed on unavailable settings, missing users and group or role lookup errors', async () => {
    policies.mockResolvedValueOnce(null).mockResolvedValue([{ ...rule, groups: [group] }])
    expect(await allowed(uuid)).toBe(false)
    findOneByUuid.mockResolvedValueOnce(null).mockRejectedValueOnce(new Error('offline'))
    expect(await allowed(uuid)).toBe(false)
    expect(await allowed(uuid)).toBe(false)
    findByUserUuid.mockRejectedValue(new Error('offline'))
    expect(await allowed(uuid)).toBe(false)
    policies.mockResolvedValue([{ ...rule, roles: ['Inherited'] }])
    expect(await allowed(uuid)).toBe(false)
    policies.mockResolvedValue([{ ...rule, users: [group] }])
    expect(await allowed(uuid)).toBe(true)
  })
})
