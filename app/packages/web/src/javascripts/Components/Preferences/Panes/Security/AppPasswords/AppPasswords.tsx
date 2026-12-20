import { confirmDialog } from '@standardrednotes/ui-services'
import { FunctionComponent, useCallback, useEffect, useState } from 'react'
import { observer } from 'mobx-react-lite'
import { isErrorResponse } from '@standardrednotes/snjs'
import { ToastType } from '@standardrednotes/toast'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'
import appI18n from '@/Internationalization/i18n'
import { useTranslation } from 'react-i18next'

import { WebApplication } from '@/Application/WebApplication'
import { Subtitle, Text } from '@/Components/Preferences/PreferencesComponents/Content'
import PreferencesGroup from '@/Components/Preferences/PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '@/Components/Preferences/PreferencesComponents/PreferencesSegment'
import { CredentialTable, CredentialPage } from '../CredentialViews'
import Button from '@/Components/Button/Button'
import DecoratedInput from '@/Components/Input/DecoratedInput'
import Spinner from '@/Components/Spinner/Spinner'
import CopyButton from '../TwoFactorAuth/CopyButton'

type Props = {
  application: WebApplication
}

type AppPassword = {
  uuid: string
  label: string
  createdAt: string
  lastUsedAt: string | null
  expiresAt: string | null
  revokedAt: string | null
  expired: boolean
  revoked: boolean
}

type View =
  { page: 'list' } | { page: 'create' } | { page: 'secret'; password: string } | { page: 'manage'; id: string }

const EXPIRY_DAYS = [7, 30, 90] as const

