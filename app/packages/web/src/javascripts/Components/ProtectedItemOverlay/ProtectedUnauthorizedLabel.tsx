import { useTranslation } from 'react-i18next'

const ProtectedUnauthorizedLabel = () => {
  const { t } = useTranslation('auth')
  return <div className="text-center">{t('protectedItemNotice')}</div>
}

export default ProtectedUnauthorizedLabel
