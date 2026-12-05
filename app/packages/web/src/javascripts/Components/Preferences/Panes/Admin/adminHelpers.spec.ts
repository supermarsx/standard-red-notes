import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import {
  ADMIN_STORAGE_LIMIT_STATES,
  ADMIN_STORAGE_READING_MARKER,
  ADMIN_STORAGE_USED_MEANING,
  ADMIN_STORAGE_USED_READING,
  ADMIN_STORAGE_USED_STATES,
  ADMIN_ITEM_BYTES_READING,
  ADMIN_ITEM_BYTES_STATES,
  adminItemBytesMeaning,
  adminSpaceTotalMeaning,
  combineAdminSpaceTotal,
  describeAdminItemBytes,
  adminStorageUsedMarker,
  adminStorageUsedMeaning,
  ADMIN_USERS_DEFAULT_PAGE_SIZE,
  ADMIN_USERS_MAX_LIMIT,
  adminUsersFiltersAreEmpty,
  buildAdminListUsersParams,
  buildApiKeySettingUpdate,
  buildDailyLimitSettingUpdate,
  buildUrlSettingUpdate,
  dateBoundToISO,
  describeAdminStorageLimit,
  describeAdminStorageUsed,
  emptyAdminUsersFilterState,
  formatAdminUserDate,
  NOT_A_SIZE_LABEL,
  formatAdminUserRoles,
  formatAdminUserStorage,
  formatAdminUserSubscription,
  formatBytes,
  formatLogTimestamp,
  logLevelColorClass,
  logMatchesText,
  dockerContainerLabel,
  dockerRestartDialogCopy,
  formatServiceLatency,
  serviceActionDialogCopy,
  serviceActionIsSelfInterrupting,
  serviceActionPastTense,
  serviceControlProgramFor,
  serviceLatencyClass,
  serviceStatusChipClass,
  serviceStatusLabel,
  settingSource,
  settingSourceChipClass,
  settingSourceLabelKey,
  type AdminUsersFilterState,
  type LogEntry,
} from './adminHelpers'

describe('buildAdminListUsersParams', () => {
  const base = emptyAdminUsersFilterState()

  it('defaults to newest-first with a derived offset', () => {
    const params = buildAdminListUsersParams(base, 0, 100)
    expect(params).toEqual({ limit: 100, offset: 0, sort: '-createdAt' })
  })

  it('derives the offset from the zero-based page and page size', () => {
    expect(buildAdminListUsersParams(base, 3, 100).offset).toBe(300)
    expect(buildAdminListUsersParams(base, 2, 50).offset).toBe(100)
  })

  it('clamps the page size to the server cap and floors bad input', () => {
    expect(buildAdminListUsersParams(base, 0, 99999).limit).toBe(ADMIN_USERS_MAX_LIMIT)
    expect(buildAdminListUsersParams(base, 0, 0).limit).toBe(ADMIN_USERS_DEFAULT_PAGE_SIZE)
    expect(buildAdminListUsersParams(base, 0, -5).limit).toBe(1)
  })

  it('never produces a negative offset', () => {
    expect(buildAdminListUsersParams(base, -2, 100).offset).toBe(0)
  })

  it('omits empty filters entirely', () => {
    const params = buildAdminListUsersParams({ ...base, email: '   ' }, 0, 100)
    expect(params.email).toBeUndefined()
    expect(params.role).toBeUndefined()
    expect(params.banned).toBeUndefined()
    expect(params.subscription).toBeUndefined()
    expect(params.createdAfter).toBeUndefined()
    expect(params.createdBefore).toBeUndefined()
  })

  it('includes the trimmed email search when present', () => {
    expect(buildAdminListUsersParams({ ...base, email: '  a@b.com ' }, 0, 100).email).toBe('a@b.com')
  })

  it('maps the banned dropdown to a boolean, keeping "no" as false', () => {
    expect(buildAdminListUsersParams({ ...base, banned: 'yes' }, 0, 100).banned).toBe(true)
    expect(buildAdminListUsersParams({ ...base, banned: 'no' }, 0, 100).banned).toBe(false)
    expect(buildAdminListUsersParams({ ...base, banned: 'any' }, 0, 100).banned).toBeUndefined()
  })

  it('passes subscription and role through only when set', () => {
    const filters: AdminUsersFilterState = { ...base, subscription: 'active', role: 'ADMIN' }
    const params = buildAdminListUsersParams(filters, 0, 100)
    expect(params.subscription).toBe('active')
    expect(params.role).toBe('ADMIN')
  })

  it('converts date bounds to ISO instants (start vs inclusive end of day)', () => {
    const params = buildAdminListUsersParams(
      { ...base, createdAfter: '2026-01-01', createdBefore: '2026-01-31' },
      0,
      100,
    )
    expect(params.createdAfter).toBe('2026-01-01T00:00:00.000Z')
    expect(params.createdBefore).toBe('2026-01-31T23:59:59.999Z')
  })
})

