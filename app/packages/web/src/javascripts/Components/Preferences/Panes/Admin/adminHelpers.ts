/**
 * Standard Red Notes: pure, unit-tested helpers backing the Admin pane's new
 * users list, all-services status, and logs tab. Keeping the param-building,
 * formatting and colour logic here (rather than inline in the React components)
 * keeps them deterministic and testable.
 */

import type { TFunction } from 'i18next'
import englishServiceControls from '@/Internationalization/Resources/en/adminServiceControls'

// The server clamps the users-list page size to this maximum.
export const ADMIN_USERS_MAX_LIMIT = 1500
export const ADMIN_USERS_DEFAULT_PAGE_SIZE = 100

// ---------------------------------------------------------------------------
// Users list — filter state -> API params
// ---------------------------------------------------------------------------

export type SubscriptionFilter = 'any' | 'active' | 'inactive' | 'none'
export type BannedFilter = 'any' | 'yes' | 'no'

export type AdminUsersFilterState = {
  // Free-text email search (debounced in the UI). Empty = no filter.
  email: string
  // yyyy-mm-dd values straight from <input type="date">, or '' for no bound.
  createdAfter: string
  createdBefore: string
  // Exact role name, or '' for any.
  role: string
  subscription: SubscriptionFilter
  banned: BannedFilter
}

export type AdminListUsersParams = {
  limit: number
  offset: number
  sort?: string
  email?: string
  createdAfter?: string
  createdBefore?: string
  role?: string
  banned?: boolean
  subscription?: string
}

export const emptyAdminUsersFilterState = (): AdminUsersFilterState => ({
  email: '',
  createdAfter: '',
  createdBefore: '',
  role: '',
  subscription: 'any',
  banned: 'any',
})

/** True when no filter is narrowing the list (used for empty-state copy). */
export const adminUsersFiltersAreEmpty = (filters: AdminUsersFilterState): boolean =>
  filters.email.trim() === '' &&
  filters.createdAfter === '' &&
  filters.createdBefore === '' &&
  filters.role === '' &&
  filters.subscription === 'any' &&
  filters.banned === 'any'

const clamp = (value: number, min: number, max: number): number => Math.min(Math.max(value, min), max)

/**
 * Convert a yyyy-mm-dd date-input value into an ISO instant. `end` picks the
 * inclusive end-of-day so a "before" bound covers the whole selected day.
 * Returns undefined for empty/invalid input so the param is simply omitted.
 */
export const dateBoundToISO = (value: string, end: boolean): string | undefined => {
  if (!value) {
    return undefined
  }
  const iso = end ? `${value}T23:59:59.999Z` : `${value}T00:00:00.000Z`
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString()
}

/**
 * Build the (already-serialisable) params object for `adminListUsers` from the
 * UI filter state + the requested page. Page size is clamped to the server cap
 * and the offset is derived from the (zero-based) page. Empty filters are
 * omitted so they never reach the query string.
 */
export const buildAdminListUsersParams = (
  filters: AdminUsersFilterState,
  page: number,
  pageSize: number,
): AdminListUsersParams => {
  const limit = clamp(Math.floor(pageSize) || ADMIN_USERS_DEFAULT_PAGE_SIZE, 1, ADMIN_USERS_MAX_LIMIT)
  const safePage = Math.max(0, Math.floor(page) || 0)
  const params: AdminListUsersParams = {
    limit,
    offset: safePage * limit,
    // Most-recent users first by default.
    sort: '-createdAt',
  }

  const email = filters.email.trim()
  if (email !== '') {
    params.email = email
  }
  const createdAfter = dateBoundToISO(filters.createdAfter, false)
  if (createdAfter) {
    params.createdAfter = createdAfter
  }
  const createdBefore = dateBoundToISO(filters.createdBefore, true)
  if (createdBefore) {
    params.createdBefore = createdBefore
  }
  if (filters.role !== '') {
    params.role = filters.role
  }
  if (filters.subscription !== 'any') {
    params.subscription = filters.subscription
  }
  if (filters.banned !== 'any') {
    params.banned = filters.banned === 'yes'
  }

  return params
}

// ---------------------------------------------------------------------------
// Users list — row formatting
// ---------------------------------------------------------------------------

export type AdminUserRow = {
  uuid: string
  email: string
  createdAt: string
  updatedAt: string
  roles: string[]
  subscription: { plan: string | null; active: boolean } | null
  banned: boolean
  // Standard Red Notes: the effective ban KIND for a banned row, or null. Older
  // servers omit it, so the row badge falls back to a generic "Banned".
  banType?: 'temporary' | 'permanent' | 'shadow' | null
  // Standard Red Notes: reversible administrative suspension (distinct from ban).
  // Older servers omit it, so it is optional and treated as not-suspended.
  suspended?: boolean
  mfaEnabled: boolean
  storageUsedBytes: number | null
  storageLimitBytes: number | null
}

/** Locale date-time for a row's created/updated timestamp; passes through unparseable input. */
export const formatAdminUserDate = (value: string | null | undefined, format?: Intl.DateTimeFormat): string => {
  if (!value) {
    return '—'
  }
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : (format?.format(date) ?? date.toLocaleString())
}

/** Human summary of a user's subscription cell. */
export const formatAdminUserSubscription = (
  subscription: AdminUserRow['subscription'],
  t: TFunction<'settings'>,
): string => {
  if (!subscription) {
    return t('adminUserFilterSubNone')
  }
  const plan = subscription.plan?.trim() ? subscription.plan : t('adminUserTableUnknownPlan')
  return t(subscription.active ? 'adminUserTablePlanActive' : 'adminUserTablePlanInactive', { plan })
}

/** Localized role list, or a dash when the user has no roles. */
export const formatAdminUserRoles = (roles: string[] | null | undefined, format?: Intl.ListFormat): string => {
  return roles?.length ? (format?.format(roles) ?? roles.join(', ')) : '—'
}

const BYTE_UNITS = ['B', 'KB', 'MB', 'GB', 'TB']
const LOCALIZED_BYTE_UNITS = ['byte', 'kilobyte', 'megabyte', 'gigabyte', 'terabyte']

/** What a byte figure that is not a measurable size prints as. Never '0 B'. */
export const NOT_A_SIZE_LABEL = 'Not a size'

/**
 * Compact binary byte formatter (self-contained so the helper stays pure and
 * unit-testable).
 *
 * A non-finite input used to return '0 B', which handed a caller a fabricated
 * MEASUREMENT for an input that carried no measurement at all. Only a real
 * non-negative number formats as a size here; the describe* helpers below decide
 * what to say about everything else.
 */
export const formatBytes = (bytes: number, locale?: string): string => {
  if (!Number.isFinite(bytes) || bytes < 0) {
    return NOT_A_SIZE_LABEL
  }
  let value = bytes
  let unitIndex = 0
  while (value >= 1024 && unitIndex < BYTE_UNITS.length - 1) {
    value /= 1024
    unitIndex += 1
  }
  const rounded = value >= 100 || Number.isInteger(value) ? Math.round(value) : Math.round(value * 10) / 10
  if (locale && !/^en(?:-|$)/i.test(locale)) {
    return new Intl.NumberFormat(locale, {
      style: 'unit',
      unit: LOCALIZED_BYTE_UNITS[unitIndex],
      unitDisplay: 'short',
      maximumFractionDigits: 1,
    }).format(rounded)
  }
  return `${rounded} ${BYTE_UNITS[unitIndex]}`
}

