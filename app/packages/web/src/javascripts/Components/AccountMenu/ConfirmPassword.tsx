import { observer } from 'mobx-react-lite'
import {
  FormEventHandler,
  FunctionComponent,
  KeyboardEventHandler,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react'
import { AccountMenuPane } from './AccountMenuPane'
import Button from '@/Components/Button/Button'
import Checkbox from '@/Components/Checkbox/Checkbox'
import DecoratedPasswordInput from '@/Components/Input/DecoratedPasswordInput'
import Icon from '@/Components/Icon/Icon'
import IconButton from '@/Components/Button/IconButton'
import { useApplication } from '../ApplicationProvider'
import { useCaptcha } from '@/Hooks/useCaptcha'
import { isErrorResponse } from '@standardrednotes/snjs'
import MergeLocalDataCheckbox from './MergeLocalDataCheckbox'
import ConfirmNoMergeDialog from './ConfirmNoMergeDialog'
import { useTranslation } from 'react-i18next'
import { Authentik, useAuthentik } from './Authentik'
import i18n from '@/Internationalization/i18n'
import { RegistrationErrorCopy, registrationErrorCopy } from './registrationErrorCopy'

type Props = {
  inviteToken?: string
  closeMenu?: () => void
  setMenuPane: (pane: AccountMenuPane) => void
  email: string
  password: string
  // Standard Red Notes: optional workspace name (WORKSPACES_PER_EMAIL_ENABLED).
  // Empty string means the default workspace; ignored server-side when the flag
  // is off.
  workspaceIdentifier?: string
}

const ConfirmPassword: FunctionComponent<Props> = ({
  setMenuPane,
  email,
  password,
  workspaceIdentifier,
  inviteToken,
  closeMenu,
}) => {
  const application = useApplication()
  const { t } = useTranslation('auth')
  const auth = useAuthentik(email, 'registration')
  const { canSubmit, recheck } = auth

  const { notesAndTagsCount } = application.accountMenuController
  const [confirmPassword, setConfirmPassword] = useState('')
  const [isRegistering, setIsRegistering] = useState(false)
  const [isEphemeral, setIsEphemeral] = useState(false)
  const [shouldMergeLocal, setShouldMergeLocal] = useState(true)
  const [error, setError] = useState<RegistrationErrorCopy>()

  const [hvmToken, setHVMToken] = useState('')
  const [captchaURL, setCaptchaURL] = useState('')
  const [showNoMergeConfirmation, setShowNoMergeConfirmation] = useState(false)
  // Standard Red Notes: APPROVAL / waitlist queue. Set when register resolves
  // with a pending-approval response so we show an "awaiting approval" screen
  // instead of proceeding to a signed-in state.
  const [awaitingApproval, setAwaitingApproval] = useState(false)
  const [awaitingEmailConfirmation, setAwaitingEmailConfirmation] = useState(false)

  const close = closeMenu ?? application.accountMenuController.closeAccountMenu

  const register = useCallback(() => {
    if (!canSubmit()) {
      return
    }
    if (inviteToken !== undefined && application.getHost.execute().getValue() !== window.defaultSyncServer) {
      setError({ key: 'inviteServerMismatch' })
      return
    }
    setIsRegistering(true)
    application
      // Standard Red Notes: pass the optional workspace name through to register.
      // An empty string is treated as the default workspace; the server ignores
      // it entirely unless WORKSPACES_PER_EMAIL_ENABLED is on. The invite token is
      // sent only when the launch carried `?invite=` (undefined otherwise).
      .register(
        email,
        password,
        hvmToken,
        isEphemeral,
        shouldMergeLocal,
        workspaceIdentifier || undefined,
        inviteToken,
        i18n.language,
      )
      .then((response) => {
        // Standard Red Notes: APPROVAL / waitlist queue. A pending-approval
        // response established NO session — do not proceed to a signed-in state;
        // show the awaiting-approval screen instead.
        if (response?.pendingApproval) {
          setAwaitingApproval(true)
          return
        }
        if (response?.emailConfirmationRequired) {
          setAwaitingEmailConfirmation(true)
          return
        }
        close()
        application.accountMenuController.setCurrentPane(AccountMenuPane.GeneralMenu)
      })
      .catch((err) => {
        console.error(err)
        setError(registrationErrorCopy(err))
        setHVMToken('')
        recheck()
      })
      .finally(() => {
        setIsRegistering(false)
      })
  }, [
    application,
    canSubmit,
    close,
    email,
    hvmToken,
    isEphemeral,
    password,
    recheck,
    shouldMergeLocal,
    workspaceIdentifier,
    inviteToken,
  ])

  const captchaIframe = useCaptcha(captchaURL, (token) => {
    setHVMToken(token)
    setCaptchaURL('')
  })

  useEffect(() => {
    if (!hvmToken) {
      return
    }

    register()
  }, [hvmToken, register])

  const passwordInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    passwordInputRef.current?.focus()
  }, [])

  const handlePasswordChange = useCallback((text: string) => {
    setConfirmPassword(text)
  }, [])

  const handleEphemeralChange = useCallback(() => {
    setIsEphemeral(!isEphemeral)
  }, [isEphemeral])

  const handleShouldMergeChange = useCallback(() => {
    setShouldMergeLocal(!shouldMergeLocal)
  }, [shouldMergeLocal])

  const checkIfCaptchaRequiredAndRegister = useCallback(() => {
    if (!canSubmit()) {
      return
    }
    application
      .getCaptchaUrl()
      .then((response) => {
        if (isErrorResponse(response)) {
          throw new Error()
        }
        const { captchaUIUrl } = response.data
        if (captchaUIUrl) {
          setCaptchaURL(captchaUIUrl)
        } else {
          setCaptchaURL('')
          register()
        }
      })
      .catch((error) => {
        console.error(error)
        setCaptchaURL('')
        register()
      })
  }, [application, canSubmit, register])

  const handleConfirmFormSubmit: FormEventHandler = useCallback(
    (e) => {
      e.preventDefault()
      if (!canSubmit()) {
        return
      }

      if (!password) {
        passwordInputRef.current?.focus()
        return
      }

      if (password !== confirmPassword) {
        setError({ key: 'registrationPasswordsMismatch' })
        setConfirmPassword('')
        passwordInputRef.current?.focus()
        return
      }

      if (notesAndTagsCount > 0 && !shouldMergeLocal) {
        setShowNoMergeConfirmation(true)
        return
      }

      checkIfCaptchaRequiredAndRegister()
    },
    [canSubmit, checkIfCaptchaRequiredAndRegister, confirmPassword, password, notesAndTagsCount, shouldMergeLocal],
  )

  const handleKeyDown: KeyboardEventHandler = useCallback(
    (e) => {
      if (error) {
        setError(undefined)
      }
      if (e.key === 'Enter') {
        handleConfirmFormSubmit(e)
      }
    },
    [handleConfirmFormSubmit, error],
  )

  const handleGoBack = useCallback(() => {
    setMenuPane(AccountMenuPane.Register)
  }, [setMenuPane])

  const closeNoMergeConfirmation = useCallback(() => {
    setShowNoMergeConfirmation(false)
  }, [])

  const confirmRegisterWithoutMerge = useCallback(() => {
    setShowNoMergeConfirmation(false)
    checkIfCaptchaRequiredAndRegister()
  }, [checkIfCaptchaRequiredAndRegister])

  const confirmPasswordForm = (
    <>
      <Authentik auth={auth} disabled={isRegistering} />
      <div className="mb-3 px-3 text-sm">
        {t('passwordResetWarningPart1')} <span className="text-danger">{t('passwordResetWarningHighlight')}</span>
        {t('passwordResetWarningPart2')}
      </div>
      <form onSubmit={handleConfirmFormSubmit} className="mb-1 px-3">
        {!isRegistering && (
          <DecoratedPasswordInput
            className={{ container: 'mb-2' }}
            disabled={isRegistering}
            left={[<Icon type="password" className="text-neutral" />]}
            onChange={handlePasswordChange}
            onKeyDown={handleKeyDown}
            placeholder={t('confirmPassword')}
            ref={passwordInputRef}
            value={confirmPassword}
          />
        )}
        {error && (
          <div className="text-danger my-2" role="alert">
            {t(error.key, { minimum: error.minimum })}
          </div>
        )}
        <Button
          primary
          fullWidth
          className="mt-1 mb-3"
          label={isRegistering ? t('creatingAccount') : t('createAccountAndSignIn')}
          onClick={handleConfirmFormSubmit}
          disabled={isRegistering || auth.blocked}
        />
        <Checkbox
          name="is-ephemeral"
          label={t('staySignedIn')}
          checked={!isEphemeral}
          onChange={handleEphemeralChange}
          disabled={isRegistering}
        />
        {notesAndTagsCount > 0 ? (
          <MergeLocalDataCheckbox
            checked={shouldMergeLocal}
            onChange={handleShouldMergeChange}
            disabled={isRegistering}
            notesAndTagsCount={notesAndTagsCount}
          />
        ) : null}
      </form>
    </>
  )

  // Standard Red Notes: APPROVAL / waitlist queue. Terminal screen shown when the
  // account was created PENDING (no session). Distinct from the normal flow — no
  // back button, no form — the user simply acknowledges and waits for approval.
  if (awaitingApproval) {
    return (
      <>
        <div className="mt-1 mb-3 flex items-center px-3">
          <div className="text-base font-bold">{t('awaitingApprovalTitle')}</div>
        </div>
        <div className="mb-3 px-3 text-sm">{t('awaitingApprovalMessage')}</div>
        <div className="px-3">
          <Button primary fullWidth className="mb-3" label={t('close')} onClick={close} />
        </div>
      </>
    )
  }

  if (awaitingEmailConfirmation) {
    return (
      <>
        <div className="mt-1 mb-3 flex items-center px-3">
          <div className="text-base font-bold">{t('emailConfirmationRequiredTitle')}</div>
        </div>
        <div className="mb-3 px-3 text-sm">{t('emailConfirmationRequiredMessage')}</div>
        <div className="px-3">
          <Button primary fullWidth className="mb-3" label={t('close')} onClick={close} />
        </div>
      </>
    )
  }

  return (
    <>
      <div className="mt-1 mb-3 flex items-center px-3">
        <IconButton
          icon="arrow-left"
          title={t('goBack')}
          className="text-neutral mr-2 flex p-0"
          onClick={handleGoBack}
          focusable={true}
          disabled={isRegistering}
        />
        <div className="text-base font-bold">{captchaURL ? t('humanVerification') : t('confirmPasswordTitle')}</div>
      </div>
      {captchaURL ? <div className="p-[10px]">{captchaIframe}</div> : confirmPasswordForm}
      {showNoMergeConfirmation && (
        <ConfirmNoMergeDialog onClose={closeNoMergeConfirmation} onConfirm={confirmRegisterWithoutMerge} />
      )}
    </>
  )
}

export default observer(ConfirmPassword)
