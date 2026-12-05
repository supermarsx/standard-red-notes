import { Subtitle, Title, Text } from '@/Components/Preferences/PreferencesComponents/Content'
import PreferencesGroup from '@/Components/Preferences/PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '@/Components/Preferences/PreferencesComponents/PreferencesSegment'

import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import PlaintextBackupsDesktop from './PlaintextBackupsDesktop'
import { useApplication } from '@/Components/ApplicationProvider'

const PlaintextBackupsCrossPlatform = () => {
  const { t } = useTranslation('settings')
  const application = useApplication()
  const fileBackupsService = useMemo(() => application.fileBackups, [application])

  return fileBackupsService ? (
    <PlaintextBackupsDesktop backupsService={fileBackupsService} />
  ) : (
    <>
      <PreferencesGroup>
        <PreferencesSegment>
          <Title>{t('localBackupPlaintextTitle')}</Title>
          <Subtitle>{t('localBackupPlaintextHelp')}</Subtitle>
          <Text className="mt-3">{t('localBackupDesktopRequired')}</Text>
        </PreferencesSegment>
      </PreferencesGroup>
    </>
  )
}

export default PlaintextBackupsCrossPlatform