// ---------------------------------------------------------------------------
// Per-user SERVER storage figures — three answers, never one
// ---------------------------------------------------------------------------

/**
 * What the server said about a user's stored-file byte count, as a closed set.
 *
 * `not-reported` is the one that matters: FILE_UPLOAD_BYTES_USED is a SUBSCRIPTION
 * setting the auth worker writes only when a FILE_UPLOADED event arrives, so an
 * account whose uploads have never succeeded has NO row and the admin endpoints
 * answer `null` — legitimately absent, not zero. Rendering that as '0 B' reported
 * a measurement nobody took, and made a working empty account and a broken files
 * subsystem byte-identical on screen.
 *
 * `invalid` keeps a figure the server did send but that cannot be a size (a
 * negative counter, a non-finite number) away from both of the above.
 *
 * *** THERE IS NO `not-published` MEMBER, AND THAT IS A DECISION. ***
 *
 * The diagnostics pane next door splits the silence two ways — `[?]` asked and
 * nothing came back, `[n]` nothing publishes this — because 49 of its 239 report
 * rows read 'not reported' with nothing saying which. A fourth member doing the
 * same here (`undefined` for a server too old to publish the field) was written,
 * tested, and removed, because nothing can produce its input:
 *
 *   - the LIST field `storageUsedBytes` arrived in `4651efae`, the SAME commit as
 *     `findUsersForAdmin` and `GET /admin/users`, and that method always sets it
 *     (`?? null`). No server that answers this endpoint omits the key.
 *   - the DETAIL field `uploadBytesUsed` arrived in `94fc98d3` together with the
 *     `storage` object itself, so an older server omits `storage` ENTIRELY — and
 *     that case already has its own state in the pane (`unsupported`).
 *
 * Its only possible caller was its own unit test, which is the shape this pane
 * exists to refuse. `undefined` therefore collapses into `not-reported`
 * deliberately, and a test pins that collapse so it is not split again.
 *
 * `[n]` is still used on this surface, for the item-bytes readings in which
 * nothing publishes the figure at all — a server build without the admin route,
 * and a read that has not been attempted. See `ADMIN_ITEM_BYTES_READING`.
 *
 * *** THAT CONSTANT USED TO BE A SINGLE COLUMN-LEVEL `'unpublished'`. *** It said,
 * correctly at the time, that no endpoint anywhere published another account's
 * note bytes. The syncing server now has an admin-authorised read, so the claim
 * would be false and the marker would be decoration; an account's note bytes are a
 * per-row reading like every other figure here.
 */
export const ADMIN_STORAGE_USED_STATES = ['measured', 'not-reported', 'invalid'] as const

export type AdminStorageUsedState = (typeof ADMIN_STORAGE_USED_STATES)[number]

export type AdminStorageReadingName = 'answered' | 'unanswered' | 'unpublished'

/**
 * The reading each used-state is, in the diagnostics pane's own three-valued
 * vocabulary. *** EXHAUSTIVE `Record` ON PURPOSE *** so a fourth state cannot be
 * added without saying which silence (or non-silence) it is.
 *
 * `invalid` is `answered` deliberately, matching `rowReadingOf`'s treatment of
 * `withheld (unrecognised format)`: a misbehaving server produced a READING, and
 * counting it as a silence would make it look like the quiet one.
 */
export const ADMIN_STORAGE_USED_READING: Record<AdminStorageUsedState, AdminStorageReadingName> = {
  measured: 'answered',
  invalid: 'answered',
  'not-reported': 'unanswered',
}

/**
 * *** EXHAUSTIVE `Record` ON PURPOSE. *** The marker printed beside a storage
 * cell, identical to `READING_MARKER` in `diagnosticsSections` so the two panes
 * do not teach an operator two legends for one idea.
 */
export const ADMIN_STORAGE_READING_MARKER: Record<AdminStorageReadingName, string> = {
  answered: '[v]',
  unanswered: '[?]',
  unpublished: '[n]',
}

/**
 * What each reading of the usage figure MEANS, as one line the cell can show the
 * operator. *** EXHAUSTIVE `Record` ON PURPOSE. ***
 */
export const ADMIN_STORAGE_USED_MEANING: Record<AdminStorageUsedState, string> = {
  measured: 'the server measured this',
  invalid: 'the server sent a figure that cannot be a size',
  'not-reported':
    'the server was asked and holds no figure — the counter is written only when an upload succeeds, so this is NOT a measured zero. Recalculate storage quota derives it from the files actually stored.',
}

/**
 * What the server said about a user's upload allowance, as a closed set.
 *
 * `-1` is the ONLY value the files server treats as unlimited. `0` is an
 * allowance of nothing that refuses every upload — a different answer from "no
 * limit" and never merged with it. `not-set` means no per-user row exists, so the
 * subscription plan's own default applies; that default is itself 0 for a plan
 * whose role grants no file-storage permission, so an absent limit must never
 * render as an unlimited allowance.
 */
export const ADMIN_STORAGE_LIMIT_STATES = ['unlimited', 'measured', 'no-allowance', 'not-set', 'invalid'] as const

export type AdminStorageLimitState = (typeof ADMIN_STORAGE_LIMIT_STATES)[number]

export type AdminStorageFigure<State> = {
  state: State
  /** Short label for a table cell. Carries the state, never a stand-in figure. */
  label: string
}

/** Classify + label a reported `uploadBytesUsed` / `storageUsedBytes`. */
export const describeAdminStorageUsed = (
  usedBytes: number | null | undefined,
  locale?: string,
): AdminStorageFigure<AdminStorageUsedState> => {
  // `== null` on purpose: `undefined` collapses into the SAME answer as `null`.
  // Nothing can send this field absent while sending the rest of the row — see
  // ADMIN_STORAGE_USED_STATES for the two commits that prove it — so a separate
  // state for it would be a branch only its own test could reach.
  if (usedBytes == null) {
    return { state: 'not-reported', label: 'Not reported' }
  }
  if (!Number.isFinite(usedBytes) || usedBytes < 0) {
    return { state: 'invalid', label: `Invalid (${String(usedBytes)})` }
  }
  return { state: 'measured', label: formatBytes(usedBytes, locale) }
}

/** Classify + label a reported `uploadBytesLimit` / `storageLimitBytes`. */
export const describeAdminStorageLimit = (
  limitBytes: number | null | undefined,
  locale?: string,
): AdminStorageFigure<AdminStorageLimitState> => {
  if (limitBytes == null) {
    return { state: 'not-set', label: 'Not set' }
  }
  if (limitBytes === -1) {
    return { state: 'unlimited', label: 'Unlimited' }
  }
  if (!Number.isFinite(limitBytes) || limitBytes < 0) {
    return { state: 'invalid', label: `Invalid (${String(limitBytes)})` }
  }
  if (limitBytes === 0) {
    return { state: 'no-allowance', label: 'No allowance (0 B)' }
  }
  return { state: 'measured', label: formatBytes(limitBytes, locale) }
}

