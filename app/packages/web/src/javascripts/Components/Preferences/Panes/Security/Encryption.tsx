import { observer } from 'mobx-react-lite'
import { FunctionComponent } from 'react'
import { useTranslation } from 'react-i18next'
import { Title, Text } from '../../PreferencesComponents/Content'
import PreferencesGroup from '../../PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '../../PreferencesComponents/PreferencesSegment'
import EncryptionEnabled from './EncryptionEnabled'
import { useApplication } from '@/Components/ApplicationProvider'

const Encryption: FunctionComponent = () => {
  const { t } = useTranslation('settings')
  const app = useApplication()

  const hasUser = app.hasAccount()
  const hasPasscode = app.hasPasscode()
  const isEncryptionEnabled = app.isEncryptionAvailable()

  const encryptionStatus = hasUser
    ? 'encryptionStatusAccount'
    : hasPasscode
      ? 'encryptionStatusLocal'
      : 'encryptionStatusOff'

  return (
    <PreferencesGroup>
      <PreferencesSegment>
        <Title>{t('encryption')}</Title>
        <Text>{t(encryptionStatus)}</Text>

        {isEncryptionEnabled && <EncryptionEnabled />}
      </PreferencesSegment>
    </PreferencesGroup>
  )
}

export default observer(Encryption)
