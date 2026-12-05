import { FunctionComponent } from 'react'
import { useTranslation } from 'react-i18next'

import { Title } from '@/Components/Preferences/PreferencesComponents/Content'

const U2FTitle: FunctionComponent = () => {
  const { t } = useTranslation('settings')
  return <Title>{t('passkeyAccountTitle')}</Title>
}

export default U2FTitle
