import { observer } from 'mobx-react-lite'
import { useCallback, useEffect, useState } from 'react'
import { WebApplication } from '@/Application/WebApplication'
import { MobileDeviceInterface } from '@standardrednotes/services'
import { MobileUnlockTiming } from '@standardrednotes/snjs'
import PreferencesSegment from '@/Components/Preferences/PreferencesComponents/PreferencesSegment'
import { Title } from '@/Components/Preferences/PreferencesComponents/Content'
import PreferencesGroup from '@/Components/Preferences/PreferencesComponents/PreferencesGroup'
import Button from '@/Components/Button/Button'
import { classNames } from '@standardrednotes/utils'
import { useTranslation } from 'react-i18next'

type Props = {
  application: WebApplication
}

const BiometricsLock = ({ application }: Props) => {
  const { t } = useTranslation('settings')
  const [hasBiometrics, setHasBiometrics] = useState(false)
  const [supportsBiometrics, setSupportsBiometrics] = useState(false)
  const [biometricsTimingOptions, setBiometricsTimingOptions] = useState(() =>
    application.protections.getMobileBiometricsTimingOptions(),
  )

  useEffect(() => {
    const appHasBiometrics = application.protections.hasBiometricsEnabled()
    setHasBiometrics(appHasBiometrics)

    const hasBiometricsSupport = async () => {
      const hasBiometricsAvailable = await (
        application.device as MobileDeviceInterface
      ).getDeviceBiometricsAvailability?.()
      setSupportsBiometrics(hasBiometricsAvailable)
    }
    void hasBiometricsSupport()
  }, [application])

  const setBiometricsTimingValue = async (timing: MobileUnlockTiming) => {
    application.protections.setMobileBiometricsTiming(timing)
    setBiometricsTimingOptions(() => application.protections.getMobileBiometricsTimingOptions())
  }

  const disableBiometrics = useCallback(async () => {
    if (await application.protections.disableBiometrics()) {
      setHasBiometrics(false)
    }
  }, [application])

  const onBiometricsPress = async () => {
    if (hasBiometrics) {
      await disableBiometrics()
    } else {
      setHasBiometrics(true)
      application.protections.enableBiometrics()
      await setBiometricsTimingValue(MobileUnlockTiming.OnQuit)
    }
  }

  if (!supportsBiometrics) {
    return null
  }

  return (
    <div>
      <PreferencesGroup>
        <PreferencesSegment>
          <Title>{t('biometricsLockTitle')}</Title>
          <Button
            className="mt-1"
            label={t(hasBiometrics ? 'biometricsLockDisable' : 'biometricsLockEnable')}
            onClick={onBiometricsPress}
            primary
          />
          {hasBiometrics && (
            <div
              className="mt-2 flex flex-row flex-wrap items-center gap-3"
              role="group"
              aria-label={t('biometricsLockRequire')}
            >
              <div>{t('biometricsLockRequire')}</div>
              {biometricsTimingOptions.map((option) => {
                return (
                  <button
                    type="button"
                    key={option.key}
                    aria-pressed={option.selected}
                    className={classNames(
                      'cursor-pointer rounded px-1.5 py-0.5',
                      option.selected ? 'bg-info text-info-contrast' : 'text-info',
                    )}
                    onClick={() => {
                      void setBiometricsTimingValue(option.key)
                    }}
                  >
                    {t(option.key === MobileUnlockTiming.Immediately ? 'passcodeLockImmediate' : 'passcodeLockOnQuit')}
                  </button>
                )
              })}
            </div>
          )}
        </PreferencesSegment>
      </PreferencesGroup>
    </div>
  )
}

export default observer(BiometricsLock)