/**
 * "used / limit" label for the storage column.
 *
 * Both halves state which of their answers this is, so a column of accounts the
 * server has never measured reads 'Not reported' rather than a column of '0 B'
 * measurements, and a user with no stored limit reads 'Not set' rather than an
 * allowance of 'Unlimited' nobody granted.
 */
export const formatAdminUserStorage = (
  usedBytes: number | null | undefined,
  limitBytes: number | null | undefined,
): string => {
  return `${describeAdminStorageUsed(usedBytes).label} / ${describeAdminStorageLimit(limitBytes).label}`
}

/** The marker for a reported used-figure: `[v]` / `[?]` / `[n]`. */
export const adminStorageUsedMarker = (usedBytes: number | null | undefined): string =>
  ADMIN_STORAGE_READING_MARKER[ADMIN_STORAGE_USED_READING[describeAdminStorageUsed(usedBytes).state]]

/** One line saying what the used-figure's reading means, for the cell's title. */
export const adminStorageUsedMeaning = (usedBytes: number | null | undefined): string =>
  ADMIN_STORAGE_USED_MEANING[describeAdminStorageUsed(usedBytes).state]

// ---------------------------------------------------------------------------
// Users tab — the SYNCED ITEM (note) half of an account's stored space
// ---------------------------------------------------------------------------

/**
 * What the server said about one account's stored SYNCED ITEM (note) bytes, as a
 * closed set of ANSWERS rather than one nullable number.
 *
 * *** WHY THIS TYPE EXISTS, AND WHAT IT REPLACED. *** Notes are the larger half of
 * most accounts' storage, and until the syncing server grew an admin-authorised
 * read there was no way to learn another account's item bytes at all: the only
 * route publishing them took its subject from the session, so an administrator
 * asking about three accounts holding 3 MB, 7 MB and 11 MB of notes was answered
 * their OWN figure three times. `ADMIN_USERS_ITEM_BYTES_READING` was the constant
 * `'unpublished'` for exactly that reason. It is a READING per account now, because
 * the figure can arrive, fail to arrive, or be refused by a server build that
 * predates the route — three different facts the old constant could not hold.
 *
 * A FLOOR is not a separate state: an account with `itemsUnmeasured > 0` has rows
 * that predate the `content_size` column and carry no size, so its reported bytes
 * are a lower bound. That travels with the figure (see `ItemStorageUsage` on the
 * server) rather than replacing it, because the number is still the best bound
 * there is and withholding it would report less than is known.
 */
export type AdminItemBytesReading =
  | { state: 'not-attempted' }
  | { state: 'loading' }
  | { state: 'failed'; message: string | null }
  | { state: 'unsupported' }
  | { state: 'reported'; bytes: number; itemsUnmeasured: number }

export const ADMIN_ITEM_BYTES_STATES = ['not-attempted', 'loading', 'failed', 'unsupported', 'reported'] as const

export type AdminItemBytesState = (typeof ADMIN_ITEM_BYTES_STATES)[number]

/**
 * The reading each item-bytes state is, in the same three-valued vocabulary the
 * file half and the diagnostics pane use. *** EXHAUSTIVE `Record` ON PURPOSE. ***
 *
 * `unsupported` is `unpublished` and not `unanswered`: a server build without the
 * route publishes nothing, and sending that operator to debug their syncing
 * service would be a dead end — the answer is a redeploy. `not-attempted` is
 * `unpublished` too, because nothing has been asked and so nothing is outstanding.
 */
export const ADMIN_ITEM_BYTES_READING: Record<AdminItemBytesState, AdminStorageReadingName> = {
  'not-attempted': 'unpublished',
  loading: 'unanswered',
  failed: 'unanswered',
  unsupported: 'unpublished',
  reported: 'answered',
}

/** Classify + label one account's reported item bytes. */
export const describeAdminItemBytes = (reading: AdminItemBytesReading): AdminStorageFigure<AdminItemBytesState> => {
  if (reading.state === 'reported') {
    return {
      state: 'reported',
      label: reading.itemsUnmeasured > 0 ? `≥ ${formatBytes(reading.bytes)}` : formatBytes(reading.bytes),
    }
  }
  if (reading.state === 'loading') {
    return { state: 'loading', label: 'reading…' }
  }
  if (reading.state === 'failed') {
    return { state: 'failed', label: 'Not reported' }
  }
  if (reading.state === 'unsupported') {
    return { state: 'unsupported', label: 'Not published' }
  }

  return { state: 'not-attempted', label: 'Not read' }
}

/** One line saying what an item-bytes reading means, for a cell's title. */
export const adminItemBytesMeaning = (reading: AdminItemBytesReading): string => {
  if (reading.state === 'reported') {
    return reading.itemsUnmeasured > 0
      ? `${reading.itemsUnmeasured} of this account’s stored items carry no recorded size, so its note bytes are a LOWER BOUND and not a total.`
      : 'The server measured every one of this account’s stored items.'
  }
  if (reading.state === 'loading') {
    return 'Reading this account’s stored note bytes from the server…'
  }
  if (reading.state === 'failed') {
    return `The note-bytes read failed${reading.message ? ` (${reading.message})` : ''}, so this is not a measurement and is never a zero.`
  }
  if (reading.state === 'unsupported') {
    return 'This server build does not publish another account’s stored note bytes. A redeploy answers it, and the first read after one is already correct for everything stored before it.'
  }

  return 'This account’s stored note bytes have not been read yet.'
}

// ---------------------------------------------------------------------------
// Users tab — the two halves combined into one space figure
// ---------------------------------------------------------------------------

/**
 * An account's TOTAL stored space, and how complete that total is.
 *
 * *** A SUM OVER A MISSING HALF IS A BOUND, NEVER A TOTAL. *** The file half is
 * `null` whenever `FILE_UPLOAD_BYTES_USED` has never been written, which is not a
 * measured zero (see `ADMIN_STORAGE_USED_STATES`); the note half can be absent for
 * its own reasons, and can itself be a bound when rows carry no recorded size.
 * Adding what is present and printing it as a total would under-report the account
 * while looking exactly like a measurement — the flattering direction, and the one
 * this pane keeps being fixed for. So the state says which it is and the label
 * wears a `≥` when it is a bound.
 */
export const ADMIN_SPACE_TOTAL_STATES = ['total', 'floor', 'unknown'] as const

export type AdminSpaceTotalState = (typeof ADMIN_SPACE_TOTAL_STATES)[number]

export type AdminSpaceTotal = {
  state: AdminSpaceTotalState
  label: string
  /** Which halves contributed. Both false is `unknown`. */
  includesItemBytes: boolean
  includesFileBytes: boolean
  /**
   * Whether the FILE half was read at all. `false` and `includesFileBytes: false`
   * is "the read did not arrive"; `true` and `includesFileBytes: false` is "the
   * server was asked and holds no figure". Two different silences, and the
   * explanation beside the number has to name the right one.
   */
  fileHalfWasRead: boolean
}

