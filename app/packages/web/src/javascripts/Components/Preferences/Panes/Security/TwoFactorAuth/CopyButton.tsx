import { FunctionComponent, useState } from 'react'
import { addToast, ToastType } from '@standardnotes/toast'
import IconButton from '@/Components/Button/IconButton'
import { useTranslation } from 'react-i18next'

type Props = {
  copyValue: string
  successMessage?: string
}

const CopyButton: FunctionComponent<Props> = ({ copyValue: secretKey, successMessage }) => {
  const { t } = useTranslation(['settings', 'sharing'])
  const [isCopied, setCopied] = useState(false)
  return (
    <IconButton
      focusable={false}
      title={t('copyToClipboard')}
      icon={isCopied ? 'check' : 'copy'}
      className={`${isCopied ? 'success' : undefined} p-0`}
      onClick={async () => {
        try {
          if (!navigator.clipboard) {
            addToast({ type: ToastType.Error, message: t('copyToClipboardFailed') })
            return
          }
          await navigator.clipboard.writeText(secretKey)
          setCopied(true)
          addToast({ type: ToastType.Success, message: successMessage ?? t('sharing:copiedToClipboard') })
        } catch (error) {
          console.error(error)
          addToast({ type: ToastType.Error, message: t('copyToClipboardFailed') })
        }
      }}
    />
  )
}

export default CopyButton