describe('dateBoundToISO', () => {
  it('returns undefined for empty or invalid input', () => {
    expect(dateBoundToISO('', false)).toBeUndefined()
    expect(dateBoundToISO('not-a-date', false)).toBeUndefined()
  })
  it('uses start of day vs end of day', () => {
    expect(dateBoundToISO('2026-06-15', false)).toBe('2026-06-15T00:00:00.000Z')
    expect(dateBoundToISO('2026-06-15', true)).toBe('2026-06-15T23:59:59.999Z')
  })
})

describe('adminUsersFiltersAreEmpty', () => {
  it('is true for the empty state and false once any filter is set', () => {
    expect(adminUsersFiltersAreEmpty(emptyAdminUsersFilterState())).toBe(true)
    expect(adminUsersFiltersAreEmpty({ ...emptyAdminUsersFilterState(), email: 'x' })).toBe(false)
    expect(adminUsersFiltersAreEmpty({ ...emptyAdminUsersFilterState(), banned: 'yes' })).toBe(false)
  })
})

describe('user row formatting', () => {
  const t = initializeI18n().getFixedT('en-US', 'settings')
  beforeAll(() => changeLanguage('en-US'))

  it('formats subscription cells', () => {
    expect(formatAdminUserSubscription(null, t)).toBe('No subscription')
    expect(formatAdminUserSubscription({ plan: 'PRO_PLAN', active: true }, t)).toBe('PRO_PLAN (active)')
    expect(formatAdminUserSubscription({ plan: 'PRO_PLAN', active: false }, t)).toBe('PRO_PLAN (inactive)')
    expect(formatAdminUserSubscription({ plan: null, active: true }, t)).toBe('Unknown plan (active)')
  })

  it('formats roles', () => {
    expect(formatAdminUserRoles([])).toBe('—')
    expect(formatAdminUserRoles(undefined)).toBe('—')
    expect(formatAdminUserRoles(['A', 'B'])).toBe('A, B')
  })

  it('formats a created date, passing through unparseable values', () => {
    expect(formatAdminUserDate(null)).toBe('—')
    expect(formatAdminUserDate('garbage')).toBe('garbage')
    expect(formatAdminUserDate('2026-01-01T00:00:00.000Z')).not.toBe('—')
  })
})