/**
 * Combine an account's note bytes and uploaded-file bytes into the one figure the
 * operator asked for: how much space this user is taking.
 *
 * `fileUsedBytes` is read through `describeAdminStorageUsed`, so only a `measured`
 * figure counts — `null` (never written) and an unusable figure are both an absent
 * half rather than a zero.
 *
 * `fileWasRead` is `false` when the file-side read itself never produced an answer
 * (not attempted, in flight, failed, or unsupported by the server). The sum is the
 * same either way; the SENTENCE beside it is not, which is the whole reason the
 * flag exists rather than being inferred from a `null`.
 */
export const combineAdminSpaceTotal = (
  itemReading: AdminItemBytesReading,
  fileUsedBytes: number | null | undefined,
  fileWasRead = true,
): AdminSpaceTotal => {
  const fileFigure = describeAdminStorageUsed(fileUsedBytes)
  const fileBytes = fileWasRead && fileFigure.state === 'measured' ? (fileUsedBytes as number) : null
  const itemBytes = itemReading.state === 'reported' ? itemReading.bytes : null
  const itemIsBound = itemReading.state === 'reported' && itemReading.itemsUnmeasured > 0

  if (itemBytes === null && fileBytes === null) {
    return {
      state: 'unknown',
      label: 'Not reported',
      includesItemBytes: false,
      includesFileBytes: false,
      fileHalfWasRead: fileWasRead,
    }
  }

  const sum = (itemBytes ?? 0) + (fileBytes ?? 0)
  const complete = itemBytes !== null && fileBytes !== null && !itemIsBound

  return {
    state: complete ? 'total' : 'floor',
    label: complete ? formatBytes(sum) : `≥ ${formatBytes(sum)}`,
    includesItemBytes: itemBytes !== null,
    includesFileBytes: fileBytes !== null,
    fileHalfWasRead: fileWasRead,
  }
}

/** One line saying exactly what the combined figure does and does not contain. */
export const adminSpaceTotalMeaning = (total: AdminSpaceTotal): string => {
  if (total.state === 'unknown') {
    return 'Neither half of this account’s stored space produced a figure, so nothing here is a measurement and none of it is a zero.'
  }
  if (total.state === 'total') {
    return 'Stored note bytes plus uploaded file bytes, both measured. Revisions (note history) live on another service and are in neither half.'
  }
  const missing: string[] = []
  if (!total.includesItemBytes) {
    missing.push('the stored note bytes did not arrive')
  }
  if (!total.includesFileBytes) {
    missing.push(
      total.fileHalfWasRead
        ? 'no uploaded-file figure is stored, which is not a measured zero'
        : 'the uploaded-file figure did not arrive',
    )
  }
  if (missing.length === 0) {
    missing.push('some of this account’s stored items carry no recorded size')
  }

  return `A LOWER BOUND, not a total: ${missing.join(' and ')}. Revisions (note history) live on another service and are in neither half.`
}

// ---------------------------------------------------------------------------
// Server tab — all-services status chips
// ---------------------------------------------------------------------------

export type ServiceStatus = 'ok' | 'degraded' | 'down' | 'unknown'

export type ServerService = {
  name: string
  reachable: boolean
  status: ServiceStatus
  detail?: string
  // Standard Red Notes (task #66): the service's readiness-probe response time in
  // ms. Present when a probe actually ran; omitted for the gateway itself and for
  // 'not configured' services.
  responseTimeMs?: number
}

// ---------------------------------------------------------------------------
// Server tab — per-service latency (task #66)
// ---------------------------------------------------------------------------

/** Above this many ms a healthy service's latency is shown in amber. */
export const SERVICE_LATENCY_WARN_MS = 500

/** Compact latency label ("42 ms", "1.3 s"), or '' when there is nothing to show. */
export const formatServiceLatency = (ms: number | null | undefined, locale?: string): string => {
  if (ms == null || !Number.isFinite(ms) || ms < 0) {
    return ''
  }
  const fractionDigits = ms >= 1000 && ms < 10000 ? 1 : 0
  if (locale && !/^en(?:-|$)/i.test(locale)) {
    return new Intl.NumberFormat(locale, {
      style: 'unit',
      unit: ms < 1000 ? 'millisecond' : 'second',
      unitDisplay: 'short',
      minimumFractionDigits: fractionDigits,
      maximumFractionDigits: fractionDigits,
    }).format(ms < 1000 ? ms : ms / 1000)
  }
  if (ms < 1000) {
    return `${Math.round(ms)} ms`
  }
  return `${(ms / 1000).toFixed(fractionDigits)} s`
}

/**
 * Text-colour class for a latency label: red on a failed/down probe, amber when
 * a reachable service is slow (> SERVICE_LATENCY_WARN_MS), else muted.
 */
export const serviceLatencyClass = (ms: number | null | undefined, status: string | null | undefined): string => {
  if (status === 'down') {
    return 'text-danger'
  }
  if (ms != null && Number.isFinite(ms) && ms > SERVICE_LATENCY_WARN_MS) {
    return 'text-warning'
  }
  return 'text-passive-1'
}

/**
 * Tailwind classes for a service-status chip. Falls back to the neutral
 * "unknown" style for any unexpected status string the server might send.
 */
export const serviceStatusChipClass = (status: string | null | undefined): string => {
  switch (status) {
    case 'ok':
      return 'bg-success text-success-contrast'
    case 'degraded':
      return 'bg-warning text-warning-contrast'
    case 'down':
      return 'bg-danger text-danger-contrast'
    default:
      return 'bg-passive-4 text-foreground'
  }
}

export type AdminServiceText = (
  key: keyof typeof englishServiceControls | 'adminServerRedisCache',
  values?: Record<string, string>,
) => string

export const englishAdminServiceText: AdminServiceText = (key, values) => {
  const copy = key === 'adminServerRedisCache' ? 'Redis cache' : englishServiceControls[key]
  return copy.replace(/\{\{(\w+)\}\}/g, (original, name: string) => values?.[name] ?? original)
}

/** Short label shown inside a service chip. */
export const serviceStatusLabel = (status: string | null | undefined, t = englishAdminServiceText): string => {
  switch (status) {
    case 'ok':
      return 'OK'
    case 'degraded':
      return t('adminServiceDegraded')
    case 'down':
      return t('adminServiceDown')
    default:
      return t('adminServiceUnknown')
  }
}

// ---------------------------------------------------------------------------
// Server tab — service lifecycle controls (restart/stop/start)
// ---------------------------------------------------------------------------

export type ServiceControlAction = 'restart' | 'stop' | 'start'

/** The supervisord program whose restart interrupts the admin's own connection. */
export const SERVICE_CONTROL_SELF_PROGRAM = 'api-gateway'

/**
 * Standard Red Notes: the realtime WebSocket gateway runs IN-PROCESS inside the
 * api-gateway (attachWebSocketGateway) — it is NOT a separate process/container.
 * So "restart the WebSocket gateway" maps to restarting the api-gateway program
 * under the hood. This is the service-array row name for that in-process gateway.
 */
export const WS_GATEWAY_SERVICE = 'websocket-gateway'

/**
 * Map a service-array row name to the supervisord PROGRAM that controls it. Almost
 * always identity, except the in-process WebSocket gateway, which is controlled by
 * restarting the api-gateway process it runs inside.
 */
