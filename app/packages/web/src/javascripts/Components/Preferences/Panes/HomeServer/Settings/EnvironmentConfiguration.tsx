import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import AccordionItem from '@/Components/Shared/AccordionItem'
import PreferencesGroup from '../../../PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '../../../PreferencesComponents/PreferencesSegment'
import { Subtitle } from '../../../PreferencesComponents/Content'
import DecoratedInput from '@/Components/Input/DecoratedInput'
import Button from '@/Components/Button/Button'
import { HomeServerEnvironmentConfiguration } from '@standardrednotes/snjs'
import Dropdown from '@/Components/Dropdown/Dropdown'

type Props = {
  homeServerConfiguration: HomeServerEnvironmentConfiguration
  setHomeServerConfigurationChangedCallback: (homeServerConfiguration: HomeServerEnvironmentConfiguration) => void
}

const EnvironmentConfiguration = ({ setHomeServerConfigurationChangedCallback, homeServerConfiguration }: Props) => {
  const { t } = useTranslation('settings')
  const [authJWT, setAuthJWT] = useState(homeServerConfiguration.authJwtSecret)
  const [jwt, setJWT] = useState(homeServerConfiguration.jwtSecret)
  const [pseudoParamsKey, setPseudoParamsKey] = useState(homeServerConfiguration.pseudoKeyParamsKey)
  const [valetTokenSecret, setValetTokenSecret] = useState(homeServerConfiguration.valetTokenSecret)
  const [port, setPort] = useState(homeServerConfiguration.port)

  const [valuesChanged, setValuesChanged] = useState(false)
  const [selectedLogLevel, setSelectedLogLevel] = useState(homeServerConfiguration.logLevel as string)

  useEffect(() => {
    const anyOfTheValuesHaveChanged =
      homeServerConfiguration.authJwtSecret !== authJWT ||
      homeServerConfiguration.jwtSecret !== jwt ||
      homeServerConfiguration.pseudoKeyParamsKey !== pseudoParamsKey ||
      homeServerConfiguration.valetTokenSecret !== valetTokenSecret ||
      homeServerConfiguration.port !== port ||
      homeServerConfiguration.logLevel !== selectedLogLevel

    setValuesChanged(anyOfTheValuesHaveChanged)
  }, [
    homeServerConfiguration,
    selectedLogLevel,
    authJWT,
    jwt,
    pseudoParamsKey,
    valetTokenSecret,
    port,
    setValuesChanged,
  ])

  const handleConfigurationChange = useCallback(async () => {
    homeServerConfiguration.authJwtSecret = authJWT
    homeServerConfiguration.jwtSecret = jwt
    homeServerConfiguration.pseudoKeyParamsKey = pseudoParamsKey
    homeServerConfiguration.valetTokenSecret = valetTokenSecret
    homeServerConfiguration.port = port
    homeServerConfiguration.logLevel = selectedLogLevel ?? homeServerConfiguration.logLevel

    setHomeServerConfigurationChangedCallback(homeServerConfiguration)

    setValuesChanged(false)
  }, [
    setHomeServerConfigurationChangedCallback,
    homeServerConfiguration,
    selectedLogLevel,
    authJWT,
    jwt,
    pseudoParamsKey,
    valetTokenSecret,
    port,
  ])

  return (
    <PreferencesGroup>
      <PreferencesSegment>
        <AccordionItem title={t('homeServerAdvanced')}>
          <div className="flex flex-row items-center">
            <div className="flex max-w-full flex-grow flex-col">
              <PreferencesSegment>
                <Subtitle className={'mt-2'}>{t('homeServerAuthJwt')}</Subtitle>
                <div className={'mt-2'}>
                  <DecoratedInput
                    aria-label={t('homeServerAuthJwt')}
                    placeholder={t('homeServerAuthJwt')}
                    dir="ltr"
                    defaultValue={homeServerConfiguration?.authJwtSecret}
                    onChange={setAuthJWT}
                  />
                </div>
              </PreferencesSegment>
              <PreferencesSegment>
                <Subtitle className={'mt-2'}>{t('homeServerJwt')}</Subtitle>
                <div className={'mt-2'}>
                  <DecoratedInput
                    aria-label={t('homeServerJwt')}
                    placeholder={t('homeServerJwt')}
                    dir="ltr"
                    defaultValue={homeServerConfiguration?.jwtSecret}
                    onChange={setJWT}
                  />
                </div>
              </PreferencesSegment>
              <PreferencesSegment>
                <Subtitle className={'mt-2'}>{t('homeServerEncryptionKey')}</Subtitle>
                <div className={'mt-2'}>
                  <DecoratedInput
                    aria-label={t('homeServerEncryptionKey')}
                    placeholder={t('homeServerEncryptionKey')}
                    dir="ltr"
                    defaultValue={homeServerConfiguration?.encryptionServerKey}
                    disabled={true}
                  />
                </div>
              </PreferencesSegment>
              <PreferencesSegment>
                <Subtitle className={'mt-2'}>{t('homeServerPseudoKey')}</Subtitle>
                <div className={'mt-2'}>
                  <DecoratedInput
                    aria-label={t('homeServerPseudoKey')}
                    placeholder={t('homeServerPseudoKey')}
                    dir="ltr"
                    defaultValue={homeServerConfiguration?.pseudoKeyParamsKey}
                    onChange={setPseudoParamsKey}
                  />
                </div>
              </PreferencesSegment>
              <PreferencesSegment>
                <Subtitle className={'mt-2'}>{t('homeServerValetSecret')}</Subtitle>
                <div className={'mt-2'}>
                  <DecoratedInput
                    aria-label={t('homeServerValetSecret')}
                    placeholder={t('homeServerValetSecret')}
                    dir="ltr"
                    defaultValue={homeServerConfiguration?.valetTokenSecret}
                    onChange={setValetTokenSecret}
                  />
                </div>
              </PreferencesSegment>
              <PreferencesSegment>
                <Subtitle className={'mt-2'}>{t('homeServerPort')}</Subtitle>
                <div className="text-xs">{t('homeServerPortHelp')}</div>
                <div className={'mt-2'}>
                  <DecoratedInput
                    aria-label={t('homeServerPort')}
                    placeholder={t('homeServerPort')}
                    dir="ltr"
                    defaultValue={homeServerConfiguration?.port.toString()}
                    onChange={(port: string) => setPort(Number(port))}
                  />
                </div>
              </PreferencesSegment>
              <PreferencesSegment>
                <Subtitle className={'mt-2'}>{t('homeServerLogLevel')}</Subtitle>
                <div className={'mt-2'}>
                  <Dropdown
                    label={t('homeServerLogLevel')}
                    items={[
                      { label: t('homeServerLogError'), value: 'error' },
                      { label: t('homeServerLogWarning'), value: 'warn' },
                      { label: t('homeServerLogInfo'), value: 'info' },
                      { label: t('homeServerLogDebug'), value: 'debug' },
                    ]}
                    value={selectedLogLevel}
                    onChange={setSelectedLogLevel}
                  />
                </div>
              </PreferencesSegment>
            </div>
          </div>
          {valuesChanged && (
            <Button
              className="mt-3 min-w-20"
              primary
              label={t('homeServerApplyRestart')}
              onClick={handleConfigurationChange}
            />
          )}
        </AccordionItem>
      </PreferencesSegment>
    </PreferencesGroup>
  )
}

export default EnvironmentConfiguration
