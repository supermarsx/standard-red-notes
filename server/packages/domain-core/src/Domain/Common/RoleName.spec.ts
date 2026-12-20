import { RoleName } from './RoleName'

describe('RoleName', () => {
  it('keeps the legacy npm accessor without duplicating the full role in catalogs', () => {
    expect(RoleName.NAMES.FullUser).toBe('PRO_USER')
    expect(RoleName.NAMES.ProUser).toBe(RoleName.NAMES.FullUser)
    expect(Object.keys(RoleName.NAMES)).toContain('FullUser')
    expect(Object.values(RoleName.NAMES).filter((value) => value === 'PRO_USER')).toHaveLength(1)
  })

  it('round-trips an existing stored full role without changing its wire value', () => {
    const stored = RoleName.create('PRO_USER').getValue()
    expect(stored.value).toBe(RoleName.NAMES.FullUser)
    expect(stored.hasMoreOrEqualPowerTo(RoleName.create(RoleName.NAMES.PlusUser).getValue())).toBe(true)
    expect(stored.hasMoreOrEqualPowerTo(RoleName.create(RoleName.NAMES.AdminUser).getValue())).toBe(false)
  })

  it('should create a value object', () => {
    const valueOrError = RoleName.create(RoleName.NAMES.FullUser)

    expect(valueOrError.isFailed()).toBeFalsy()
    expect(valueOrError.getValue().value).toEqual('PRO_USER')
  })

  it('should expose ADMIN_USER as the canonical admin role value', () => {
    expect(RoleName.NAMES.AdminUser).toEqual('ADMIN_USER')

    const valueOrError = RoleName.create(RoleName.NAMES.AdminUser)

    expect(valueOrError.isFailed()).toBeFalsy()
    expect(valueOrError.getValue().value).toEqual('ADMIN_USER')
  })

  it('should accept the deprecated INTERNAL_TEAM_USER alias and normalize it to ADMIN_USER', () => {
    const valueOrError = RoleName.create('INTERNAL_TEAM_USER')

    expect(valueOrError.isFailed()).toBeFalsy()
    // Legacy input resolves to the canonical admin role value...
    expect(valueOrError.getValue().value).toEqual('ADMIN_USER')
    // ...and retains full admin power over every other role.
    const fullUserRole = RoleName.create(RoleName.NAMES.FullUser).getValue()
    expect(valueOrError.getValue().hasMoreOrEqualPowerTo(fullUserRole)).toBeTruthy()
  })

  it('should not create an invalid value object', () => {
    for (const value of ['', undefined, null, 0, 'SOME_USER']) {
      const valueOrError = RoleName.create(value as string)

      expect(valueOrError.isFailed()).toBeTruthy()
    }
  })

  it('should say if a role has more power or equal power to another role', () => {
    const fullUserRole = RoleName.create(RoleName.NAMES.FullUser).getValue()
    const plusUserRole = RoleName.create(RoleName.NAMES.PlusUser).getValue()
    const coreUser = RoleName.create(RoleName.NAMES.CoreUser).getValue()
    const internalTeamUser = RoleName.create(RoleName.NAMES.AdminUser).getValue()

    expect(internalTeamUser.hasMoreOrEqualPowerTo(fullUserRole)).toBeTruthy()
    expect(internalTeamUser.hasMoreOrEqualPowerTo(plusUserRole)).toBeTruthy()
    expect(internalTeamUser.hasMoreOrEqualPowerTo(coreUser)).toBeTruthy()

    expect(fullUserRole.hasMoreOrEqualPowerTo(internalTeamUser)).toBeFalsy()
    expect(fullUserRole.hasMoreOrEqualPowerTo(fullUserRole)).toBeTruthy()
    expect(fullUserRole.hasMoreOrEqualPowerTo(plusUserRole)).toBeTruthy()
    expect(fullUserRole.hasMoreOrEqualPowerTo(coreUser)).toBeTruthy()

    expect(plusUserRole.hasMoreOrEqualPowerTo(internalTeamUser)).toBeFalsy()
    expect(plusUserRole.hasMoreOrEqualPowerTo(fullUserRole)).toBeFalsy()
    expect(plusUserRole.hasMoreOrEqualPowerTo(plusUserRole)).toBeTruthy()
    expect(plusUserRole.hasMoreOrEqualPowerTo(coreUser)).toBeTruthy()

    expect(coreUser.hasMoreOrEqualPowerTo(internalTeamUser)).toBeFalsy()
    expect(coreUser.hasMoreOrEqualPowerTo(fullUserRole)).toBeFalsy()
    expect(coreUser.hasMoreOrEqualPowerTo(plusUserRole)).toBeFalsy()
    expect(coreUser.hasMoreOrEqualPowerTo(coreUser)).toBeTruthy()
  })

  it('should be reflexive for VaultsUser (has power >= itself)', () => {
    const vaultsUser = RoleName.create(RoleName.NAMES.VaultsUser).getValue()
    const coreUser = RoleName.create(RoleName.NAMES.CoreUser).getValue()
    const plusUserRole = RoleName.create(RoleName.NAMES.PlusUser).getValue()
    const fullUserRole = RoleName.create(RoleName.NAMES.FullUser).getValue()
    const internalTeamUser = RoleName.create(RoleName.NAMES.AdminUser).getValue()

    // Reflexivity: a VaultsUser must have power >= a VaultsUser.
    expect(vaultsUser.hasMoreOrEqualPowerTo(vaultsUser)).toBeTruthy()

    // Existing sibling relation to CoreUser is preserved.
    expect(vaultsUser.hasMoreOrEqualPowerTo(coreUser)).toBeTruthy()

    // VaultsUser does not outrank the paid/internal roles.
    expect(vaultsUser.hasMoreOrEqualPowerTo(plusUserRole)).toBeFalsy()
    expect(vaultsUser.hasMoreOrEqualPowerTo(fullUserRole)).toBeFalsy()
    expect(vaultsUser.hasMoreOrEqualPowerTo(internalTeamUser)).toBeFalsy()

    // CoreUser remains a sibling: it does not gain power over VaultsUser.
    expect(coreUser.hasMoreOrEqualPowerTo(vaultsUser)).toBeFalsy()
    // Higher roles still outrank VaultsUser via their CoreUser-inclusive arms
    // (Pro/Plus include CoreUser but not VaultsUser); AdminUser outranks all.
    expect(internalTeamUser.hasMoreOrEqualPowerTo(vaultsUser)).toBeTruthy()
  })
})
