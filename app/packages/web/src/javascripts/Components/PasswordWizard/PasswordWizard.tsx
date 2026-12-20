import { alertDialog } from '@standardrednotes/ui-services'
import { useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CredentialsChangeStrings } from '@standardrednotes/services'
import type { WebApplication } from '@/Application/WebApplication'
import { renderSignInCopy, signInErrorCopy, type SignInCopy } from '@/Components/AccountMenu/signInCopy'
import { useBeforeUnload } from '@/Hooks/useBeforeUnload'
import i18n from '@/Internationalization/i18n'
import Modal, { type ModalAction } from '../Modal/Modal'
import Spinner from '../Spinner/Spinner'
import { PasswordStep } from './PasswordStep'
import { FinishStep } from './FinishStep'
import { PreprocessingStep } from './PreprocessingStep'

type Props = {
  application: WebApplication
  dismissModal: () => void
}

function describePasswordChangeError(error: { message?: string }): SignInCopy {
  if (error.message === CredentialsChangeStrings.Failed) {
    return { key: 'settings:passwordChangeSyncFailed' }
  }
  return signInErrorCopy(error, 'settings:passwordChangeFailed')
}

const PasswordWizard = ({ application, dismissModal }: Props) => {
  const { t } = useTranslation('settings')
  const { t: authT } = useTranslation('auth')
  const [step, setStep] = useState<'preflight' | 'password' | 'finished'>(() => {
    return application.featuresController.isVaultsEnabled() ? 'preflight' : 'password'
  })
  const [preflightReady, setPreflightReady] = useState(false)
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [changing, setChanging] = useState(false)
  const [errorCopy, setErrorCopy] = useState<SignInCopy>()

  useBeforeUnload()

  const onPreflightReady = useCallback((needsConfirmation: boolean) => {
    if (needsConfirmation) {
      setPreflightReady(true)
    } else {
      setStep('password')
    }
  }, [])

  const dismiss = () => {
    if (changing) {
      void alertDialog({ text: () => i18n.t('settings:passwordChangePendingClose') }).catch(console.error)
    } else {
      dismissModal()
    }
  }

  const submit = async () => {
    if (changing) {
      return
    }
    if (step === 'finished') {
      dismiss()
      return
    }
    if (step === 'preflight') {
      if (preflightReady) {
        setStep('password')
      }
      return
    }
    if (!currentPassword) {
      setErrorCopy({ key: 'settings:accountRecoveryPasswordRequired' })
      return
    }
    if (!newPassword) {
      setErrorCopy({ key: 'settings:passwordChangeNewRequired' })
      return
    }
    if (newPassword !== confirmation) {
      setErrorCopy({ key: 'signInRecoveryMismatch' })
      return
    }
    if (!application.sessions.getUser()?.email) {
      setErrorCopy({ key: 'settings:passwordChangeEmailMissing' })
      return
    }

    setErrorCopy(undefined)
    setChanging(true)
    let submitted = false
    try {
      if (!(await application.validateAccountPassword(currentPassword))) {
        setErrorCopy({ key: 'settings:accountRecoveryIncorrectPassword' })
        return
      }
      await application.performDesktopTextBackup()
      submitted = true
      const { error } = await application.changePassword(currentPassword, newPassword, undefined, undefined, true, {
        showError: false,
      })
      if (error) {
        setErrorCopy(describePasswordChangeError(error))
        return
      }
      setCurrentPassword('')
      setNewPassword('')
      setConfirmation('')
      setStep('finished')
    } catch (error) {
      console.error(error)
      setErrorCopy({ key: submitted ? 'settings:passwordChangeUnconfirmed' : 'settings:passwordChangeFailed' })
    } finally {
      setChanging(false)
    }
  }

  const modalActions: ModalAction[] = [
    { label: t('common:cancel'), onClick: dismiss, type: 'cancel', mobileSlot: 'left' },
    {
      label: changing ? (
        <>
          <span className="md:hidden">
            <Spinner className="h-4 w-4" label={t('passwordChangeWorking')} />
          </span>
          <span className="hidden md:inline">{t('passwordChangeWorking')}</span>
        </>
      ) : (
        t(step === 'finished' ? 'common:done' : 'credentialsContinue')
      ),
      onClick: submit,
      type: 'primary',
      mobileSlot: 'right',
      disabled: changing || (step === 'preflight' && !preflightReady),
    },
  ]

  return (
    <div className="sn-component h-full w-full md:h-auto md:w-auto" id="password-wizard">
      <Modal title={t('credentialsChangePassword')} close={dismiss} actions={modalActions}>
        <div className="px-4.5 py-4">
          {step === 'preflight' && <PreprocessingStep application={application} onReady={onPreflightReady} />}
          {step === 'password' && (
            <PasswordStep
              onCurrentPasswordChange={setCurrentPassword}
              onNewPasswordChange={setNewPassword}
              onNewPasswordConfirmationChange={setConfirmation}
              disabled={changing}
            />
          )}
          {errorCopy && (
            <p className="text-danger mt-2" role="alert">
              {renderSignInCopy(authT, errorCopy)}
            </p>
          )}
          {step === 'finished' && <FinishStep />}
        </div>
      </Modal>
    </div>
  )
}

export default PasswordWizard
