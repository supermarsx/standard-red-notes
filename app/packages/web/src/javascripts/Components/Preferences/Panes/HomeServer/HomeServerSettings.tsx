import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Result } from '@standardnotes/domain-core'
import Button from '@/Components/Button/Button'
import { Pill, Subtitle, Text, Title } from '@/Components/Preferences/PreferencesComponents/Content'
import HorizontalSeparator from '@/Components/Shared/HorizontalSeparator'
import { useApplication } from '@/Components/ApplicationProvider'
import EncryptionStatusItem from '../Security/EncryptionStatusItem'
import Icon from '@/Components/Icon/Icon'
import EnvironmentConfiguration from './Settings/EnvironmentConfiguration'
import DatabaseConfiguration from './Settings/DatabaseConfiguration'
import { HomeServerEnvironmentConfiguration, HomeServerServiceInterface, sleep } from '@standardrednotes/snjs'
import StatusIndicator from './Status/StatusIndicator'
import { Status } from './Status/Status'
import Switch from '@/Components/Switch/Switch'
import AccordionItem from '@/Components/Shared/AccordionItem'
import PreferencesSegment from '../../PreferencesComponents/PreferencesSegment'
import PreferencesGroup from '../../PreferencesComponents/PreferencesGroup'

const HomeServerSettings = () => {
  const { t } = useTranslation(['settings', 'auth', 'preferences'])
  const SERVER_SYNTHEIC_CHANGE_DELAY = 1500
  const LOGS_REFRESH_INTERVAL = 5000

  const application = useApplication()
  const homeServerService = application.homeServer as HomeServerServiceInterface

  const logsTextarea = useRef<HTMLTextAreaElement>(null)

  const [isAtBottom, setIsAtBottom] = useState(true)
  const [showLogs, setShowLogs] = useState(false)
  const [logs, setLogs] = useState<string[]>([])
  const [status, setStatus] = useState<Status>()
  const isBusy =
    status?.state === 'restarting' || (status?.state === 'error' && status.restartingAfterLocationChange === true)
  const [homeServerDataLocation, setHomeServerDataLocation] = useState('')
  const [logsIntervalRef, setLogsIntervalRef] = useState<NodeJS.Timeout | null>(null)
  const [homeServerConfiguration, setHomeServerConfiguration] = useState<HomeServerEnvironmentConfiguration | null>(
    null,
  )
  const [homeServerEnabled, setHomeServerEnabled] = useState(false)

  const refreshStatus = useCallback(async () => {
    const result = await homeServerService.getHomeServerStatus()
    if (result.status === 'on') {
      setStatus({ state: 'online', url: result.url })
    } else {
      setStatus(result.errorMessage ? { state: 'error', details: result.errorMessage } : { state: 'offline' })
    }
  }, [homeServerService, setStatus])

  const initialyLoadHomeServerConfiguration = useCallback(async () => {
    if (!homeServerConfiguration) {
      const homeServerConfiguration = await homeServerService.getHomeServerConfiguration()
      if (homeServerConfiguration) {
        setHomeServerConfiguration(homeServerConfiguration)
      }
    }
  }, [homeServerConfiguration, homeServerService])

  const toggleHomeServer = useCallback(async () => {
    if (isBusy) {
      return
    }

    if (homeServerEnabled) {
      setStatus({ state: 'restarting', action: 'stopping' })

      const result = await homeServerService.disableHomeServer()

      await sleep(SERVER_SYNTHEIC_CHANGE_DELAY)

      if (result.isFailed() && (await homeServerService.isHomeServerRunning())) {
        setStatus({ state: 'error', details: result.getError() })

        return
      }

      setHomeServerEnabled(await homeServerService.isHomeServerEnabled())

      await refreshStatus()
    } else {
      setStatus({ state: 'restarting', action: 'starting' })

      await homeServerService.enableHomeServer()

      setHomeServerEnabled(await homeServerService.isHomeServerEnabled())

      await sleep(SERVER_SYNTHEIC_CHANGE_DELAY)

      await refreshStatus()

      void initialyLoadHomeServerConfiguration()
    }
  }, [homeServerEnabled, homeServerService, isBusy, refreshStatus, initialyLoadHomeServerConfiguration])

  const clearLogs = useCallback(
    (hideLogs = false) => {
      if (logsIntervalRef !== null) {
        clearInterval(logsIntervalRef)
      }
      if (hideLogs) {
        setShowLogs(false)
      }
      setLogs([])
    },
    [setLogs, logsIntervalRef],
  )

  const setupLogsRefresh = useCallback(async () => {
    clearLogs()

    setLogs(await homeServerService.getHomeServerLogs())

    const interval = setInterval(async () => {
      setLogs(await homeServerService.getHomeServerLogs())
    }, LOGS_REFRESH_INTERVAL)
    setLogsIntervalRef(interval)
  }, [homeServerService, clearLogs])

  useEffect(() => {
    async function updateHomeServerDataLocation() {
      const location = await homeServerService.getHomeServerDataLocation()
      if (location) {
        setHomeServerDataLocation(location)
      }
    }

    void updateHomeServerDataLocation()

    async function updateHomeServerEnabled() {
      setHomeServerEnabled(await homeServerService.isHomeServerEnabled())
    }

    void updateHomeServerEnabled()

    void initialyLoadHomeServerConfiguration()

    void refreshStatus()
  }, [homeServerService, refreshStatus, initialyLoadHomeServerConfiguration])

  const handleHomeServerConfigurationChange = useCallback(
    async (changedServerConfiguration: HomeServerEnvironmentConfiguration) => {
      try {
        setStatus({ state: 'restarting', action: 'applying' })

        setHomeServerConfiguration(changedServerConfiguration)

        await homeServerService.stopHomeServer()

        await sleep(SERVER_SYNTHEIC_CHANGE_DELAY)

        await homeServerService.setHomeServerConfiguration(changedServerConfiguration)

        clearLogs(true)

        const result = await homeServerService.startHomeServer()
        if (result !== undefined) {
          setStatus({ state: 'error', details: result })
        }

        void refreshStatus()
      } catch (error) {
        setStatus({ state: 'error', details: (error as Error).message })
      }
    },
    [homeServerService, setStatus, setHomeServerConfiguration, refreshStatus, clearLogs],
  )

  const changeHomeServerDataLocation = useCallback(async () => {
    if (isBusy) {
      return
    }

    setStatus({ state: 'restarting', action: 'choosingLocation' })
    try {
      const stopError = await homeServerService.stopHomeServer()
      if (stopError !== undefined) {
        setStatus({ state: 'error', operation: 'location', details: stopError })
        return
      }

      const newLocationOrError = await homeServerService
        .changeHomeServerDataLocation()
        .catch((error: unknown) => Result.fail<string>(error instanceof Error ? error.message : String(error)))
      if (newLocationOrError.isFailed()) {
        setStatus({
          state: 'error',
          operation: 'location',
          details: newLocationOrError.getError(),
          restartingAfterLocationChange: true,
        })
        await sleep(2 * SERVER_SYNTHEIC_CHANGE_DELAY)
      } else {
        setStatus({ state: 'restarting', action: 'applying' })
        await sleep(SERVER_SYNTHEIC_CHANGE_DELAY)
        setHomeServerDataLocation(newLocationOrError.getValue())
      }

      clearLogs(true)
      const restartError = await homeServerService.startHomeServer()
      if (restartError !== undefined) {
        setStatus({ state: 'error', details: restartError })
        return
      }
      await refreshStatus()
    } catch (error) {
      setStatus({
        state: 'error',
        operation: 'location',
        details: error instanceof Error ? error.message : String(error),
      })
    }
  }, [isBusy, homeServerService, refreshStatus, clearLogs])

  const openHomeServerDataLocation = useCallback(async () => {
    try {
      await homeServerService.openHomeServerDataLocation()
    } catch (error) {
      setStatus({ state: 'error', details: (error as Error).message })
    }
  }, [homeServerService])

  const handleShowLogs = () => {
    const newValueForShowingLogs = !showLogs

    if (newValueForShowingLogs) {
      void setupLogsRefresh()
    } else {
      if (logsIntervalRef) {
        clearInterval(logsIntervalRef)
        setLogsIntervalRef(null)
      }
    }

    setShowLogs(newValueForShowingLogs)
  }

  function isTextareaScrolledToBottom(textarea: HTMLTextAreaElement) {
    const { scrollHeight, scrollTop, clientHeight } = textarea
    const scrolledToBottom = scrollTop + clientHeight >= scrollHeight
    return scrolledToBottom
  }

  useLayoutEffect(() => {
    if (logsTextarea.current) {
      setIsAtBottom(isTextareaScrolledToBottom(logsTextarea.current))
    }
  }, [logs])

  useEffect(() => {
    const handleScroll = () => {
      if (logsTextarea.current) {
        setIsAtBottom(isTextareaScrolledToBottom(logsTextarea.current))
      }
    }

    const textArea = logsTextarea.current

    if (textArea) {
      textArea.addEventListener('scroll', handleScroll)
    }

    return () => {
      if (textArea) {
        textArea.removeEventListener('scroll', handleScroll)
      }
      if (logsIntervalRef !== null) {
        clearInterval(logsIntervalRef)
      }
    }
  }, [logsIntervalRef])

  useEffect(() => {
    if (logsTextarea.current && isAtBottom) {
      logsTextarea.current.scrollTop = logsTextarea.current.scrollHeight
    }
  }, [logs, isAtBottom])

  return (
    <>
      <div className="flex items-center justify-between">
        <div className="flex items-start">
          <Title>{t('auth:serverHomeServer')}</Title>
          <Pill style={'success'} className="rtl:mr-2 rtl:ml-0">
            {t('preferences:labs')}
          </Pill>
        </div>
      </div>
      <div className="flex items-center justify-between">
        <div className="me-10 flex flex-col">
          <Subtitle>{t('homeServerSyncHelp')}</Subtitle>
        </div>
        <Switch
          aria-label={t('auth:serverHomeServer')}
          disabled={isBusy}
          onChange={toggleHomeServer}
          checked={homeServerEnabled}
        />
      </div>
      {homeServerEnabled && (
        <div>
          <StatusIndicator className={'me-3'} status={status} homeServerService={homeServerService} />

          {status?.state !== 'restarting' && (
            <>
              <HorizontalSeparator classes="my-4" />
              <>
                <Text className="mb-3">{t('homeServerDataLocation')}</Text>

                <EncryptionStatusItem
                  status={homeServerDataLocation || t('homeServerLocationUnset')}
                  icon={<Icon type="attachment-file" className="min-h-5 min-w-5" />}
                  checkmark={false}
                />

                <div className="mt-2.5 flex flex-wrap gap-3">
                  <Button
                    label={t('homeServerOpenLocation')}
                    className="text-xs"
                    disabled={isBusy}
                    onClick={openHomeServerDataLocation}
                  />
                  <Button
                    label={t('homeServerChangeLocation')}
                    className="text-xs"
                    disabled={isBusy}
                    onClick={changeHomeServerDataLocation}
                  />
                </div>
              </>
              <HorizontalSeparator classes="my-4" />
              <PreferencesGroup>
                <PreferencesSegment>
                  <AccordionItem title={t('homeServerLogs')} onClick={handleShowLogs}>
                    <div className="flex flex-row items-center">
                      <div className="flex max-w-full flex-grow flex-col">
                        <textarea
                          ref={logsTextarea}
                          aria-label={t('homeServerLogs')}
                          dir="ltr"
                          disabled={true}
                          className="bg-contrast h-[500px] overflow-y-auto p-2 whitespace-pre-wrap"
                          value={logs.join('\n')}
                        />
                      </div>
                    </div>
                  </AccordionItem>
                </PreferencesSegment>
              </PreferencesGroup>
              {homeServerConfiguration && (
                <>
                  <HorizontalSeparator classes="my-4" />
                  <DatabaseConfiguration
                    homeServerConfiguration={homeServerConfiguration}
                    setHomeServerConfigurationChangedCallback={handleHomeServerConfigurationChange}
                  />
                  <HorizontalSeparator classes="my-4" />
                  <EnvironmentConfiguration
                    homeServerConfiguration={homeServerConfiguration}
                    setHomeServerConfigurationChangedCallback={handleHomeServerConfigurationChange}
                  />
                </>
              )}
            </>
          )}
        </div>
      )}
    </>
  )
}

export default HomeServerSettings
