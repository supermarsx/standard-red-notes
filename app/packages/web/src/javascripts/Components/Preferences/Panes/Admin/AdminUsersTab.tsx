import { AdminNotice } from './AdminNotice'
import { FunctionComponent, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { escapeHtmlString } from '@standardrednotes/utils'
import applicationI18n from '@/Internationalization/i18n'
import type adminUserFeatures from '@/Internationalization/Resources/en/adminUserFeatures'
import { NextcloudBackupFrequency } from '@/Components/Preferences/Panes/Backups/NextcloudBackupSettings'
import {
  type AdminUserFeatureFlagsResponse,
  type AdminUserStorageUsage,
  type AdminUserTokenUsageWindow,
  type AdminUserUsageResponse,
  HttpResponse,
  isErrorResponse,
} from '@standardrednotes/snjs'
import {
  ADMIN_USERS_DEFAULT_PAGE_SIZE,
  AdminUserRow,
  AdminUsersFilterState,
  adminUsersFiltersAreEmpty,
  buildAdminListUsersParams,
  describeAdminStorageLimit,
  describeAdminStorageUsed,
  emptyAdminUsersFilterState,
  formatAdminUserDate,
  formatAdminUserRoles,
  formatAdminUserSubscription,
  formatBytes,
} from './adminHelpers'
import {
  adminUserActionFailureKey,
  BAN_LABEL_KEYS,
  describeAdminUsersActiveFilters,
  SUBSCRIPTION_LABEL_KEYS,
} from './adminUsersUi'
import { canonicalRoleLabel } from './adminRolesUi'
import {
  type AdminUsageText,
  adminTokenUsageProgress,
  describeAdminTokenRollOff,
  describeAdminTokenWindow,
  describeAdminUsageHistory,
  formatAdminTokenCount,
} from './adminUserUsage'
import AdminPagination from './AdminPagination'
import AdminUserSessions from './AdminUserSessions'
import AdminUserEditorPolicies from './AdminUserEditorPolicies'
import AdminUserMfa from './AdminUserMfa'
import StorageUsagePanel from '@/Components/StorageUsage/StorageUsagePanel'
import { AdminUserRevisionPolicy } from './AdminRevisionPolicy'
import AdminUserSubheading from './AdminUserSubheading'
import {
  BulkItemResult,
  excludeSelfTarget,
  pageSelectionState,
  runBulkWithConcurrency,
  selectedUuidsOnPage,
  setPageSelection,
  summarizeBulkOutcome,
  toggleSelected,
} from './adminUsersBulk'

import { WebApplication } from '@/Application/WebApplication'
import { Subtitle, Text, Title } from '@/Components/Preferences/PreferencesComponents/Content'
import PreferencesSegment from '@/Components/Preferences/PreferencesComponents/PreferencesSegment'
import HorizontalSeparator from '@/Components/Shared/HorizontalSeparator'
import StyledTooltip from '@/Components/StyledTooltip/StyledTooltip'
import Button from '@/Components/Button/Button'
import Switch from '@/Components/Switch/Switch'
import DecoratedInput from '@/Components/Input/DecoratedInput'
import Dropdown from '@/Components/Dropdown/Dropdown'
import Icon from '@/Components/Icon/Icon'
import Spinner from '@/Components/Spinner/Spinner'
import { ToastType } from '@standardrednotes/toast'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'
import { confirmDialog } from '@standardrednotes/ui-services'

export type LookedUpUser = {
  uuid: string
  email: string
}

// Server-only Standard Red Notes setting names. The client's published
// domain-core does not carry these, so use the literal strings the server
// expects (must match the server's SettingName.NAMES values exactly).
const AI_ENABLED = 'AI_ENABLED'
const AI_REQUEST_LIMIT = 'AI_REQUEST_LIMIT'
const AI_FIVE_HOUR_TOKEN_LIMIT = 'AI_FIVE_HOUR_TOKEN_LIMIT'
const AI_WEEKLY_TOKEN_LIMIT = 'AI_WEEKLY_TOKEN_LIMIT'
const TOKEN_USAGE_WINDOW_LENGTHS = { hours: 5, days: 7 }
const COLLABORATION_ENABLED = 'COLLABORATION_ENABLED'
const LIVE_SYNC_ENABLED = 'LIVE_SYNC_ENABLED'
// OPT-IN server-side PDF OCR. Defaults OFF (privacy: enabling lets this user send
// decrypted PDF page images to the server, which leaves end-to-end encryption).
const OCR_SERVER_ALLOWED = 'OCR_SERVER_ALLOWED'
// OPT-IN discovery of the separately authenticated n8n service. Defaults OFF.
// This flag reveals a link only; it does not provision or authorize an n8n user.
// Also requires the WORKFLOWS_ENABLED operator switch.
const WORKFLOWS_ENABLED = 'WORKFLOWS_ENABLED'
// OPT-IN scheduled Nextcloud backups. Defaults OFF. Backups remain E2E ciphertext
// (content stays private), but the server-stored app password grants Nextcloud file
// access and upload timing/size are exposed. See the privacy alert near the toggle.
const NEXTCLOUD_BACKUP_ALLOWED = 'NEXTCLOUD_BACKUP_ALLOWED'
// READ-ONLY view of the user's Nextcloud backup cadence (disabled|daily|weekly|
// monthly). Surfaced so the admin can SEE the user's backup state.
const NEXTCLOUD_BACKUP_FREQUENCY = 'NEXTCLOUD_BACKUP_FREQUENCY'
// Per-user SERVER storage limit in bytes. On the server this is a SUBSCRIPTION
// setting (not a plain user setting); -1 means unlimited — the only value the
// files server treats as unlimited. Managed via the same feature-flags endpoints.
const FILE_UPLOAD_BYTES_LIMIT = 'FILE_UPLOAD_BYTES_LIMIT'

// Binary units, matching adminHelpers' formatBytes, so the displayed current
// value round-trips with what the admin enters here.
const BYTES_IN_ONE_MEGABYTE = 1_048_576
const BYTES_IN_ONE_GIGABYTE = 1_073_741_824

/**
 * Standard Red Notes: after a recount is requested, the gaps (ms) between the
 * pane's further re-reads of that user's stored usage. Thirty seconds in all.
 *
 * *** WHY THERE IS MORE THAN ONE READ. *** The server answers "Recalculate
 * storage quota" as soon as the recount is REQUESTED. On the all-in-one container
 * the recount has already run by then. On the multi-container build it runs in a
 * worker, and the corrected figure is stored whenever that worker gets to it.
 *
 * The pane used to read the usage exactly once, the moment the request was
 * answered, under a toast that said "the refreshed usage appears here once the
 * server finishes". Measured on a quiet compose stack the worker won that race
 * every time: 14 of 14, the request answered in about 90 ms and the figure stored
 * by about 180 ms. Measured with the worker restarting, the figure was stored 18
 * seconds after the click, and thirty seconds after it the pane still read "Not
 * reported" beneath a sentence saying the figure would appear. Nothing was going
 * to bring it in short of selecting the user again.
 *
 * So the pane keeps reading for a bounded while and stops the moment the figure
 * changes. Bounded is the best it can do: the server publishes no "recount
 * finished" signal, and a recount that confirms the stored figure looks exactly
 * like one that has not run yet. What the pane says about a recount is therefore
 * only ever what it read, and when it stops looking it says so and says how to
 * look again.
 */
export const ADMIN_QUOTA_RECOUNT_REREAD_DELAYS_MS = [1000, 2000, 4000, 8000, 15000]

const ADMIN_QUOTA_RECOUNT_WINDOW_SECONDS =
  ADMIN_QUOTA_RECOUNT_REREAD_DELAYS_MS.reduce((total, delay) => total + delay, 0) / 1000

/**
 * What the pane has READ since it asked for a recount. Every member is a
 * statement about readings, never about whether the server's recount ran.
 */
type AdminQuotaRecountStatus =
  | { state: 'watching'; used: number | null }
  | { state: 'changed'; usedBefore: number | null; usedNow: number | null }
  | { state: 'unchanged'; used: number | null }
  | { state: 'unread' }

const describeQuotaRecount = (
  status: AdminQuotaRecountStatus,
  t: AdminUsageText,
  seconds: string,
  formatUsed: (bytes: number | null) => string,
): string => {
  switch (status.state) {
    case 'watching':
      return t('adminUserUsageQuotaWatching', { used: formatUsed(status.used), seconds })
    case 'changed':
      return t('adminUserUsageQuotaChanged', { before: formatUsed(status.usedBefore), now: formatUsed(status.usedNow) })
    case 'unchanged':
      return t('adminUserUsageQuotaUnchanged', { used: formatUsed(status.used), seconds })
    case 'unread':
      return t('adminUserUsageQuotaUnread')
  }
}

// The admin (internal team) role name — must match the server's
// RoleName.NAMES.AdminUser value.
const ADMIN_USER = 'ADMIN_USER'

// Bulk actions run the per-user admin calls a handful at a time (a bounded
// worker pool) rather than all-at-once, to avoid hammering the server.
const BULK_CONCURRENCY = 5

// The boolean per-user feature flags the bulk "Set feature flag" control can
// toggle. Each maps to the SAME adminSetUserFeatureFlag('true'|'false') call
// the single-user switches above use, so bulk composes cleanly with them.
const BULK_FLAG_OPTIONS: { label: string; value: string }[] = [
  { label: 'adminUserBulkAiAccess', value: AI_ENABLED },
  { label: 'adminUserBulkCollaboration', value: COLLABORATION_ENABLED },
  // N38: one name for this switch everywhere. It has been called the "realtime
  // feature flag" in the docs, "Live sync" here, LIVE_SYNC_ENABLED in the
  // settings store and live_sync_enabled in the token — four names for one
  // control, none of which an operator could search for from the others.
  { label: 'adminUserBulkLiveSync', value: LIVE_SYNC_ENABLED },
  { label: 'adminUserBulkOcr', value: OCR_SERVER_ALLOWED },
  { label: 'workflows', value: WORKFLOWS_ENABLED },
  { label: 'adminUserBulkNextcloud', value: NEXTCLOUD_BACKUP_ALLOWED },
]

type EffectivePermissions = {
  directRoleNames: string[]
  groupRoleNames: string[]
  effectiveRoleNames: string[]
  effectivePermissionNames: string[]
}

/** Scope of the selected user's measured storage and separate upload quota. */
export const ADMIN_USER_STORAGE_SCOPE =
  'Measured encrypted items, uploaded file data and saved revisions. Totals require all components; upload quota applies only to files.'

/**
 * What one request for several accounts' stored note bytes came back with.
 *
 * *** THE REQUEST'S READING AND EACH ACCOUNT'S READING ARE DIFFERENT FACTS. *** A
 * request can fail, or be refused by a server build that predates the admin route,
 * and neither says anything about any particular account. A request that SUCCEEDED
 * can still carry no entry for one account, which is that account's own silence.
 * Collapsing the two is how an unread figure starts printing as a measurement.
 */
/**
 * The per-user SERVER storage reading, as a closed set of ANSWERS rather than one
 * nullable figure.
 *
 * `adminGetUserFeatureFlags` can answer five different ways for one user and this
 * pane used to render four of them identically:
 *   - nothing has been asked yet for this user (`not-attempted`);
 *   - a read is in flight (`loading`);
 *   - the read FAILED — a network error, a 403, a 5xx — so nothing is known
 *     (`failed`); this used to be swallowed into `console.error` alone;
 *   - it succeeded carrying `storage: null`, meaning this server build cannot
 *     report per-user storage at all because its subscription use cases are not
 *     wired up (`unsupported`);
 *   - it succeeded carrying figures, each of which may still be absent
 *     (`reported`).
 *
 * The old code read all of "no read yet", "read failed" and "server cannot
 * report" as the single value `null`, and `null` printed the LIMIT as the
 * definite allowance 'Unlimited'. Four unknowns rendered as one measurement.
 */
type AdminStorageReading =
  | { state: 'not-attempted' }
  | { state: 'loading' }
  | { state: 'failed'; message: string | null }
  | { state: 'unsupported' }
  | { state: 'reported'; storage: AdminUserStorageUsage }

/** True only while the pane holds figures it actually read for this user. */
const storageWasRead = (reading: AdminStorageReading): boolean => reading.state === 'reported'

type AdminStorageText = (
  key: keyof typeof adminUserFeatures | 'deviceStorageUnlimited',
  values?: Record<string, string>,
) => string

const formatNextcloudFrequency = (frequency: string | null, t: AdminStorageText): string => {
  switch (frequency) {
    case NextcloudBackupFrequency.Daily:
      return t('adminUserFeatureFrequencyDaily')
    case NextcloudBackupFrequency.Weekly:
      return t('adminUserFeatureFrequencyWeekly')
    case NextcloudBackupFrequency.Monthly:
      return t('adminUserFeatureFrequencyMonthly')
    case NextcloudBackupFrequency.Disabled:
      return t('adminUserFeatureFrequencyDisabled')
    default:
      return frequency || t('adminUserFeatureNotSet')
  }
}

/**
 * The usage half of the readout. Only a figure the server actually sent prints as
 * a size; every other answer says what happened instead of naming a quantity.
 */
const describeStorageUsage = (
  reading: AdminStorageReading,
  t: AdminStorageText,
  formatUsed: (bytes: number | null) => string,
): string => {
  if (reading.state === 'not-attempted') {
    return t('adminUserFeatureNotRead')
  }
  if (reading.state === 'loading') {
    return t('adminUserFeatureReading')
  }
  if (reading.state === 'failed') {
    return t('adminUserFeatureReadFailed')
  }
  if (reading.state === 'unsupported') {
    return t('adminUserFeatureUnsupported')
  }
  /**
   * *** `hasSubscription` IS NOT CONSULTED HERE, AND USED TO BE. ***
   *
   * It short-circuited to 'not tracked (no subscription record)', which was true
   * when written: the figure was keyed on a `user_subscriptions` row and there was
   * nowhere else to look. It has not been true since `ResolveFileQuotaScope` — the
   * endpoint now reads the row-less scope (the user's own uuid) and ANSWERS with a
   * figure. Proven live against a default single container: an account with 3 MB
   * uploaded answers `{hasSubscription: false, uploadBytesUsed: 3145728}` and this
   * branch threw that away and printed "not tracked", so the one deployment mode
   * the project ships by default was the one that could never show a number.
   *
   * On the default `STANDARD_RED_ENTITLEMENT_MODE=included` NO account has a
   * subscription row, so this was every account. All seven of this pane's storage
   * cases passed `hasSubscription: true`, which is why it survived.
   */
  return formatUsed(reading.storage.uploadBytesUsed)
}

const describeStorageUsedBytes = (usedBytes: number | null, t: AdminStorageText, language?: string): string => {
  const used = describeAdminStorageUsed(usedBytes, language)
  if (used.state === 'not-reported') {
    return t('adminUserFeatureNotReported')
  }
  if (used.state === 'invalid') {
    return t('adminUserFeatureInvalid', { value: String(usedBytes) })
  }
  return used.label
}

/** The limit half of the readout, under the same rule. */
const describeStorageLimit = (reading: AdminStorageReading, t: AdminStorageText, language?: string): string => {
  if (reading.state === 'not-attempted') {
    return t('adminUserFeatureNotRead')
  }
  if (reading.state === 'loading') {
    return t('adminUserFeatureReading')
  }
  if (reading.state === 'failed') {
    return t('adminUserFeatureReadFailed')
  }
  if (reading.state === 'unsupported') {
    return t('adminUserFeatureUnsupported')
  }
  const limit = describeAdminStorageLimit(reading.storage.uploadBytesLimit, language)
  /**
   * An EXPLICIT limit binds whether or not a subscription row exists — the admin
   * write path (`setUserStorageLimit`) stores it under the same row-less scope and
   * `CreateValetToken`'s free branch reads it from there. So a stored figure is
   * reported as itself, and only an ABSENT one falls back.
   *
   * The fallback is unlimited ONLY for a row-less account, because that is what
   * the free branch mints with nothing stored. With a subscription row and no
   * stored limit the PLAN default applies instead, and that default is 0 for a
   * plan whose role grants no file-storage permission — so the two cases cannot
   * share a sentence. This used to return 'Unlimited (no subscription record)'
   * unconditionally, overwriting a real stored allowance with a guess.
   */
  if (!reading.storage.hasSubscription && limit.state === 'not-set') {
    return t('adminUserFeatureUnlimitedNoRecord')
  }
  if (limit.state === 'unlimited') {
    return t('deviceStorageUnlimited')
  }
  if (limit.state === 'not-set') {
    return t('adminUserFeatureNotSet')
  }
  if (limit.state === 'invalid') {
    return t('adminUserFeatureInvalid', { value: String(reading.storage.uploadBytesLimit) })
  }
  if (limit.state === 'no-allowance') {
    return t('adminUserFeatureNoAllowance', { size: formatBytes(0, language) })
  }
  return limit.label
}

/**
 * The evidence behind the two labels above — what was read, or why nothing was.
 * This is the line that stops an unread figure from passing for a measurement,
 * and it is also where a measured zero says it is one.
 */
const describeStorageEvidence = (reading: AdminStorageReading, t: AdminStorageText): string | null => {
  if (reading.state === 'not-attempted') {
    return t('adminUserFeatureEvidenceNotRead')
  }
  if (reading.state === 'loading') {
    return t('adminUserFeatureEvidenceReading')
  }
  if (reading.state === 'failed') {
    return reading.message
      ? t('adminUserFeatureEvidenceFailedDetail', { detail: reading.message })
      : t('adminUserFeatureEvidenceFailed')
  }
  if (reading.state === 'unsupported') {
    return t('adminUserFeatureEvidenceUnsupported')
  }
  const used = describeAdminStorageUsed(reading.storage.uploadBytesUsed)
  const limit = describeAdminStorageLimit(reading.storage.uploadBytesLimit)
  const notes: string[] = []

  /**
   * *** THIS USED TO RETURN EARLY, SAYING SOMETHING FALSE. ***
   *
   * "there is nowhere for the server to record its usage" was the whole bug in one
   * sentence: there IS somewhere — the account's own uuid — and the server reports
   * from it. The note now says where the figures came from and stops deciding
   * whether there are any; the two figures speak for themselves below.
   */
  if (!reading.storage.hasSubscription) {
    notes.push(t('adminUserFeatureEvidenceAccountScope'))
  }

  if (used.state === 'not-reported') {
    notes.push(t('adminUserFeatureEvidenceCounterMissing'))
  } else if (used.state === 'invalid') {
    notes.push(t('adminUserFeatureEvidenceCounterInvalid'))
  } else if (reading.storage.uploadBytesUsed === 0) {
    notes.push(t('adminUserFeatureEvidenceCounterZero'))
  }

  if (limit.state === 'not-set' && !reading.storage.hasSubscription) {
    // The row-less case has a DIFFERENT effective allowance from the subscribed
    // one, so it gets a different sentence. CreateValetToken's free branch mints
    // -1 when nothing is stored; the plan default never enters it.
    notes.push(t('adminUserFeatureEvidenceDefaultUnlimited'))
  } else if (limit.state === 'not-set') {
    notes.push(t('adminUserFeatureEvidencePlanLimit'))
  } else if (limit.state === 'no-allowance') {
    notes.push(t('adminUserFeatureEvidenceNoAllowance'))
  } else if (limit.state === 'invalid') {
    notes.push(t('adminUserFeatureEvidenceLimitInvalid'))
  }

  return notes.length === 0 ? null : notes.join(' ')
}

const formatLimitAmount = (amount: number): string => (Number.isInteger(amount) ? String(amount) : amount.toFixed(2))

const positiveLimitOrUndefined = (value: string): number | undefined => {
  const trimmed = value.trim()
  if (!/^\d+$/.test(trimmed)) {
    return undefined
  }
  const parsed = Number(trimmed)
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : undefined
}

/**
 * The short unit symbol the locale writes for a byte unit ("MB" in English, "Mo"
 * in French, "МБ" in Russian), from the platform's own unit data rather than a
 * catalog entry. Falls back to the SI symbol on a runtime without unit support.
 */
export const localizedByteUnit = (unit: 'megabyte' | 'gigabyte', language: string | undefined): string => {
  const fallback = unit === 'gigabyte' ? 'GB' : 'MB'
  try {
    const part = new Intl.NumberFormat(language, { style: 'unit', unit, unitDisplay: 'short' })
      .formatToParts(1)
      .find((candidate) => candidate.type === 'unit')
    return part?.value.trim() || fallback
  } catch {
    return fallback
  }
}

const withPerUserTokenLimit = (window: AdminUserTokenUsageWindow, override: string): AdminUserTokenUsageWindow => {
  const limit = positiveLimitOrUndefined(override)
  return limit === undefined ? window : { ...window, limitTokens: limit }
}

const TokenWindowSummary: FunctionComponent<{
  label: string
  window: AdminUserTokenUsageWindow
}> = ({ label, window }) => {
  const { t, i18n } = useTranslation('settings')
  const language = i18n.resolvedLanguage
  const usageText: AdminUsageText = (key, values) => t(key, { ...values })
  const progress = adminTokenUsageProgress(window)
  const usage = describeAdminTokenWindow(window, usageText, language)

  return (
    <div className="border-border flex min-w-0 flex-col gap-1 rounded border p-3">
      <Text className="text-xs font-semibold">{label}</Text>
      <Text className="tabular-nums">{usage}</Text>
      {progress !== null && (
        <progress
          aria-label={t('adminUserUsageProgress', { window: label })}
          aria-valuetext={usage}
          className="h-2 w-full"
          max={100}
          value={progress}
        />
      )}
      <Text className="text-passive-1 text-xs">{describeAdminTokenRollOff(window, usageText, language)}</Text>
    </div>
  )
}

type Props = {
  application: WebApplication
  noteIfForbidden: (response: { status?: number }) => void
  // The looked-up user (and the email field feeding the lookup) live in the
  // Admin shell so they survive tab switches — inactive tab panels unmount.
  email: string
  setEmail: (email: string) => void
  user: LookedUpUser | undefined
  setUser: (user: LookedUpUser | undefined) => void
}

const notificationText = applicationI18n.getFixedT(null, 'settings')

const AdminUsersTab: FunctionComponent<Props> = ({ application, noteIfForbidden, email, setEmail, user, setUser }) => {
  const { t, i18n } = useTranslation(['settings', 'account', 'common'])
  const usageText: AdminUsageText = (key, values) => t(key, { ...values })
  const fiveHourUsageLabel = t('adminUserUsageFiveHours', { hours: TOKEN_USAGE_WINDOW_LENGTHS.hours })
  const weeklyUsageLabel = t('adminUserUsageSevenDays', { days: TOKEN_USAGE_WINDOW_LENGTHS.days })
  const storageText: AdminStorageText = (key, values) => t(key, { ...values })
  const filterId = useId()
  const lookupEmailId = useId()
  const language = i18n.resolvedLanguage
  const formatStorageUsed = (bytes: number | null) => describeStorageUsedBytes(bytes, storageText, language)
  const { countFormat, dateFormat, listFormat } = useMemo(
    () => ({
      countFormat: new Intl.NumberFormat(language),
      dateFormat: new Intl.DateTimeFormat(language, { dateStyle: 'short', timeStyle: 'medium' }),
      listFormat: new Intl.ListFormat(language, { type: 'unit', style: 'short' }),
    }),
    [language],
  )
  const formatRoleNames = (names: string[] | null | undefined) =>
    formatAdminUserRoles(
      names?.map((name) => canonicalRoleLabel(name, t)),
      listFormat,
    )
  const [adminSessionsRevision, setAdminSessionsRevision] = useState(0)
  const [lookingUp, setLookingUp] = useState(false)

  // The server contract is default-on: only an explicit canonical 'false'
  // disables AI. Keep the initial/rendered state consistent with enforcement.
  const [aiEnabled, setAiEnabled] = useState(true)
  const [aiRequestLimit, setAiRequestLimit] = useState('')
  const [aiFiveHourTokenLimit, setAiFiveHourTokenLimit] = useState('')
  const [aiWeeklyTokenLimit, setAiWeeklyTokenLimit] = useState('')
  const [savedAiFiveHourTokenLimit, setSavedAiFiveHourTokenLimit] = useState('')
  const [savedAiWeeklyTokenLimit, setSavedAiWeeklyTokenLimit] = useState('')
  // Collaboration and live sync default to ENABLED; they are gated off only when
  // the per-user setting is explicitly 'false'.
  const [collaborationEnabled, setCollaborationEnabled] = useState(true)
  const [liveSyncEnabled, setLiveSyncEnabled] = useState(true)
  // Server OCR is OFF by default (opt-in E2E downgrade); only 'true' enables it.
  const [ocrServerAllowed, setOcrServerAllowed] = useState(false)
  // Workflows are OFF by default; only 'true' enables them for the user.
  const [workflowsEnabled, setWorkflowsEnabled] = useState(false)
  // Nextcloud backups are OFF by default; only 'true' enables them. The cadence and
  // app-password-configured status are read-only context for the admin.
  const [nextcloudBackupAllowed, setNextcloudBackupAllowed] = useState(false)
  const [nextcloudBackupFrequency, setNextcloudBackupFrequency] = useState<string | null>(null)
  const [nextcloudAppPasswordConfigured, setNextcloudAppPasswordConfigured] = useState(false)
  // Per-user SERVER storage limit (bytes; -1 = unlimited). Read from and written
  // to the user's subscription settings via the admin feature-flags endpoints.
  // Held as a READING, not a nullable figure, so "not read yet", "the read
  // failed", "this server cannot report it" and "the server reported nothing for
  // this user" stay four different facts rather than collapsing into one value
  // that then printed as a measurement.
  const [storageReading, setStorageReading] = useState<AdminStorageReading>({ state: 'not-attempted' })
  const storageEvidence = describeStorageEvidence(storageReading, storageText)
  /**
   * The SELECTED user's stored NOTE bytes — the other half of their space, and the
   * half no endpoint published for anybody but the caller until the syncing server
   * grew an admin-authorised read.
   *
   * Read separately from the page's batch because the selected user need not be on
   * the current page at all: the email lookup above can open an account from any
   * page, and a figure borrowed from a page that does not contain them would be
   * either absent or, worse, somebody else's.
   */
  const [storageLimitValue, setStorageLimitValue] = useState('')
  const [storageLimitUnit, setStorageLimitUnit] = useState<'MB' | 'GB' | 'unlimited'>('unlimited')
  const [savingStorageLimit, setSavingStorageLimit] = useState(false)
  const [flagsLoading, setFlagsLoading] = useState(false)
  const flagsLoadGeneration = useRef(0)
  const [savingAiEnabled, setSavingAiEnabled] = useState(false)
  const aiSaveInFlight = useRef(false)
  const [savingLimit, setSavingLimit] = useState(false)
  const [savingTokenLimit, setSavingTokenLimit] = useState<'five-hour' | 'weekly' | null>(null)
  const [userUsage, setUserUsage] = useState<AdminUserUsageResponse | null>(null)
  const [usageLoading, setUsageLoading] = useState(false)
  const [usageError, setUsageError] = useState<
    'adminUserUsageUnavailableHere' | 'adminUserUsageInvalidResponse' | 'adminUserUsageLoadFailed' | null
  >(null)

  const [banned, setBanned] = useState(false)
  const [banningInProgress, setBanningInProgress] = useState(false)
  // Richer ban form: reason, kind (permanent | temporary | shadow) and, for a
  // temporary ban, an expiry. `currentBan` reflects the persisted ban so the
  // detail view can show the active reason/type/expiry.
  const [banReasonInput, setBanReasonInput] = useState('')
  const [banTypeInput, setBanTypeInput] = useState<'permanent' | 'temporary' | 'shadow'>('permanent')
  const [banUntilInput, setBanUntilInput] = useState('')
  const [currentBan, setCurrentBan] = useState<{
    banType: string | null
    banReason: string | null
    bannedUntil: string | null
  } | null>(null)

  // Reversible administrative SUSPENSION (a neutral hold, distinct from ban).
  const [suspended, setSuspended] = useState(false)
  const [suspendingInProgress, setSuspendingInProgress] = useState(false)
  const [suspendReasonInput, setSuspendReasonInput] = useState('')
  const [currentSuspension, setCurrentSuspension] = useState<{
    suspendedAt: string | null
    suspendedReason: string | null
  } | null>(null)

  // Type-the-email hard-delete confirmation.
  const [deleteEmailInput, setDeleteEmailInput] = useState('')
  const [deletingInProgress, setDeletingInProgress] = useState(false)

  // Effective roles/permissions readout + the direct admin-role toggle.
  const [permissions, setPermissions] = useState<EffectivePermissions | null>(null)
  const [permissionsVisible, setPermissionsVisible] = useState(false)
  const [adminRoleInProgress, setAdminRoleInProgress] = useState(false)
  // Panel equivalents of the srn-admin CLI's reset-mfa / fix-quota commands.
  const [fixingQuota, setFixingQuota] = useState(false)
  // What the pane has read since it last asked for a recount for this user;
  // null until it asks. See ADMIN_QUOTA_RECOUNT_REREAD_DELAYS_MS.
  const [quotaRecount, setQuotaRecount] = useState<AdminQuotaRecountStatus | null>(null)

  // Resolves to the storage figures it put on the panel (`null` when the server
  // cannot report them), or to `undefined` when it put none there: the read
  // failed, or a newer load had taken the panel over before this one answered.
  const loadFlags = useCallback(
    async (userUuid: string): Promise<AdminUserStorageUsage | null | undefined> => {
      const generation = ++flagsLoadGeneration.current
      setFlagsLoading(true)
      setStorageReading({ state: 'loading' })
      try {
        const response = await application.legacyApi.adminGetUserFeatureFlags(userUuid)
        if (generation !== flagsLoadGeneration.current) {
          return undefined
        }
        if (isErrorResponse(response)) {
          addLocalizedToast({ type: ToastType.Error }, () => ({
            message: applicationI18n.t('settings:adminUserFeatureLoadError'),
          }))
          // A refused or failed response leaves the storage figures UNKNOWN. It
          // must not leave the previous reading (or a previous user's figures)
          // standing as though they described this user. The status, not the
          // server's message, is reported: this pane never echoes server text
          // that could carry an identifier.
          const status = (response as { status?: number }).status
          setStorageReading({
            state: 'failed',
            message: typeof status === 'number' ? `HTTP ${status}` : null,
          })
          return undefined
        }
        const data = (response as { data?: AdminUserFeatureFlagsResponse }).data
        const flags = data?.flags ?? {}
        setAiEnabled(flags[AI_ENABLED] !== 'false')
        setAiRequestLimit(flags[AI_REQUEST_LIMIT] ?? '')
        const fiveHourTokenLimit = flags[AI_FIVE_HOUR_TOKEN_LIMIT] ?? ''
        const weeklyTokenLimit = flags[AI_WEEKLY_TOKEN_LIMIT] ?? ''
        setAiFiveHourTokenLimit(fiveHourTokenLimit)
        setAiWeeklyTokenLimit(weeklyTokenLimit)
        setSavedAiFiveHourTokenLimit(fiveHourTokenLimit)
        setSavedAiWeeklyTokenLimit(weeklyTokenLimit)
        setCollaborationEnabled(flags[COLLABORATION_ENABLED] !== 'false')
        setLiveSyncEnabled(flags[LIVE_SYNC_ENABLED] !== 'false')
        setOcrServerAllowed(flags[OCR_SERVER_ALLOWED] === 'true')
        setWorkflowsEnabled(flags[WORKFLOWS_ENABLED] === 'true')
        setNextcloudBackupAllowed(flags[NEXTCLOUD_BACKUP_ALLOWED] === 'true')
        setNextcloudBackupFrequency(flags[NEXTCLOUD_BACKUP_FREQUENCY] ?? null)
        setNextcloudAppPasswordConfigured(Boolean(data?.nextcloudAppPasswordConfigured))

        // A successful response that carries no `storage` object at all is a
        // server that cannot report per-user storage, NOT a user with none.
        const storage = data?.storage ?? null
        setStorageReading(storage === null ? { state: 'unsupported' } : { state: 'reported', storage })
        // Seed the editor with the user's current limit so "Save" without edits
        // is a no-op. -1 seeds Unlimited; an ABSENT limit seeds nothing, because
        // seeding Unlimited would turn one unedited Save into a grant the admin
        // never chose. The editor stays disabled until a limit has been read.
        const currentLimit = storage?.uploadBytesLimit ?? null
        if (currentLimit === null || currentLimit === -1) {
          setStorageLimitUnit('unlimited')
          setStorageLimitValue('')
        } else if (currentLimit >= BYTES_IN_ONE_GIGABYTE) {
          setStorageLimitUnit('GB')
          setStorageLimitValue(formatLimitAmount(currentLimit / BYTES_IN_ONE_GIGABYTE))
        } else {
          setStorageLimitUnit('MB')
          setStorageLimitValue(formatLimitAmount(currentLimit / BYTES_IN_ONE_MEGABYTE))
        }
        return storage
      } catch (error) {
        if (generation === flagsLoadGeneration.current) {
          console.error(error)
          setStorageReading({ state: 'failed', message: null })
        }
        return undefined
      } finally {
        if (generation === flagsLoadGeneration.current) {
          setFlagsLoading(false)
        }
      }
    },
    [application],
  )

  const loadUserUsage = useCallback(
    async (userUuid: string) => {
      setUsageLoading(true)
      setUsageError(null)
      try {
        const response = await application.legacyApi.adminGetUserUsage(userUuid)
        if (isErrorResponse(response)) {
          noteIfForbidden(response)
          setUserUsage(null)
          setUsageError('adminUserUsageUnavailableHere')
          return
        }
        const data = (response as { data?: AdminUserUsageResponse }).data
        if (!data || data.userUuid !== userUuid) {
          setUserUsage(null)
          setUsageError('adminUserUsageInvalidResponse')
          return
        }
        setUserUsage(data)
      } catch (error) {
        console.error(error)
        setUserUsage(null)
        setUsageError('adminUserUsageLoadFailed')
      } finally {
        setUsageLoading(false)
      }
    },
    [application, noteIfForbidden],
  )

  /**
   * The selected account's stored NOTE bytes, read on its own.
   *
   * One account in the body rather than a page: the same endpoint, the same
   * subject-matching, and the figure cannot be borrowed from the list's batch
   * because the email lookup can open an account that is not on the current page.
   */
  const loadBanStatus = useCallback(
    async (lookupEmail: string) => {
      try {
        const response = await application.legacyApi.adminGetUserBanStatus(lookupEmail)
        if (isErrorResponse(response)) {
          return
        }
        const data = (
          response as {
            data?: { banned?: boolean; banType?: string | null; banReason?: string | null; bannedUntil?: string | null }
          }
        ).data
        const isBanned = Boolean(data?.banned)
        setBanned(isBanned)
        if (isBanned) {
          const type = (data?.banType as 'permanent' | 'temporary' | 'shadow' | null) ?? 'permanent'
          setCurrentBan({
            banType: type,
            banReason: data?.banReason ?? null,
            bannedUntil: data?.bannedUntil ?? null,
          })
          setBanReasonInput(data?.banReason ?? '')
          setBanTypeInput(type ?? 'permanent')
        } else {
          setCurrentBan(null)
        }
      } catch (error) {
        console.error(error)
      }
    },
    [application],
  )

  const loadSuspensionStatus = useCallback(
    async (lookupEmail: string) => {
      try {
        const response = await application.legacyApi.adminGetUserSuspensionStatus(lookupEmail)
        if (isErrorResponse(response)) {
          return
        }
        const data = (
          response as {
            data?: { suspended?: boolean; suspendedAt?: string | null; suspendedReason?: string | null }
          }
        ).data
        const isSuspended = Boolean(data?.suspended)
        setSuspended(isSuspended)
        if (isSuspended) {
          setCurrentSuspension({
            suspendedAt: data?.suspendedAt ?? null,
            suspendedReason: data?.suspendedReason ?? null,
          })
          setSuspendReasonInput(data?.suspendedReason ?? '')
        } else {
          setCurrentSuspension(null)
        }
      } catch (error) {
        console.error(error)
      }
    },
    [application],
  )

  const loadPermissions = useCallback(
    async (userUuid: string) => {
      try {
        const response = await application.legacyApi.adminGetUserEffectivePermissions(userUuid)
        if (isErrorResponse(response)) {
          setPermissions(null)
          return
        }
        const data = (response as { data?: EffectivePermissions }).data
        setPermissions(
          data
            ? {
                directRoleNames: data.directRoleNames ?? [],
                groupRoleNames: data.groupRoleNames ?? [],
                effectiveRoleNames: data.effectiveRoleNames ?? [],
                effectivePermissionNames: data.effectivePermissionNames ?? [],
              }
            : null,
        )
      } catch (error) {
        console.error(error)
        setPermissions(null)
      }
    },
    [application],
  )

  // Load (or reload) the looked-up user's flags, ban status and effective
  // roles/permissions whenever the user changes — including on remount, so
  // switching back to this tab restores fresh data for the user that stayed in
  // the shell.
  useEffect(() => {
    if (!user) {
      flagsLoadGeneration.current += 1
      return
    }
    // Never render or save a previous user's quota while this user's flags are
    // still loading (or if that load fails). The generation guard in loadFlags
    // also prevents an older lookup response from winning a rapid user switch.
    setAiFiveHourTokenLimit('')
    setAiWeeklyTokenLimit('')
    setSavedAiFiveHourTokenLimit('')
    setSavedAiWeeklyTokenLimit('')
    setBanned(false)
    setCurrentBan(null)
    setBanReasonInput('')
    setBanTypeInput('permanent')
    setBanUntilInput('')
    setSuspended(false)
    setCurrentSuspension(null)
    setSuspendReasonInput('')
    setDeleteEmailInput('')
    setPermissions(null)
    setPermissionsVisible(false)
    setUserUsage(null)
    setUsageError(null)
    // The comment above promised this for the quota and did not deliver it: the
    // storage reading and its editor survived a user switch, so the PREVIOUS
    // user's figures stayed on screen attributed to the new one whenever the new
    // read was slow or failed.
    setStorageReading({ state: 'not-attempted' })
    setStorageLimitUnit('unlimited')
    setStorageLimitValue('')
    // What was read after a recount of the PREVIOUS user is not a fact about
    // this one, and selecting the same user again is how a late figure is
    // re-read, so the line it replaces goes too.
    setQuotaRecount(null)
    // Same rule as the file half above, and for the same reason: a note-bytes
    // figure read for the PREVIOUS user must not stay on screen attributed to
    // this one while the new read is in flight or after it fails.
    void Promise.all([
      loadFlags(user.uuid),
      loadUserUsage(user.uuid),
      loadBanStatus(user.email),
      loadSuspensionStatus(user.email),
      loadPermissions(user.uuid),
    ])
  }, [user, loadFlags, loadUserUsage, loadBanStatus, loadSuspensionStatus, loadPermissions])

  const lookupUser = useCallback(async () => {
    if (lookingUp || !email.trim()) {
      return
    }
    setLookingUp(true)
    setUser(undefined)
    setBanned(false)
    try {
      const response = await application.legacyApi.adminLookupUser(email.trim())
      if (isErrorResponse(response)) {
        noteIfForbidden(response)
        addLocalizedToast({ type: ToastType.Error }, () => ({
          message: notificationText('settings:adminUserLookupMissing'),
        }))
        return
      }
      const data = (response as { data?: { uuid?: string } }).data
      if (!data?.uuid) {
        addLocalizedToast({ type: ToastType.Error }, () => ({
          message: notificationText('settings:adminUserLookupMissing'),
        }))
        return
      }
      // Setting the user triggers the effect above, which loads flags + ban status.
      setUser({ uuid: data.uuid, email: email.trim() })
    } catch (error) {
      console.error(error)
      addLocalizedToast({ type: ToastType.Error }, () => ({
        message: notificationText('settings:adminUserLookupFailed'),
      }))
    } finally {
      setLookingUp(false)
    }
  }, [application, email, lookingUp, setUser, noteIfForbidden])

  // -------------------------------------------------------------------------
  // Paginated users list (most-recent-first) + filters. Sits above the email
  // lookup; selecting a row reuses the exact same manage flow (setUser).
  // -------------------------------------------------------------------------
  const [rows, setRows] = useState<AdminUserRow[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(0)
  const [pageSize, setPageSize] = useState(ADMIN_USERS_DEFAULT_PAGE_SIZE)
  const [listLoading, setListLoading] = useState(false)
  const [listError, setListError] = useState<'adminUserDirectoryUnavailable' | 'adminUserDirectoryFailed' | null>(null)
  const [filters, setFilters] = useState<AdminUsersFilterState>(emptyAdminUsersFilterState())
  // Raw email box value, debounced into `filters.email`.
  const [emailSearchInput, setEmailSearchInput] = useState('')
  const [availableRoles, setAvailableRoles] = useState<string[]>([])

  /**
   * The stored NOTE bytes of the accounts on the current page, read in ONE request
   * after the page itself arrives.
   *
   * *** ONE REQUEST PER PAGE, NEVER ONE PER ROW. *** A page can hold 1500 accounts
   * and the figure comes from a different service; a read per row would be an N+1
   * across a service boundary, which is why the endpoint takes the whole page in
   * its body.
   */
  // -------------------------------------------------------------------------
  // Bulk selection + actions over the CURRENT page. The selected set holds
  // uuids from the currently loaded page only; it is cleared on every list
  // reload (page/filter/page-size change, manual Refresh and the post-action
  // refresh), so what is checked is exactly what a bulk action targets.
  // -------------------------------------------------------------------------
  const [selectedUuids, setSelectedUuids] = useState<Set<string>>(() => new Set())
  const [bulkInProgress, setBulkInProgress] = useState(false)
  const [bulkProgress, setBulkProgress] = useState<{ completed: number; total: number } | null>(null)
  const [bulkFailures, setBulkFailures] = useState<BulkItemResult[] | null>(null)
  const [bulkFlagName, setBulkFlagName] = useState<string>(BULK_FLAG_OPTIONS[0].value)
  const [bulkFlagValue, setBulkFlagValue] = useState<'true' | 'false'>('true')

  const loadUsers = useCallback(async () => {
    setListLoading(true)
    setListError(null)
    // Selection belongs to the page being replaced — drop it on every reload.
    setSelectedUuids(new Set())
    try {
      const params = buildAdminListUsersParams(filters, page, pageSize)
      const response = await application.legacyApi.adminListUsers(params)
      if (isErrorResponse(response)) {
        noteIfForbidden(response)
        setListError('adminUserDirectoryUnavailable')
        setRows([])
        setTotal(0)
        return
      }
      const data = (response as { data?: { users?: AdminUserRow[]; total?: number } }).data
      const users = data?.users ?? []
      setRows(users)
      setTotal(data?.total ?? 0)
    } catch (error) {
      console.error(error)
      setListError('adminUserDirectoryFailed')
      setRows([])
      setTotal(0)
    } finally {
      setListLoading(false)
    }
  }, [application, noteIfForbidden, filters, page, pageSize])

  useEffect(() => {
    void loadUsers()
  }, [loadUsers])

  // Debounce the email search box into the filter (and reset to the first page).
  useEffect(() => {
    const handle = window.setTimeout(() => {
      setFilters((prev) => {
        if (prev.email === emailSearchInput) {
          return prev
        }
        setPage(0)
        return { ...prev, email: emailSearchInput }
      })
    }, 400)
    return () => window.clearTimeout(handle)
  }, [emailSearchInput])

  // Populate the role filter dropdown (best-effort; absent on older servers).
  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const response = await application.legacyApi.adminGetAvailableRoles()
        if (cancelled || isErrorResponse(response)) {
          return
        }
        const data = (response as { data?: { roleNames?: string[] } }).data
        setAvailableRoles(data?.roleNames ?? [])
      } catch (error) {
        console.error(error)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [application])

  // Non-email filter setters reset to the first page so results stay coherent.
  const setFilterField = useCallback(
    <K extends keyof AdminUsersFilterState>(key: K, value: AdminUsersFilterState[K]) => {
      setFilters((prev) => ({ ...prev, [key]: value }))
      setPage(0)
    },
    [],
  )

  // One-click reset of every list filter (the debounced search box included).
  // Clearing the box while filters.email is already '' leaves the debounce
  // effect a no-op, so this causes exactly one reload.
  const clearFilters = useCallback(() => {
    setEmailSearchInput('')
    setFilters(emptyAdminUsersFilterState())
    setPage(0)
  }, [])

  const activeFilterChips = describeAdminUsersActiveFilters(filters, t, i18n.resolvedLanguage)
  const filtersActive = !adminUsersFiltersAreEmpty(filters)

  const selectRow = useCallback(
    (row: AdminUserRow) => {
      // Reuse the existing lookup->manage flow: setting the user (and email)
      // triggers the effect that loads flags, ban status and permissions.
      setEmail(row.email)
      setUser({ uuid: row.uuid, email: row.email })
    },
    [setEmail, setUser],
  )

  // Keep the paginated table row in sync after a SINGLE-user mutation without a
  // full reload (which would clear the selection and flash a spinner). Patches
  // only the row for `uuid` if it is currently on the page; a no-op otherwise.
  const patchUserRow = useCallback((uuid: string, patch: Partial<AdminUserRow>) => {
    setRows((current) => current.map((row) => (row.uuid === uuid ? { ...row, ...patch } : row)))
  }, [])

  const pageCount = Math.max(1, Math.ceil(total / pageSize))
  const firstShown = total === 0 ? 0 : page * pageSize + 1
  const lastShown = page * pageSize + rows.length

  /**
   * The selected account's two halves as one figure.
   *
   * The file half is taken from `storageReading` only when it actually REPORTED;
   * every other state of that reading means the figure was not read, which is a
   * different silence from "the server holds none" and is passed through as such
   * so the sentence beside the total names the right one.
   */

  // ---- Bulk selection derived state -------------------------------------
  const pageUuids = rows.map((row) => row.uuid)
  const selectedOnPage = selectedUuidsOnPage(selectedUuids, pageUuids)
  const selectionCount = selectedOnPage.length
  const headerSelectionState = pageSelectionState(selectedUuids, pageUuids)

  const toggleRowSelected = useCallback((uuid: string) => {
    setSelectedUuids((prev) => toggleSelected(prev, uuid))
  }, [])

  const toggleSelectAllOnPage = useCallback(() => {
    setSelectedUuids((prev) => setPageSelection(prev, pageUuids, pageSelectionState(prev, pageUuids) !== 'all'))
  }, [pageUuids])

  const clearSelection = useCallback(() => {
    setSelectedUuids(new Set())
    setBulkFailures(null)
  }, [])

  const emailForUuid = useCallback((uuid: string) => rows.find((row) => row.uuid === uuid)?.email ?? uuid, [rows])

  // Shared executor: run a per-user worker over the targets with bounded
  // concurrency + live progress, collect partial failures, summarise, then
  // refresh the list. A single failing user never aborts the batch.
  const executeBulk = useCallback(
    async (targets: string[], actionKey: string, worker: (uuid: string) => Promise<void>, flagKey?: string) => {
      if (targets.length === 0) {
        return
      }
      setBulkFailures(null)
      setBulkInProgress(true)
      setBulkProgress({ completed: 0, total: targets.length })
      try {
        const summary = await runBulkWithConcurrency(targets, (uuid) => uuid, worker, {
          concurrency: BULK_CONCURRENCY,
          onProgress: (completed, total) => setBulkProgress({ completed, total }),
        })
        const hasFailures = summary.failed.length > 0
        addLocalizedToast({ type: hasFailures ? ToastType.Error : ToastType.Success }, () => {
          const action = flagKey
            ? `${notificationText(actionKey)} · ${notificationText(flagKey)}`
            : notificationText(actionKey)
          return { message: summarizeBulkOutcome(notificationText, action, summary).message }
        })
        setBulkFailures(hasFailures ? summary.failed : null)
        // Refresh so ban/role/flag changes are reflected; this also clears the
        // selection (loadUsers drops it), matching the documented behaviour.
        await loadUsers()
      } catch (error) {
        console.error(error)
        addLocalizedToast({ type: ToastType.Error }, () => ({
          message: notificationText('settings:adminUserBulkFailed'),
        }))
      } finally {
        setBulkInProgress(false)
        setBulkProgress(null)
      }
    },
    [loadUsers],
  )

  const throwIfError = (response: HttpResponse): void => {
    if (isErrorResponse(response)) {
      throw new Error(response.data?.error?.message ?? '')
    }
  }

  const bulkSetBan = useCallback(
    async (nextBanned: boolean) => {
      const targets = selectedUuidsOnPage(
        selectedUuids,
        rows.map((row) => row.uuid),
      )
      if (targets.length === 0) {
        return
      }
      const actionKey = nextBanned ? 'adminUserBulkBan' : 'adminUserBulkUnban'
      const action = () => notificationText(actionKey)
      const confirmed = await confirmDialog({
        title: action,
        text: () =>
          notificationText(nextBanned ? 'adminUserBulkBanConfirm' : 'adminUserBulkUnbanConfirm', {
            count: targets.length,
          }),
        confirmButtonText: action,
        cancelButtonText: () => applicationI18n.t('common:cancel'),
        confirmButtonStyle: nextBanned ? 'danger' : 'info',
      })
      if (!confirmed) {
        return
      }
      await executeBulk(targets, actionKey, async (uuid) => {
        throwIfError(await application.legacyApi.adminSetUserBanStatus(uuid, nextBanned))
      })
    },
    [application, rows, selectedUuids, executeBulk],
  )

  const bulkSetAdminRole = useCallback(
    async (granting: boolean) => {
      let targets = selectedUuidsOnPage(
        selectedUuids,
        rows.map((row) => row.uuid),
      )
      if (targets.length === 0) {
        return
      }
      // Mirror the single self-revoke guard: never let the admin bulk-revoke
      // their OWN admin role (the server refuses it anyway).
      let excludedCurrentUser = false
      if (!granting) {
        const selfUuid = application.sessions.getUser()?.uuid
        const { targets: filtered, excludedSelf } = excludeSelfTarget(targets, selfUuid)
        targets = filtered
        excludedCurrentUser = excludedSelf
        if (targets.length === 0) {
          addLocalizedToast({ type: ToastType.Regular }, () => ({ message: notificationText('adminUserBulkSelfOnly') }))
          return
        }
      }
      const actionKey = granting ? 'adminUserBulkGrant' : 'adminUserBulkRevoke'
      const action = () => notificationText(actionKey)
      const confirmed = await confirmDialog({
        title: action,
        text: () => {
          const details = notificationText(granting ? 'adminUserBulkGrantConfirm' : 'adminUserBulkRevokeConfirm', {
            count: targets.length,
          })
          return excludedCurrentUser ? `${details} ${notificationText('adminUserBulkSelfExcluded')}` : details
        },
        confirmButtonText: action,
        cancelButtonText: () => applicationI18n.t('common:cancel'),
        confirmButtonStyle: 'danger',
      })
      if (!confirmed) {
        return
      }
      await executeBulk(targets, actionKey, async (uuid) => {
        throwIfError(await application.legacyApi.adminSetUserAdminRole(uuid, granting))
      })
    },
    [application, rows, selectedUuids, executeBulk],
  )

  const bulkSetFlag = useCallback(async () => {
    const targets = selectedUuidsOnPage(
      selectedUuids,
      rows.map((row) => row.uuid),
    )
    if (targets.length === 0) {
      return
    }
    const option = BULK_FLAG_OPTIONS.find((item) => item.value === bulkFlagName)
    const enable = bulkFlagValue === 'true'
    const actionKey = enable ? 'adminUserBulkEnableFlag' : 'adminUserBulkDisableFlag'
    const confirmed = await confirmDialog({
      title: () => notificationText('adminUserBulkApplyFlag'),
      text: () =>
        notificationText(enable ? 'adminUserBulkEnableConfirm' : 'adminUserBulkDisableConfirm', {
          flag: escapeHtmlString(option ? notificationText(option.label) : bulkFlagName),
          count: targets.length,
        }),
      confirmButtonText: () => notificationText(actionKey),
      cancelButtonText: () => applicationI18n.t('common:cancel'),
      confirmButtonStyle: 'info',
    })
    if (!confirmed) {
      return
    }
    await executeBulk(
      targets,
      actionKey,
      async (uuid) => {
        throwIfError(await application.legacyApi.adminSetUserFeatureFlag(uuid, bulkFlagName, bulkFlagValue))
      },
      option?.label,
    )
  }, [application, rows, selectedUuids, bulkFlagName, bulkFlagValue, executeBulk])

  const toggleAiEnabled = useCallback(
    async (nextValue: boolean) => {
      if (!user || aiSaveInFlight.current) {
        return
      }
      aiSaveInFlight.current = true
      const previous = aiEnabled
      setSavingAiEnabled(true)
      setAiEnabled(nextValue)
      try {
        const response = await application.legacyApi.adminSetUserFeatureFlag(
          user.uuid,
          AI_ENABLED,
          nextValue ? 'true' : 'false',
        )
        if (isErrorResponse(response)) {
          throw new Error('The server rejected the AI access update.')
        }

        // Do not treat a 2xx write as durable until the canonical admin read sees
        // the same effective value. This also exercises legacy-row migration.
        const readback = await application.legacyApi.adminGetUserFeatureFlags(user.uuid)
        if (isErrorResponse(readback)) {
          throw new Error('The saved AI access value could not be confirmed.')
        }
        const persistedFlags = (readback as { data?: { flags?: Record<string, string | null> } }).data?.flags ?? {}
        const persistedEnabled = persistedFlags[AI_ENABLED] !== 'false'
        setAiEnabled(persistedEnabled)
        if (persistedEnabled !== nextValue) {
          addLocalizedToast({ type: ToastType.Error }, () => ({
            message: notificationText('adminUserUsageAccessReverted'),
          }))
          return
        }
        addLocalizedToast({ type: ToastType.Success }, () => ({
          message: notificationText(nextValue ? 'adminUserUsageAccessOn' : 'adminUserUsageAccessOff'),
        }))
      } catch (error) {
        console.error(error)
        setAiEnabled(previous)
        addLocalizedToast({ type: ToastType.Error }, () => ({
          message: notificationText('adminUserUsageAccessFailed'),
        }))
      } finally {
        aiSaveInFlight.current = false
        setSavingAiEnabled(false)
      }
    },
    [application, user, aiEnabled],
  )

  const toggleUserFlag = useCallback(
    async (
      settingName: string,
      enabled: boolean,
      setLocal: (value: boolean) => void,
      previous: boolean,
      failureKey: string,
    ) => {
      if (!user) {
        return
      }
      setLocal(enabled)
      try {
        // Enabled is the default, so we only persist an explicit 'false' to gate
        // the feature off; turning it back on stores 'true'.
        const response = await application.legacyApi.adminSetUserFeatureFlag(
          user.uuid,
          settingName,
          enabled ? 'true' : 'false',
        )
        if (isErrorResponse(response)) {
          setLocal(previous)
          addLocalizedToast({ type: ToastType.Error }, () => ({ message: notificationText(failureKey) }))
        }
      } catch (error) {
        console.error(error)
        setLocal(previous)
        addLocalizedToast({ type: ToastType.Error }, () => ({ message: notificationText(failureKey) }))
      }
    },
    [application, user],
  )

  const saveRequestLimit = useCallback(async () => {
    if (!user) {
      return
    }
    const rawValue = aiRequestLimit.trim()
    if (rawValue !== '' && (!/^\d+$/.test(rawValue) || !Number.isSafeInteger(Number(rawValue)))) {
      addLocalizedToast({ type: ToastType.Error }, () => ({ message: notificationText('adminUserUsageDailyInvalid') }))
      return
    }
    setSavingLimit(true)
    try {
      const response = await application.legacyApi.adminSetUserFeatureFlag(
        user.uuid,
        AI_REQUEST_LIMIT,
        rawValue === '' || rawValue === '0' ? null : rawValue,
      )
      if (isErrorResponse(response)) {
        addLocalizedToast({ type: ToastType.Error }, () => ({ message: notificationText('adminUserUsageDailyError') }))
        return
      }
      addLocalizedToast({ type: ToastType.Success }, () => ({ message: notificationText('adminUserUsageDailySaved') }))
    } catch (error) {
      console.error(error)
      addLocalizedToast({ type: ToastType.Error }, () => ({ message: notificationText('adminUserUsageDailyError') }))
    } finally {
      setSavingLimit(false)
    }
  }, [application, user, aiRequestLimit])

  const saveTokenLimit = useCallback(
    async (
      settingName: typeof AI_FIVE_HOUR_TOKEN_LIMIT | typeof AI_WEEKLY_TOKEN_LIMIT,
      rawInput: string,
      window: 'five-hour' | 'weekly',
    ) => {
      if (!user) {
        return
      }
      const rawValue = rawInput.trim()
      if (rawValue !== '' && (!/^\d+$/.test(rawValue) || !Number.isSafeInteger(Number(rawValue)))) {
        addLocalizedToast({ type: ToastType.Error }, () => ({
          message: notificationText('adminUserUsageTokenLimitInvalid'),
        }))
        return
      }
      setSavingTokenLimit(window)
      try {
        const response = await application.legacyApi.adminSetUserFeatureFlag(
          user.uuid,
          settingName,
          rawValue === '' || rawValue === '0' ? null : rawValue,
        )
        if (isErrorResponse(response)) {
          addLocalizedToast({ type: ToastType.Error }, () => ({
            message: notificationText('adminUserUsageTokenLimitError'),
          }))
          return
        }
        const savedValue = rawValue === '' || rawValue === '0' ? '' : rawValue
        if (window === 'five-hour') {
          setSavedAiFiveHourTokenLimit(savedValue)
        } else {
          setSavedAiWeeklyTokenLimit(savedValue)
        }
        addLocalizedToast({ type: ToastType.Success }, () => ({
          message: notificationText('adminUserUsageTokenLimitSaved'),
        }))
      } catch (error) {
        console.error(error)
        addLocalizedToast({ type: ToastType.Error }, () => ({
          message: notificationText('adminUserUsageTokenLimitError'),
        }))
      } finally {
        setSavingTokenLimit(null)
      }
    },
    [application, user],
  )

  const saveStorageLimit = useCallback(async () => {
    if (!user) {
      return
    }
    // Never write a limit derived from an editor that was never seeded with the
    // user's actual one: an unread limit seeds 'unlimited', so an unedited Save
    // against a failed read would silently grant unlimited storage.
    if (!storageWasRead(storageReading)) {
      addLocalizedToast({ type: ToastType.Error }, () => ({ message: notificationText('adminUserFeatureSaveUnread') }))
      return
    }

    let bytesValue: string
    if (storageLimitUnit === 'unlimited') {
      // -1 is the server/files-service sentinel for unlimited storage.
      bytesValue = '-1'
    } else {
      const amount = Number(storageLimitValue)
      if (!Number.isFinite(amount) || amount <= 0) {
        addLocalizedToast({ type: ToastType.Error }, () => ({
          message: notificationText('adminUserFeatureSaveInvalid'),
        }))
        return
      }
      bytesValue = String(
        Math.round(amount * (storageLimitUnit === 'GB' ? BYTES_IN_ONE_GIGABYTE : BYTES_IN_ONE_MEGABYTE)),
      )
    }

    setSavingStorageLimit(true)
    try {
      const response = await application.legacyApi.adminSetUserFeatureFlag(
        user.uuid,
        FILE_UPLOAD_BYTES_LIMIT,
        bytesValue,
      )
      if (isErrorResponse(response)) {
        addLocalizedToast({ type: ToastType.Error }, () => ({
          message: notificationText('adminUserFeatureSaveFailed'),
        }))
        return
      }
      addLocalizedToast({ type: ToastType.Success }, () => ({
        message: notificationText('adminUserFeatureSaveSuccess'),
      }))
      // Re-read so the display reflects the canonical stored value.
      await loadFlags(user.uuid)
    } catch (error) {
      console.error(error)
      addLocalizedToast({ type: ToastType.Error }, () => ({ message: notificationText('adminUserFeatureSaveFailed') }))
    } finally {
      setSavingStorageLimit(false)
    }
  }, [application, user, storageLimitUnit, storageLimitValue, storageReading, loadFlags])

  const applyBan = useCallback(async () => {
    if (!user) {
      return
    }

    // A temporary ban needs a valid future expiry.
    let bannedUntilIso: string | undefined = undefined
    if (banTypeInput === 'temporary') {
      if (!banUntilInput) {
        addLocalizedToast({ type: ToastType.Error }, () => ({
          message: notificationText('adminUserRestrictionExpiryRequired'),
        }))
        return
      }
      const until = new Date(banUntilInput)
      if (Number.isNaN(until.getTime()) || until.getTime() <= Date.now()) {
        addLocalizedToast({ type: ToastType.Error }, () => ({
          message: notificationText('adminUserRestrictionExpiryInvalid'),
        }))
        return
      }
      bannedUntilIso = until.toISOString()
    }

    const confirmed = await confirmDialog({
      title: () => notificationText('adminUserRestrictionBanAction'),
      text: () => {
        const email = escapeHtmlString(user.email)
        if (bannedUntilIso) {
          return notificationText('adminUserRestrictionBanTemporaryConfirm', {
            email,
            date: new Date(bannedUntilIso).toLocaleString(applicationI18n.resolvedLanguage ?? applicationI18n.language),
          })
        }
        return notificationText(
          banTypeInput === 'shadow'
            ? 'adminUserRestrictionBanShadowConfirm'
            : 'adminUserRestrictionBanPermanentConfirm',
          { email },
        )
      },
      confirmButtonText: () => notificationText('adminUserRestrictionBanAction'),
      confirmButtonStyle: 'danger',
    })
    if (!confirmed) {
      return
    }

    setBanningInProgress(true)
    try {
      const response = await application.legacyApi.adminSetUserBanStatus(
        user.uuid,
        true,
        banReasonInput.trim() === '' ? null : banReasonInput.trim(),
        { banType: banTypeInput, bannedUntil: bannedUntilIso },
      )
      if (isErrorResponse(response)) {
        addLocalizedToast({ type: ToastType.Error }, () => ({
          message: notificationText(
            adminUserActionFailureKey(response.data?.error?.message) ?? 'adminUserRestrictionBanError',
          ),
        }))
        return
      }
      addLocalizedToast({ type: ToastType.Success }, () => ({
        message: notificationText('adminUserRestrictionBanSuccess'),
      }))
      setBanned(true)
      setCurrentBan({
        banType: banTypeInput,
        banReason: banReasonInput.trim() === '' ? null : banReasonInput.trim(),
        bannedUntil: bannedUntilIso ?? null,
      })
      // Keep the table's Banned column in sync with the detail editor.
      patchUserRow(user.uuid, { banned: true, banType: banTypeInput })
    } catch (error) {
      console.error(error)
      addLocalizedToast({ type: ToastType.Error }, () => ({
        message: notificationText('adminUserRestrictionBanError'),
      }))
    } finally {
      setBanningInProgress(false)
    }
  }, [application, user, banTypeInput, banUntilInput, banReasonInput, patchUserRow])

  const liftBan = useCallback(async () => {
    if (!user) {
      return
    }
    const confirmed = await confirmDialog({
      title: () => notificationText('adminUserRestrictionUnban'),
      text: () => notificationText('adminUserRestrictionUnbanConfirm', { email: escapeHtmlString(user.email) }),
      confirmButtonText: () => notificationText('adminUserRestrictionUnban'),
      confirmButtonStyle: 'info',
    })
    if (!confirmed) {
      return
    }

    setBanningInProgress(true)
    try {
      const response = await application.legacyApi.adminSetUserBanStatus(user.uuid, false)
      if (isErrorResponse(response)) {
        addLocalizedToast({ type: ToastType.Error }, () => ({
          message: notificationText('adminUserRestrictionBanError'),
        }))
        return
      }
      addLocalizedToast({ type: ToastType.Success }, () => ({
        message: notificationText('adminUserRestrictionUnbanSuccess'),
      }))
      setBanned(false)
      setCurrentBan(null)
      setBanReasonInput('')
      setBanTypeInput('permanent')
      setBanUntilInput('')
      patchUserRow(user.uuid, { banned: false, banType: null })
    } catch (error) {
      console.error(error)
      addLocalizedToast({ type: ToastType.Error }, () => ({
        message: notificationText('adminUserRestrictionBanError'),
      }))
    } finally {
      setBanningInProgress(false)
    }
  }, [application, user, patchUserRow])

  // Self-guard: the admin's own account must not be offered Suspend or Delete in
  // the UI (the server refuses both anyway). Compared by uuid against the current
  // session user.
  const isSelf = user != null && user.uuid === application.sessions.getUser()?.uuid

  const applySuspension = useCallback(async () => {
    if (!user) {
      return
    }
    const confirmed = await confirmDialog({
      title: () => notificationText('adminUserRestrictionSuspend'),
      text: () => notificationText('adminUserRestrictionSuspendConfirm', { email: escapeHtmlString(user.email) }),
      confirmButtonText: () => notificationText('adminUserRestrictionSuspend'),
      confirmButtonStyle: 'danger',
    })
    if (!confirmed) {
      return
    }

    setSuspendingInProgress(true)
    try {
      const response = await application.legacyApi.adminSetUserSuspension(
        user.uuid,
        true,
        suspendReasonInput.trim() === '' ? null : suspendReasonInput.trim(),
      )
      if (isErrorResponse(response)) {
        addLocalizedToast({ type: ToastType.Error }, () => ({
          message: notificationText(
            adminUserActionFailureKey(response.data?.error?.message) ?? 'adminUserRestrictionSuspendError',
          ),
        }))
        return
      }
      addLocalizedToast({ type: ToastType.Success }, () => ({
        message: notificationText('adminUserRestrictionSuspendSuccess'),
      }))
      setSuspended(true)
      setCurrentSuspension({
        suspendedAt: new Date().toISOString(),
        suspendedReason: suspendReasonInput.trim() === '' ? null : suspendReasonInput.trim(),
      })
      patchUserRow(user.uuid, { suspended: true })
    } catch (error) {
      console.error(error)
      addLocalizedToast({ type: ToastType.Error }, () => ({
        message: notificationText('adminUserRestrictionSuspendError'),
      }))
    } finally {
      setSuspendingInProgress(false)
    }
  }, [application, user, suspendReasonInput, patchUserRow])

  const liftSuspension = useCallback(async () => {
    if (!user) {
      return
    }
    const confirmed = await confirmDialog({
      title: () => notificationText('adminUserRestrictionUnsuspend'),
      text: () => notificationText('adminUserRestrictionUnsuspendConfirm', { email: escapeHtmlString(user.email) }),
      confirmButtonText: () => notificationText('adminUserRestrictionUnsuspend'),
      confirmButtonStyle: 'info',
    })
    if (!confirmed) {
      return
    }

    setSuspendingInProgress(true)
    try {
      const response = await application.legacyApi.adminSetUserSuspension(user.uuid, false)
      if (isErrorResponse(response)) {
        addLocalizedToast({ type: ToastType.Error }, () => ({
          message: notificationText(
            adminUserActionFailureKey(response.data?.error?.message) ?? 'adminUserRestrictionUnsuspendError',
          ),
        }))
        return
      }
      addLocalizedToast({ type: ToastType.Success }, () => ({
        message: notificationText('adminUserRestrictionUnsuspendSuccess'),
      }))
      setSuspended(false)
      setCurrentSuspension(null)
      setSuspendReasonInput('')
      patchUserRow(user.uuid, { suspended: false })
    } catch (error) {
      console.error(error)
      addLocalizedToast({ type: ToastType.Error }, () => ({
        message: notificationText('adminUserRestrictionUnsuspendError'),
      }))
    } finally {
      setSuspendingInProgress(false)
    }
  }, [application, user, patchUserRow])

  // Enabled only once the admin has typed the target's exact email — the same
  // value the server re-checks (case-insensitive) as a belt-and-suspenders guard.
  const deleteConfirmed = user != null && deleteEmailInput.trim().toLowerCase() === user.email.trim().toLowerCase()

  const deleteUser = useCallback(async () => {
    if (!user || !deleteConfirmed) {
      return
    }
    const confirmed = await confirmDialog({
      title: () => notificationText('adminUserAccessDelete'),
      text: () => notificationText('adminUserAccessDeleteConfirm', { email: escapeHtmlString(user.email) }),
      confirmButtonText: () => notificationText('adminUserAccessDelete'),
      confirmButtonStyle: 'danger',
    })
    if (!confirmed) {
      return
    }

    setDeletingInProgress(true)
    try {
      const response = await application.legacyApi.adminDeleteUser(user.uuid, deleteEmailInput.trim())
      if (isErrorResponse(response)) {
        addLocalizedToast({ type: ToastType.Error }, () => ({
          message: notificationText(
            adminUserActionFailureKey(response.data?.error?.message) ?? 'adminUserAccessDeleteError',
          ),
        }))
        return
      }
      addLocalizedToast({ type: ToastType.Success }, () => ({
        message: notificationText('adminUserAccessDeleteSuccess'),
      }))
      // Drop the deleted account from the table and clear the manage panel.
      const deletedUuid = user.uuid
      setRows((current) => current.filter((row) => row.uuid !== deletedUuid))
      setDeleteEmailInput('')
      setUser(undefined)
    } catch (error) {
      console.error(error)
      addLocalizedToast({ type: ToastType.Error }, () => ({ message: notificationText('adminUserAccessDeleteError') }))
    } finally {
      setDeletingInProgress(false)
    }
  }, [application, user, deleteConfirmed, deleteEmailInput, setUser])

  const userIsAdmin = permissions?.directRoleNames.includes(ADMIN_USER) ?? false

  const toggleAdminRole = useCallback(async () => {
    if (!user || !permissions) {
      return
    }
    const granting = !userIsAdmin
    const action = () => notificationText(granting ? 'adminUserBulkGrant' : 'adminUserBulkRevoke')

    const confirmed = await confirmDialog({
      title: action,
      text: () =>
        notificationText(granting ? 'adminUserAccessGrantConfirm' : 'adminUserAccessRevokeConfirm', {
          email: escapeHtmlString(user.email),
        }),
      confirmButtonText: action,
      confirmButtonStyle: 'danger',
    })
    if (!confirmed) {
      return
    }

    setAdminRoleInProgress(true)
    try {
      const response = await application.legacyApi.adminSetUserAdminRole(user.uuid, granting)
      if (isErrorResponse(response)) {
        addLocalizedToast({ type: ToastType.Error }, () => ({
          message: notificationText(
            adminUserActionFailureKey(response.data?.error?.message) ?? 'adminUserAccessRoleError',
          ),
        }))
        return
      }
      addLocalizedToast({ type: ToastType.Success }, () => ({
        message: notificationText(granting ? 'adminUserAccessGrantSuccess' : 'adminUserAccessRevokeSuccess'),
      }))
      // Keep the table's Roles column in sync with the detail editor.
      setRows((current) =>
        current.map((row) => {
          return row.uuid === user.uuid
            ? {
                ...row,
                roles: granting
                  ? Array.from(new Set([...row.roles, ADMIN_USER]))
                  : row.roles.filter((name) => name !== ADMIN_USER),
              }
            : row
        }),
      )
      await loadPermissions(user.uuid)
    } catch (error) {
      console.error(error)
      addLocalizedToast({ type: ToastType.Error }, () => ({ message: notificationText('adminUserAccessRoleError') }))
    } finally {
      setAdminRoleInProgress(false)
    }
  }, [application, user, permissions, userIsAdmin, loadPermissions])

  /**
   * Re-read ONE thing, the selected user's stored usage, and leave the rest of
   * the panel alone. `loadFlags` cannot be the read that repeats: it puts the
   * readout back to "reading" and re-seeds every editor from the server, which
   * would wipe whatever the administrator typed in the seconds after asking for
   * a recount. A read that fails, or that a newer load has overtaken, changes
   * nothing and resolves to `undefined`.
   */
  const rereadStorageQuietly = useCallback(
    async (userUuid: string, generation: number): Promise<AdminUserStorageUsage | null | undefined> => {
      try {
        const response = await application.legacyApi.adminGetUserFeatureFlags(userUuid)
        if (generation !== flagsLoadGeneration.current || isErrorResponse(response)) {
          return undefined
        }
        const storage = (response as { data?: AdminUserFeatureFlagsResponse }).data?.storage ?? null
        if (storage !== null) {
          setStorageReading({ state: 'reported', storage })
          // The row above is the same account's same figure, read earlier by
          // the list; it must not go on saying what the panel no longer does.
          patchUserRow(userUuid, { storageUsedBytes: storage.uploadBytesUsed })
        }
        return storage
      } catch (error) {
        console.error(error)
        return undefined
      }
    },
    [application, patchUserRow],
  )

  // Keeps re-reading after a recount was requested and the usage had not
  // changed yet. Stops when it does, when the window closes, or when the panel
  // belongs to another load (another user, a reload, the pane gone).
  const watchQuotaRecount = useCallback(
    async (userUuid: string, usedAtRequest: number | null, generation: number) => {
      for (const delay of ADMIN_QUOTA_RECOUNT_REREAD_DELAYS_MS) {
        await new Promise((resolve) => window.setTimeout(resolve, delay))
        if (generation !== flagsLoadGeneration.current) {
          return
        }
        const storage = await rereadStorageQuietly(userUuid, generation)
        if (generation !== flagsLoadGeneration.current) {
          return
        }
        if (storage != null && storage.uploadBytesUsed !== usedAtRequest) {
          setQuotaRecount({
            state: 'changed',
            usedBefore: usedAtRequest,
            usedNow: storage.uploadBytesUsed,
          })
          return
        }
      }
      setQuotaRecount({ state: 'unchanged', used: usedAtRequest })
    },
    [rereadStorageQuietly],
  )

  // A watch outlives the click that started it. It must not outlive the pane,
  // and retiring the generation is what stops it.
  useEffect(() => {
    const generation = flagsLoadGeneration
    return () => {
      generation.current += 1
    }
  }, [])

  const fixQuota = useCallback(async () => {
    if (!user) {
      return
    }
    const confirmed = await confirmDialog({
      title: () => notificationText('adminUserUsageQuotaTitle'),
      text: () => notificationText('adminUserUsageQuotaConfirm', { email: escapeHtmlString(user.email) }),
      confirmButtonText: () => notificationText('adminUserUsageQuotaConfirmAction'),
      confirmButtonStyle: 'info',
    })
    if (!confirmed) {
      return
    }

    setFixingQuota(true)
    setQuotaRecount(null)
    try {
      const usedAtRequest = storageReading.state === 'reported' ? storageReading.storage.uploadBytesUsed : undefined
      const panelAtRequest = flagsLoadGeneration.current
      const response = await application.legacyApi.adminFixUserQuota(user.uuid)
      if (isErrorResponse(response)) {
        addLocalizedToast({ type: ToastType.Error }, () => ({
          message: notificationText(
            adminUserActionFailureKey(response.data?.error?.message) ?? 'adminUserUsageQuotaFailed',
          ),
        }))
        return
      }
      // The server has ACCEPTED the request, which is all this can say: see
      // ADMIN_QUOTA_RECOUNT_REREAD_DELAYS_MS. What was read afterwards goes on
      // the panel, under the button, where it stays.
      addLocalizedToast({ type: ToastType.Success }, () => ({
        message: notificationText('adminUserUsageQuotaRequested', { email: user.email }),
      }))
      if (panelAtRequest !== flagsLoadGeneration.current) {
        // The panel was loaded again while the request was in flight: another
        // user is on it now, or this one afresh. Reading THIS user's figures
        // into it would attribute them to whoever is selected.
        return
      }
      // The read the pane has always made: the whole panel, straight away. On
      // the all-in-one container this one already holds the recounted figure.
      // `loadFlags` takes its generation before it first awaits, so the value
      // read on the next line is this load's own.
      const reading = loadFlags(user.uuid)
      const generation = flagsLoadGeneration.current
      const storage = await reading
      if (generation !== flagsLoadGeneration.current) {
        // Another user was selected meanwhile. Nothing here is about them.
        return
      }
      if (storage == null) {
        setQuotaRecount({ state: 'unread' })
        return
      }
      patchUserRow(user.uuid, { storageUsedBytes: storage.uploadBytesUsed })
      if (usedAtRequest !== undefined && storage.uploadBytesUsed !== usedAtRequest) {
        setQuotaRecount({
          state: 'changed',
          usedBefore: usedAtRequest,
          usedNow: storage.uploadBytesUsed,
        })
        return
      }
      setQuotaRecount({ state: 'watching', used: storage.uploadBytesUsed })
      void watchQuotaRecount(user.uuid, storage.uploadBytesUsed, generation)
    } catch (error) {
      console.error(error)
      addLocalizedToast({ type: ToastType.Error }, () => ({ message: notificationText('adminUserUsageQuotaFailed') }))
    } finally {
      setFixingQuota(false)
    }
  }, [application, user, storageReading, loadFlags, patchUserRow, watchQuotaRecount])

  const backButton = useRef<HTMLButtonElement>(null)
  const previousUser = useRef(user)
  const returnTarget = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (user) {
      backButton.current?.focus()
    } else if (previousUser.current) {
      ;(returnTarget.current ?? document.getElementById(lookupEmailId))?.focus()
    }
    previousUser.current = user
  }, [user, lookupEmailId])

  const renderDirectory = () => (
    <PreferencesSegment>
      <Title>{t('adminUsers')}</Title>

      {/* Filter bar: search + the quick dropdowns on one airy row, the date
          range and page size on a lighter second row, and an active-filters
          summary with one-click clear when anything is narrowing the list. */}
      <div className="border-border mt-3 rounded-md border p-3">
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex min-w-[280px] flex-grow flex-col">
            <label className="text-passive-1 mb-1 text-xs font-medium" htmlFor={`${filterId}-email`}>
              {t('adminUserFilterSearchEmail')}
            </label>
            <DecoratedInput
              id={`${filterId}-email`}
              className={{ container: 'w-full' }}
              left={[<Icon type="search" size="small" className="text-passive-1 flex-shrink-0" />]}
              placeholder={t('adminUserFilterSearchEmail')}
              value={emailSearchInput}
              onChange={setEmailSearchInput}
              type="email"
            />
          </div>
          <div className="flex flex-col">
            <Text className="text-passive-1 mb-1 text-xs font-medium">{t('adminUserFilterSubscription')}</Text>
            <Dropdown
              label={t('adminUserFilterSubscription')}
              items={[
                { label: t('adminUserFilterAny'), value: 'any' },
                { label: t(SUBSCRIPTION_LABEL_KEYS.active), value: 'active' },
                { label: t(SUBSCRIPTION_LABEL_KEYS.inactive), value: 'inactive' },
                { label: t(SUBSCRIPTION_LABEL_KEYS.none), value: 'none' },
              ]}
              value={filters.subscription}
              onChange={(value) => setFilterField('subscription', value as AdminUsersFilterState['subscription'])}
            />
          </div>
          <div className="flex flex-col">
            <Text className="text-passive-1 mb-1 text-xs font-medium">{t('adminUserFilterBanStatus')}</Text>
            <Dropdown
              label={t('adminUserFilterBanStatus')}
              items={[
                { label: t('adminUserFilterAny'), value: 'any' },
                { label: t(BAN_LABEL_KEYS.yes), value: 'yes' },
                { label: t(BAN_LABEL_KEYS.no), value: 'no' },
              ]}
              value={filters.banned}
              onChange={(value) => setFilterField('banned', value as AdminUsersFilterState['banned'])}
            />
          </div>
          {availableRoles.length > 0 && (
            <div className="flex flex-col">
              <Text className="text-passive-1 mb-1 text-xs font-medium">{t('adminUserFilterRole')}</Text>
              <Dropdown
                label={t('adminUserFilterRole')}
                items={[
                  { label: t('adminUserFilterAny'), value: '' },
                  ...availableRoles.map((role) => ({ label: canonicalRoleLabel(role, t), value: role })),
                ]}
                value={filters.role}
                onChange={(value) => setFilterField('role', value)}
              />
            </div>
          )}
        </div>

        <div className="mt-3 flex flex-wrap items-end gap-3">
          <div className="flex flex-col">
            <label className="text-passive-1 mb-1 text-xs font-medium" htmlFor={`${filterId}-created-after`}>
              {t('adminUserFilterAfter')}
            </label>
            <DecoratedInput
              id={`${filterId}-created-after`}
              className={{ container: 'w-40' }}
              value={filters.createdAfter}
              onChange={(value) => setFilterField('createdAfter', value)}
              type="date"
            />
          </div>
          <div className="flex flex-col">
            <label className="text-passive-1 mb-1 text-xs font-medium" htmlFor={`${filterId}-created-before`}>
              {t('adminUserFilterBefore')}
            </label>
            <DecoratedInput
              id={`${filterId}-created-before`}
              className={{ container: 'w-40' }}
              value={filters.createdBefore}
              onChange={(value) => setFilterField('createdBefore', value)}
              type="date"
            />
          </div>
          <div className="flex flex-col">
            <Text className="text-passive-1 mb-1 text-xs font-medium">{t('adminUserFilterPerPage')}</Text>
            <Dropdown
              label={t('adminUserFilterPerPage')}
              items={[100, 250, 500, 1000, 1500].map((size) => ({
                label: countFormat.format(size),
                value: String(size),
              }))}
              value={String(pageSize)}
              onChange={(value) => {
                setPageSize(Number(value))
                setPage(0)
              }}
            />
          </div>
          <Button
            small
            label={t('adminUserDirectoryRefresh')}
            onClick={() => void loadUsers()}
            disabled={listLoading}
          />
          {!listLoading && !listError && (
            <Text className="text-passive-1 ms-auto pb-1.5 text-xs">
              {filtersActive
                ? t('adminUserDirectoryMatching', { count: total })
                : t('adminUserDirectoryTotal', { count: total })}
            </Text>
          )}
        </div>

        {activeFilterChips.length > 0 && (
          <div className="border-border mt-3 flex flex-wrap items-center gap-2 border-t pt-3">
            <Text className="text-passive-1 text-xs">{t('adminUserFilterActive')}</Text>
            {activeFilterChips.map((chip) => (
              <span
                key={chip.key}
                className="bg-info-backdrop text-foreground rounded-full px-2.5 py-0.5 text-xs font-medium"
              >
                {chip.label}
              </span>
            ))}
            <button
              className="text-info cursor-pointer border-0 bg-transparent p-0 text-xs underline"
              onClick={clearFilters}
            >
              {t('adminUserFilterClear')}
            </button>
          </div>
        )}
      </div>

      <div className="mt-3">
        {listLoading ? (
          <Spinner className="h-5 w-5" label={t('common:loading')} />
        ) : listError ? (
          <AdminNotice message={t(listError)} />
        ) : rows.length === 0 ? (
          <div className="border-border flex flex-col items-start gap-2 rounded-md border p-4">
            <Text>{filtersActive ? t('adminUserDirectoryNoMatch') : t('adminUserDirectoryEmpty')}</Text>
            {filtersActive && (
              <button
                className="text-info cursor-pointer border-0 bg-transparent p-0 text-sm underline"
                onClick={clearFilters}
              >
                {t('adminUserFilterClear')}
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Bulk action bar — unobtrusive, appears above the table only when
                at least one row on the page is selected. Acts on the current
                selection with bounded concurrency + partial-failure handling. */}
            {selectionCount > 0 && (
              <div className="border-info bg-info-backdrop mb-3 flex flex-wrap items-center gap-2 rounded-md border p-3">
                <Text className="text-foreground font-semibold">
                  {t('adminUserBulkSelection', { count: selectionCount })}
                </Text>
                <button
                  className="text-info cursor-pointer border-0 bg-transparent p-0 text-xs underline disabled:opacity-50"
                  onClick={clearSelection}
                  disabled={bulkInProgress}
                >
                  {t('adminUserBulkClearSelection')}
                </button>

                <div className="bg-border mx-1 h-5 w-px" />

                <Button
                  small
                  label={t('adminUserBulkBan')}
                  colorStyle="danger"
                  onClick={() => void bulkSetBan(true)}
                  disabled={bulkInProgress}
                />
                <Button
                  small
                  label={t('adminUserBulkUnban')}
                  onClick={() => void bulkSetBan(false)}
                  disabled={bulkInProgress}
                />
                <Button
                  small
                  label={t('adminUserBulkGrant')}
                  onClick={() => void bulkSetAdminRole(true)}
                  disabled={bulkInProgress}
                />
                <Button
                  small
                  label={t('adminUserBulkRevoke')}
                  colorStyle="danger"
                  onClick={() => void bulkSetAdminRole(false)}
                  disabled={bulkInProgress}
                />

                <div className="bg-border mx-1 h-5 w-px" />

                {/* Bulk feature flag: reuses the per-user adminSetUserFeatureFlag
                    call, so it composes cleanly with the single-user switches. */}
                <Text className="text-passive-1 text-xs">{t('adminUserBulkFlag')}</Text>
                <Dropdown
                  label={t('adminUserBulkFlag')}
                  items={BULK_FLAG_OPTIONS.map(({ label, value }) => ({ label: t(label), value }))}
                  value={bulkFlagName}
                  onChange={setBulkFlagName}
                  disabled={bulkInProgress}
                />
                <Dropdown
                  label={t('adminUserBulkFlagValue')}
                  items={[
                    { label: t('adminUserBulkEnableFlag'), value: 'true' },
                    { label: t('adminUserBulkDisableFlag'), value: 'false' },
                  ]}
                  value={bulkFlagValue}
                  onChange={(value) => setBulkFlagValue(value as 'true' | 'false')}
                  disabled={bulkInProgress}
                />
                <Button
                  small
                  label={t('adminUserBulkApplyFlag')}
                  onClick={() => void bulkSetFlag()}
                  disabled={bulkInProgress}
                />

                {bulkInProgress && bulkProgress && (
                  <div className="ms-auto flex items-center gap-2" role="status">
                    <Spinner className="h-4 w-4" />
                    <Text className="text-passive-1 text-xs">{t('adminUserBulkProgress', bulkProgress)}</Text>
                  </div>
                )}
              </div>
            )}

            {/* Partial-failure detail — survives the post-action refresh (which
                clears the selection) so the admin can see which users failed. */}
            {bulkFailures && bulkFailures.length > 0 && (
              <div className="border-danger mb-3 rounded-md border p-3">
                <div className="flex items-center justify-between gap-2">
                  <Text className="text-danger font-semibold">
                    {t('adminUserBulkFailures', { count: bulkFailures.length })}
                  </Text>
                  <button
                    className="text-info cursor-pointer border-0 bg-transparent p-0 text-xs underline"
                    onClick={() => setBulkFailures(null)}
                  >
                    {t('common:close')}
                  </button>
                </div>
                <ul className="text-passive-1 mt-2 max-h-40 list-disc overflow-auto ps-5 text-xs">
                  {bulkFailures.map((failure) => (
                    <li key={failure.uuid}>
                      {emailForUuid(failure.uuid)}
                      {' — '}
                      {t(adminUserActionFailureKey(failure.error) ?? 'adminUserBulkRequestFailed')}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Vertical max-height makes the sticky header useful on tall
                pages; horizontal overflow keeps narrow widths scrollable. */}
            <div className="border-border max-h-[32rem] overflow-auto rounded-md border">
              <table aria-label={t('adminUsers')} className="w-full border-collapse text-start text-xs">
                <thead>
                  <tr>
                    <th className="border-border bg-contrast sticky top-0 z-10 w-10 border-b px-3 py-2">
                      <input
                        type="checkbox"
                        aria-label={t('adminUserTableSelectAll')}
                        className="cursor-pointer align-middle"
                        checked={headerSelectionState === 'all'}
                        ref={(el) => {
                          if (el) {
                            el.indeterminate = headerSelectionState === 'partial'
                          }
                        }}
                        onChange={toggleSelectAllOnPage}
                      />
                    </th>
                    <th className="border-border bg-contrast sticky top-0 z-10 border-b px-3 py-2 text-start font-semibold">
                      {t('account:email')}
                    </th>
                    <th className="border-border bg-contrast sticky top-0 z-10 border-b px-3 py-2 text-start font-semibold">
                      {t('adminUserTableRoles')}
                    </th>
                    <th className="border-border bg-contrast sticky top-0 z-10 border-b px-3 py-2 text-start font-semibold">
                      {t('adminUserFilterSubscription')}
                    </th>
                    <th className="border-border bg-contrast sticky top-0 z-10 border-b px-3 py-2 text-start font-semibold">
                      {t('adminUserFilterBanStatus')}
                    </th>
                    <th className="border-border bg-contrast sticky top-0 z-10 border-b px-3 py-2 text-start font-semibold">
                      <StyledTooltip
                        label={t('adminUserTableAuthenticatorHelp')}
                        localizeLabel={false}
                        type="description"
                      >
                        <span tabIndex={0}>{t('adminUserTableAuthenticator')}</span>
                      </StyledTooltip>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-border divide-y">
                  {rows.map((row) => (
                    <tr
                      key={row.uuid}
                      onClick={lookingUp ? undefined : () => selectRow(row)}
                      className={`hover:bg-info-backdrop cursor-pointer ${
                        selectedUuids.has(row.uuid) ? 'bg-info-backdrop' : ''
                      }`}
                    >
                      {/* Stop propagation so ticking the box does not also open
                          the row's manage flow. */}
                      <td className="px-3 py-2.5" onClick={(event) => event.stopPropagation()}>
                        <input
                          type="checkbox"
                          aria-label={t('adminUserTableSelectRow', { email: row.email })}
                          className="cursor-pointer align-middle"
                          checked={selectedUuids.has(row.uuid)}
                          onChange={() => toggleRowSelected(row.uuid)}
                        />
                      </td>
                      <th scope="row" className="px-3 py-2.5 text-start font-normal">
                        <button
                          ref={email === row.email ? returnTarget : undefined}
                          type="button"
                          disabled={lookingUp}
                          aria-label={`${t('common:edit')} ${row.email}`}
                          className="text-info cursor-pointer text-start text-sm font-medium break-all hover:underline"
                        >
                          {row.email}
                        </button>
                        <div className="text-passive-1 mt-1 whitespace-nowrap">
                          {t('adminUserTableCreated')} {formatAdminUserDate(row.createdAt, dateFormat)}
                        </div>
                      </th>
                      <td className="px-3 py-2.5">{formatRoleNames(row.roles)}</td>
                      <td className="px-3 py-2.5">{formatAdminUserSubscription(row.subscription, t)}</td>
                      <td className="px-3 py-2.5">
                        {row.banned || row.suspended ? (
                          <span className="flex flex-wrap gap-1">
                            {row.banned && (
                              <span
                                className={`rounded-full border px-2 py-0.5 text-xs font-medium ${
                                  (row.banType ?? 'permanent') === 'shadow'
                                    ? 'border-warning text-warning'
                                    : 'border-danger text-danger'
                                }`}
                              >
                                {(row.banType ?? 'permanent') === 'shadow'
                                  ? t('adminUserTableShadowBan')
                                  : (row.banType ?? 'permanent') === 'temporary'
                                    ? t('adminUserTableTemporaryBan')
                                    : t('adminUserTablePermanentBan')}
                              </span>
                            )}
                            {row.suspended && (
                              <span className="border-danger text-danger rounded-full border px-2 py-0.5 text-xs font-medium">
                                {t('adminUserTableSuspended')}
                              </span>
                            )}
                          </span>
                        ) : (
                          t('common:no')
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        {row.mfaEnabled ? t('adminUserTableConfigured') : t('adminUserTableNotConfigured')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <Text className="text-passive-1 text-xs">
                {t('adminUserTableRange', { first: firstShown, last: lastShown, total })}
              </Text>
              <AdminPagination
                previousLabel={t('adminUserTablePrevious')}
                nextLabel={t('adminUserTableNext')}
                previousDisabled={page === 0}
                nextDisabled={page + 1 >= pageCount || lastShown >= total}
                onPrevious={() => setPage((p) => Math.max(0, p - 1))}
                onNext={() => setPage((p) => p + 1)}
              >
                <Text className="text-xs whitespace-nowrap">
                  {t('adminUserTablePage', { page: page + 1, total: pageCount })}
                </Text>
              </AdminPagination>
            </div>
          </>
        )}
      </div>

      <HorizontalSeparator classes="my-4" />

      <Title>{t('adminUserLookupTitle')}</Title>
      <Subtitle>{t('adminUserLookupDescription')}</Subtitle>
      <div className="mt-3 flex items-center gap-3">
        <label className="sr-only" htmlFor={lookupEmailId}>
          {t('account:email')}
        </label>
        <DecoratedInput
          id={lookupEmailId}
          className={{ container: 'flex-grow' }}
          placeholder="user@example.com"
          value={email}
          onChange={setEmail}
          onEnter={() => void lookupUser()}
          type="email"
        />
        <Button label={t('adminUserLookupAction')} onClick={() => void lookupUser()} disabled={lookingUp} />
      </div>
      {lookingUp && <Spinner className="mt-3 h-5 w-5" label={t('adminUserLookupLoading')} />}
    </PreferencesSegment>
  )

  if (!user) {
    return renderDirectory()
  }

  return (
    <PreferencesSegment>
      <section key={user.uuid} aria-label={t('adminUserAccessEditing', { email: user.email, uuid: user.uuid })}>
        <header className="border-border mb-4 border-b pb-3">
          <button
            ref={backButton}
            type="button"
            className="text-info mb-3 inline-flex cursor-pointer items-center gap-1 text-sm hover:underline"
            onClick={() => setUser(undefined)}
          >
            <Icon type="chevron-left" size="small" />
            {t('common:back')} · {t('adminUsers')}
          </button>
          <Title>{user.email}</Title>
          <Text className="text-passive-1 text-xs break-all">{user.uuid}</Text>
        </header>
        <div>
          <AdminUserEditorPolicies key={user.uuid} application={application} userUuid={user.uuid} />
          <AdminUserSessions
            application={application}
            userUuid={user.uuid}
            noteIfForbidden={noteIfForbidden}
            refreshRevision={adminSessionsRevision}
          />
          <AdminUserMfa
            application={application}
            userUuid={user.uuid}
            email={user.email}
            noteIfForbidden={noteIfForbidden}
            onReset={(uuid) => {
              patchUserRow(uuid, { mfaEnabled: false })
              setAdminSessionsRevision((value) => value + 1)
            }}
          />

          {flagsLoading ? (
            <Spinner className="mt-3 h-5 w-5" />
          ) : (
            <>
              <div className="mt-3 flex items-center justify-between gap-2">
                <div className="flex flex-col">
                  <AdminUserSubheading>{t('adminUserBulkAiAccess')}</AdminUserSubheading>
                  <Text>{t('adminUserUsageAccessHelp')}</Text>
                </div>
                <Switch
                  aria-label={t('adminUserBulkAiAccess')}
                  checked={aiEnabled}
                  disabled={savingAiEnabled}
                  onChange={(checked) => void toggleAiEnabled(checked)}
                />
              </div>

              <HorizontalSeparator classes="my-3" />

              <div className="flex flex-col gap-2">
                <AdminUserSubheading>{t('adminUserUsageDailyTitle')}</AdminUserSubheading>
                <Text>{t('adminUserUsageDailyHelp')}</Text>
                <div className="mt-1 flex items-center gap-3">
                  <DecoratedInput
                    className={{ container: 'w-40' }}
                    aria-label={t('adminUserUsageDailyTitle')}
                    placeholder={t('adminUserUsageDailyExample')}
                    value={aiRequestLimit}
                    onChange={setAiRequestLimit}
                    type="number"
                  />
                  <Button
                    label={t('adminUserUsageSaveLimit')}
                    onClick={() => void saveRequestLimit()}
                    disabled={savingLimit}
                  />
                </div>
              </div>

              <HorizontalSeparator classes="my-3" />

              <div className="flex flex-col gap-3">
                <AdminUserSubheading>{t('adminUserUsageTokenLimits')}</AdminUserSubheading>
                <Text>{t('adminUserUsageTokenLimitsHelp')}</Text>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <div className="flex flex-col gap-2">
                    <Text className="text-xs font-semibold">{fiveHourUsageLabel}</Text>
                    <div className="flex items-center gap-3">
                      <DecoratedInput
                        className={{ container: 'w-40' }}
                        aria-label={fiveHourUsageLabel}
                        placeholder={t('adminUserUsageInherit')}
                        value={aiFiveHourTokenLimit}
                        onChange={setAiFiveHourTokenLimit}
                        type="number"
                      />
                      <Button
                        label={savingTokenLimit === 'five-hour' ? t('adminUserUsageSaving') : t('common:save')}
                        onClick={() => void saveTokenLimit(AI_FIVE_HOUR_TOKEN_LIMIT, aiFiveHourTokenLimit, 'five-hour')}
                        disabled={savingTokenLimit !== null}
                      />
                    </div>
                  </div>
                  <div className="flex flex-col gap-2">
                    <Text className="text-xs font-semibold">{weeklyUsageLabel}</Text>
                    <div className="flex items-center gap-3">
                      <DecoratedInput
                        className={{ container: 'w-40' }}
                        aria-label={weeklyUsageLabel}
                        placeholder={t('adminUserUsageInherit')}
                        value={aiWeeklyTokenLimit}
                        onChange={setAiWeeklyTokenLimit}
                        type="number"
                      />
                      <Button
                        label={savingTokenLimit === 'weekly' ? t('adminUserUsageSaving') : t('common:save')}
                        onClick={() => void saveTokenLimit(AI_WEEKLY_TOKEN_LIMIT, aiWeeklyTokenLimit, 'weekly')}
                        disabled={savingTokenLimit !== null}
                      />
                    </div>
                  </div>
                </div>
              </div>

              <HorizontalSeparator classes="my-3" />

              <section
                aria-label={t('adminUserUsageTitle')}
                className="border-border flex flex-col gap-3 rounded border p-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 flex-col">
                    <AdminUserSubheading>{t('adminUserUsageTitle')}</AdminUserSubheading>
                    <Text>{t('adminUserUsageDetail', TOKEN_USAGE_WINDOW_LENGTHS)}</Text>
                  </div>
                  <Button
                    small
                    label={t('adminUserUsageRefresh')}
                    onClick={() => void loadUserUsage(user.uuid)}
                    disabled={usageLoading}
                  />
                </div>

                {usageLoading && !userUsage ? (
                  <Spinner className="h-5 w-5" />
                ) : usageError ? (
                  <AdminNotice message={t(usageError)} />
                ) : userUsage ? (
                  <>
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                      <TokenWindowSummary
                        label={fiveHourUsageLabel}
                        window={withPerUserTokenLimit(userUsage.tokens.fiveHour, savedAiFiveHourTokenLimit)}
                      />
                      <TokenWindowSummary
                        label={weeklyUsageLabel}
                        window={withPerUserTokenLimit(userUsage.tokens.weekly, savedAiWeeklyTokenLimit)}
                      />
                    </div>

                    <div className="flex flex-col gap-1">
                      <Text className="text-xs font-semibold">{t('adminUserUsageEvents')}</Text>
                      <Text className="text-passive-1 text-xs">
                        {describeAdminUsageHistory(userUsage.history, usageText, language)}{' '}
                        {t('adminUserUsageEventsHelp', { days: userUsage.history.retentionDays })}
                      </Text>
                    </div>

                    {userUsage.history.events.length > 0 && (
                      <div className="border-border max-h-52 overflow-auto rounded border">
                        <table className="w-full text-left text-xs">
                          <thead className="border-border border-b">
                            <tr>
                              <th className="px-3 py-2 font-semibold">{t('adminUserUsageTime')}</th>
                              <th className="px-3 py-2 text-right font-semibold">{t('adminUserUsageMeteredTokens')}</th>
                            </tr>
                          </thead>
                          <tbody>
                            {userUsage.history.events.map((event, index) => (
                              <tr
                                className="border-border border-b last:border-b-0"
                                key={`${event.occurredAt}-${index}`}
                              >
                                <td className="px-3 py-2 whitespace-nowrap">
                                  {new Date(event.occurredAt).toLocaleString(language)}
                                </td>
                                <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums">
                                  {formatAdminTokenCount(event.tokens, usageText, language)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </>
                ) : null}
              </section>

              <HorizontalSeparator classes="my-3" />

              <div className="flex items-center justify-between gap-2">
                <div className="flex flex-col">
                  <AdminUserSubheading>{t('adminUserBulkCollaboration')}</AdminUserSubheading>
                  <Text>{t('adminUserFeatureCollaborationHelp')}</Text>
                </div>
                <Switch
                  aria-label={t('adminUserBulkCollaboration')}
                  checked={collaborationEnabled}
                  onChange={(checked) =>
                    void toggleUserFlag(
                      COLLABORATION_ENABLED,
                      checked,
                      setCollaborationEnabled,
                      collaborationEnabled,
                      'adminUserFeatureCollaborationFailed',
                    )
                  }
                />
              </div>

              <HorizontalSeparator classes="my-3" />

              <div className="flex items-center justify-between gap-2">
                <div className="flex flex-col">
                  <AdminUserSubheading>{t('adminUserBulkLiveSync')}</AdminUserSubheading>
                  <Text>{t('adminUserFeatureLiveSyncHelp')}</Text>
                </div>
                <Switch
                  aria-label={t('adminUserBulkLiveSync')}
                  checked={liveSyncEnabled}
                  onChange={(checked) =>
                    void toggleUserFlag(
                      LIVE_SYNC_ENABLED,
                      checked,
                      setLiveSyncEnabled,
                      liveSyncEnabled,
                      'adminUserFeatureLiveSyncFailed',
                    )
                  }
                />
              </div>

              <HorizontalSeparator classes="my-3" />

              <div className="flex items-center justify-between gap-2">
                <div className="flex flex-col">
                  <AdminUserSubheading>{t('adminUserBulkOcr')}</AdminUserSubheading>
                  <Text>{t('adminUserFeatureOcrHelp')}</Text>
                </div>
                <Switch
                  aria-label={t('adminUserBulkOcr')}
                  checked={ocrServerAllowed}
                  onChange={(checked) =>
                    void toggleUserFlag(
                      OCR_SERVER_ALLOWED,
                      checked,
                      setOcrServerAllowed,
                      ocrServerAllowed,
                      'adminUserFeatureOcrFailed',
                    )
                  }
                />
              </div>

              <HorizontalSeparator classes="my-3" />

              <div className="flex items-center justify-between gap-2">
                <div className="flex flex-col">
                  <AdminUserSubheading>{t('workflows')}</AdminUserSubheading>
                  <Text>{t('adminUserFeatureWorkflowsHelp')}</Text>
                </div>
                <Switch
                  aria-label={t('workflows')}
                  checked={workflowsEnabled}
                  onChange={(checked) =>
                    void toggleUserFlag(
                      WORKFLOWS_ENABLED,
                      checked,
                      setWorkflowsEnabled,
                      workflowsEnabled,
                      'adminUserFeatureWorkflowsFailed',
                    )
                  }
                />
              </div>

              <HorizontalSeparator classes="my-3" />

              <div className="flex items-center justify-between gap-2">
                <div className="flex flex-col">
                  <AdminUserSubheading>{t('adminUserBulkNextcloud')}</AdminUserSubheading>
                  <Text>{t('adminUserFeatureNextcloudHelp')}</Text>
                  <Text className="mt-1">
                    {t('adminUserFeatureNextcloudStatus', {
                      frequency: formatNextcloudFrequency(nextcloudBackupFrequency, storageText),
                      status: t(
                        nextcloudAppPasswordConfigured ? 'adminUserTableConfigured' : 'adminUserTableNotConfigured',
                      ),
                    })}
                  </Text>
                </div>
                <Switch
                  aria-label={t('adminUserBulkNextcloud')}
                  checked={nextcloudBackupAllowed}
                  onChange={(checked) =>
                    void toggleUserFlag(
                      NEXTCLOUD_BACKUP_ALLOWED,
                      checked,
                      setNextcloudBackupAllowed,
                      nextcloudBackupAllowed,
                      'adminUserFeatureNextcloudFailed',
                    )
                  }
                />
              </div>

              <HorizontalSeparator classes="my-3" />

              <div className="border-border bg-default rounded-lg border p-4">
                <Title>{t('storage')}</Title>
                <AdminUserRevisionPolicy
                  application={application}
                  userUuid={user.uuid}
                  noteIfForbidden={noteIfForbidden}
                />
                <div data-test-id="admin-space-readout">
                  <StorageUsagePanel
                    application={application}
                    userUuid={user.uuid}
                    noteIfForbidden={noteIfForbidden}
                    embedded
                  />
                </div>

                <HorizontalSeparator classes="my-3" />

                <div className="flex flex-col gap-2">
                  <AdminUserSubheading>{t('adminUserFeatureAllowance')}</AdminUserSubheading>
                  <div data-test-id="admin-storage-readout">
                    <Text>
                      {t('adminUserFeatureReadout', {
                        used: describeStorageUsage(storageReading, storageText, formatStorageUsed),
                        limit: describeStorageLimit(storageReading, storageText, language),
                      })}
                    </Text>
                  </div>
                  <Text className="text-passive-1 text-xs">{t('adminUserFeatureCounterDifference')}</Text>
                  {/* The evidence behind those two labels. Without it a figure the
                    server never sent reads exactly like one it measured. */}
                  {storageReading.state === 'failed' && storageEvidence !== null && (
                    <div data-test-id="admin-storage-evidence">
                      <Text className="text-passive-1">{storageEvidence}</Text>
                    </div>
                  )}
                  {storageReading.state === 'failed' && (
                    <div>
                      <Button
                        label={t('adminUserFeatureRetry')}
                        onClick={() => {
                          if (user) {
                            void loadFlags(user.uuid)
                          }
                        }}
                        disabled={flagsLoading}
                      />
                    </div>
                  )}
                  {/*
                  *** THIS USED TO HIDE THE EDITOR, AND THE REASON IT GAVE IS NO
                  LONGER TRUE. *** It replaced the control with "the limit cannot
                  be changed here" whenever no `user_subscriptions` row existed —
                  which, on the default `included` entitlement mode, is every
                  account. `setUserStorageLimit` has since been fixed to write to
                  the row-less quota scope (the account's own uuid) and
                  `CreateValetToken`'s free branch reads the limit from there, so a
                  limit saved here binds. The pane was hiding the one control that
                  works; the editor stays, and the note says what applies while
                  nothing is stored.
                */}
                  <div className="mt-1 flex items-center gap-3">
                    <DecoratedInput
                      className={{ container: 'w-28' }}
                      aria-label={t('adminUserFeatureLimitAmount')}
                      placeholder={t('adminUserFeatureLimitExample')}
                      value={storageLimitUnit === 'unlimited' ? '' : storageLimitValue}
                      onChange={setStorageLimitValue}
                      type="number"
                      disabled={storageLimitUnit === 'unlimited' || !storageWasRead(storageReading)}
                    />
                    <Dropdown
                      label={t('adminUserFeatureLimitUnit')}
                      items={[
                        { label: localizedByteUnit('megabyte', i18n.resolvedLanguage), value: 'MB' },
                        { label: localizedByteUnit('gigabyte', i18n.resolvedLanguage), value: 'GB' },
                        { label: t('deviceStorageUnlimited'), value: 'unlimited' },
                      ]}
                      value={storageLimitUnit}
                      onChange={(value) => setStorageLimitUnit(value as 'MB' | 'GB' | 'unlimited')}
                    />
                    {/* Named apart from the AI request limit's own "Save limit"
                      above: two identically labelled buttons on one screen. */}
                    <Button
                      label={t('adminUserFeatureSaveLimit')}
                      onClick={() => void saveStorageLimit()}
                      disabled={savingStorageLimit || flagsLoading || !storageWasRead(storageReading)}
                    />
                  </div>
                  <details className="text-passive-1 mt-2 text-xs">
                    <summary className="cursor-pointer">{t('adminUserFeatureAllowanceAbout')}</summary>
                    <Text>{t('adminUserFeatureAllowanceDetail')}</Text>
                    {storageReading.state !== 'failed' && storageEvidence !== null && (
                      <div data-test-id="admin-storage-evidence">
                        <Text className="text-passive-1">{storageEvidence}</Text>
                      </div>
                    )}
                    {storageReading.state === 'reported' && !storageReading.storage.hasSubscription && (
                      <Text className="text-passive-1 text-xs">{t('adminUserFeatureAllowanceNoRecord')}</Text>
                    )}
                  </details>
                </div>
              </div>

              <HorizontalSeparator classes="my-3" />

              <div className="flex flex-col gap-2">
                <AdminUserSubheading>{t('adminUserRestrictionBan')}</AdminUserSubheading>
                {banned && currentBan ? (
                  <div>
                    <Text>
                      <strong>
                        {t(
                          currentBan.banType === 'shadow'
                            ? 'adminUserTableShadowBan'
                            : currentBan.banType === 'temporary'
                              ? 'adminUserTableTemporaryBan'
                              : 'adminUserTablePermanentBan',
                        )}
                      </strong>
                    </Text>
                    {currentBan.banType === 'temporary' && currentBan.bannedUntil && (
                      <Text>
                        {t('adminUserRestrictionBanExpiry', {
                          date: new Date(currentBan.bannedUntil).toLocaleString(language),
                        })}
                      </Text>
                    )}
                    {currentBan.banReason && (
                      <Text>{t('adminUserRestrictionReason', { reason: currentBan.banReason })}</Text>
                    )}
                    <Text>
                      {t(
                        currentBan.banType === 'shadow'
                          ? 'adminUserRestrictionBanAccessLimited'
                          : 'adminUserRestrictionBanAccessBlocked',
                      )}
                    </Text>
                  </div>
                ) : (
                  <Text>{t('adminUserRestrictionBanHelp')}</Text>
                )}

                <div className="mt-1 flex flex-wrap items-end gap-3">
                  <div className="flex flex-col">
                    <Text className="text-passive-1 mb-1 text-xs font-medium">{t('adminUserRestrictionBanType')}</Text>
                    <Dropdown
                      label={t('adminUserRestrictionBanType')}
                      items={[
                        { label: t('adminUserTablePermanentBan'), value: 'permanent' },
                        { label: t('adminUserTableTemporaryBan'), value: 'temporary' },
                        { label: t('adminUserTableShadowBan'), value: 'shadow' },
                      ]}
                      value={banTypeInput}
                      onChange={(value) => setBanTypeInput(value as 'permanent' | 'temporary' | 'shadow')}
                    />
                  </div>
                  {banTypeInput === 'temporary' && (
                    <div className="flex flex-col">
                      <Text className="text-passive-1 mb-1 text-xs font-medium">
                        {t('adminUserRestrictionExpires')}
                      </Text>
                      <DecoratedInput
                        aria-label={t('adminUserRestrictionExpires')}
                        className={{ container: 'w-56' }}
                        value={banUntilInput}
                        onChange={setBanUntilInput}
                        type="datetime-local"
                      />
                    </div>
                  )}
                  <div className="flex flex-grow flex-col">
                    <Text className="text-passive-1 mb-1 text-xs font-medium">
                      {t('adminUserRestrictionReasonOptional')}
                    </Text>
                    <DecoratedInput
                      aria-label={t('adminUserRestrictionReasonOptional')}
                      className={{ container: 'w-full' }}
                      placeholder={t('adminUserRestrictionBanReasonExample')}
                      value={banReasonInput}
                      onChange={setBanReasonInput}
                    />
                  </div>
                </div>

                <div className="mt-1 flex items-center gap-3">
                  <Button
                    label={t(banned ? 'adminUserRestrictionUpdateBan' : 'adminUserRestrictionBanAction')}
                    colorStyle="danger"
                    onClick={() => void applyBan()}
                    disabled={banningInProgress}
                  />
                  {banned && (
                    <Button
                      label={t('adminUserRestrictionUnban')}
                      onClick={() => void liftBan()}
                      disabled={banningInProgress}
                    />
                  )}
                </div>
              </div>

              {/* Suspend section — a reversible administrative hold, distinct
                  from ban. Hidden for the admin's own account (self-guard). */}
              {!isSelf && (
                <>
                  <HorizontalSeparator classes="my-3" />

                  <div className="flex flex-col gap-2">
                    <AdminUserSubheading>{t('adminUserRestrictionSuspension')}</AdminUserSubheading>
                    {suspended && currentSuspension ? (
                      <div>
                        <Text>{t('adminUserRestrictionSuspensionActive')}</Text>
                        {currentSuspension.suspendedAt && (
                          <Text>
                            {t('adminUserRestrictionSuspendedSince', {
                              date: new Date(currentSuspension.suspendedAt).toLocaleString(language),
                            })}
                          </Text>
                        )}
                        {currentSuspension.suspendedReason && (
                          <Text>{t('adminUserRestrictionReason', { reason: currentSuspension.suspendedReason })}</Text>
                        )}
                      </div>
                    ) : (
                      <Text>{t('adminUserRestrictionSuspensionHelp')}</Text>
                    )}

                    <div className="mt-1 flex flex-wrap items-end gap-3">
                      <div className="flex flex-grow flex-col">
                        <Text className="text-passive-1 mb-1 text-xs font-medium">
                          {t('adminUserRestrictionReasonOptional')}
                        </Text>
                        <DecoratedInput
                          aria-label={t('adminUserRestrictionReasonOptional')}
                          className={{ container: 'w-full' }}
                          placeholder={t('adminUserRestrictionSuspensionReasonExample')}
                          value={suspendReasonInput}
                          onChange={setSuspendReasonInput}
                        />
                      </div>
                    </div>

                    <div className="mt-1 flex items-center gap-3">
                      <Button
                        label={t(suspended ? 'adminUserRestrictionUpdateSuspension' : 'adminUserRestrictionSuspend')}
                        colorStyle="danger"
                        onClick={() => void applySuspension()}
                        disabled={suspendingInProgress}
                      />
                      {suspended && (
                        <Button
                          label={t('adminUserRestrictionUnsuspend')}
                          onClick={() => void liftSuspension()}
                          disabled={suspendingInProgress}
                        />
                      )}
                    </div>
                  </div>
                </>
              )}

              <HorizontalSeparator classes="my-3" />

              <div className="flex flex-col gap-2">
                <AdminUserSubheading>{t('adminUserAccessRoles')}</AdminUserSubheading>
                {permissions ? (
                  <>
                    <Text>
                      {t('adminUserAccessDirectRoles', { roles: formatRoleNames(permissions.directRoleNames) })}
                    </Text>
                    {permissions.groupRoleNames.length > 0 && (
                      <Text>
                        {t('adminUserAccessGroupRoles', { roles: formatRoleNames(permissions.groupRoleNames) })}
                      </Text>
                    )}
                    <Text>
                      {t('adminUserAccessPermissionCount', { count: permissions.effectivePermissionNames.length })}{' '}
                      <button
                        type="button"
                        aria-expanded={permissionsVisible}
                        className="text-info cursor-pointer border-0 bg-transparent p-0 underline"
                        onClick={() => setPermissionsVisible((current) => !current)}
                      >
                        {t(permissionsVisible ? 'adminUserAccessHidePermissions' : 'adminUserAccessShowPermissions')}
                      </button>
                    </Text>
                    {permissionsVisible && (
                      <Text className="text-xs">
                        {permissions.effectivePermissionNames.length > 0
                          ? permissions.effectivePermissionNames.join(', ')
                          : t('adminUserAccessNoPermissions')}
                      </Text>
                    )}
                  </>
                ) : (
                  <Text>{t('adminUserAccessPermissionsUnavailable')}</Text>
                )}

                <div className="mt-2 flex items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-col">
                    <AdminUserSubheading>{t('adminUserAccessAccess')}</AdminUserSubheading>
                    <Text>{t(userIsAdmin ? 'adminUserAccessHasAccess' : 'adminUserAccessOfferAccess')}</Text>
                  </div>
                  <Button
                    className="inline-flex flex-shrink-0 items-center gap-1.5 whitespace-nowrap"
                    colorStyle={userIsAdmin ? 'danger' : 'default'}
                    onClick={() => void toggleAdminRole()}
                    disabled={adminRoleInProgress || !permissions}
                  >
                    <Icon type="accessibility" size="small" />
                    {t(userIsAdmin ? 'adminUserBulkRevoke' : 'adminUserBulkGrant')}
                  </Button>
                </div>
              </div>

              <HorizontalSeparator classes="my-3" />

              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 flex-col">
                  <AdminUserSubheading>{t('adminUserUsageQuotaTitle')}</AdminUserSubheading>
                  <Text>
                    {t('adminUserUsageQuotaHelp', { seconds: countFormat.format(ADMIN_QUOTA_RECOUNT_WINDOW_SECONDS) })}
                  </Text>
                  {quotaRecount !== null && (
                    <div data-test-id="admin-quota-recount-status" role="status">
                      <Text className="text-passive-1">
                        {describeQuotaRecount(
                          quotaRecount,
                          usageText,
                          countFormat.format(ADMIN_QUOTA_RECOUNT_WINDOW_SECONDS),
                          formatStorageUsed,
                        )}
                      </Text>
                    </div>
                  )}
                </div>
                <Button
                  className="inline-flex flex-shrink-0 items-center gap-1.5 whitespace-nowrap"
                  onClick={() => void fixQuota()}
                  disabled={fixingQuota}
                >
                  <Icon type="tune" size="small" />
                  {t('adminUserUsageQuotaAction')}
                </Button>
              </div>

              {/* Delete section — last, most dangerous. A type-the-email
                  confirmation gates the button; hidden for the admin's own
                  account (self-guard; the server refuses it anyway). */}
              {!isSelf && (
                <>
                  <HorizontalSeparator classes="my-3" />

                  <div className="border-danger flex flex-col gap-2 rounded-md border p-3">
                    <AdminUserSubheading>{t('adminUserAccessDelete')}</AdminUserSubheading>
                    <Text>{t('adminUserAccessDeleteWarning')}</Text>
                    <Text>{t('adminUserAccessDeleteEnterEmail', { email: user.email })}</Text>
                    <div className="mt-1 flex flex-wrap items-center gap-3">
                      <DecoratedInput
                        className={{ container: 'min-w-[280px] flex-grow' }}
                        placeholder={user.email}
                        aria-label={t('adminUserAccessDeleteEmail')}
                        value={deleteEmailInput}
                        onChange={setDeleteEmailInput}
                        type="email"
                      />
                      <Button
                        className="inline-flex flex-shrink-0 items-center gap-1.5 whitespace-nowrap"
                        colorStyle="danger"
                        onClick={() => void deleteUser()}
                        disabled={!deleteConfirmed || deletingInProgress}
                      >
                        <Icon type="trash" size="small" />
                        {t('adminUserAccessDelete')}
                      </Button>
                    </div>
                  </div>
                </>
              )}
            </>
          )}
        </div>
      </section>
    </PreferencesSegment>
  )
}

export default AdminUsersTab
