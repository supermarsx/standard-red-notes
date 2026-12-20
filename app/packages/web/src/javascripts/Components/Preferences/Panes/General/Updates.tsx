import { useTranslation } from 'react-i18next'
import { FunctionComponent, useCallback, useState } from 'react'
import { observer } from 'mobx-react-lite'
import { PrefKey, UpdateCheckIntervalValue } from '@standardrednotes/snjs'
import { Subtitle, Text, Title } from '@/Components/Preferences/PreferencesComponents/Content'
import Dropdown from '@/Components/Dropdown/Dropdown'
import { DropdownItem } from '@/Components/Dropdown/DropdownItem'
import Button from '@/Components/Button/Button'
import Switch from '@/Components/Switch/Switch'
import HorizontalSeparator from '@/Components/Shared/HorizontalSeparator'
import PreferencesGroup from '../../PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '../../PreferencesComponents/PreferencesSegment'
import usePreference from '@/Hooks/usePreference'
import { WebBuildRevision } from '@/Constants/BuildRevision'
import { useApplication } from '@/Components/ApplicationProvider'
import {
  readLastStatusSnapshot,
  UPDATE_CHECK_INTERVAL_OPTIONS,
  UpdateCheckSnapshot,
} from '@/Services/UpdateCheck/UpdateCheckService'

function BuildRevision({ revision }: { revision?: string }) {
  if (!revision || !/^[0-9a-f]{40}$/.test(revision)) {
    return null
  }
  return (
    <code className="ml-2 select-all text-sm text-passive-0" title={revision}>
      {revision.slice(0, 12)}
    </code>
  )
}

/**
 * Standard Red Notes: self-hosted "Check for updates".
 *
 * The server performs the actual check against its operator-configured
 * UPDATE_CHECK_URL; this pane shows the last known result, offers a manual
 * "Check for updates" (which bypasses the server's cache), and configures the
 * synced auto-check toggle + schedule. The auto-check toggle and the "Never"
 * schedule overlap deliberately — either disables automatic checks — and the
 * dropdown is disabled while the toggle is off to keep that coherent. The
 * last-checked time shown here is DEVICE-LOCAL: each device checks on its own
 * schedule.
 */
const Updates: FunctionComponent = () => {
  const application = useApplication()
  const { t, i18n } = useTranslation('settings')

  const autoEnabled = usePreference(PrefKey.UpdateCheckAutoEnabled)
  const interval = usePreference(PrefKey.UpdateCheckInterval)
  const showWhatsNew = usePreference(PrefKey.ShowWhatsNewSection)

  const [snapshot, setSnapshot] = useState<UpdateCheckSnapshot | undefined>(() => readLastStatusSnapshot())
  const [isChecking, setIsChecking] = useState(false)
  const [manualCheckFailed, setManualCheckFailed] = useState(false)

  const checkNow = useCallback(() => {
    setIsChecking(true)
    setManualCheckFailed(false)
    application.updateCheckService
      .check({ force: true })
      .then((result) => {
        if (result.ok) {
          setSnapshot(result.snapshot)
        } else {
          setManualCheckFailed(true)
        }
      })
      .catch(() => setManualCheckFailed(true))
      .finally(() => setIsChecking(false))
  }, [application])

  const toggleAutoCheck = useCallback(() => {
    void application.setPreference(PrefKey.UpdateCheckAutoEnabled, !autoEnabled)
  }, [application, autoEnabled])

  const toggleShowWhatsNew = useCallback(() => {
    void application.setPreference(PrefKey.ShowWhatsNewSection, !showWhatsNew)
  }, [application, showWhatsNew])

  const changeInterval = useCallback(
    (value: string) => {
      void application.setPreference(PrefKey.UpdateCheckInterval, value as UpdateCheckIntervalValue)
    },
    [application],
  )

  const intervalItems: DropdownItem[] = UPDATE_CHECK_INTERVAL_OPTIONS.map((option) => ({
    value: option.value,
    label: t(option.value),
  }))

  const status = snapshot?.status

  const renderResult = () => {
    if (manualCheckFailed) {
      return <Text className="text-danger">{t('updateCheckFailed')}</Text>
    }
    if (!snapshot || !status) {
      return <Text>{t('updateNeverChecked')}</Text>
    }
    if (!status.configured) {
      return <Text>{t('updateNotConfigured')}</Text>
    }
    if (status.error === 'unreachable' || status.error === 'invalid-response') {
      return (
        <Text className="text-danger">
          {t(status.error === 'unreachable' ? 'updateSourceUnreachable' : 'updateSourceInvalid')}
        </Text>
      )
    }
    if (status.updateAvailable) {
      return (
        <Text>
          <span className="font-bold">{t('serverReleaseAvailable', { version: status.latestVersion })}</span>
          {status.releaseUrl && (
            <>
              {' — '}
              <a className="underline" href={status.releaseUrl} target="_blank" rel="noopener noreferrer">
                {t('viewRelease')}
              </a>
            </>
          )}
        </Text>
      )
    }
    return <Text>{t('upToDate')}</Text>
  }

  return (
    <PreferencesGroup>
      <PreferencesSegment>
        <Title>{t('webAppUpdates')}</Title>
        <Text>{t('webAppUpdatesDetail')}</Text>
        <Text className="mt-2">
          {t('appVersion')} <span className="font-bold">{application.version}</span>
          <BuildRevision revision={WebBuildRevision} />
        </Text>
      </PreferencesSegment>
      <PreferencesSegment>
        <Title>{t('serverReleaseChecks')}</Title>
        <Text>{t('serverReleaseChecksDetail')}</Text>

        {status?.currentVersion && (
          <Text className="mt-2">
            {t('serverVersion')} <span className="font-bold">{status.currentVersion}</span>
            <BuildRevision revision={status.currentRevision} />
          </Text>
        )}

        <div className="mt-3">{renderResult()}</div>
        {snapshot && (
          <Text className="text-passive-1 mt-1">
            {t('lastChecked', { date: new Date(snapshot.checkedAt).toLocaleString(i18n.resolvedLanguage) })}
          </Text>
        )}

        <div className="mt-3">
          <Button label={t(isChecking ? 'checking' : 'checkForUpdates')} onClick={checkNow} disabled={isChecking} />
        </div>

        <HorizontalSeparator classes="my-4" />

        <div className="flex justify-between gap-2 md:items-center">
          <div className="flex flex-col">
            <Subtitle>{t('checkAutomatically')}</Subtitle>
            <Text>{t('autoCheckDetail')}</Text>
          </div>
          <Switch onChange={toggleAutoCheck} checked={autoEnabled}>
            <span className="sr-only">{t('checkAutomatically')}</span>
          </Switch>
        </div>

        <div className="mt-3">
          <Subtitle>{t('schedule')}</Subtitle>
          <div className="max-w-xs">
            <Dropdown
              label={t('selectUpdateInterval')}
              items={intervalItems}
              value={interval}
              onChange={changeInterval}
              disabled={!autoEnabled}
            />
          </div>
        </div>

        <HorizontalSeparator classes="my-4" />

        <div className="flex justify-between gap-2 md:items-center">
          <div className="flex flex-col">
            <Subtitle>{t('showWhatsNew')}</Subtitle>
            <Text>{t('showWhatsNewDetail')}</Text>
          </div>
          <Switch onChange={toggleShowWhatsNew} checked={showWhatsNew}>
            <span className="sr-only">{t('showWhatsNew')}</span>
          </Switch>
        </div>
      </PreferencesSegment>
    </PreferencesGroup>
  )
}

export default observer(Updates)