export const serviceControlProgramFor = (name: string): string => {
  return name === WS_GATEWAY_SERVICE ? SERVICE_CONTROL_SELF_PROGRAM : name
}

/**
 * True when this action on this service will drop the admin's own connection.
 * Restarting the api-gateway OR the in-process WebSocket gateway (which restarts
 * the api-gateway) both interrupt this very connection.
 */
export const serviceActionIsSelfInterrupting = (name: string, action: ServiceControlAction): boolean =>
  serviceControlProgramFor(name) === SERVICE_CONTROL_SELF_PROGRAM && action === 'restart'

/** Past-tense verb for a success toast ("Restarted auth"). */
export const serviceActionPastTense = (action: ServiceControlAction): string => {
  switch (action) {
    case 'restart':
      return 'Restarted'
    case 'stop':
      return 'Stopped'
    case 'start':
      return 'Started'
  }
}

/**
 * Copy for the DANGER confirm dialog shown before a lifecycle action. Names the
 * service and warns about the interruption; the api-gateway restart gets the
 * strongest warning because it drops the admin's own connection.
 */
export const serviceActionDialogCopy = (
  name: string,
  action: ServiceControlAction,
  t = englishAdminServiceText,
): { title: string; text: string; confirmButtonText: string } => {
  // The in-process WebSocket gateway: make clear this restarts the api-gateway
  // process it runs inside (and therefore drops the admin's own connection).
  if (name === WS_GATEWAY_SERVICE && action === 'restart') {
    return {
      title: t('adminServiceRestartWsTitle'),
      text: t('adminServiceRestartWsConfirm'),
      confirmButtonText: t('adminServiceRestartGateway'),
    }
  }
  if (serviceActionIsSelfInterrupting(name, action)) {
    return {
      title: t('adminServiceRestartApiTitle'),
      text: t('adminServiceRestartApiConfirm', { name }),
      confirmButtonText: t('adminServiceRestartGateway'),
    }
  }

  switch (action) {
    case 'restart':
      return {
        title: t('adminServiceRestartTitle', { name }),
        text: t('adminServiceRestartConfirm', { name }),
        confirmButtonText: t('adminServiceRestart'),
      }
    case 'stop':
      return {
        title: t('adminServiceStopTitle', { name }),
        text: t('adminServiceStopConfirm', { name }),
        confirmButtonText: t('adminServiceStop'),
      }
    case 'start':
      return {
        title: t('adminServiceStartTitle', { name }),
        text: t('adminServiceStartConfirm', { name }),
        confirmButtonText: t('adminServiceStart'),
      }
  }
}

// ---------------------------------------------------------------------------
// Server tab — OPT-IN container restart (Redis cache + MariaDB via the
// docker-socket-proxy). Off by default; controls appear only when the /services
// `docker` block reports the capability enabled AND reachable.
// ---------------------------------------------------------------------------

/** The docker capability block returned alongside adminListServices. */
export type DockerControl = {
  enabled: boolean
  available: boolean
  containers: string[]
}

/** Friendly labels for the allowlisted infrastructure containers. */
const DOCKER_CONTAINER_LABELS: Partial<Record<string, Parameters<AdminServiceText>[0]>> = {
  cache: 'adminServerRedisCache',
  db: 'adminServiceDockerDb',
}

/** Human label for an allowlisted container name, falling back to the raw name. */
export const dockerContainerLabel = (name: string, t = englishAdminServiceText): string => {
  const key = Object.hasOwn(DOCKER_CONTAINER_LABELS, name) ? DOCKER_CONTAINER_LABELS[name] : undefined
  return key ? t(key) : name
}

/**
 * DANGER-confirm copy for restarting an infrastructure container. Restarting the
 * database or cache briefly interrupts every service that depends on it.
 */
export const dockerRestartDialogCopy = (
  name: string,
  t = englishAdminServiceText,
): { title: string; text: string; confirmButtonText: string } => {
  const label = dockerContainerLabel(name, t)
  return {
    title: t('adminServiceRestartTitle', { name: label }),
    text: t('adminServiceDockerConfirm', { name: label }),
    confirmButtonText: t('adminServiceRestart'),
  }
}

// ---------------------------------------------------------------------------
// Server settings (AI tab + Server tab rows) — types, source chips, payload
// validation. Mirrors the fixed /v1/admin/server-settings contract.
// ---------------------------------------------------------------------------

/** Where the currently-active value of a setting comes from. */
export type SettingSource = 'env' | 'persisted' | 'default'

/** A masked named assistant profile from the server view (no secret returned). */
export type AdminAiProfileView = {
  id: string
  name: string
  provider: 'anthropic' | 'openai-compatible' | 'ollama' | 'codex-subscription'
  baseUrl?: string | null
  model?: string | null
  models?: string[]
  temperature?: number | null
  topP?: number | null
  maxOutputTokens?: number | null
  enabled: boolean
  keyConfigured: boolean
  /** Legacy plaintext subscription credential exists but is ignored server-side. */
  legacyInlineCredentialIgnored?: boolean
  backendProfileId?: string | null
}

/** A masked backend (provider/connection) profile from the server view. */
export type AdminBackendProfileView = {
  id: string
  name: string
  type: 'api-key' | 'subscription'
  provider?: 'anthropic' | 'openai-compatible' | 'ollama' | null
  baseUrl?: string | null
  model?: string | null
  models?: string[]
  subscriptionId?: string | null
  wireProtocol?: 'chat-completions' | 'responses' | null
  timeoutMs?: number | null
  maxRetries?: number | null
  keyConfigured: boolean
}

/** Assistant-profile assignments from the server view (user/role -> profile id). */
export type AdminAssignmentsView = {
  users: Record<string, string>
  roles: Record<string, string>
}

