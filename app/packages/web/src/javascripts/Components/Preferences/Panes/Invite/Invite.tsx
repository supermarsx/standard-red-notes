import { FunctionComponent, useCallback, useEffect, useId, useMemo, useState } from 'react'
import { observer } from 'mobx-react-lite'
import { ToastType } from '@standardrednotes/toast'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'
import appI18n from '@/Internationalization/i18n'
import { confirmDialog } from '@standardrednotes/ui-services'
import { getErrorFromErrorResponse, isErrorResponse } from '@standardrednotes/snjs'
import { useTranslation } from 'react-i18next'

import { WebApplication } from '@/Application/WebApplication'
import { Subtitle, Text, Title } from '@/Components/Preferences/PreferencesComponents/Content'
import PreferencesGroup from '@/Components/Preferences/PreferencesComponents/PreferencesGroup'
import PreferencesPane from '@/Components/Preferences/PreferencesComponents/PreferencesPane'
import PreferencesSegment from '@/Components/Preferences/PreferencesComponents/PreferencesSegment'
import HorizontalSeparator from '@/Components/Shared/HorizontalSeparator'
import Button from '@/Components/Button/Button'
import Spinner from '@/Components/Spinner/Spinner'
import {
  activeInviteLinkCount,
  buildCreateInviteBody,
  CreateInviteForm,
  emptyCreateInviteForm,
  formatInviteLinkDate,
  inviteLinkAbsoluteUrl,
  inviteLinkStatusChipClass,
  inviteLinkUsesLabel,
  MAX_INVITE_EXPIRY_HOURS,
  MAX_INVITE_USES,
  parseCreatedInviteLink,
  parseSelfServeInviteState,
  SelfServeInviteLinkView,
  SelfServeInviteState,
  InviteLinkStatus,
} from './inviteLinks'

type Props = {
  application: WebApplication
}

const originForInviteLinks = (): string => (typeof window !== 'undefined' ? window.location.origin : '')
const inviteStatusKeys = {
  active: 'adminSignupActive',
  exhausted: 'adminSignupExhausted',
  expired: 'adminSignupExpired',
  revoked: 'adminSignupRevoked',
} as const satisfies Record<InviteLinkStatus, string>

/**
 * Standard Red Notes: user-facing SELF-SERVE Invite pane (t69 §7.5). A normal
 * user mints their OWN invite links, within the server's per-user quota
 * (`registration.invitesPerUser`; 0 = self-serve disabled, in which case this
 * pane is not registered in the menu). Shows the quota used/total + how many
 * people the user has invited, a create form (max uses / expiry / label — NO
 * role or domain fields, because a user link can never carry a privilege
 * override; the auth server enforces that guard), and the user's own active
 * links with revoke.
 *
 * The raw invite token is returned EXACTLY ONCE at creation — the list never
 * carries it — so the shareable URL + copy button appear only in the one-time
 * "just created" panel, not on the existing-links rows.
 */
