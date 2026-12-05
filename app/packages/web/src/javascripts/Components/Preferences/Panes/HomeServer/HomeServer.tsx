import { Subtitle, Text, Title } from '@/Components/Preferences/PreferencesComponents/Content'
import { Trans, useTranslation } from 'react-i18next'

import PreferencesPane from '../../PreferencesComponents/PreferencesPane'
import PreferencesGroup from '../../PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '../../PreferencesComponents/PreferencesSegment'
import HomeServerSettings from './HomeServerSettings'

const HomeServer = () => {
  const { t } = useTranslation('settings')
  return (
    <PreferencesPane>
      <PreferencesGroup>
        <PreferencesSegment>
          <HomeServerSettings />
        </PreferencesSegment>
      </PreferencesGroup>

      <PreferencesGroup>
        <Title>{t('homeServerRemoteAccess')}</Title>
        <Subtitle>{t('homeServerRemoteHelp')}</Subtitle>
        <ol className="ms-3 mt-3 list-outside list-decimal">
          <li>
            <Trans
              t={t}
              i18nKey="homeServerTailscaleRegister"
              components={{ tailscale: <a className="text-info" href="https://tailscale.com/" /> }}
            />
          </li>
          <li className="mt-2">{t('homeServerTailscaleComputer')}</li>
          <li className="mt-2">{t('homeServerTailscaleMobile')}</li>
          <li className="mt-2">
            <Trans
              t={t}
              i18nKey="homeServerTailscaleConnect"
              values={{ url: 'http://100.112.45.106:3127' }}
              components={{ address: <bdi /> }}
            />
          </li>
        </ol>
      </PreferencesGroup>

      <PreferencesGroup>
        <Title>{t('homeServerBackup')}</Title>
        <Subtitle>{t('homeServerBackupHelp')}</Subtitle>
        <ol className="ms-3 mt-3 list-outside list-decimal">
          <li>{t('homeServerBackupChange', { action: t('homeServerChangeLocation') })}</li>
          <li className="mt-2">{t('homeServerBackupChoose')}</li>
          <li className="mt-2">{t('homeServerBackupRestart')}</li>
        </ol>
        <Text className="mt-3">{t('homeServerBackupEncrypted')}</Text>
      </PreferencesGroup>
    </PreferencesPane>
  )
}

export default HomeServer
