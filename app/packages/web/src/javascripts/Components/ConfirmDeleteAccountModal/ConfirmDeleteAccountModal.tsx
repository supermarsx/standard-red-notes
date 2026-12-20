import { observer } from 'mobx-react-lite'
import { useCallback, useId } from 'react'
import { useTranslation } from 'react-i18next'
import { INVALID_PASSWORD } from '@standardrednotes/services'
import i18n from '@/Internationalization/i18n'
import Button from '@/Components/Button/Button'
import { WebApplication } from '@/Application/WebApplication'
import Icon from '../Icon/Icon'
import AlertDialog from '../AlertDialog/AlertDialog'

type Props = {
  application: WebApplication
}

function describeDeleteAccountError(message?: string): string {
  switch (message) {
    case INVALID_PASSWORD:
    case 'The password you entered is incorrect. Please try again.':
      return i18n.t('settings:accountRecoveryIncorrectPassword')
    case 'Session has read-only access.':
      return i18n.t('settings:deleteAccountReadOnly')
    case 'Please update your application to the latest version.':
      return i18n.t('settings:deleteAccountUpdateRequired')
    default:
      return i18n.t('settings:deleteAccountFailed')
  }
}

const ConfirmDeleteAccountModal = ({ application }: Props) => {
  const { t } = useTranslation('auth')
  const titleId = useId()
  const descriptionId = useId()

  const closeDialog = useCallback(() => {
    application.accountMenuController.setDeletingAccount(false)
  }, [application.accountMenuController])

  const confirm = useCallback(() => {
    const alerts = application.alerts
    closeDialog()
    void application.user.deleteAccount({ showSuccess: false }).then(
      (result) => {
        if (result.canceled) {
          return
        }
        const message = result.error
          ? describeDeleteAccountError(result.message)
          : i18n.t('settings:deleteAccountSuccess')
        void alerts.alert(message).catch(console.error)
      },
      (error: unknown) => {
        console.error(error)
        void alerts.alert(i18n.t('settings:deleteAccountUnconfirmed')).catch(console.error)
      },
    )
  }, [application, closeDialog])

  return (
    <AlertDialog closeDialog={closeDialog} aria-labelledby={titleId} aria-describedby={descriptionId}>
      <div className="flex items-center justify-between text-lg font-bold">
        <span id={titleId}>{t('deleteAccountTitle')}</span>
        <button
          className="hover:bg-contrast rounded p-1 font-bold"
          onClick={closeDialog}
          aria-label={t('common:close')}
        >
          <Icon type="close" />
        </button>
      </div>
      <div className="sk-panel-row">
        <div>
          <p id={descriptionId} className="text-foreground text-base lg:text-sm">
            {t('settings:deleteAccountConfirm')}
          </p>
        </div>
      </div>
      <div className="mt-4 flex justify-end gap-2">
        <Button onClick={closeDialog}>{t('common:cancel')}</Button>
        <Button primary colorStyle="danger" onClick={confirm}>
          {t('deleteMyAccountForGood')}
        </Button>
      </div>
    </AlertDialog>
  )
}

ConfirmDeleteAccountModal.displayName = 'ConfirmDeleteAccountModal'

const ConfirmDeleteAccountContainer = (props: Props) => {
  if (!props.application.accountMenuController.deletingAccount) {
    return null
  }
  return <ConfirmDeleteAccountModal {...props} />
}

export default observer(ConfirmDeleteAccountContainer)
