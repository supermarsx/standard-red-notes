/**
 * Standard Red Notes: pure UI helpers for the Admin Users tab's filter bar
 * (active-filter summary chips). Lives in its own file — adminHelpers.ts is
 * owned by a concurrent change and must stay untouched.
 */

import type { TFunction } from 'i18next'
import type adminUserAccess from '@/Internationalization/Resources/en/adminUserAccess'
import type { AdminUsersFilterState } from './adminHelpers'
import { canonicalRoleLabel } from './adminRolesUi'

export type AdminUsersActiveFilterChip = {
  /** The filter-state key the chip describes (also used as the React key). */
  key: keyof AdminUsersFilterState
  /** Human-readable summary, e.g. 'Created after 2026-01-01'. */
  label: string
}

export const SUBSCRIPTION_LABEL_KEYS = {
  active: 'adminUserFilterSubActive',
  inactive: 'adminUserFilterSubInactive',
  none: 'adminUserFilterSubNone',
} as const

export const BAN_LABEL_KEYS = {
  yes: 'adminUserFilterBannedOnly',
  no: 'adminUserFilterNotBanned',
} as const

const adminActionFailureKeys = new Map<string, keyof typeof adminUserAccess>([
  ['No user with that uuid.', 'adminUserActionAccountMissing'],
  ['Admin role required.', 'adminUserActionRequiresAdmin'],
  ['You cannot suspend your own account from the admin panel.', 'adminUserActionOwnAccount'],
  ['You cannot delete your own account from the admin panel.', 'adminUserActionOwnAccount'],
  [
    'You cannot revoke your own admin role from the panel. Ask another admin, or use the srn-admin CLI.',
    'adminUserActionOwnAccount',
  ],
  ['Cannot suspend the last remaining administrator.', 'adminUserActionLastAdmin'],
  ['Cannot delete the last remaining administrator.', 'adminUserActionLastAdmin'],
  ['Confirmation email does not match.', 'adminUserActionEmailMismatch'],
])

/** Match legacy server reasons without passing response text through to the UI. */
export function adminUserActionFailureKey(message?: string) {
  if (!message) {
    return undefined
  }
  if (/^No user with (?:uuid|email) '[^\r\n]+?'\.$/.test(message)) {
    return 'adminUserActionAccountMissing'
  }
  return adminActionFailureKeys.get(message)
}

const formatDate = (date: string, language?: string): string => {
  const parsed = new Date(date)
  return Number.isNaN(parsed.getTime()) ? date : parsed.toLocaleDateString(language, { timeZone: 'UTC' })
}

/**
 * Describe every non-default filter as a short human-readable chip, in the
 * same order the controls appear in the bar. Empty array = nothing filtering
 * (mirrors adminUsersFiltersAreEmpty).
 */
export const describeAdminUsersActiveFilters = (
  filters: AdminUsersFilterState,
  t: TFunction<'settings'>,
  language?: string,
): AdminUsersActiveFilterChip[] => {
  const chips: AdminUsersActiveFilterChip[] = []

  const email = filters.email.trim()
  if (email !== '') {
    chips.push({ key: 'email', label: t('adminUserFilterEmailChip', { email }) })
  }
  if (filters.subscription !== 'any') {
    chips.push({ key: 'subscription', label: t(SUBSCRIPTION_LABEL_KEYS[filters.subscription]) })
  }
  if (filters.banned !== 'any') {
    chips.push({ key: 'banned', label: t(BAN_LABEL_KEYS[filters.banned]) })
  }
  if (filters.role !== '') {
    chips.push({ key: 'role', label: t('adminUserFilterRoleChip', { role: canonicalRoleLabel(filters.role, t) }) })
  }
  if (filters.createdAfter !== '') {
    chips.push({
      key: 'createdAfter',
      label: t('adminUserFilterAfterChip', { date: formatDate(filters.createdAfter, language) }),
    })
  }
  if (filters.createdBefore !== '') {
    chips.push({
      key: 'createdBefore',
      label: t('adminUserFilterBeforeChip', { date: formatDate(filters.createdBefore, language) }),
    })
  }

  return chips
}
