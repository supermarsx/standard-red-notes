import { FunctionComponent } from 'react'
import { useTranslation } from 'react-i18next'

const ChangeEmailSuccess: FunctionComponent = () => {
  const { t } = useTranslation('settings')
  return (
    <div>
      <div className="text-info mb-2 font-bold">{t('changeEmailSuccess')}</div>
      <p>{t('changeEmailUpdateApps')}</p>
    </div>
  )
}

export default ChangeEmailSuccess
