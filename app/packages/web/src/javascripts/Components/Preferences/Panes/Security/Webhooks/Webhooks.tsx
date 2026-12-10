import { confirmDialog } from '@standardnotes/ui-services'
import { FunctionComponent, useCallback, useEffect, useMemo, useState } from 'react'
import { observer } from 'mobx-react-lite'
import { isErrorResponse } from '@standardnotes/snjs'
import { ToastType } from '@standardnotes/toast'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'
import appI18n from '@/Internationalization/i18n'
import { Trans, useTranslation } from 'react-i18next'

import { WebApplication } from '@/Application/WebApplication'
import { Subtitle, Text, Title } from '@/Components/Preferences/PreferencesComponents/Content'
import PreferencesGroup from '@/Components/Preferences/PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '@/Components/Preferences/PreferencesComponents/PreferencesSegment'
import HorizontalSeparator from '@/Components/Shared/HorizontalSeparator'
import Button from '@/Components/Button/Button'
import Checkbox from '@/Components/Checkbox/Checkbox'
import Switch from '@/Components/Switch/Switch'
import DecoratedInput from '@/Components/Input/DecoratedInput'
import Spinner from '@/Components/Spinner/Spinner'
import CopyButton from '../TwoFactorAuth/CopyButton'

type Props = {
  application: WebApplication
}

type Webhook = {
  uuid: string
  // null => global webhook (fires for all users); only admins can create these.
  userUuid: string | null
  targetUrl: string
  events: string[]
  enabled: boolean
  createdAt: string
}

// Fallback catalogue matching the server's WebhookEvent.ts. The list endpoint
// also returns `availableEvents`, which is preferred at runtime so the UI stays
// in sync with the server; this constant is only used until that arrives and to
// provide human-friendly labels.
const EVENT_DESCRIPTION_KEYS = new Map<string, string>([
  ['item.created', 'webhookItemCreated'],
  ['item.updated', 'webhookItemUpdated'],
  ['item.deleted', 'webhookItemDeleted'],
  ['user.login', 'webhookUserLogin'],
  ['session.revoked', 'webhookSessionRevoked'],
  ['admin.action', 'webhookAdminAction'],
])
const KNOWN_WEBHOOK_EVENTS = Array.from(EVENT_DESCRIPTION_KEYS.keys())

const isValidHttpUrl = (value: string): boolean => {
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}

