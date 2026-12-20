import { FunctionComponent, useState } from 'react'
import { ToastType } from '@standardrednotes/toast'
import IconButton from '@/Components/Button/IconButton'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'
import { useTranslation } from 'react-i18next'

type Props = {
  copyValue: string
  successMessageKey?: string
}

const CopyButton: FunctionComponent<Props> = ({ copyValue, successMessageKey = 'sharing:copiedToClipboard' }) => {
  const { t, i18n } = useTranslation('settings')
  const [isCopied, setCopied] = useState(false)
  const reportFailure = () =>
    addLocalizedToast({ type: ToastType.Error }, () => ({ message: i18n.t('settings:copyToClipboardFailed') }))
  return (
    <IconButton
      focusable={false}
      title={t('copyToClipboard')}
      icon={isCopied ? 'check' : 'copy'}
      className={`${isCopied ? 'success' : undefined} p-0`}
      onClick={async () => {
        try {
          if (!navigator.clipboard) {
            reportFailure()
            return
          }
          await navigator.clipboard.writeText(copyValue)
          setCopied(true)
          addLocalizedToast({ type: ToastType.Success }, () => ({ message: i18n.t(successMessageKey) }))
        } catch (error) {
          console.error(error)
          reportFailure()
        }
      }}
    />
  )
}

export default CopyButton