describe('formatBytes / formatAdminUserStorage', () => {
  it('formats byte magnitudes', () => {
    expect(formatBytes(0)).toBe('0 B')
    expect(formatBytes(512)).toBe('512 B')
    expect(formatBytes(1024)).toBe('1 KB')
    expect(formatBytes(1024 * 1024)).toBe('1 MB')
    expect(formatBytes(1.5 * 1024 * 1024 * 1024)).toBe('1.5 GB')
  })

  /**
   * `formatBytes` used to answer '0 B' for every input it could not format —
   * NaN, Infinity, a negative counter — which handed its caller a measurement
   * for an input that carried none. A real 0 is the ONLY thing that may print
   * as '0 B'; the pair of expectations below is the whole point.
   */
  it('never answers 0 B for an input that is not a size, and still does for a real zero', () => {
    expect(formatBytes(Number.NaN)).toBe(NOT_A_SIZE_LABEL)
    expect(formatBytes(Number.POSITIVE_INFINITY)).toBe(NOT_A_SIZE_LABEL)
    expect(formatBytes(-512)).toBe(NOT_A_SIZE_LABEL)
    expect(NOT_A_SIZE_LABEL).not.toBe('0 B')
    expect(formatBytes(0)).toBe('0 B')
  })

  it('separates a measured used figure from an absent one', () => {
    expect(describeAdminStorageUsed(2048)).toEqual({ state: 'measured', label: '2 KB' })
    // A genuine zero IS a measurement and must read as one.
    expect(describeAdminStorageUsed(0)).toEqual({ state: 'measured', label: '0 B' })
    // ...and an absent figure must NOT read as that same zero.
    expect(describeAdminStorageUsed(null)).toEqual({ state: 'not-reported', label: 'Not reported' })
    expect(describeAdminStorageUsed(null).label).not.toBe(describeAdminStorageUsed(0).label)
    expect(describeAdminStorageUsed(-5).state).toBe('invalid')
    expect(describeAdminStorageUsed(-5).label).not.toContain('0 B')
  })

  it('PINS the deliberate collapse of an absent field into the absent figure', () => {
    // There is no fourth `not-published` state, and this test is why nobody
    // re-adds one: `storageUsedBytes` arrived in the same commit as
    // GET /admin/users and is always set, and `uploadBytesUsed` arrived with the
    // `storage` object itself (an older server omits `storage` entirely, which is
    // the pane's own `unsupported` state). Nothing can send the field absent, so a
    // state for it would be reachable only from this file.
    expect(describeAdminStorageUsed(undefined)).toEqual(describeAdminStorageUsed(null))
    expect(describeAdminStorageUsed(undefined)).toEqual({ state: 'not-reported', label: 'Not reported' })
    // What must stay true either way: it is not a zero.
    expect(describeAdminStorageUsed(undefined).label).not.toContain('0 B')
    expect(describeAdminStorageUsed(undefined).label).not.toBe(describeAdminStorageUsed(0).label)
  })

  it('maps every used-state onto the diagnostics pane’s readings and markers', () => {
    // The markers are the pane's own legend, so a divergence here would teach the
    // operator two vocabularies for one idea.
    expect(ADMIN_STORAGE_READING_MARKER).toEqual({ answered: '[v]', unanswered: '[?]', unpublished: '[n]' })
    expect(Object.keys(ADMIN_STORAGE_USED_READING).sort()).toEqual([...ADMIN_STORAGE_USED_STATES].sort())

    expect(adminStorageUsedMarker(4096)).toBe('[v]')
    // A figure that cannot be a size is still a READING, not a silence.
    expect(adminStorageUsedMarker(-5)).toBe('[v]')
    expect(adminStorageUsedMarker(null)).toBe('[?]')
    // A ROW can only ever be one of those two.
    expect([ADMIN_STORAGE_READING_MARKER.answered, ADMIN_STORAGE_READING_MARKER.unanswered]).toContain(
      adminStorageUsedMarker(undefined),
    )

    // Every state carries a meaning, and the silence names its own heal without
    // claiming a measurement.
    for (const state of ADMIN_STORAGE_USED_STATES) {
      expect(ADMIN_STORAGE_USED_MEANING[state].length).toBeGreaterThan(0)
    }
    expect(adminStorageUsedMeaning(null)).toContain('NOT a measured zero')
    expect(adminStorageUsedMeaning(null)).not.toBe(adminStorageUsedMeaning(0))
  })

  /**
   * `[n]` used to be a single column-level constant asserting that NOTHING
   * published another account's note bytes. The syncing server now does, for the
   * accounts an admin names, so the marker belongs to the item-bytes readings in
   * which nothing publishes the figure — and to those only.
   */
  it('reserves [n] for the item-bytes readings in which nothing publishes the figure', () => {
    expect(ADMIN_STORAGE_READING_MARKER[ADMIN_ITEM_BYTES_READING['unsupported']]).toBe('[n]')
    expect(ADMIN_STORAGE_READING_MARKER[ADMIN_ITEM_BYTES_READING['not-attempted']]).toBe('[n]')

    // A figure that ARRIVED is never a silence, and a read that was attempted and
    // produced nothing is the OTHER silence — [?] — because there is something to
    // wait for. Merging the two is what made 49 diagnostics rows unreadable.
    expect(ADMIN_STORAGE_READING_MARKER[ADMIN_ITEM_BYTES_READING['reported']]).toBe('[v]')
    expect(ADMIN_STORAGE_READING_MARKER[ADMIN_ITEM_BYTES_READING['failed']]).toBe('[?]')
    expect(ADMIN_STORAGE_READING_MARKER[ADMIN_ITEM_BYTES_READING['loading']]).toBe('[?]')

    // Exhaustive: a new state cannot be added without saying which reading it is.
    for (const state of ADMIN_ITEM_BYTES_STATES) {
      expect(ADMIN_ITEM_BYTES_READING[state]).toBeDefined()
    }
    expect(Object.keys(ADMIN_ITEM_BYTES_READING).sort()).toEqual([...ADMIN_ITEM_BYTES_STATES].sort())

    // No FILE-half state may claim [n]: the file figure is always published by a
    // server that answers the endpoint at all.
    expect(Object.values(ADMIN_STORAGE_USED_READING)).not.toContain('unpublished')
  })

  /**
   * *** THE REGRESSION THIS WHOLE GROUP EXISTS FOR. *** An admin space report
   * answered the CALLER's own note bytes for every account it was asked about, so
   * three accounts holding different amounts all read the same figure. These pin
   * the two properties that make such an answer impossible to print as a
   * measurement: a figure arrives per account, and a sum over a missing half wears
   * a `≥` and says which half is missing.
   */
  it('reports each account its own note bytes, and marks an incomplete one as a bound', () => {
    // The three figures the live repro used, which the broken report printed as
    // one. Each is its own label, and no two of them collapse together.
    const labels = [3_000_000, 7_000_000, 11_000_000].map(
      (bytes) => describeAdminItemBytes({ state: 'reported', bytes, itemsUnmeasured: 0 }).label,
    )
    expect(labels).toEqual([formatBytes(3_000_000), formatBytes(7_000_000), formatBytes(11_000_000)])
    expect(new Set(labels).size).toBe(3)

    // Rows that carry no recorded size make the figure a floor, and say so.
    const bound = describeAdminItemBytes({ state: 'reported', bytes: 3_000_000, itemsUnmeasured: 4 })
    expect(bound.label.startsWith('≥ ')).toBe(true)
    expect(adminItemBytesMeaning({ state: 'reported', bytes: 3_000_000, itemsUnmeasured: 4 })).toContain('LOWER BOUND')

    // Every non-reported state names what happened instead of a quantity, and
    // none of them is a zero.
    for (const reading of [
      { state: 'not-attempted' } as const,
      { state: 'loading' } as const,
      { state: 'failed', message: null } as const,
      { state: 'unsupported' } as const,
    ]) {
      expect(describeAdminItemBytes(reading).label).not.toContain('0')
      expect(adminItemBytesMeaning(reading).length).toBeGreaterThan(0)
    }
    // "this build publishes nothing" and "asked and nothing came back" are not
    // the same sentence, because they do not have the same remedy.
    expect(adminItemBytesMeaning({ state: 'unsupported' })).not.toBe(
      adminItemBytesMeaning({ state: 'failed', message: null }),
    )
  })

  it('sums the two halves only when both are measured, and calls a partial sum a bound', () => {
    const both = combineAdminSpaceTotal({ state: 'reported', bytes: 3_000_000, itemsUnmeasured: 0 }, 1_048_576)
    expect(both.state).toBe('total')
    expect(both.label).toBe(formatBytes(4_048_576))
    expect(adminSpaceTotalMeaning(both)).not.toContain('LOWER BOUND')

    // A measured ZERO file half is a half, so the total stays a total.
    expect(combineAdminSpaceTotal({ state: 'reported', bytes: 1_000, itemsUnmeasured: 0 }, 0).state).toBe('total')

    // An ABSENT file figure is not a zero: the sum of the other half is a bound.
    const noFileFigure = combineAdminSpaceTotal({ state: 'reported', bytes: 11_000_000, itemsUnmeasured: 0 }, null)
    expect(noFileFigure.state).toBe('floor')
    expect(noFileFigure.label.startsWith('≥ ')).toBe(true)
    expect(adminSpaceTotalMeaning(noFileFigure)).toContain('not a measured zero')

    // The same missing half, for a different reason, gets a different sentence.
    const fileReadFailed = combineAdminSpaceTotal(
      { state: 'reported', bytes: 11_000_000, itemsUnmeasured: 0 },
      null,
      false,
    )
    expect(fileReadFailed.state).toBe('floor')
    expect(adminSpaceTotalMeaning(fileReadFailed)).toContain('did not arrive')
    expect(adminSpaceTotalMeaning(fileReadFailed)).not.toBe(adminSpaceTotalMeaning(noFileFigure))

    // Neither half: nothing is reported, and nothing is a zero.
    const neither = combineAdminSpaceTotal({ state: 'failed', message: null }, null)
    expect(neither).toMatchObject({ state: 'unknown', label: 'Not reported' })
    expect(adminSpaceTotalMeaning(neither)).toContain('none of it is a zero')
  })

  it('separates unlimited, a figure, an allowance of nothing and an unset limit', () => {
    expect(describeAdminStorageLimit(-1)).toEqual({ state: 'unlimited', label: 'Unlimited' })
    expect(describeAdminStorageLimit(4096)).toEqual({ state: 'measured', label: '4 KB' })
    // 0 refuses every upload; it is not "no limit" and never merged with it.
    expect(describeAdminStorageLimit(0).state).toBe('no-allowance')
    expect(describeAdminStorageLimit(0).label).not.toBe('Unlimited')
    // An absent limit is not a granted allowance of any size.
    expect(describeAdminStorageLimit(null)).toEqual({ state: 'not-set', label: 'Not set' })
    expect(describeAdminStorageLimit(undefined).state).toBe('not-set')
    expect(describeAdminStorageLimit(null).label).not.toBe('Unlimited')
    expect(describeAdminStorageLimit(-7).state).toBe('invalid')
  })

  it('labels the list column with what the server said, not with a stand-in figure', () => {
    expect(formatAdminUserStorage(1024, -1)).toBe('1 KB / Unlimited')
    expect(formatAdminUserStorage(2048, 4096)).toBe('2 KB / 4 KB')
    // The regression this column carried: an unwritten limit read as Unlimited
    // and an unreported usage read as the vague 'Unknown'.
    expect(formatAdminUserStorage(1024, null)).toBe('1 KB / Not set')
    expect(formatAdminUserStorage(null, 1024)).toBe('Not reported / 1 KB')
    // Absent and a measured zero are different cells.
    expect(formatAdminUserStorage(null, null)).toBe('Not reported / Not set')
    expect(formatAdminUserStorage(0, -1)).toBe('0 B / Unlimited')
    expect(formatAdminUserStorage(null, null)).not.toBe(formatAdminUserStorage(0, -1))
  })

  it('keeps both state lists closed and in sync with the describe helpers', () => {
    expect([...ADMIN_STORAGE_USED_STATES]).toEqual(['measured', 'not-reported', 'invalid'])
    expect([...ADMIN_STORAGE_LIMIT_STATES]).toEqual(['unlimited', 'measured', 'no-allowance', 'not-set', 'invalid'])
    for (const used of [0, 1024, -5, Number.NaN, null, undefined]) {
      expect(ADMIN_STORAGE_USED_STATES).toContain(describeAdminStorageUsed(used).state)
    }
    for (const limit of [-1, 0, 1024, -7, Number.NaN, null, undefined]) {
      expect(ADMIN_STORAGE_LIMIT_STATES).toContain(describeAdminStorageLimit(limit).state)
    }
  })
})

