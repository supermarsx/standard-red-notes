import { Subtitle, Title, Text } from '@/Components/Preferences/PreferencesComponents/Content'
import PreferencesGroup from '@/Components/Preferences/PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '@/Components/Preferences/PreferencesComponents/PreferencesSegment'
import { WebApplication } from '@/Application/WebApplication'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import TextBackupsDesktop from './TextBackupsDesktop'

type Props = {
  application: WebApplication
}

const TextBackupsCrossPlatform = ({ application }: Props) => {
  const { t } = useTranslation('settings')
  const fileBackupsService = useMemo(() => application.fileBackups, [application])

  return fileBackupsService ? (
    <TextBackupsDesktop backupsService={fileBackupsService} />
  ) : (
    <>
      <PreferencesGroup>
        <PreferencesSegment>
          <Title>{t('localBackupEncryptedTextTitle')}</Title>
          <Subtitle>{t('localBackupEncryptedTextHelp')}</Subtitle>
          <Text className="mt-3">{t('localBackupDesktopRequired')}</Text>
        </PreferencesSegment>
      </PreferencesGroup>
    </>
  )
}

export default TextBackupsCrossPlatform
