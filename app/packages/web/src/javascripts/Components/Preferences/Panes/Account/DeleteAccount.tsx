import { observer } from 'mobx-react-lite'
import PreferencesSegment from '@/Components/Preferences/PreferencesComponents/PreferencesSegment'
import { Text, Title } from '@/Components/Preferences/PreferencesComponents/Content'
import Button from '@/Components/Button/Button'
import PreferencesGroup from '@/Components/Preferences/PreferencesComponents/PreferencesGroup'
import { WebApplication } from '@/Application/WebApplication'
import { useTranslation } from 'react-i18next'

type Props = {
  application: WebApplication
}

const DeleteAccount = ({ application }: Props) => {
  const { t } = useTranslation('settings')
  if (!application.hasAccount()) {
    return null
  }
  return (
    <PreferencesGroup>
      <PreferencesSegment>
        <Title>{t('deleteAccountSettingsTitle')}</Title>
        <Text>{t('deleteAccountSettingsHelp')}</Text>
        <div className="mt-3 flex flex-row flex-wrap gap-3">
          <Button
            colorStyle="danger"
            label={t('deleteAccountSettingsAction')}
            onClick={() => {
              application.accountMenuController.setDeletingAccount(true)
            }}
          />
        </div>
      </PreferencesSegment>
    </PreferencesGroup>
  )
}

export default observer(DeleteAccount)