describe('service status chips', () => {
  it('maps each status to a colour class, defaulting to neutral', () => {
    expect(serviceStatusChipClass('ok')).toContain('bg-success')
    expect(serviceStatusChipClass('degraded')).toContain('bg-warning')
    expect(serviceStatusChipClass('down')).toContain('bg-danger')
    expect(serviceStatusChipClass('unknown')).toContain('bg-passive-4')
    expect(serviceStatusChipClass('weird')).toContain('bg-passive-4')
    expect(serviceStatusChipClass(null)).toContain('bg-passive-4')
  })

  it('labels each status', () => {
    expect(serviceStatusLabel('ok')).toBe('OK')
    expect(serviceStatusLabel('degraded')).toBe('Degraded')
    expect(serviceStatusLabel('down')).toBe('Down')
    expect(serviceStatusLabel('anything')).toBe('Unknown')
  })
})

describe('log helpers', () => {
  it('colours by level, case-insensitively, with sensible fallbacks', () => {
    expect(logLevelColorClass('ERROR')).toBe('text-danger')
    expect(logLevelColorClass('fatal')).toBe('text-danger')
    expect(logLevelColorClass('Warn')).toBe('text-warning')
    expect(logLevelColorClass('warning')).toBe('text-warning')
    expect(logLevelColorClass('debug')).toBe('text-passive-1')
    expect(logLevelColorClass('info')).toBe('text-foreground')
    expect(logLevelColorClass(null)).toBe('text-foreground')
  })

  it('formats a timestamp, passing through unparseable and blank values', () => {
    expect(formatLogTimestamp(null)).toBe('')
    expect(formatLogTimestamp('')).toBe('')
    expect(formatLogTimestamp('not-a-date')).toBe('not-a-date')
    expect(formatLogTimestamp('2026-01-01T00:00:00.000Z')).not.toBe('')
  })

  it('renders a full local YYYY-MM-DD HH:MM:SS timestamp with seconds', () => {
    // Local-time constructor so the assertion is timezone-independent: the value
    // is serialised to an instant, then formatLogTimestamp renders it back in the
    // same local zone.
    const local = new Date(2026, 0, 2, 3, 4, 5)
    expect(formatLogTimestamp(local.toISOString())).toBe('2026-01-02 03:04:05')
  })

  it('filters over the message case-insensitively', () => {
    const entry: LogEntry = { timestamp: null, service: 'auth', level: 'info', message: 'User Signed In' }
    expect(logMatchesText(entry, '')).toBe(true)
    expect(logMatchesText(entry, '  ')).toBe(true)
    expect(logMatchesText(entry, 'signed')).toBe(true)
    expect(logMatchesText(entry, 'SIGNED')).toBe(true)
    expect(logMatchesText(entry, 'logout')).toBe(false)
  })
})