export type AdminServerSettings = {
  ai?: {
    internetAccessEnabled?: boolean | null
    anthropicConfigured?: boolean
    openaiConfigured?: boolean
    openaiBaseUrl?: string | null
    ollamaUrl?: string | null
    dailyRequestLimit?: number | null
    fiveHourTokenLimit?: number | null
    weeklyTokenLimit?: number | null
    subscriptionMode?: string | null
    // Standard Red Notes: MULTIPLE named profiles + the default selector.
    profiles?: AdminAiProfileView[]
    defaultProfileId?: string | null
    // Standard Red Notes: decoupled backend profiles + user/role assignments.
    backendProfiles?: AdminBackendProfileView[]
    assignments?: AdminAssignmentsView
  }
  updateCheck?: {
    url?: string | null
  }
  nextcloudBackups?: {
    enabled?: boolean
  }
  emailDelivery?: {
    host?: string
    port?: number
    username?: string | null
    passwordConfigured?: boolean
    from?: string
    tlsMode?: 'implicit' | 'starttls' | 'insecure'
    tlsModes?: Array<'implicit' | 'starttls' | 'insecure'>
    configured?: boolean
  }
  // Standard Red Notes: REGISTRATION policy (default role for new users + email
  // domain allow/block policy). Persisted gateway-side; enforced auth-side.
  registration?: {
    defaultRole?: string
    domainMode?: 'off' | 'allowlist' | 'blocklist'
    domainList?: string[]
    /** Assignable (canonical non-admin) role choices for the selector. */
    assignableRoles?: string[]
    // Standard Red Notes: EMAIL CONFIRMATION (part 2). OFF by default.
    emailConfirmationEnabled?: boolean
    emailConfirmationGating?: 'block_signin' | 'warn'
    emailConfirmationSubject?: string
    emailConfirmationBody?: string
    emailConfirmationBaseUrl?: string
    /** Gating-mode choices for the selector. */
    gatingModes?: Array<'block_signin' | 'warn'>
    // Standard Red Notes: SIGNUP CAPS (t50). Resolved values from the server view.
    // A "max" of 0 means unlimited; windows are in hours. per-device is a
    // best-effort, per-browser soft cap (client-supplied device id; bypassable).
    signupsPerIpMax?: number | null
    signupsPerIpWindowHours?: number | null
    signupsPerWeekMax?: number | null
    signupsPerDeviceMax?: number | null
    signupsPerDeviceWindowHours?: number | null
    // Standard Red Notes: INVITE-URL signup control (t69). All default OFF/0 so a
    // stock deploy is unchanged until an admin opts in.
    // inviteOnly: registration requires a valid invite URL.
    inviteOnly?: boolean
    // approvalRequired: new signups are created pending until an admin approves.
    approvalRequired?: boolean
    // maxTotalAccounts: global hard cap on total accounts (0 = unlimited).
    maxTotalAccounts?: number
    // signupsOpenAt/CloseAt: signups allowed only inside this window. ISO-8601
    // UTC instants, or null (open-ended on that side). Both null = always open.
    signupsOpenAt?: string | null
    signupsCloseAt?: string | null
    // invitesPerUser: how many active links a normal user may hold (0 = self-serve
    // referral invites disabled).
    invitesPerUser?: number
  }
  // Standard Red Notes: runtime LOG VERBOSITY (t50). The persisted/env/default
  // resolved level, surfaced with a `logging.level` source key.
  logging?: {
    level?: string | null
  }
  // Standard Red Notes: OCR config (server-side E2E-downgrade endpoint + the
  // browser-OCR intent). serverEnabled/defaultLanguage/maxPages/maxImageBytes are
  // gateway-enforced at runtime; clientEnabled/clientDefaultLanguage are the
  // baked-window.* intent surfaced via GET /v1/ocr/config.
  ocr?: {
    serverEnabled?: boolean
    defaultLanguage?: string
    maxPages?: number
    maxImageBytes?: number
    clientEnabled?: boolean
    clientDefaultLanguage?: string
  }
  // Standard Red Notes: n8n discovery. This is a public, browser-facing URL on
  // a separately authenticated hostname; SRN never proxies the editor.
  workflows?: {
    enabled?: boolean
    publicUrl?: string | null
    legacyConfigurationPresent?: boolean
  }
  // Standard Red Notes: PLUGINS gallery repo base URL. The gateway proxies the
  // repo server-side so the browse-plugins gallery loads same-origin under the
  // strict CSP. The index is fetched at `<repoUrl>/packages.json`.
  plugins?: {
    repoUrl?: string
    // Standard Red Notes: opt-in to serving trusted-repo plugin components
    // SAME-ORIGIN so their iframes render under the strict CSP `frame-src 'self'`.
    sameOriginRendering?: boolean
  }
}

export type AdminServerSettingsResponse = {
  settings?: AdminServerSettings
  sources?: Record<string, string>
}

/** Translation key for a source chip. Unknown strings fall back to "default". */
export const settingSourceLabelKey = (source: string | null | undefined) => {
  switch (source) {
    case 'env':
      return 'adminSettingSourceEnvironment'
    case 'persisted':
      return 'adminSettingSourceOverride'
    default:
      return 'adminSettingSourceDefault'
  }
}

/**
 * Chip classes for a setting-source chip. A persisted override is highlighted
 * (it wins over env); env is informational; default is neutral.
 */
export const settingSourceChipClass = (source: string | null | undefined): string => {
  switch (source) {
    case 'env':
      return 'bg-contrast text-foreground'
    case 'persisted':
      return 'bg-info text-info-contrast'
    default:
      return 'bg-passive-4 text-foreground'
  }
}

/**
 * Look up a setting's source in the `sources` map, tolerating either flat
 * ("anthropicApiKey") or dotted ("ai.anthropicApiKey") key styles so a server
 * revision cannot silently break the chips. Missing = 'default'.
 */
export const settingSource = (sources: Record<string, string> | null | undefined, ...keys: string[]): SettingSource => {
  if (sources) {
    for (const key of keys) {
      const value = sources[key]
      if (value === 'env' || value === 'persisted' || value === 'default') {
        return value
      }
    }
  }
  return 'default'
}

export type SettingUpdateResult<T> = { ok: true; value: T } | { ok: false; error: string }

/**
 * Validate + normalise a URL field before it is sent as a server setting.
 * Empty input means "clear the persisted override" and maps to explicit null;
 * anything else must be an http(s) URL. Trailing whitespace is trimmed.
 */
export const buildUrlSettingUpdate = (input: string): SettingUpdateResult<string | null> => {
  const trimmed = input.trim()
  if (trimmed === '') {
    return { ok: true, value: null }
  }
  if (!/^https?:\/\/.+/i.test(trimmed)) {
    return { ok: false, error: 'Enter a full http(s):// URL, or leave empty to clear.' }
  }
  return { ok: true, value: trimmed }
}

/**
 * Validate + normalise an API-key field. Keys are write-only: an empty input
 * is NOT a clear here (the Clear button sends null explicitly) — it is a no-op
 * guard the caller checks before enabling Save.
 */
export const buildApiKeySettingUpdate = (input: string): SettingUpdateResult<string> => {
  const trimmed = input.trim()
  if (trimmed === '') {
    return { ok: false, error: 'Enter an API key first.' }
  }
  return { ok: true, value: trimmed }
}

/**
 * Validate + normalise the daily request limit input. Empty or 0 = unlimited,
 * sent as explicit null so any persisted cap is cleared. Otherwise a positive
 * integer.
 */
export const buildDailyLimitSettingUpdate = (input: string): SettingUpdateResult<number | null> => {
  const trimmed = input.trim()
  if (trimmed === '' || trimmed === '0') {
    return { ok: true, value: null }
  }
  const value = Number(trimmed)
  if (!Number.isFinite(value) || !Number.isInteger(value) || value < 0) {
    return { ok: false, error: 'Enter a whole number of requests per day, or 0 / empty for unlimited.' }
  }
  // Any spelling of zero ("00", "0.0") is unlimited too.
  return { ok: true, value: value === 0 ? null : value }
}

/**
 * Validate + normalise a rolling-window TOKEN limit input. Same rules as the
 * daily request limit: empty or 0 = unlimited (sent as null to clear any
 * persisted cap), otherwise a positive integer number of tokens.
 */
export const buildTokenLimitSettingUpdate = (input: string): SettingUpdateResult<number | null> => {
  const trimmed = input.trim()
  if (trimmed === '' || trimmed === '0') {
    return { ok: true, value: null }
  }
  const value = Number(trimmed)
  if (!Number.isFinite(value) || !Number.isInteger(value) || value < 0) {
    return { ok: false, error: 'Enter a whole number of tokens, or 0 / empty for unlimited.' }
  }
  return { ok: true, value: value === 0 ? null : value }
}

