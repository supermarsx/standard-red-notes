import { useTranslation } from 'react-i18next'
import { CheckmarkCircle } from '../UIElements/CheckmarkCircle'

export const FinishStep = () => {
  const { t } = useTranslation('settings')
  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-row items-start gap-3">
        <div className="pt-1">
          <CheckmarkCircle />
        </div>
        <div className="flex flex-col">
          <div className="text-base font-bold">{t('passwordChangeSuccess')}</div>
          <p>{t('credentialsUpdateApps')}</p>
        </div>
      </div>
    </div>
  )
}