describe('setting source chips', () => {
  it('labels each source, treating unknown strings as default', () => {
    expect(settingSourceLabelKey('env')).toBe('adminSettingSourceEnvironment')
    expect(settingSourceLabelKey('persisted')).toBe('adminSettingSourceOverride')
    expect(settingSourceLabelKey('default')).toBe('adminSettingSourceDefault')
    expect(settingSourceLabelKey('weird')).toBe('adminSettingSourceDefault')
    expect(settingSourceLabelKey(null)).toBe('adminSettingSourceDefault')
  })

  it('highlights persisted overrides and keeps env/default calmer', () => {
    expect(settingSourceChipClass('persisted')).toContain('bg-info')
    expect(settingSourceChipClass('env')).toContain('bg-contrast')
    expect(settingSourceChipClass('default')).toContain('bg-passive-4')
    expect(settingSourceChipClass(undefined)).toContain('bg-passive-4')
  })

  it('resolves a source across candidate key spellings, defaulting when absent', () => {
    expect(settingSource({ 'ai.anthropicApiKey': 'env' }, 'ai.anthropicApiKey', 'anthropicApiKey')).toBe('env')
    expect(settingSource({ anthropicApiKey: 'persisted' }, 'ai.anthropicApiKey', 'anthropicApiKey')).toBe('persisted')
    expect(settingSource({}, 'ai.anthropicApiKey')).toBe('default')
    expect(settingSource(null, 'ai.anthropicApiKey')).toBe('default')
    // Unexpected values in the map are skipped rather than trusted.
    expect(settingSource({ 'ai.anthropicApiKey': 'bogus' }, 'ai.anthropicApiKey')).toBe('default')
  })
})

