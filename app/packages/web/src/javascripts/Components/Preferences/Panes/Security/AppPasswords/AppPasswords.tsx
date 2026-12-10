import { confirmDialog } from '@standardnotes/ui-services'
import { FunctionComponent, useCallback, useEffect, useState } from 'react'
import { observer } from 'mobx-react-lite'
import { isErrorResponse } from '@standardnotes/snjs'
import { ToastType } from '@standardnotes/toast'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'
import appI18n from '@/Internationalization/i18n'
import { useTranslation } from 'react-i18next'

import { WebApplication } from '@/Application/WebApplication'
import { Subtitle, Text, Title } from '@/Components/Preferences/PreferencesComponents/Content'
import PreferencesGroup from '@/Components/Preferences/PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '@/Components/Preferences/PreferencesComponents/PreferencesSegment'
import HorizontalSeparator from '@/Components/Shared/HorizontalSeparator'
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

const EXPIRY_DAYS = [7, 30, 90] as const

const AppPasswords: FunctionComponent<Props> = ({ application }: Props) => {
  const { t, i18n } = useTranslation(['settings', 'common'])
  const [appPasswords, setAppPasswords] = useState<AppPassword[]>([])
  const [loading, setLoading] = useState(false)
  const [label, setLabel] = useState('')
  const [expiresInDays, setExpiresInDays] = useState<number | null>(null)
  const [creating, setCreating] = useState(false)
  const [createdSecret, setCreatedSecret] = useState<string | null>(null)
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
      setCreatedSecret(data?.password ?? null)
      setLabel('')
      setExpiresInDays(null)
      await loadAppPasswords()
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
        await loadAppPasswords()
      } catch (error) {
        console.error(error)
        addLocalizedToast({ type: ToastType.Error }, () => ({ message: appI18n.t('settings:appPasswordDeleteFailed') }))
      }
    },
    [application, loadAppPasswords],
  )

  return (
    <PreferencesGroup>
      <PreferencesSegment>
        <Title>{t('appPasswordTitle')}</Title>
        <Text>{t('appPasswordDescription')}</Text>
        <Text className="mt-2">{t('appPasswordAccountKey')}</Text>

        <div className="border-warning bg-warning-faded mt-4 rounded border border-solid p-3">
          <Subtitle className="text-warning">{t('appPasswordWarningTitle')}</Subtitle>
          <Text className="mt-1">{t('appPasswordWarning')}</Text>
        </div>
      </PreferencesSegment>

      <HorizontalSeparator classes="my-4" />

      <PreferencesSegment>
        <Subtitle>{t('appPasswordCreate')}</Subtitle>
        <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center">
          <DecoratedInput
            className={{ container: 'min-w-0 flex-grow' }}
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

        {createdSecret && (
          <div className="border-border mt-3 rounded border border-solid p-3">
            <Subtitle>{t('appPasswordCopyNow')}</Subtitle>
            <Text className="mb-2">{t('appPasswordShownOnce')}</Text>
            <div className="flex flex-row items-center gap-2">
              <code dir="ltr" className="bg-contrast rounded px-2 py-1 text-sm break-all select-text">
                {createdSecret}
              </code>
              <CopyButton copyValue={createdSecret} successMessageKey="settings:appPasswordCopied" />
            </div>
            <Button className="mt-3" label={t('common:done')} onClick={() => setCreatedSecret(null)} />
          </div>
        )}
      </PreferencesSegment>

      <HorizontalSeparator classes="my-4" />

      <PreferencesSegment>
        <Subtitle>{t('appPasswordList')}</Subtitle>
        {loading && <Spinner className="mt-2 h-4 w-4" label={t('common:loading')} />}
        {!loading && loadFailed && (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Text>{t('appPasswordLoadFailed')}</Text>
            <Button label={t('brandingRetry')} onClick={loadAppPasswords} />
          </div>
        )}
        {!loading && !loadFailed && appPasswords.length === 0 && <Text className="mt-2">{t('appPasswordEmpty')}</Text>}
        {!loading &&
          appPasswords.map((appPassword) => (
            <div
              key={appPassword.uuid}
              className="border-border mt-2 flex flex-col gap-2 rounded border border-solid p-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex min-w-0 flex-col">
                <span className="text-base font-medium break-words lg:text-sm">
                  <bdi>{appPassword.label}</bdi>
                  {(appPassword.revoked || appPassword.expired) && (
                    <span className="bg-contrast text-passive-0 ms-2 rounded px-1.5 py-0.5 align-middle text-xs">
                      {t(appPassword.revoked ? 'appPasswordRevoked' : 'appPasswordExpired')}
                    </span>
                  )}
                </span>
                <span className="text-passive-0 text-sm break-words lg:text-xs">
                  {[
                    statusLabel(appPassword),
                    t('appPasswordCreatedOn', { date: formatDate(appPassword.createdAt) }),
                    t('appPasswordLastUsedOn', { date: formatDate(appPassword.lastUsedAt) }),
                  ].join(' · ')}
                </span>
              </div>
              {appPassword.revoked ? (
                <Button
                  className="flex-shrink-0"
                  label={t('common:deletePermanently')}
                  onClick={() => handleDeletePermanently(appPassword.uuid)}
                />
              ) : (
                <Button
                  className="flex-shrink-0"
                  label={t('appPasswordRevoke')}
                  onClick={() => handleRevoke(appPassword.uuid)}
                />
              )}
            </div>
          ))}
      </PreferencesSegment>
    </PreferencesGroup>
  )
}

export default observer(AppPasswords)
