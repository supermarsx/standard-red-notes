import { AdminNotice } from './AdminNotice'
import { FunctionComponent, useCallback, useEffect, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { escapeHtmlString } from '@standardrednotes/utils'

import {
  WebApplication,
  AssistantSubscriptionUsage,
  AssistantSubscriptionUsageWindow,
} from '@/Application/WebApplication'
import { Subtitle, Text } from '@/Components/Preferences/PreferencesComponents/Content'
import PreferencesSegment from '@/Components/Preferences/PreferencesComponents/PreferencesSegment'
import Button from '@/Components/Button/Button'
import { formatResetDuration } from '@/Assistant/usageMeter'
import { ToastType } from '@standardrednotes/toast'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'
import adminI18n from '@/Internationalization/i18n'
import { confirmDialog } from '@standardrednotes/ui-services'

type Props = {
  application: WebApplication
  /** Called after a pairing is removed here so sibling views can refresh. */
  onChange?: () => void
}

/** One paired subscription's non-secret status (from /subscription/list). */
type SubscriptionEntry = {
  id: string
  paired: boolean
  legacyInvalidId?: boolean
  accountLabel?: string
  accountId?: string
  expiresAt?: number
  needsRepair?: boolean
  refreshRetryAt?: number
  refreshFailureCode?: string
  referencedByProfiles?: { id: string; name: string }[]
  profileReferencesKnown?: boolean
}

type WindowRowProps = {
  label: string
  window: AssistantSubscriptionUsageWindow | undefined
}

const WindowRow: FunctionComponent<WindowRowProps> = ({ label, window }) => {
  const { t, i18n } = useTranslation('settings')
  if (!window || window.unavailable) {
    return (
      <div className="flex items-center justify-between gap-2 py-1">
        <span className="text-foreground text-sm font-medium">{label}</span>
        <span className="text-passive-1 text-sm">{t('adminSubscriptionUsageUnavailable')}</span>
      </div>
    )
  }
  const locale = i18n.resolvedLanguage ?? i18n.language
  const rollOffIn = window.usedTokens > 0 ? formatResetDuration(window.resetsAt, Date.now(), locale) : ''
  const tokens = new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 }).format(
    Math.max(0, Math.round(window.usedTokens)),
  )
  return (
    <div className="flex items-center justify-between gap-2 py-1">
      <span className="text-foreground text-sm font-medium">{label}</span>
      <span className="text-foreground text-sm tabular-nums">
        {t('adminSubscriptionUsageTokenCount', { tokens })}
        {rollOffIn && rollOffIn !== 'now' && (
          <span className="text-passive-1 ms-2">· {t('adminSubscriptionUsageResetIn', { duration: rollOffIn })}</span>
        )}
      </span>
    </div>
  )
}

/**
 * Admin read-only "Subscription usage" card. Surfaces the tokens SRN has METERED
 * LOCALLY for subscription-backed (Codex/ChatGPT) proxy calls over the 5h +
 * weekly rolling windows — for the cross-subscription AGGREGATE and, when
 * MULTIPLE subscriptions are paired, for EACH one individually. Each paired
 * subscription can also be removed here.
 *
 * HONESTY: ChatGPT/Codex subscriptions expose no documented, queryable usage or
 * quota endpoint (rate-limit state only comes back in per-response headers), so
 * this is explicitly SRN-side metering — NOT OpenAI's official remaining quota.
 */