describe('buildUrlSettingUpdate', () => {
  it('maps empty input to an explicit null (clear the override)', () => {
    expect(buildUrlSettingUpdate('')).toEqual({ ok: true, value: null })
    expect(buildUrlSettingUpdate('   ')).toEqual({ ok: true, value: null })
  })

  it('accepts and trims http(s) URLs', () => {
    expect(buildUrlSettingUpdate(' https://openrouter.ai/api/v1 ')).toEqual({
      ok: true,
      value: 'https://openrouter.ai/api/v1',
    })
    expect(buildUrlSettingUpdate('http://localhost:11434')).toEqual({ ok: true, value: 'http://localhost:11434' })
    expect(buildUrlSettingUpdate('HTTPS://example.com')).toEqual({ ok: true, value: 'HTTPS://example.com' })
  })

  it('rejects non-http(s) input', () => {
    expect(buildUrlSettingUpdate('localhost:11434').ok).toBe(false)
    expect(buildUrlSettingUpdate('ftp://example.com').ok).toBe(false)
    expect(buildUrlSettingUpdate('https://').ok).toBe(false)
  })
})

describe('buildApiKeySettingUpdate', () => {
  it('rejects empty input (Clear is a separate, explicit action)', () => {
    expect(buildApiKeySettingUpdate('').ok).toBe(false)
    expect(buildApiKeySettingUpdate('   ').ok).toBe(false)
  })

  it('accepts and trims a key', () => {
    expect(buildApiKeySettingUpdate('  sk-ant-123  ')).toEqual({ ok: true, value: 'sk-ant-123' })
  })
})