const Webhooks: FunctionComponent<Props> = ({ application }: Props) => {
  const { t, i18n } = useTranslation(['settings', 'common', 'sharing'])
  const isAdmin = application.featuresController.isAdminUser()
  const locale = i18n.resolvedLanguage
  const eventList = useMemo(
    () => (typeof Intl.ListFormat === 'function' ? new Intl.ListFormat(locale, { type: 'unit' }) : undefined),
    [locale],
  )

  const [webhooks, setWebhooks] = useState<Webhook[]>([])
  const [availableEvents, setAvailableEvents] = useState<string[]>(KNOWN_WEBHOOK_EVENTS)
  const [loading, setLoading] = useState(false)
  const [loadFailed, setLoadFailed] = useState(false)
  const [targetUrl, setTargetUrl] = useState('')
  const [selectedEvents, setSelectedEvents] = useState<string[]>([])
  const [global, setGlobal] = useState(false)
  const [creating, setCreating] = useState(false)
  const [createdSecret, setCreatedSecret] = useState<string | null>(null)

  const loadWebhooks = useCallback(async () => {
    setLoading(true)
    setLoadFailed(false)
    try {
      const response = await application.legacyApi.listWebhooks()
      if (isErrorResponse(response)) {
        setLoadFailed(true)
        return
      }
      const data = (response as { data?: { webhooks?: Webhook[]; availableEvents?: string[] } }).data
      setWebhooks(data?.webhooks ?? [])
      if (data?.availableEvents && data.availableEvents.length > 0) {
        setAvailableEvents(data.availableEvents)
      }
    } catch (error) {
      console.error(error)
      setLoadFailed(true)
    } finally {
      setLoading(false)
    }
  }, [application])

  useEffect(() => {
    void loadWebhooks()
  }, [loadWebhooks])

  const toggleEvent = useCallback((event: string) => {
    setSelectedEvents((current) => {
      return current.includes(event) ? current.filter((name) => name !== event) : [...current, event]
    })
  }, [])

  const handleCreate = useCallback(async () => {
    const trimmed = targetUrl.trim()
    if (!isValidHttpUrl(trimmed)) {
      addLocalizedToast({ type: ToastType.Error }, () => ({ message: appI18n.t('settings:webhookInvalidUrl') }))
      return
    }
    if (selectedEvents.length === 0) {
      addLocalizedToast({ type: ToastType.Error }, () => ({ message: appI18n.t('settings:webhookMissingEvents') }))
      return
    }

    setCreating(true)
    try {
      const response = await application.legacyApi.createWebhook({
        targetUrl: trimmed,
        events: selectedEvents,
        global: isAdmin && global ? true : undefined,
      })

      if (isErrorResponse(response)) {
        const key = response.status === 400 ? 'webhookCreateInvalid' : 'webhookCreateFailed'
        addLocalizedToast({ type: ToastType.Error }, () => ({ message: appI18n.t(`settings:${key}`) }))
        return
      }

      const data = (response as { data?: { secret?: string } }).data
      const secret = data?.secret
      if (!secret) {
        addLocalizedToast({ type: ToastType.Error }, () => ({ message: appI18n.t('settings:webhookMissingSecret') }))
        return
      }

      // The HMAC secret is returned exactly once and never again; show it now.
      setCreatedSecret(secret)
      setTargetUrl('')
      setSelectedEvents([])
      setGlobal(false)
      await loadWebhooks()
    } catch (error) {
      console.error(error)
      addLocalizedToast({ type: ToastType.Error }, () => ({ message: appI18n.t('settings:webhookCreateFailed') }))
    } finally {
      setCreating(false)
    }
  }, [application, targetUrl, selectedEvents, global, isAdmin, loadWebhooks])

  const handleDelete = useCallback(
    async (webhookId: string) => {
      const confirmed = await confirmDialog({
        text: () => appI18n.t('settings:webhookDeletePrompt'),
        title: () => appI18n.t('settings:webhookDeleteTitle'),
        confirmButtonText: () => appI18n.t('common:delete'),
      })
      if (!confirmed) {
        return
      }

      try {
        const response = await application.legacyApi.deleteWebhook(webhookId)
        if (isErrorResponse(response)) {
          addLocalizedToast({ type: ToastType.Error }, () => ({ message: appI18n.t('settings:webhookDeleteFailed') }))
          return
        }
        await loadWebhooks()
      } catch (error) {
        console.error(error)
        addLocalizedToast({ type: ToastType.Error }, () => ({ message: appI18n.t('settings:webhookDeleteFailed') }))
      }
    },
    [application, loadWebhooks],
  )

  return (
    <PreferencesGroup>
      <PreferencesSegment>
        <Title>{t('webhookTitle')}</Title>
        <Text>{t('webhookDescription')}</Text>
        <Text className="mt-2">
          <Trans
            t={t}
            i18nKey="webhookSignatureHelp"
            components={{
              headerName: <code dir="ltr">X-SRN-Signature</code>,
              signatureFormat: <code dir="ltr">{'sha256=<hex>'}</code>,
            }}
          />
        </Text>
      </PreferencesSegment>

      <HorizontalSeparator classes="my-4" />

      <PreferencesSegment>
        <Subtitle>{t('webhookCreate')}</Subtitle>
        <div className="mt-2 flex flex-col gap-2">
          <DecoratedInput
            aria-label={t('webhookTargetUrl')}
            placeholder={t('webhookTargetUrl')}
            className={{ input: 'text-start [direction:ltr]' }}
            value={targetUrl}
            onChange={(value) => setTargetUrl(value)}
            disabled={creating}
          />

          <div className="mt-1 flex flex-col">
            <Subtitle>{t('webhookEvents')}</Subtitle>
            <Text className="mb-2">{t('webhookEventsHelp')}</Text>
            {availableEvents.map((event) => {
              const description = EVENT_DESCRIPTION_KEYS.get(event)
              return (
                <Checkbox
                  key={event}
                  name={`webhook-event-${event}`}
                  label={
                    description
                      ? t('webhookEventLabel', { event: `\u2066${event}\u2069`, description: t(description) })
                      : event
                  }
                  checked={selectedEvents.includes(event)}
                  onChange={() => toggleEvent(event)}
                  disabled={creating}
                />
              )
            })}
          </div>

          {isAdmin && (
            <div className="mt-2 flex items-center justify-between gap-2">
              <div className="flex flex-col">
                <Subtitle>{t('webhookGlobal')}</Subtitle>
                <Text>{t('webhookGlobalHelp')}</Text>
              </div>
              <Switch aria-label={t('webhookGlobal')} checked={global} onChange={setGlobal} disabled={creating} />
            </div>
          )}

          <div>
            <Button label={t('common:create')} primary disabled={creating} onClick={handleCreate} />
          </div>
        </div>

        {createdSecret && (
          <div className="border-warning bg-warning-faded mt-3 rounded border border-solid p-3">
            <Subtitle className="text-warning">{t('webhookCopySecret')}</Subtitle>
            <Text className="mb-2">
              <Trans
                t={t}
                i18nKey="webhookCopySecretHelp"
                components={{ headerName: <code dir="ltr">X-SRN-Signature</code> }}
              />
            </Text>
            <div className="flex flex-row items-center gap-2">
              <code dir="ltr" className="bg-contrast rounded px-2 py-1 text-sm break-all select-text">
                {createdSecret}
              </code>
              <CopyButton copyValue={createdSecret} />
            </div>
            <Button className="mt-3" label={t('common:done')} onClick={() => setCreatedSecret(null)} />
          </div>
        )}
      </PreferencesSegment>

      <HorizontalSeparator classes="my-4" />

      <PreferencesSegment>
        <Subtitle>{t('webhookList')}</Subtitle>
        {loading && <Spinner className="mt-2 h-4 w-4" label={t('common:loading')} />}
        {!loading && loadFailed && (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Text>{t('webhookLoadFailed')}</Text>
            <Button label={t('brandingRetry')} onClick={loadWebhooks} />
          </div>
        )}
        {!loading && !loadFailed && webhooks.length === 0 && <Text className="mt-2">{t('webhookEmpty')}</Text>}
        {!loading &&
          webhooks.map((webhook) => {
            const created = new Date(webhook.createdAt)
            const createdText = Number.isFinite(created.getTime())
              ? created.toLocaleString(locale)
              : t('sharing:permission_unknown')
            const eventCodes = webhook.events.map((event) => `\u2066${event}\u2069`)
            const events = eventList?.format(eventCodes) ?? eventCodes.join(', ')
            return (
              <div
                key={webhook.uuid}
                className="border-border mt-2 flex flex-col gap-2 rounded border border-solid p-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex min-w-0 flex-col">
                  <span className="text-base font-medium break-all lg:text-sm">
                    <bdi dir="ltr">{webhook.targetUrl}</bdi>
                  </span>
                  <span className="text-passive-0 text-sm break-words lg:text-xs">
                    {webhook.events.length > 0 ? events : t('webhookNoEvents')}
                  </span>
                  <span className="text-passive-0 text-sm break-words lg:text-xs">
                    {[
                      webhook.userUuid === null ? t('webhookGlobal') : undefined,
                      t(webhook.enabled ? 'common:enabled' : 'common:disabled'),
                      t('webhookCreatedOn', { date: createdText }),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </div>
                <Button
                  className="flex-shrink-0"
                  label={t('common:delete')}
                  onClick={() => handleDelete(webhook.uuid)}
                />
              </div>
            )
          })}
      </PreferencesSegment>
    </PreferencesGroup>
  )
}

export default observer(Webhooks)
