import { FunctionComponent } from 'react'
import { Text } from '@/Components/Preferences/PreferencesComponents/Content'
import { observer } from 'mobx-react-lite'
import { TwoFactorAuth } from '../TwoFactorAuth'
import { useTranslation } from 'react-i18next'

type Props = {
  auth: TwoFactorAuth
}

const TwoFactorDescription: FunctionComponent<Props> = ({ auth }) => {
  const { t } = useTranslation('settings')
  return <Text>{t(auth.isLoggedIn() ? 'totpDescription' : 'totpSignInHelp')}</Text>
}

export default observer(TwoFactorDescription)