describe('buildDailyLimitSettingUpdate', () => {
  it('maps empty and zero to null (unlimited, clears any persisted cap)', () => {
    expect(buildDailyLimitSettingUpdate('')).toEqual({ ok: true, value: null })
    expect(buildDailyLimitSettingUpdate(' 0 ')).toEqual({ ok: true, value: null })
    expect(buildDailyLimitSettingUpdate('00')).toEqual({ ok: true, value: null })
  })

  it('accepts positive whole numbers', () => {
    expect(buildDailyLimitSettingUpdate('100')).toEqual({ ok: true, value: 100 })
    expect(buildDailyLimitSettingUpdate(' 42 ')).toEqual({ ok: true, value: 42 })
  })

  it('rejects negatives, fractions and non-numbers', () => {
    expect(buildDailyLimitSettingUpdate('-1').ok).toBe(false)
    expect(buildDailyLimitSettingUpdate('1.5').ok).toBe(false)
    expect(buildDailyLimitSettingUpdate('abc').ok).toBe(false)
    expect(buildDailyLimitSettingUpdate('1e999').ok).toBe(false)
  })
})

describe('service lifecycle control helpers', () => {
  it('flags only an api-gateway restart as self-interrupting', () => {
    expect(serviceActionIsSelfInterrupting('api-gateway', 'restart')).toBe(true)
    expect(serviceActionIsSelfInterrupting('api-gateway', 'stop')).toBe(false)
    expect(serviceActionIsSelfInterrupting('auth', 'restart')).toBe(false)
  })

  it('gives past-tense verbs for success toasts', () => {
    expect(serviceActionPastTense('restart')).toBe('Restarted')
    expect(serviceActionPastTense('stop')).toBe('Stopped')
    expect(serviceActionPastTense('start')).toBe('Started')
  })

  it('names the service and warns of the interruption in the confirm dialog', () => {
    const restartAuth = serviceActionDialogCopy('auth', 'restart')
    expect(restartAuth.text).toContain('auth')
    expect(restartAuth.text.toLowerCase()).toContain('interrupt')

    const stopFiles = serviceActionDialogCopy('files', 'stop')
    expect(stopFiles.text).toContain('files')
    expect(stopFiles.text.toLowerCase()).toContain('offline')
  })

  it('gives the api-gateway restart the strongest (connection-drop) warning', () => {
    const copy = serviceActionDialogCopy('api-gateway', 'restart')
    expect(copy.text.toLowerCase()).toContain('drop your admin connection')
    expect(copy.confirmButtonText).toBe('Restart gateway')
  })

  it('maps the in-process WebSocket gateway to the api-gateway program', () => {
    expect(serviceControlProgramFor('websocket-gateway')).toBe('api-gateway')
    expect(serviceControlProgramFor('auth')).toBe('auth')
    expect(serviceControlProgramFor('api-gateway')).toBe('api-gateway')
  })

  it('treats a WebSocket gateway restart as self-interrupting (it restarts the api-gateway)', () => {
    expect(serviceActionIsSelfInterrupting('websocket-gateway', 'restart')).toBe(true)
    expect(serviceActionIsSelfInterrupting('websocket-gateway', 'stop')).toBe(false)
  })

  it('explains the WebSocket gateway restart maps to the API gateway process', () => {
    const copy = serviceActionDialogCopy('websocket-gateway', 'restart')
    expect(copy.title).toContain('WebSocket gateway')
    expect(copy.text.toLowerCase()).toContain('api gateway')
    expect(copy.confirmButtonText).toBe('Restart gateway')
  })
})