// ---------------------------------------------------------------------------
// Registration signup caps (t50) + runtime log verbosity — validators + options.
// ---------------------------------------------------------------------------

/**
 * Winston log levels the server accepts for runtime verbosity, ordered from
 * least to most verbose. Mirrors the FROZEN overlay contract (logging.level).
 */
export const LOG_LEVEL_OPTIONS = ['error', 'warn', 'info', 'http', 'verbose', 'debug', 'silly'] as const
export type LogLevel = (typeof LOG_LEVEL_OPTIONS)[number]

/** True when `value` is one of the accepted winston log levels. */
export const isLogLevel = (value: string | null | undefined): value is LogLevel =>
  typeof value === 'string' && (LOG_LEVEL_OPTIONS as readonly string[]).includes(value)

/**
 * Validate + normalise a signup-cap "max" input. Empty or 0 means unlimited and
 * is sent as explicit null so any persisted cap is cleared; otherwise a positive
 * integer. Mirrors buildDailyLimitSettingUpdate (same 0/blank = unlimited rule).
 */
export const buildSignupCapUpdate = (input: string): SettingUpdateResult<number | null> => {
  const trimmed = input.trim()
  if (trimmed === '' || trimmed === '0') {
    return { ok: true, value: null }
  }
  const value = Number(trimmed)
  if (!Number.isFinite(value) || !Number.isInteger(value) || value < 0) {
    return { ok: false, error: 'Enter a whole number, or 0 / empty for unlimited.' }
  }
  // Any spelling of zero ("00", "0.0") is unlimited too.
  return { ok: true, value: value === 0 ? null : value }
}

/**
 * Validate + normalise a signup-window (hours) input. Empty clears the override
 * (falls back to env/default); otherwise a whole number of hours from 1 to 168
 * (7 days), matching the server-side clamp in the frozen contract.
 */
export const buildSignupWindowUpdate = (input: string): SettingUpdateResult<number | null> => {
  const trimmed = input.trim()
  if (trimmed === '') {
    return { ok: true, value: null }
  }
  const value = Number(trimmed)
  if (!Number.isFinite(value) || !Number.isInteger(value) || value < 1 || value > 168) {
    return { ok: false, error: 'Enter a whole number of hours from 1 to 168, or empty to reset.' }
  }
  return { ok: true, value }
}

// ---------------------------------------------------------------------------
// Invite-URL signup control (t69) — invite links, approval queue, extra config.
// Pure helpers backing the admin Registration subtab. Mirrors the frozen
// /v1/admin/invite-links + /v1/admin/pending-users + server-settings contract.
// ---------------------------------------------------------------------------

/** A revocable invite-link row as returned by adminListInviteLinks (never carries the token). */
export type AdminInviteLinkView = {
  uuid: string
  label?: string | null
  maxUses: number
  usedCount: number
  remainingUses: number
  expiresAt?: string | null
  revoked: boolean
  status: 'active' | 'exhausted' | 'expired' | 'revoked'
  defaultRole?: string | null
  allowedDomain?: string | null
  createdAt: string
}

/** The one-time create response — the raw token + relative path are here ONLY at create. */
export type AdminInviteLinkCreated = AdminInviteLinkView & {
  token: string
  path: string
}

/** A pending (approved=false) user row for the approval queue. */
export type AdminPendingUserRow = {
  uuid: string
  email: string
  createdAt: string
}

/** Short label for an invite-link status chip. Unknown falls back to the raw string. */
export const inviteLinkStatusLabel = (status: string | null | undefined): string => {
  switch (status) {
    case 'active':
      return 'Active'
    case 'exhausted':
      return 'Exhausted'
    case 'expired':
      return 'Expired'
    case 'revoked':
      return 'Revoked'
    default:
      return status ?? 'Unknown'
  }
}

/** Chip classes for an invite-link status: green active, neutral spent, red revoked. */
export const inviteLinkStatusChipClass = (status: string | null | undefined): string => {
  switch (status) {
    case 'active':
      return 'bg-success text-success-contrast'
    case 'exhausted':
    case 'expired':
      return 'bg-passive-4 text-foreground'
    case 'revoked':
      return 'bg-danger text-danger-contrast'
    default:
      return 'bg-passive-4 text-foreground'
  }
}

/** "used / max" label for an invite link's uses cell. */
export const inviteLinkUsesLabel = (usedCount: number, maxUses: number, locale?: string): string => {
  return locale ? `${usedCount.toLocaleString(locale)}/${maxUses.toLocaleString(locale)}` : `${usedCount}/${maxUses}`
}

/**
 * Absolute invite URL for the admin to hand out, composed from the current
 * origin + the server-returned relative path (`/?invite=<token>`). Keeping the
 * origin client-side avoids any server base-url dependency.
 */
export const inviteLinkAbsoluteUrl = (origin: string, path: string): string => `${origin}${path}`

/** The editable create-invite-link form state. */
export type CreateInviteLinkForm = {
  maxUses: string
  expiresInHours: string
  label: string
  defaultRole: string
  allowedDomain: string
}

/** The body sent to adminCreateInviteLink (only the fields the admin actually set). */
export type CreateInviteLinkBody = {
  maxUses: number
  expiresInHours: number | null
  label: string | null
  defaultRole: string | null
  allowedDomain: string | null
}

export const emptyCreateInviteLinkForm = (): CreateInviteLinkForm => ({
  maxUses: '1',
  expiresInHours: '',
  label: '',
  defaultRole: '',
  allowedDomain: '',
})

/**
 * Validate + normalise the create-invite-link form into the request body.
 * maxUses defaults to 1 (single-use) and is clamped to 1..100000; a blank
 * expiry means "never"; label/role/domain are optional (blank -> null so the
 * server treats them as unset). The domain is lower-cased with a leading
 * '@' or '.' stripped, mirroring the server-side single-domain normalisation.
 */
export const buildCreateInviteLinkBody = (form: CreateInviteLinkForm): SettingUpdateResult<CreateInviteLinkBody> => {
  const maxUsesRaw = form.maxUses.trim()
  const maxUses = maxUsesRaw === '' ? 1 : Number(maxUsesRaw)
  if (!Number.isFinite(maxUses) || !Number.isInteger(maxUses) || maxUses < 1 || maxUses > 100000) {
    return { ok: false, error: 'Max uses must be a whole number from 1 to 100000 (1 = single-use).' }
  }

  const expiryRaw = form.expiresInHours.trim()
  let expiresInHours: number | null = null
  if (expiryRaw !== '') {
    const value = Number(expiryRaw)
    if (!Number.isFinite(value) || !Number.isInteger(value) || value < 1 || value > 8760) {
      return { ok: false, error: 'Expiry must be a whole number of hours from 1 to 8760 (1 year), or blank for never.' }
    }
    expiresInHours = value
  }

  const label = form.label.trim() === '' ? null : form.label.trim()
  const defaultRole = form.defaultRole.trim() === '' ? null : form.defaultRole.trim()
  const domainTrimmed = form.allowedDomain
    .trim()
    .toLowerCase()
    .replace(/^[@.]+/, '')
  const allowedDomain = domainTrimmed === '' ? null : domainTrimmed

  return { ok: true, value: { maxUses, expiresInHours, label, defaultRole, allowedDomain } }
}

