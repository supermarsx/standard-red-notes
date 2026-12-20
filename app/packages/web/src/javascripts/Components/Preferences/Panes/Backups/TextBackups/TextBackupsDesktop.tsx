import { observer } from 'mobx-react-lite'
import { Title, Text, Subtitle } from '@/Components/Preferences/PreferencesComponents/Content'
import { useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'
import Button from '@/Components/Button/Button'
import Switch from '@/Components/Switch/Switch'
import HorizontalSeparator from '@/Components/Shared/HorizontalSeparator'
import Icon from '@/Components/Icon/Icon'
import EncryptionStatusItem from '../../Security/EncryptionStatusItem'
import PreferencesGroup from '@/Components/Preferences/PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '@/Components/Preferences/PreferencesComponents/PreferencesSegment'
import { BackupServiceInterface } from '@standardrednotes/snjs'
import { useApplication } from '@/Components/ApplicationProvider'

type Props = {
  backupsService: BackupServiceInterface
}

const TextBackupsDesktop = ({ backupsService }: Props) => {
  const application = useApplication()
  const { t } = useTranslation('settings')
  const [backupsEnabled, setBackupsEnabled] = useState(backupsService.isTextBackupsEnabled())
  const [backupsLocation, setBackupsLocation] = useState(backupsService.getTextBackupsLocation())

  const changeBackupsLocation = useCallback(async () => {
    const newLocation = await backupsService.changeTextBackupsLocation()
    setBackupsLocation(newLocation)
  }, [backupsService])

  const openBackupsLocation = useCallback(async () => {
    await backupsService.openTextBackupsLocation()
  }, [backupsService])

  const toggleBackups = useCallback(async () => {
    if (backupsEnabled) {
      backupsService.disableTextBackups()
    } else {
      await backupsService.enableTextBackups()
    }

    setBackupsEnabled(backupsService.isTextBackupsEnabled())
    setBackupsLocation(backupsService.getTextBackupsLocation())
  }, [backupsEnabled, backupsService])

  const performBackup = useCallback(async () => {
    void application.desktopManager?.saveDesktopBackup()
  }, [application])

  return (
    <>
      <PreferencesGroup>
        <PreferencesSegment>
          <Title>{t('localBackupEncryptedTextTitle')}</Title>

          <div className="flex items-center justify-between">
            <div className="me-10 flex flex-col">
              <Subtitle>{t('localBackupEncryptedTextHelp')}</Subtitle>
            </div>
            <Switch aria-label={t('localBackupEncryptedTextTitle')} onChange={toggleBackups} checked={backupsEnabled} />
          </div>

          {!backupsEnabled && (
            <>
              <HorizontalSeparator classes="mt-2.5 mb-4" />
              <Text>{t('localBackupEncryptedTextDisabled')}</Text>
            </>
          )}
        </PreferencesSegment>

        {backupsEnabled && (
          <>
            <HorizontalSeparator classes="my-4" />

            <PreferencesSegment>
              <>
                <Text className="mb-3">{t('localBackupEncryptedTextDestination')}</Text>

                <EncryptionStatusItem
                  status={backupsLocation || t('homeServerLocationUnset')}
                  icon={<Icon type="attachment-file" className="min-h-5 min-w-5" />}
                  checkmark={false}
                />

                <div className="mt-2.5 flex flex-wrap gap-3">
                  <Button label={t('homeServerOpenLocation')} className="text-xs" onClick={openBackupsLocation} />
                  <Button label={t('homeServerChangeLocation')} className="text-xs" onClick={changeBackupsLocation} />
                </div>
              </>

              <HorizontalSeparator classes="my-4" />

              <Text className="mb-3">{t('localBackupRunHelp')}</Text>
              <div className="flex flex-row">
                <Button label={t('localBackupRun')} className="text-xs" onClick={performBackup} />
              </div>
            </PreferencesSegment>
          </>
        )}
      </PreferencesGroup>
    </>
  )
}

export default observer(TextBackupsDesktop)
