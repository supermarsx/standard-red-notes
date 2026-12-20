import { FunctionComponent, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CredentialsChangeStrings, INVALID_PASSWORD } from '@standardrednotes/services'
import { alertDialog } from '@standardrednotes/ui-services'
import { WebApplication } from '@/Application/WebApplication'
import { useBeforeUnload } from '@/Hooks/useBeforeUnload'
import i18n from '@/Internationalization/i18n'
import { renderSignInCopy, signInErrorCopy } from '@/Components/AccountMenu/signInCopy'
import ChangeEmailForm from './ChangeEmailForm'
import ChangeEmailSuccess from './ChangeEmailSuccess'
import Modal, { ModalAction } from '@/Components/Modal/Modal'

type Props = {
  onCloseDialog: () => void
  application: WebApplication
}

function describeEmailChangeError(error: { message?: string }): string {
  switch (error.message) {
    case INVALID_PASSWORD:
    case 'The current password you entered is incorrect. Please try again.':
      return i18n.t('settings:accountRecoveryIncorrectPassword')
    case 'The email you entered is already taken. Please try again.':
      return i18n.t('settings:changeEmailTaken')
    case CredentialsChangeStrings.Failed:
      return i18n.t('settings:changeEmailSyncFailed')
  }
  if (error.message?.startsWith('Username ')) {
    return i18n.t('auth:signInValidEmail')
  }
  const { key } = signInErrorCopy(error, 'settings:changeEmailFailed')
  return renderSignInCopy(i18n.getFixedT(null, 'auth'), { key })
}

const ChangeEmail: FunctionComponent<Props> = ({ onCloseDialog, application }) => {
  const { t } = useTranslation('settings')
  const [currentPassword, setCurrentPassword] = useState('')
  const [newEmail, setNewEmail] = useState('')
  const [changing, setChanging] = useState(false)
  const [finished, setFinished] = useState(false)

  useBeforeUnload()

  const alert = (text: () => string) => {
    void alertDialog({ text }).catch(console.error)
  }

  const dismiss = () => {
    if (changing) {
      alert(() => i18n.t('settings:changeEmailPendingClose'))
    } else {
      onCloseDialog()
    }
  }

  const submit = async () => {
    if (changing) {
      return
    }
    if (finished) {
      dismiss()
      return
    }
    if (!currentPassword) {
      alert(() => i18n.t('settings:accountRecoveryPasswordRequired'))
      return
    }
    const email = newEmail.trim()
    if (!email) {
      alert(() => i18n.t('auth:signInValidEmail'))
      return
    }

    setChanging(true)
    try {
      if (!(await application.validateAccountPassword(currentPassword))) {
        alert(() => i18n.t('settings:accountRecoveryIncorrectPassword'))
        return
      }
      await application.performDesktopTextBackup()
      const { error } = await application.changeEmail(email, currentPassword, undefined, undefined, {
        showError: false,
      })
      if (error) {
        alert(() => describeEmailChangeError(error))
        return
      }
      setFinished(true)
    } catch (error) {
      console.error(error)
      alert(() => i18n.t('settings:changeEmailUnconfirmed'))
    } finally {
      setChanging(false)
    }
  }

  const modalActions: ModalAction[] = [
    { label: t('common:cancel'), onClick: dismiss, type: 'cancel', mobileSlot: 'left' },
    {
      label: t(finished ? 'common:done' : changing ? 'changeEmailWorking' : 'credentialsContinue'),
      onClick: submit,
      type: 'primary',
      mobileSlot: 'right',
      disabled: changing,
    },
  ]

  return (
    <Modal title={t('changeEmailTitle')} close={dismiss} actions={modalActions}>
      <div className="px-4.5 py-4">
        {finished ? (
          <ChangeEmailSuccess />
        ) : (
          <ChangeEmailForm setNewEmail={setNewEmail} setCurrentPassword={setCurrentPassword} disabled={changing} />
        )}
      </div>
    </Modal>
  )
}

export default ChangeEmail
