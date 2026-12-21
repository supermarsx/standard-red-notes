import { AccessPolicy, resolveAccessPolicies, validAccessPolicies } from './AccessPolicies'

const id = (n: number) => 'aaaaaaaa-aaaa-4aaa-8aaa-' + String(n).padStart(12, '0')
const policy = (n: number, patch: Partial<AccessPolicy> = {}): AccessPolicy => ({
  id: id(n),
  name: 'Restricted tools',
  enabled: true,
  everyone: true,
  users: [],
  groups: [],
  roles: [],
  domains: [],
  deny: ['ai'],
  limits: {},
  ...patch,
})
const subject = { userUuid: id(1), email: 'Sam@Example.COM', groups: [id(2)], roles: ['Team Lead'] }

describe('validAccessPolicies', () => {
  it('accepts empty settings and inclusive list, name and limit boundaries', () => {
    expect(validAccessPolicies([])).toBe(true)
    const users = Array.from({ length: 100 }, (_, i) => id(i))
    const policies = users.map((_, i) => policy(i))
    policies[0] = policy(0, {
      name: 'x'.repeat(80),
      everyone: false,
      users,
      domains: ['sub.example.com', 'xn--bcher-kva.example'],
      roles: ['Team Lead', 'team lead'],
      deny: ['ai', 'collaboration', 'liveSync', 'workflows', 'caldav', 'davBridge', 'ocr', 'mcp'],
    })
    policies[1] = policy(1, { name: 'x', deny: [], limits: { aiRequests: 1, aiWeeklyTokens: 2_147_483_647 } })
    expect(validAccessPolicies(policies)).toBe(true)
    expect(validAccessPolicies([...policies, policy(100)])).toBe(false)
    expect(validAccessPolicies([{ ...policies[0], users: [...users, id(100)] }])).toBe(false)
  })

  it('rejects custom fields on arrays and inherited policies', () => {
    expect(validAccessPolicies(Object.assign([policy(1)], { extra: true }))).toBe(false)
    expect(validAccessPolicies([policy(1, { deny: Object.assign(['ai'], { extra: true }) })])).toBe(false)
    expect(validAccessPolicies([Object.create(policy(1))])).toBe(false)
  })

  it('requires every field and rejects duplicate IDs, sparse arrays and invalid containers', () => {
    for (const key of Object.keys(policy(1))) {
      const partial: Record<string, unknown> = { ...policy(1) }
      delete partial[key]
      expect(validAccessPolicies([partial])).toBe(false)
    }
    for (const value of [null, {}, policy(1), [null], Array(1), [policy(1), policy(1, { enabled: false })]]) {
      expect(validAccessPolicies(value)).toBe(false)
    }
  })

  it.each([
    { allow: ['ai'] },
    { id: id(1).toUpperCase() },
    { id: 'bad' },
    { name: '' },
    { name: ' padded' },
    { name: 'x'.repeat(81) },
    { enabled: 1 },
    { everyone: 'true' },
    { everyone: false },
    { users: [id(2)] },
    { everyone: false, users: [id(1).toUpperCase()] },
    { everyone: false, groups: ['bad'] },
    { everyone: false, roles: [''] },
    { everyone: false, roles: ['Admin', 'Admin'] },
    { everyone: false, roles: Array(1) },
    { everyone: false, domains: ['example.com', 'example.com'] },
    { users: null },
    { deny: [] },
    { deny: ['ai', 'ai'] },
    { deny: ['AI'] },
    { deny: ['unknown'] },
    { limits: [] },
    { limits: { extra: 1 } },
    { limits: { aiRequests: undefined } },
    { limits: { aiRequests: 0 } },
    { limits: { aiFiveHourTokens: 1.5 } },
    { limits: { aiWeeklyTokens: 2_147_483_648 } },
    { limits: { aiRequests: '2' } },
  ])('rejects invalid policy %#', (patch) => {
    expect(validAccessPolicies([{ ...policy(1), ...patch }])).toBe(false)
  })

  it.each([
    'EXAMPLE.com',
    '@example.com',
    '*.example.com',
    '.example.com',
    'a..com',
    'a.com.',
    'ä.de',
    'a_b.com',
    'a-.com',
    '-a.com',
    'a.com:80',
    'x'.repeat(64) + '.com',
    ('x'.repeat(63) + '.').repeat(4) + 'com',
  ])('rejects noncanonical domain %s', (domain) => {
    expect(validAccessPolicies([policy(1, { everyone: false, domains: [domain] })])).toBe(false)
  })
})

describe('resolveAccessPolicies', () => {
  it('combines all enabled matches in input order, applying each deny once and the lowest cap independently', () => {
    const policies = [
      policy(1, { deny: ['ocr'], limits: { aiRequests: 40, aiWeeklyTokens: 500 } }),
      policy(2, { everyone: false, users: [id(1)], groups: [id(99)], deny: ['ocr', 'mcp'] }),
      policy(3, { everyone: false, groups: [id(2)], deny: [], limits: { aiRequests: 10, aiFiveHourTokens: 60 } }),
      policy(4, { everyone: false, roles: ['Team Lead'], deny: ['caldav'], limits: { aiWeeklyTokens: 600 } }),
      policy(5, { everyone: false, domains: ['example.com'], deny: ['ai'], limits: { aiFiveHourTokens: 50 } }),
      policy(6, { enabled: false, deny: ['liveSync'], limits: { aiRequests: 1 } }),
    ]
    expect(validAccessPolicies(policies)).toBe(true)
    expect(resolveAccessPolicies(policies, subject)).toEqual({
      matched: [1, 2, 3, 4, 5].map(id),
      deny: ['ocr', 'mcp', 'caldav', 'ai'],
      limits: { aiRequests: 10, aiFiveHourTokens: 50, aiWeeklyTokens: 500 },
    })
    expect(policies[0].limits.aiRequests).toBe(40)
  })

  it.each(['s@sub.example.com', 's@notexample.com', 'example.com', '@example.com'])(
    'returns no grants or defaults for unmatched selectors and email %s',
    (email) => {
      const target = policy(1, {
        everyone: false,
        users: [id(2)],
        groups: [id(1)],
        roles: ['team lead'],
        domains: ['example.com'],
      })
      expect(resolveAccessPolicies([target], { ...subject, email })).toEqual({ matched: [], deny: [], limits: {} })
    },
  )
})