const Invite: FunctionComponent<Props> = ({ application }: Props) => {
  const { t, i18n } = useTranslation(['settings', 'common'])
  const locale = i18n.resolvedLanguage
  const maxUsesHelpId = useId()
  const expiryHelpId = useId()
  const [state, setState] = useState<SelfServeInviteState>({ enabled: true, links: [], invitedCount: 0 })
  const [loading, setLoading] = useState(true)
  const [form, setForm] = useState<CreateInviteForm>(emptyCreateInviteForm)
  const [creating, setCreating] = useState(false)
  const [revokingUuid, setRevokingUuid] = useState<string | undefined>(undefined)
  const [justCreatedUrl, setJustCreatedUrl] = useState<string | undefined>(undefined)

  const loadLinks = useCallback(async () => {
    setLoading(true)
    try {
      const response = await application.legacyApi.listMyInviteLinks()
      setState(parseSelfServeInviteState(response))
    } catch (error) {
      console.error(error)
    } finally {
      setLoading(false)
    }
  }, [application])

  useEffect(() => {
    void loadLinks()
  }, [loadLinks])

  const activeCount = useMemo(() => activeInviteLinkCount(state.links), [state.links])
  const quota = state.invitesPerUser
  const quotaReached = quota !== undefined && activeCount >= quota

  const updateForm = useCallback((patch: Partial<CreateInviteForm>) => {
    setForm((prev) => ({ ...prev, ...patch }))
  }, [])

  const handleCreate = useCallback(async () => {
    const built = buildCreateInviteBody(form)
    if (!built.ok) {
      addLocalizedToast({ type: ToastType.Error }, () => ({
        message: appI18n.t(`settings:${built.error}`, { maxUses: MAX_INVITE_USES, maxHours: MAX_INVITE_EXPIRY_HOURS }),
      }))
      return
    }

    setCreating(true)
    try {
      const response = await application.legacyApi.createMyInviteLink(built.value)
      const created = parseCreatedInviteLink(response)
      if (!created) {
        const quotaRejected =
          isErrorResponse(response) &&
          getErrorFromErrorResponse(response).message.startsWith('You have reached your invite limit (')
        addLocalizedToast({ type: ToastType.Error }, () => ({
          message: appI18n.t(quotaRejected ? 'settings:inviteQuotaReached' : 'settings:adminSignupInviteCreateFailed'),
        }))
        if (quotaRejected) {
          await loadLinks()
        }
        return
      }

      const url = inviteLinkAbsoluteUrl(originForInviteLinks(), created.path)
      setJustCreatedUrl(url)
      setForm(emptyCreateInviteForm())
      addLocalizedToast({ type: ToastType.Success }, () => ({
        message: appI18n.t('settings:adminSignupInviteCreated'),
      }))
      await loadLinks()
    } catch (error) {
      console.error(error)
      addLocalizedToast({ type: ToastType.Error }, () => ({
        message: appI18n.t('settings:adminSignupInviteCreateFailed'),
      }))
    } finally {
      setCreating(false)
    }
  }, [application, form, loadLinks])

  const handleCopy = useCallback(async (url: string) => {
    try {
      await navigator.clipboard.writeText(url)
      addLocalizedToast({ type: ToastType.Success }, () => ({ message: appI18n.t('settings:adminSignupInviteCopied') }))
    } catch {
      addLocalizedToast({ type: ToastType.Error }, () => ({
        message: appI18n.t('settings:adminSignupInviteCopyFailed'),
      }))
    }
  }, [])

  const handleRevoke = useCallback(
    async (link: SelfServeInviteLinkView) => {
      const confirmed = await confirmDialog({
        text: () => i18n.t('settings:adminSignupRevokePrompt'),
        title: () => i18n.t('settings:adminSignupRevokeTitle'),
        confirmButtonText: () => i18n.t('settings:adminSignupRevoke'),
      })
      if (!confirmed) {
        return
      }

      setRevokingUuid(link.uuid)
      try {
        const response = await application.legacyApi.revokeMyInviteLink(link.uuid)
        if (isErrorResponse(response)) {
          addLocalizedToast({ type: ToastType.Error }, () => ({
            message: appI18n.t('settings:adminSignupInviteRevokeFailed'),
          }))
          return
        }
        addLocalizedToast({ type: ToastType.Success }, () => ({
          message: appI18n.t('settings:adminSignupInviteRevoked'),
        }))
        await loadLinks()
      } catch (error) {
        console.error(error)
        addLocalizedToast({ type: ToastType.Error }, () => ({
          message: appI18n.t('settings:adminSignupInviteRevokeFailed'),
        }))
      } finally {
        setRevokingUuid(undefined)
      }
    },
    [application, loadLinks, i18n],
  )

  // Defensive: the pane is only registered in the menu when self-serve is enabled,
  // but a stale deep-link could still mount it. Show a plain message rather than an
  // empty pane if the server reports the feature off.
  if (!loading && !state.enabled) {
    return (
      <PreferencesPane>
        <PreferencesGroup>
          <PreferencesSegment>
            <Title>{t('inviteFriends')}</Title>
            <Text className="mt-2">{t('inviteUnavailable')}</Text>
          </PreferencesSegment>
        </PreferencesGroup>
      </PreferencesPane>
    )
  }

  return (
    <PreferencesPane>
      <PreferencesGroup>
        <PreferencesSegment>
          <Title>{t('inviteFriends')}</Title>
          <Text>{t('inviteDescription')}</Text>

          <HorizontalSeparator classes="my-4" />

          <Subtitle>{t('inviteQuota')}</Subtitle>
          <Text className="mt-1">
            {quota === undefined
              ? t('inviteActiveCount', { activeCount })
              : t('inviteQuotaCount', { activeCount, quota })}
          </Text>
          {quotaReached && <Text className="mt-1">{t('inviteQuotaReached')}</Text>}
          <Text className="text-passive-1 mt-1">{t('invitePeopleCount', { total: state.invitedCount })}</Text>
        </PreferencesSegment>
      </PreferencesGroup>

      <PreferencesGroup>
        <PreferencesSegment>
          <Subtitle>{t('adminSignupCreateInviteHeading')}</Subtitle>
          <Text className="mt-1">{t('inviteCreateHelp')}</Text>

          <div className="mt-3 flex flex-col gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-sm font-medium lg:text-xs">{t('adminSignupMaxUses')}</span>
              <input
                type="number"
                className="border-border bg-default w-32 rounded border px-2 py-1.5 text-sm"
                min={1}
                step={1}
                value={form.maxUses}
                aria-label={t('adminSignupMaxUses')}
                aria-describedby={maxUsesHelpId}
                onChange={(event) => updateForm({ maxUses: event.target.value })}
              />
              <span id={maxUsesHelpId} className="text-passive-1 text-xs">
                {t('inviteMaxUsesHelp', { maxUses: MAX_INVITE_USES })}
              </span>
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-sm font-medium lg:text-xs">{t('adminSignupInviteExpiry')}</span>
              <input
                type="number"
                className="border-border bg-default w-32 rounded border px-2 py-1.5 text-sm"
                min={1}
                step={1}
                value={form.expiresInHours}
                placeholder={t('never')}
                aria-label={t('adminSignupInviteExpiry')}
                aria-describedby={expiryHelpId}
                onChange={(event) => updateForm({ expiresInHours: event.target.value })}
              />
              <span id={expiryHelpId} className="text-passive-1 text-xs">
                {t('inviteExpiryHelp', { maxHours: MAX_INVITE_EXPIRY_HOURS })}
              </span>
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-sm font-medium lg:text-xs">{t('adminSignupInviteLabel')}</span>
              <input
                type="text"
                className="border-border bg-default w-full max-w-sm rounded border px-2 py-1.5 text-sm"
                value={form.label}
                placeholder={t('inviteLabelExample')}
                aria-label={t('adminSignupInviteLabel')}
                onChange={(event) => updateForm({ label: event.target.value })}
              />
            </label>
          </div>

          <Button
            className="mt-3"
            label={t(creating ? 'adminSignupCreating' : 'adminSignupCreateInvite')}
            primary
            disabled={creating || quotaReached}
            disabledReason={quotaReached ? t('inviteQuotaReached') : undefined}
            onClick={handleCreate}
          />

          {justCreatedUrl && (
            <div className="border-info bg-info-faded mt-3 rounded border border-solid p-3">
              <Text className="font-semibold">{t('adminSignupCopyOnce')}</Text>
              <Text className="text-passive-1 mt-1">{t('inviteCopyOnceHelp')}</Text>
              <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center">
                <code
                  dir="ltr"
                  className="bg-passive-4 min-w-0 flex-1 truncate rounded px-2 py-1.5 text-xs"
                  title={justCreatedUrl}
                >
                  {justCreatedUrl}
                </code>
                <Button
                  className="flex-shrink-0"
                  label={t('adminSignupCopyUrl')}
                  small
                  onClick={() => handleCopy(justCreatedUrl)}
                />
              </div>
            </div>
          )}
        </PreferencesSegment>
      </PreferencesGroup>

      <PreferencesGroup>
        <PreferencesSegment>
          <Subtitle>{t('inviteList')}</Subtitle>
          {loading && <Spinner className="mt-2 h-4 w-4" label={t('common:loading')} />}
          {!loading && state.links.length === 0 && <Text className="mt-2">{t('adminSignupNoInviteLinks')}</Text>}
          {!loading && state.links.length > 0 && (
            <div className="divide-border mt-2 flex flex-col divide-y">
              {state.links.map((link) => (
                <div key={link.uuid} className="flex items-center justify-between gap-3 py-2">
                  <div className="flex min-w-0 flex-col">
                    <span className="truncate text-sm font-medium lg:text-xs" title={link.label ?? undefined}>
                      <bdi>{link.label?.trim() ? link.label : t('inviteLinkDefaultLabel')}</bdi>
                    </span>
                    <span className="text-passive-1 truncate text-xs">
                      {t('inviteLinkDetails', {
                        uses: inviteLinkUsesLabel(link.usedCount, link.maxUses, locale),
                        created: formatInviteLinkDate(link.createdAt, '—', locale),
                        expires: link.expiresAt ? formatInviteLinkDate(link.expiresAt, '—', locale) : t('never'),
                      })}
                    </span>
                  </div>
                  <div className="flex flex-shrink-0 items-center gap-2">
                    <span
                      className={`rounded px-2 py-0.5 text-xs font-medium ${inviteLinkStatusChipClass(link.status)}`}
                    >
                      {t(inviteStatusKeys[link.status])}
                    </span>
                    {link.status === 'active' && (
                      <Button
                        label={t('adminSignupRevoke')}
                        small
                        disabled={revokingUuid === link.uuid}
                        onClick={() => handleRevoke(link)}
                      />
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </PreferencesSegment>
      </PreferencesGroup>
    </PreferencesPane>
  )
}

export default observer(Invite)
