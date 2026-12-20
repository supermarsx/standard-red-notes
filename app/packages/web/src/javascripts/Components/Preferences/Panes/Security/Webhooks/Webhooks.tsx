import { confirmDialog } from '@standardrednotes/ui-services'
import { FunctionComponent, useCallback, useEffect, useMemo, useState } from 'react'
import { observer } from 'mobx-react-lite'
import { isErrorResponse } from '@standardrednotes/snjs'
import { ToastType } from '@standardrednotes/toast'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'
import appI18n from '@/Internationalization/i18n'
import { Trans, useTranslation } from 'react-i18next'

import { WebApplication } from '@/Application/WebApplication'
import { Subtitle, Text } from '@/Components/Preferences/PreferencesComponents/Content'
import PreferencesGroup from '@/Components/Preferences/PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '@/Components/Preferences/PreferencesComponents/PreferencesSegment'
import { CredentialTable, CredentialPage } from '../CredentialViews'
import Button from '@/Components/Button/Button'
import Checkbox from '@/Components/Checkbox/Checkbox'
import Switch from '@/Components/Switch/Switch'
import DecoratedInput from '@/Components/Input/DecoratedInput'
import Spinner from '@/Components/Spinner/Spinner'
import CopyButton from '../TwoFactorAuth/CopyButton'

type Props = {
  application: WebApplication
}

type View = { page: 'list' } | { page: 'create' } | { page: 'secret'; secret: string } | { page: 'manage'; id: string }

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
  const [view, setView] = useState<View>({ page: 'list' })
  const [query, setQuery] = useState('')

  const showList = () => {
    setView({ page: 'list' })
    setTargetUrl('')
    setSelectedEvents([])
    setGlobal(false)
  }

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
      setView({ page: 'secret', secret })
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
        setWebhooks((current) => current.filter((hook) => hook.uuid !== webhookId))
        setView((current) => (current.page === 'manage' && current.id === webhookId ? { page: 'list' } : current))
        await loadWebhooks()
      } catch (error) {
        console.error(error)
        addLocalizedToast({ type: ToastType.Error }, () => ({ message: appI18n.t('settings:webhookDeleteFailed') }))
      }
    },
    [application, loadWebhooks],
  )

  if (view.page === 'secret') {
    return (
      <PreferencesGroup>
        <CredentialPage key="secret" title={t('webhookCopySecret')} onBack={showList}>
          <div className="border-warning bg-warning-faded mt-3 rounded border border-solid p-3">
            <Text className="mb-2">
              <Trans
                t={t}
                i18nKey="webhookCopySecretHelp"
                components={{ headerName: <code dir="ltr">X-SRN-Signature</code> }}
              />
            </Text>
            <div className="flex flex-row items-center gap-2">
              <code dir="ltr" className="bg-contrast rounded px-2 py-1 text-sm break-all select-text">
                {view.secret}
              </code>
              <CopyButton copyValue={view.secret} />
            </div>
            <Button className="mt-3" label={t('common:done')} onClick={showList} />
          </div>
        </CredentialPage>
      </PreferencesGroup>
    )
  }

  if (view.page === 'create') {
    return (
      <PreferencesGroup>
        <CredentialPage title={t('webhookCreate')} onBack={showList}>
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
        </CredentialPage>
      </PreferencesGroup>
    )
  }

  const details = (hook: Webhook) => {
    const created = new Date(hook.createdAt)
    const date = Number.isFinite(created.getTime()) ? created.toLocaleString(locale) : t('sharing:permission_unknown')
    const codes = hook.events.map((event) => `\u2066${event}\u2069`)
    const events = codes.length ? (eventList?.format(codes) ?? codes.join(', ')) : t('webhookNoEvents')
    const status = t(hook.enabled ? 'common:enabled' : 'common:disabled')
    const scope = hook.userUuid === null ? t('webhookGlobal') : ''
    return { date, events, status, scope }
  }

  const selected = view.page === 'manage' ? webhooks.find((hook) => hook.uuid === view.id) : undefined
  if (selected) {
    const { date, events, status, scope } = details(selected)
    return (
      <PreferencesGroup>
        <CredentialPage title={t('webhookTitle')} onBack={showList}>
          <div className="flex flex-col gap-3">
            <div>
              <Subtitle>{t('webhookTargetUrl')}</Subtitle>
              <bdi dir="ltr" className="break-all">
                {selected.targetUrl}
              </bdi>
            </div>
            <div>
              <Subtitle>{t('webhookEvents')}</Subtitle>
              <Text className="break-words">{events}</Text>
            </div>
            <Text>{[scope, status, t('webhookCreatedOn', { date })].filter(Boolean).join(' · ')}</Text>
            <div>
              <Button label={t('common:delete')} onClick={() => handleDelete(selected.uuid)} />
            </div>
          </div>
        </CredentialPage>
      </PreferencesGroup>
    )
  }

  return (
    <PreferencesGroup>
      <PreferencesSegment classes="mb-4">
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
        {loading && <Spinner className="mt-2 h-4 w-4" label={t('common:loading')} />}
        {!loading && loadFailed && (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {webhooks.length > 0 && <Text>{t('webhookLoadFailed')}</Text>}
            <Button label={t('brandingRetry')} onClick={loadWebhooks} />
          </div>
        )}
      </PreferencesSegment>
      {!loading && (
        <CredentialTable
          title={t('webhookList')}
          createLabel={t('webhookCreate')}
          onCreate={() => setView({ page: 'create' })}
          query={query}
          onQueryChange={setQuery}
          columns={[t('webhookTargetUrl'), t('webhookEvents'), t('indexingStatus'), t('conflictCreated')]}
          rows={webhooks.map((hook) => {
            // Endpoint paths and query parameters can be bearer credentials.
            const label = isValidHttpUrl(hook.targetUrl)
              ? new URL(hook.targetUrl).origin
              : t('sharing:permission_unknown')
            const { date, events, status, scope } = details(hook)
            return {
              id: hook.uuid,
              label,
              cells: [
                <bdi key="url" dir="ltr" className="break-all">
                  {label}
                </bdi>,
                events,
                [status, scope].filter(Boolean).join(' · '),
                date,
              ],
              searchText: [label, ...hook.events, events, status, scope, date].join(' '),
            }
          })}
          onManage={(id) => setView({ page: 'manage', id })}
          empty={loadFailed ? t('webhookLoadFailed') : t('webhookEmpty')}
        />
      )}
    </PreferencesGroup>
  )
}

export default observer(Webhooks)
