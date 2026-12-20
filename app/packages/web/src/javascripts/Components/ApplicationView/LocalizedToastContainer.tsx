import { ToastContainer } from '@standardrednotes/toast'
import { useTranslation } from 'react-i18next'

export function LocalizedToastContainer() {
  const { t } = useTranslation('settings')
  return <ToastContainer dismissLabel={t('notificationDismiss')} />
}
