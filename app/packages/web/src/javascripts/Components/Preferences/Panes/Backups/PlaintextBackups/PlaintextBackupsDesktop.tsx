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

type Props = {
  backupsService: BackupServiceInterface
}

const PlaintextBackupsDesktop = ({ backupsService }: Props) => {
  const { t } = useTranslation('settings')
  const [backupsEnabled, setBackupsEnabled] = useState(backupsService.isPlaintextBackupsEnabled())
  const [backupsLocation, setBackupsLocation] = useState(backupsService.getPlaintextBackupsLocation())

  const changeBackupsLocation = useCallback(async () => {
    const newLocation = await backupsService.changePlaintextBackupsLocation()
    setBackupsLocation(newLocation)
  }, [backupsService])

  const openBackupsLocation = useCallback(async () => {
    await backupsService.openPlaintextBackupsLocation()
  }, [backupsService])

  const toggleBackups = useCallback(async () => {
    if (backupsEnabled) {
      backupsService.disablePlaintextBackups()
    } else {
      await backupsService.enablePlaintextBackups()
    }

    setBackupsEnabled(backupsService.isPlaintextBackupsEnabled())
    setBackupsLocation(backupsService.getPlaintextBackupsLocation())
  }, [backupsEnabled, backupsService])

  return (
    <>
      <PreferencesGroup>
        <PreferencesSegment>
          <Title>{t('localBackupPlaintextTitle')}</Title>

          <div className="flex items-center justify-between">
            <div className="me-10 flex flex-col">
              <Subtitle>{t('localBackupPlaintextHelp')}</Subtitle>
            </div>
            <Switch aria-label={t('localBackupPlaintextTitle')} onChange={toggleBackups} checked={backupsEnabled} />
          </div>

          {!backupsEnabled && (
            <>
              <HorizontalSeparator classes="mt-2.5 mb-4" />
              <Text>{t('localBackupPlaintextDisabled')}</Text>
            </>
          )}
        </PreferencesSegment>

        {backupsEnabled && (
          <>
            <HorizontalSeparator classes="my-4" />
            <PreferencesSegment>
              <>
                <Text className="mb-3">{t('localBackupPlaintextDestination')}</Text>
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
            </PreferencesSegment>
          </>
        )}
      </PreferencesGroup>
    </>
  )
}

export default observer(PlaintextBackupsDesktop)