const AdminSubscriptionUsageCard: FunctionComponent<Props> = ({ application, onChange }) => {
  const { t, i18n } = useTranslation('settings')
  const [aggregate, setAggregate] = useState<AssistantSubscriptionUsage | null>(null)
  const [subscriptions, setSubscriptions] = useState<SubscriptionEntry[]>([])
  const [perId, setPerId] = useState<Record<string, AssistantSubscriptionUsage>>({})
  const [available, setAvailable] = useState(true)
  const [error, setError] = useState<{ status?: number }>()
  const [loading, setLoading] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setError(undefined)
    try {
      const response = await application.assistantSubscriptionUsage()
      if (Number(response.status) === 404) {
        setAvailable(false)
        return
      }
      if (!response.ok) {
        setAvailable(true)
        setError({ status: response.status || undefined })
        return
      }
      setAvailable(true)
      setAggregate(response.data ?? null)

      // List every paired subscription, then fetch each one's per-id usage.
      const list = await application.serverGetJsonRequest<{ subscriptions?: SubscriptionEntry[] }>(
        '/v1/assistant/subscription/list',
      )
      const entries = list.ok ? (list.data?.subscriptions ?? []) : []
      setSubscriptions(entries)
      const usageByIdEntries = await Promise.all(
        entries
          .filter((entry) => !entry.legacyInvalidId)
          .map(async (entry) => {
            const usage = await application.serverGetJsonRequest<AssistantSubscriptionUsage>(
              `/v1/assistant/subscription/usage?subscriptionId=${encodeURIComponent(entry.id)}`,
            )
            return [entry.id, usage.ok ? usage.data : {}] as const
          }),
      )
      setPerId(Object.fromEntries(usageByIdEntries))
    } catch {
      setAvailable(true)
      setError({})
    } finally {
      setLoading(false)
    }
  }, [application])

  useEffect(() => {
    void load()
  }, [load])

  const removeOne = useCallback(
    async (id: string) => {
      const entry = subscriptions.find((candidate) => candidate.id === id)
      const count = entry?.referencedByProfiles?.length ?? 0
      const isLegacy = entry?.legacyInvalidId === true
      const confirmText = () => {
        if (entry?.profileReferencesKnown === false) {
          return adminI18n.t('settings:adminSubscriptionUsageUnknownReferencesConfirm')
        }
        if (count > 0) {
          return adminI18n.t('settings:adminSubscriptionUsageReferencesConfirm', { count })
        }
        return adminI18n.t(
          isLegacy ? 'settings:adminSubscriptionUsageLegacyConfirm' : 'settings:adminSubscriptionUsageUnpairConfirm',
        )
      }
      if (
        !(await confirmDialog({
          title: () =>
            adminI18n.t(isLegacy ? 'settings:adminSubscriptionUsageLegacyTitle' : 'settings:codexPairConfirm', {
              id: escapeHtmlString(id),
            }),
          text: confirmText,
          confirmButtonText: () =>
            adminI18n.t(isLegacy ? 'settings:adminSubscriptionUsageLegacyRemove' : 'settings:assistantPairRemove'),
          confirmButtonStyle: 'danger',
        }))
      ) {
        return
      }
      const { ok } = await application.assistantSubscriptionUnpair(id, count > 0, isLegacy ? id : undefined)
      if (ok) {
        addLocalizedToast({ type: ToastType.Success }, () => ({
          message: adminI18n.t('settings:adminSubscriptionUsageUnpaired', { id }),
        }))
        onChange?.()
        await load()
      } else {
        addLocalizedToast({ type: ToastType.Error }, () => ({ message: adminI18n.t('settings:assistantPairRejected') }))
      }
    },
    [application, onChange, load, subscriptions],
  )

  if (!available) {
    return null
  }

  const list = new Intl.ListFormat(i18n.resolvedLanguage ?? i18n.language)
  const fiveHours = t('adminSubscriptionUsageFiveHours', { hours: 5 })
  const sevenDays = t('adminSubscriptionUsageSevenDays', { days: 7 })

  return (
    <PreferencesSegment>
      <div className="border-border rounded border p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Subtitle>{t('adminSubscriptionUsageTitle')}</Subtitle>
          <Button
            label={t(loading ? 'adminLogRefreshing' : 'adminSecurityRefresh')}
            onClick={() => void load()}
            disabled={loading}
          />
        </div>
        <Text className="text-passive-1 mt-1">
          <Trans t={t} i18nKey="adminSubscriptionUsageIntro" />
        </Text>
        {error ? (
          <AdminNotice
            message={
              error.status
                ? t('adminSubscriptionUsageStatusError', { status: error.status })
                : t('adminSubscriptionUsageLoadError')
            }
          />
        ) : (
          <>
            <div className="mt-3">
              <div className="text-foreground text-sm font-semibold">{t('adminSubscriptionUsageAggregate')}</div>
              <div className="divide-border divide-y">
                <WindowRow label={fiveHours} window={aggregate?.tokens?.fiveHour} />
                <WindowRow label={sevenDays} window={aggregate?.tokens?.weekly} />
              </div>
            </div>

            {subscriptions.length > 0 && (
              <div className="mt-4 space-y-3">
                <div className="text-foreground text-sm font-semibold">
                  {t('adminSubscriptionUsagePerSubscription')}
                </div>
                {subscriptions.map((entry) => (
                  <div key={entry.id} className="border-border rounded border p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-foreground text-sm font-medium">
                        <bdi>{entry.id}</bdi>
                        {entry.accountLabel && (
                          <>
                            {' '}
                            · <bdi>{entry.accountLabel}</bdi>
                          </>
                        )}
                        {entry.legacyInvalidId && (
                          <span className="text-danger ms-2">{t('adminSubscriptionUsageLegacyStatus')}</span>
                        )}
                        {entry.needsRepair && (
                          <span className="text-warning ms-2">{t('adminSubscriptionUsageNeedsRepair')}</span>
                        )}
                        {!entry.needsRepair && entry.refreshRetryAt && entry.refreshRetryAt > Date.now() && (
                          <span className="text-warning ms-2">{t('adminSubscriptionUsageRefreshRetry')}</span>
                        )}
                      </span>
                      <Button
                        label={t(entry.legacyInvalidId ? 'adminSubscriptionUsageLegacyRemove' : 'assistantPairRemove')}
                        colorStyle="danger"
                        onClick={() => void removeOne(entry.id)}
                        disabled={loading}
                      />
                    </div>
                    {entry.profileReferencesKnown === false && (
                      <Text className="text-danger mt-1">{t('adminSubscriptionUsageUnknownReferences')}</Text>
                    )}
                    {entry.referencedByProfiles && entry.referencedByProfiles.length > 0 && (
                      <Text className="text-passive-1 mt-1">
                        {t('adminSubscriptionUsageUsedBy', {
                          profiles: list.format(entry.referencedByProfiles.map((profile) => profile.name)),
                        })}
                      </Text>
                    )}
                    <div className="divide-border mt-1 divide-y">
                      <WindowRow label={fiveHours} window={perId[entry.id]?.tokens?.fiveHour} />
                      <WindowRow label={sevenDays} window={perId[entry.id]?.tokens?.weekly} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </PreferencesSegment>
  )
}

export default AdminSubscriptionUsageCard
