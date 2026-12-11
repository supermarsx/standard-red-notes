import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { emptyAdminUsersFilterState } from './adminHelpers'
import { adminUserActionFailureKey, describeAdminUsersActiveFilters as describeFilters } from './adminUsersUi'

const i18n = initializeI18n()
beforeAll(() => changeLanguage('en-US'))

it.each([
  ['Admin role required.', 'adminUserActionRequiresAdmin'],
  ['Cannot suspend the last remaining administrator.', 'adminUserActionLastAdmin'],
  ['You cannot delete your own account from the admin panel.', 'adminUserActionOwnAccount'],
  ['Confirmation email does not match.', 'adminUserActionEmailMismatch'],
  ["No user with email 'former@example.com'.", 'adminUserActionAccountMissing'],
  ['Unexpected upstream response', undefined],
])('maps the account action response %s to its translation key', (message, key) => {
  expect(adminUserActionFailureKey(message)).toBe(key)
})

const describeAdminUsersActiveFilters = (filters: Parameters<typeof describeFilters>[0], language = 'en-US') =>
  describeFilters(filters, i18n.getFixedT(language, 'settings'), language)

describe('describeAdminUsersActiveFilters', () => {
  const base = emptyAdminUsersFilterState()

  it('returns no chips for the empty filter state', () => {
    expect(describeAdminUsersActiveFilters(base)).toEqual([])
  })

  it('ignores whitespace-only email search', () => {
    expect(describeAdminUsersActiveFilters({ ...base, email: '   ' })).toEqual([])
  })

  it('describes a trimmed email search', () => {
    expect(describeAdminUsersActiveFilters({ ...base, email: ' a@b.com ' })).toEqual([
      { key: 'email', label: 'Email contains “a@b.com”' },
    ])
  })

  it('describes each subscription filter value', () => {
    expect(describeAdminUsersActiveFilters({ ...base, subscription: 'active' })[0].label).toBe('Active subscription')
    expect(describeAdminUsersActiveFilters({ ...base, subscription: 'inactive' })[0].label).toBe(
      'Inactive subscription',
    )
    expect(describeAdminUsersActiveFilters({ ...base, subscription: 'none' })[0].label).toBe('No subscription')
  })

  it('describes both banned filter values', () => {
    expect(describeAdminUsersActiveFilters({ ...base, banned: 'yes' })[0].label).toBe('Banned only')
    expect(describeAdminUsersActiveFilters({ ...base, banned: 'no' })[0].label).toBe('Not banned')
  })

  it('describes role and date bounds', () => {
    expect(describeAdminUsersActiveFilters({ ...base, role: 'PRO_USER' })[0]).toEqual({
      key: 'role',
      label: 'Role: Full user',
    })
    expect(describeAdminUsersActiveFilters({ ...base, createdAfter: '2026-01-01' })[0].label).toBe(
      'Created after 1/1/2026',
    )
    expect(describeAdminUsersActiveFilters({ ...base, createdBefore: '2026-02-01' })[0].label).toBe(
      'Created before 2/1/2026',
    )
  })

  it('lists every active filter, in control order', () => {
    const chips = describeAdminUsersActiveFilters({
      email: 'x',
      subscription: 'none',
      banned: 'yes',
      role: 'CORE_USER',
      createdAfter: '2026-01-01',
      createdBefore: '2026-02-01',
    })
    expect(chips.map((chip) => chip.key)).toEqual([
      'email',
      'subscription',
      'banned',
      'role',
      'createdAfter',
      'createdBefore',
    ])
  })

  it('localizes a search value and date chip without changing the filter data', async () => {
    await changeLanguage('pt-PT')
    expect(
      describeAdminUsersActiveFilters(
        { ...base, email: ' a@b.com ', role: 'PRO_USER', createdAfter: '2026-01-02' },
        'pt-PT',
      ),
    ).toEqual([
      { key: 'email', label: 'O e-mail contém «a@b.com»' },
      { key: 'role', label: 'Função: Utilizador completo' },
      { key: 'createdAfter', label: 'Criado depois de 02/01/2026' },
    ])
  })
})