const AppPasswords: FunctionComponent<Props> = ({ application }: Props) => {
  const { t, i18n } = useTranslation(['settings', 'common'])
  const [appPasswords, setAppPasswords] = useState<AppPassword[]>([])
  const [loading, setLoading] = useState(true)
  const [label, setLabel] = useState('')
  const [expiresInDays, setExpiresInDays] = useState<number | null>(null)
  const [creating, setCreating] = useState(false)
  const [view, setView] = useState<View>({ page: 'list' })
  const [query, setQuery] = useState('')
  const [loadFailed, setLoadFailed] = useState(false)
  const expiryDuration = new Intl.NumberFormat(i18n.resolvedLanguage, {
    style: 'unit',
    unit: 'day',
    unitDisplay: 'long',
  })

  const formatDate = (value: string | null): string => {
    if (!value) {
      return t('never')
    }
    const date = new Date(value)
    return Number.isNaN(date.getTime()) ? t('appPasswordUnknownDate') : date.toLocaleString(i18n.resolvedLanguage)
  }

  const statusLabel = (password: AppPassword): string => {
    if (password.revoked) {
      return password.revokedAt
        ? t('appPasswordRevokedOn', { date: formatDate(password.revokedAt) })
        : t('appPasswordRevoked')
    }
    if (password.expired) {
      return password.expiresAt
        ? t('appPasswordExpiredOn', { date: formatDate(password.expiresAt) })
        : t('appPasswordExpired')
    }
    return password.expiresAt
      ? t('appPasswordExpiresOn', { date: formatDate(password.expiresAt) })
      : t('appPasswordActive')
  }

  const loadAppPasswords = useCallback(async () => {
    setLoading(true)
    setLoadFailed(false)
    try {
      const response = await application.legacyApi.listAppPasswords()
      if (isErrorResponse(response)) {
        setLoadFailed(true)
      } else {
        const data = (response as { data?: { appPasswords?: AppPassword[] } }).data
        setAppPasswords(data?.appPasswords ?? [])
      }
    } catch (error) {
      console.error(error)
      setLoadFailed(true)
    } finally {
      setLoading(false)
    }
  }, [application])

  useEffect(() => {
    void loadAppPasswords()
  }, [loadAppPasswords])

  const handleCreate = useCallback(async () => {
    const trimmed = label.trim()
    if (trimmed.length === 0) {
      addLocalizedToast({ type: ToastType.Error }, () => ({ message: appI18n.t('settings:appPasswordMissingLabel') }))
      return
    }
    if (trimmed.length > 255) {
      addLocalizedToast({ type: ToastType.Error }, () => ({
        message: appI18n.t('settings:appPasswordLabelTooLong', { limit: 255 }),
      }))
      return
    }

    setCreating(true)
    try {
      const response = await application.legacyApi.createAppPassword(trimmed, expiresInDays)
      if (isErrorResponse(response)) {
        addLocalizedToast({ type: ToastType.Error }, () => ({ message: appI18n.t('settings:appPasswordCreateFailed') }))
        return
      }

      const data = (response as { data?: { password?: string } }).data
      if (!data?.password) {
        addLocalizedToast({ type: ToastType.Error }, () => ({ message: appI18n.t('settings:appPasswordCreateFailed') }))
        return
      }
      setView({ page: 'secret', password: data.password })
      setLabel('')
      setExpiresInDays(null)
      void loadAppPasswords()
    } catch (error) {
      console.error(error)
      addLocalizedToast({ type: ToastType.Error }, () => ({ message: appI18n.t('settings:appPasswordCreateFailed') }))
    } finally {
      setCreating(false)
    }
  }, [application, label, expiresInDays, loadAppPasswords])

  const handleRevoke = useCallback(
    async (appPasswordId: string) => {
      const confirmed = await confirmDialog({
        text: () => appI18n.t('settings:appPasswordRevokeConfirm'),
        title: () => appI18n.t('settings:appPasswordRevokeTitle'),
        confirmButtonText: () => appI18n.t('settings:appPasswordRevoke'),
      })
      if (!confirmed) {
        return
      }

      try {
        const response = await application.legacyApi.revokeAppPassword(appPasswordId)
        if (isErrorResponse(response)) {
          addLocalizedToast({ type: ToastType.Error }, () => ({
            message: appI18n.t('settings:appPasswordRevokeFailed'),
          }))
          return
        }
        setView((current) => (current.page === 'manage' && current.id === appPasswordId ? { page: 'list' } : current))
        await loadAppPasswords()
      } catch (error) {
        console.error(error)
        addLocalizedToast({ type: ToastType.Error }, () => ({ message: appI18n.t('settings:appPasswordRevokeFailed') }))
      }
    },
    [application, loadAppPasswords],
  )

  const handleDeletePermanently = useCallback(
    async (appPasswordId: string) => {
      const confirmed = await confirmDialog({
        text: () => appI18n.t('settings:appPasswordDeleteConfirm'),
        title: () => appI18n.t('common:deletePermanently'),
        confirmButtonText: () => appI18n.t('common:delete'),
      })
      if (!confirmed) {
        return
      }

      try {
        const response = await application.legacyApi.deleteAppPassword(appPasswordId)
        if (isErrorResponse(response)) {
          addLocalizedToast({ type: ToastType.Error }, () => ({
            message: appI18n.t('settings:appPasswordDeleteFailed'),
          }))
          return
        }
        setView((current) => (current.page === 'manage' && current.id === appPasswordId ? { page: 'list' } : current))
        await loadAppPasswords()
      } catch (error) {
        console.error(error)
        addLocalizedToast({ type: ToastType.Error }, () => ({ message: appI18n.t('settings:appPasswordDeleteFailed') }))
      }
    },
    [application, loadAppPasswords],
  )

  const showList = () => {
    setView({ page: 'list' })
  }

  const guidance = (
    <PreferencesSegment>
      <Text>{t('appPasswordDescription')}</Text>
      <Text className="mt-2">{t('appPasswordAccountKey')}</Text>

      <div className="border-warning bg-warning-faded mt-4 rounded border border-solid p-3">
        <Subtitle className="text-warning">{t('appPasswordWarningTitle')}</Subtitle>
        <Text className="mt-1">{t('appPasswordWarning')}</Text>
      </div>
    </PreferencesSegment>
  )

  if (view.page === 'secret') {
    return (
      <CredentialPage title={t('appPasswordCopyNow')} onBack={showList}>
        <Text className="mb-2">{t('appPasswordShownOnce')}</Text>
        <div className="flex flex-row items-center gap-2">
          <code dir="ltr" className="bg-contrast rounded px-2 py-1 text-sm break-all select-text">
            {view.password}
          </code>
          <CopyButton copyValue={view.password} successMessageKey="settings:appPasswordCopied" />
        </div>
        <Button className="mt-3" label={t('common:done')} onClick={showList} />
      </CredentialPage>
    )
  }

  if (view.page === 'create') {
    return (
      <CredentialPage
        title={t('appPasswordCreate')}
        onBack={() => {
          if (!creating) {
            setLabel('')
            setExpiresInDays(null)
            showList()
          }
        }}
      >
        {guidance}
        <div className="mt-4 flex flex-col items-start gap-4">
          <DecoratedInput
            className={{ container: 'w-full min-w-0' }}
            placeholder={t('appPasswordLabelPlaceholder')}
            aria-label={t('appPasswordLabel')}
            value={label}
            onChange={(value) => setLabel(value)}
            disabled={creating}
          />
          <label className="text-passive-0 flex flex-shrink-0 items-center gap-2 text-sm">
            {t('appPasswordExpires')}
            <select
              className="border-border bg-default text-foreground rounded border border-solid px-2 py-1.5 text-sm"
              value={expiresInDays === null ? '' : String(expiresInDays)}
              onChange={(event) => setExpiresInDays(event.target.value === '' ? null : Number(event.target.value))}
              disabled={creating}
            >
              <option value="">{t('never')}</option>
              {EXPIRY_DAYS.map((days) => (
                <option key={days} value={days}>
                  {expiryDuration.format(days)}
                </option>
              ))}
            </select>
          </label>
          <Button
            className="flex-shrink-0"
            label={t('common:create')}
            primary
            disabled={creating}
            onClick={handleCreate}
          />
        </div>
      </CredentialPage>
    )
  }

  const history = (password: AppPassword) => [
    t('appPasswordCreatedOn', { date: formatDate(password.createdAt) }),
    t('appPasswordLastUsedOn', { date: formatDate(password.lastUsedAt) }),
  ]

  const selected = view.page === 'manage' && appPasswords.find((password) => password.uuid === view.id)
  if (selected) {
    return (
      <CredentialPage title={selected.label} onBack={showList}>
        <PreferencesSegment classes="gap-1">
          <Subtitle>{statusLabel(selected)}</Subtitle>
          {history(selected).map((line) => (
            <Text key={line}>{line}</Text>
          ))}
          <div className="mt-3">
            {selected.revoked ? (
              <Button label={t('common:deletePermanently')} onClick={() => handleDeletePermanently(selected.uuid)} />
            ) : (
              <Button label={t('appPasswordRevoke')} onClick={() => handleRevoke(selected.uuid)} />
            )}
          </div>
        </PreferencesSegment>
      </CredentialPage>
    )
  }

  return (
    <PreferencesGroup>
      <CredentialTable
        title={t('appPasswordTitle')}
        createLabel={t('appPasswordCreate')}
        onCreate={() => setView({ page: 'create' })}
        columns={[t('appPasswordLabel'), t('syncStatusLabel'), t('recentNotesHistory')]}
        rows={
          loading || loadFailed
            ? []
            : appPasswords.map((password) => {
                const status = statusLabel(password)
                const [created, lastUsed] = history(password)
                return {
                  id: password.uuid,
                  label: password.label,
                  cells: [
                    <bdi key="label">{password.label}</bdi>,
                    status,
                    <div key="history" className="flex flex-col">
                      <span>{created}</span>
                      <span>{lastUsed}</span>
                    </div>,
                  ],
                  searchText: [status, created, lastUsed].join(' '),
                }
              })
        }
        query={query}
        onQueryChange={setQuery}
        onManage={(id) => setView({ page: 'manage', id })}
        empty={loading ? t('common:loading') : loadFailed ? t('appPasswordLoadFailed') : t('appPasswordEmpty')}
      />
      {loading && <Spinner className="mt-2 h-4 w-4" label={t('common:loading')} />}
      {!loading && loadFailed && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Button label={t('brandingRetry')} onClick={loadAppPasswords} />
        </div>
      )}
      <div className="mt-4">{guidance}</div>
    </PreferencesGroup>
  )
}

export default observer(AppPasswords)