/**
 * Validate + normalise the global max-total-accounts input. Blank clears the
 * override (falls back to env/default); otherwise a whole number 0..1000000
 * where 0 means unlimited. (0 is a valid explicit persisted value, distinct
 * from blank which clears the override.)
 */
export const buildMaxTotalAccountsUpdate = (input: string): SettingUpdateResult<number | null> => {
  const trimmed = input.trim()
  if (trimmed === '') {
    return { ok: true, value: null }
  }
  const value = Number(trimmed)
  if (!Number.isFinite(value) || !Number.isInteger(value) || value < 0 || value > 1000000) {
    return { ok: false, error: 'Enter a whole number from 0 to 1000000 (0 = unlimited), or empty to reset.' }
  }
  return { ok: true, value }
}

/**
 * Validate + normalise the per-user invite quota input. Blank clears the
 * override; otherwise a whole number 0..100000 where 0 disables self-serve
 * referral invites.
 */
export const buildInvitesPerUserUpdate = (input: string): SettingUpdateResult<number | null> => {
  const trimmed = input.trim()
  if (trimmed === '') {
    return { ok: true, value: null }
  }
  const value = Number(trimmed)
  if (!Number.isFinite(value) || !Number.isInteger(value) || value < 0 || value > 100000) {
    return { ok: false, error: 'Enter a whole number from 0 to 100000 (0 = disabled), or empty to reset.' }
  }
  return { ok: true, value }
}

/**
 * Convert a `<input type="datetime-local">` wall-clock value into an ISO-8601
 * instant, interpreting the entered digits as UTC (NOT the browser's local
 * zone). The signup window is evaluated on the server clock in UTC, so the
 * admin enters UTC directly and the "server UTC now" note lets them do so
 * unambiguously. Blank clears the bound (open-ended on that side).
 */
export const datetimeLocalUtcToISO = (value: string): SettingUpdateResult<string | null> => {
  const trimmed = value.trim()
  if (trimmed === '') {
    return { ok: true, value: null }
  }
  // datetime-local yields "YYYY-MM-DDTHH:MM" (optionally ":SS"). Force a UTC
  // reading by appending 'Z' (with seconds if the control omitted them).
  const withSeconds = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(trimmed) ? `${trimmed}:00` : trimmed
  const asUtc = `${withSeconds}Z`
  const parsed = new Date(asUtc)
  if (Number.isNaN(parsed.getTime())) {
    return { ok: false, error: 'Enter a valid date and time, or clear it to leave that side open-ended.' }
  }
  return { ok: true, value: parsed.toISOString() }
}

/**
 * Convert a stored ISO instant back into a `datetime-local` value in UTC
 * ("YYYY-MM-DDTHH:MM"), so the picker shows the same UTC wall-clock the admin
 * entered. Null/blank/unparseable -> '' (empty control).
 */
export const isoToDatetimeLocalUtc = (iso: string | null | undefined): string => {
  if (!iso) {
    return ''
  }
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) {
    return ''
  }
  const pad = (n: number): string => n.toString().padStart(2, '0')
  return (
    `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}` +
    `T${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}`
  )
}

/**
 * Fixed-width UTC clock label ("YYYY-MM-DD HH:MM:SS UTC") for the window-controls
 * note, so the operator can read the current UTC instant. Note this is the
 * BROWSER's clock rendered in UTC; the window is evaluated against the SERVER's
 * clock, so a skewed server clock shifts the window (surfaced in the UI copy).
 */
export const formatUtcClock = (ms: number): string => {
  const date = new Date(ms)
  if (Number.isNaN(date.getTime())) {
    return ''
  }
  const pad = (n: number): string => n.toString().padStart(2, '0')
  const datePart = `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`
  const timePart = `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}`
  return `${datePart} ${timePart} UTC`
}

/** Human date-time for an invite-link expiry / created cell; blank/never -> 'Never'/'—'. */
export const formatInviteLinkDate = (value: string | null | undefined, whenEmpty = '—', locale?: string): string => {
  if (!value) {
    return whenEmpty
  }
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString(locale)
}

// ---------------------------------------------------------------------------
// Logs tab — level colouring + client-side text filter
// ---------------------------------------------------------------------------

export type LogEntry = {
  timestamp: string | null
  service: string | null
  level: string | null
  message: string
}

/** UTC is explicit so administrators in different timezones compare the same instant. */
export const formatLogTimestampUTC = (
  value: string | null | undefined,
  unavailable = 'Timestamp unavailable',
): string => {
  const timestamp = absoluteLogTimestamp(value)
  if (!Number.isFinite(timestamp)) {
    return unavailable
  }
  return `${new Date(timestamp).toISOString().replace('T', ' ').replace('Z', '')} UTC`
}

const absoluteLogTimestamp = (value: string | null | undefined): number => {
  if (!value || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/i.test(value)) {
    return NaN
  }
  return Date.parse(value)
}

export const orderLogEntries = (entries: readonly LogEntry[], order: 'asc' | 'desc'): LogEntry[] =>
  entries.slice().sort((a, b) => {
    const first = absoluteLogTimestamp(a.timestamp)
    const second = absoluteLogTimestamp(b.timestamp)
    if (!Number.isFinite(first) || !Number.isFinite(second)) {
      return Number.isFinite(first) ? -1 : Number.isFinite(second) ? 1 : 0
    }
    return order === 'asc' ? first - second : second - first
  })

/** Text colour class for a log line, keyed on its (case-insensitive) level. */
export const logLevelColorClass = (level: string | null | undefined): string => {
  switch ((level ?? '').toLowerCase()) {
    case 'error':
    case 'fatal':
    case 'crit':
    case 'critical':
      return 'text-danger'
    case 'warn':
    case 'warning':
      return 'text-warning'
    case 'debug':
    case 'trace':
    case 'verbose':
      return 'text-passive-1'
    default:
      // info / notice / log / unknown
      return 'text-foreground'
  }
}

/**
 * Full, aligned log timestamp in LOCAL time: `YYYY-MM-DD HH:MM:SS` (seconds
 * included) so the exact timeframe of a line is unambiguous. Every value is the
 * same fixed width, which keeps the monospaced log column aligned. Passes
 * through non-ISO strings unchanged; blank/null -> ''.
 */
export const formatLogTimestamp = (value: string | null | undefined): string => {
  if (!value) {
    return ''
  }
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    return value
  }
  const pad = (n: number): string => n.toString().padStart(2, '0')
  const datePart = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
  const timePart = `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
  return `${datePart} ${timePart}`
}

/**
 * Case-insensitive client-side filter over a log line's message (the service
 * and level are filtered server-side; this is the extra free-text box).
 */
export const logMatchesText = (entry: LogEntry, text: string): boolean => {
  const needle = text.trim().toLowerCase()
  if (needle === '') {
    return true
  }
  return (entry.message ?? '').toLowerCase().includes(needle)
}