describe('per-service latency helpers (task #66)', () => {
  it('formats ms and seconds compactly, blank when absent', () => {
    expect(formatServiceLatency(42)).toBe('42 ms')
    expect(formatServiceLatency(0)).toBe('0 ms')
    expect(formatServiceLatency(1500)).toBe('1.5 s')
    expect(formatServiceLatency(undefined)).toBe('')
    expect(formatServiceLatency(null)).toBe('')
    expect(formatServiceLatency(-1)).toBe('')
  })

  it('colours latency: red when down, amber when slow, muted otherwise', () => {
    expect(serviceLatencyClass(20, 'ok')).toBe('text-passive-1')
    expect(serviceLatencyClass(750, 'ok')).toBe('text-warning')
    expect(serviceLatencyClass(20, 'down')).toBe('text-danger')
    // A down probe is always red even if it "responded" quickly.
    expect(serviceLatencyClass(9999, 'down')).toBe('text-danger')
  })
})

describe('opt-in container restart helpers', () => {
  it('labels the allowlisted containers, falling back to the raw name', () => {
    expect(dockerContainerLabel('cache')).toBe('Redis cache')
    expect(dockerContainerLabel('db')).toBe('Database (MariaDB)')
    expect(dockerContainerLabel('mystery')).toBe('mystery')
  })

  it('warns that a container restart takes it offline', () => {
    const copy = dockerRestartDialogCopy('db')
    expect(copy.title).toContain('Database (MariaDB)')
    expect(copy.text.toLowerCase()).toContain('offline')
    expect(copy.confirmButtonText).toBe('Restart')
  })
})
