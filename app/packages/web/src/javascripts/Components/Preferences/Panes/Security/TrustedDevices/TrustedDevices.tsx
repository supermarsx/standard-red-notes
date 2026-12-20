import { confirmDialog } from '@standardrednotes/ui-services'
import { FunctionComponent, useCallback, useEffect, useState } from 'react'
import { observer } from 'mobx-react-lite'
import { isErrorResponse } from '@standardrednotes/snjs'
import { ToastType } from '@standardrednotes/toast'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'
import appI18n from '@/Internationalization/i18n'
import { useTranslation } from 'react-i18next'
import type { SessionDeviceDetails } from '@standardrednotes/responses'

import { WebApplication } from '@/Application/WebApplication'
import { Subtitle, Text, Title } from '@/Components/Preferences/PreferencesComponents/Content'
import PreferencesGroup from '@/Components/Preferences/PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '@/Components/Preferences/PreferencesComponents/PreferencesSegment'
import HorizontalSeparator from '@/Components/Shared/HorizontalSeparator'
import Button from '@/Components/Button/Button'
import Spinner from '@/Components/Spinner/Spinner'
import { getTrustedDeviceToken, persistTrustedDeviceToken, clearTrustedDeviceToken } from './trustedDeviceStorage'
import PendingMfaApprovals from './PendingMfaApprovals'
import { describeDeviceDetails, requestingDeviceDetails } from './pendingMfaApproval'
import { achievements, METRICS } from '@/Achievements'

type Props = {
  application: WebApplication
}

type TrustedDevice = {
  uuid: string
  label: string
  deviceDetails?: SessionDeviceDetails
  createdAt: number
  lastUsedAt: number | null
  expiresAt: number
}

