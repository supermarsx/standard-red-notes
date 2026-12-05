import { FunctionComponent } from 'react'
import { Title } from '@/Components/Preferences/PreferencesComponents/Content'
import { observer } from 'mobx-react-lite'
import { TwoFactorAuth } from '../TwoFactorAuth'
import { useTranslation } from 'react-i18next'

type Props = {
  auth: TwoFactorAuth
}

const TwoFactorTitle: FunctionComponent<Props> = ({ auth }) => {
  const { t } = useTranslation('settings')
  return <Title>{t(auth.isLoggedIn() ? 'totpTitle' : 'totpUnavailable')}</Title>
}

export default observer(TwoFactorTitle)