const TrustedDevices: FunctionComponent<Props> = ({ application }: Props) => {
  const { t, i18n } = useTranslation(['settings', 'common'])
  const [trustedDevices, setTrustedDevices] = useState<TrustedDevice[]>([])
  const [loading, setLoading] = useState(false)
  const [loadFailed, setLoadFailed] = useState(false)
  const [trusting, setTrusting] = useState(false)
  const [thisDeviceTrusted, setThisDeviceTrusted] = useState<boolean>(getTrustedDeviceToken() !== null)

  const formatDate = (value: number | null): string => {
    if (value === null) {
      return t('never')
    }
    const date = new Date(value)
    return Number.isNaN(date.getTime()) ? t('sessionDateUnavailable') : date.toLocaleString(i18n.resolvedLanguage)
  }

  const loadTrustedDevices = useCallback(async () => {
    setLoading(true)
    setLoadFailed(false)
    try {
      const response = await application.legacyApi.listTrustedDevices()
      if (isErrorResponse(response)) {
        setLoadFailed(true)
        return
      }
      const data = (response as { data?: { trustedDevices?: TrustedDevice[] } }).data
      setTrustedDevices(data?.trustedDevices ?? [])
    } catch (error) {
      console.error(error)
      setLoadFailed(true)
    } finally {
      setLoading(false)
    }
  }, [application])

  useEffect(() => {
    void loadTrustedDevices()
  }, [loadTrustedDevices])

  const handleTrustThisDevice = useCallback(async () => {
    // Trusting a device weakens the second factor for this browser, so require
    // the user to re-verify their account password first. Reuses the existing
    // validated account-password challenge — it resolves only on a correct
    // password and returns null on cancel/incorrect, at which point we abort
    // without trusting. The password is never logged or persisted.
    const password = await application.challenges.promptForAccountPassword()
    if (!password) {
      return
    }

    setTrusting(true)
    try {
      const details = requestingDeviceDetails(navigator.userAgent)
      details.os ??= navigator.platform || undefined
      const response = await application.legacyApi.createTrustedDevice(
        describeDeviceDetails(details, i18n.getFixedT(null, 'settings')),
        details,
      )
      if (isErrorResponse(response)) {
        addLocalizedToast({ type: ToastType.Error }, () => ({
          message: appI18n.t('settings:trustedDeviceCreateFailed'),
        }))
        return
      }

      const device = (response as { data?: { trustedDevice?: { token?: string } } }).data?.trustedDevice
      if (device?.token) {
        // The plaintext token is shown exactly once. Persist it so future
        // sign-ins on this device can present it to skip the 2FA prompt.
        persistTrustedDeviceToken(device.token)
        setThisDeviceTrusted(true)
        achievements.markEvent(METRICS.trustedDeviceAdded)
        addLocalizedToast({ type: ToastType.Success }, () => ({ message: appI18n.t('settings:trustedDeviceCreated') }))
      } else {
        addLocalizedToast({ type: ToastType.Error }, () => ({
          message: appI18n.t('settings:trustedDeviceCreateFailed'),
        }))
      }
      await loadTrustedDevices()
    } catch (error) {
      console.error(error)
      addLocalizedToast({ type: ToastType.Error }, () => ({ message: appI18n.t('settings:trustedDeviceCreateFailed') }))
    } finally {
      setTrusting(false)
    }
  }, [application, i18n, loadTrustedDevices])

  const handleRevoke = useCallback(
    async (deviceId: string) => {
      const confirmed = await confirmDialog({
        text: () => appI18n.t('settings:trustedDeviceRevokePrompt'),
        title: () => appI18n.t('settings:trustedDeviceRevokeTitle'),
        confirmButtonText: () => appI18n.t('settings:sessionRevoke'),
      })
      if (!confirmed) {
        return
      }

      try {
        const response = await application.legacyApi.deleteTrustedDevice(deviceId)
        if (isErrorResponse(response)) {
          addLocalizedToast({ type: ToastType.Error }, () => ({
            message: appI18n.t('settings:trustedDeviceRevokeFailed'),
          }))
          return
        }
        // If the user revoked the device they're currently on, clear the local
        // token so it stops bypassing the second factor here too.
        clearTrustedDeviceToken()
        setThisDeviceTrusted(false)
        await loadTrustedDevices()
      } catch (error) {
        console.error(error)
        addLocalizedToast({ type: ToastType.Error }, () => ({
          message: appI18n.t('settings:trustedDeviceRevokeFailed'),
        }))
      }
    },
    [application, loadTrustedDevices],
  )

  return (
    <PreferencesGroup>
      <PreferencesSegment>
        <Title>{t('trustedDevicesTitle')}</Title>
        <Text>{t('trustedDevicesHelp')}</Text>
        <Text className="mt-2">{t('trustedDevicesExpiryHelp')}</Text>
      </PreferencesSegment>

      <HorizontalSeparator classes="my-4" />

      <PreferencesSegment>
        <Subtitle>{t('trustedDeviceCurrent')}</Subtitle>
        {thisDeviceTrusted ? (
          <Text className="mt-2">{t('trustedDeviceCurrentTrusted')}</Text>
        ) : (
          <>
            <Text className="mt-2">{t('trustedDeviceCurrentHelp')}</Text>
            <Button
              className="mt-3"
              label={t('trustedDeviceTrust')}
              primary
              disabled={trusting}
              onClick={handleTrustThisDevice}
            />
          </>
        )}
      </PreferencesSegment>

      <HorizontalSeparator classes="my-4" />

      <PreferencesSegment>
        <Subtitle>{t('trustedDevicesList')}</Subtitle>
        {loading && <Spinner className="mt-2 h-4 w-4" label={t('common:loading')} />}
        {!loading && loadFailed && (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Text>{t('trustedDevicesLoadFailed')}</Text>
            <Button label={t('brandingRetry')} onClick={loadTrustedDevices} />
          </div>
        )}
        {!loading && !loadFailed && trustedDevices.length === 0 && (
          <Text className="mt-2">{t('trustedDevicesEmpty')}</Text>
        )}
        {!loading &&
          trustedDevices.map((device) => (
            <div
              key={device.uuid}
              className="border-border mt-2 flex flex-col gap-2 rounded border border-solid p-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex min-w-0 flex-col">
                <span className="text-base font-medium break-words lg:text-sm">
                  <bdi>{device.deviceDetails ? describeDeviceDetails(device.deviceDetails, t) : device.label}</bdi>
                </span>
                <span className="text-passive-0 text-sm break-words lg:text-xs">
                  {t('trustedDeviceDates', {
                    trusted: formatDate(device.createdAt),
                    lastUsed: formatDate(device.lastUsedAt),
                    expires: formatDate(device.expiresAt),
                  })}
                </span>
              </div>
              <Button className="flex-shrink-0" label={t('sessionRevoke')} onClick={() => handleRevoke(device.uuid)} />
            </div>
          ))}
      </PreferencesSegment>

      <HorizontalSeparator classes="my-4" />

      <PendingMfaApprovals application={application} />
    </PreferencesGroup>
  )
}

export default observer(TrustedDevices)
