import { alertDialog } from '@standardrednotes/ui-services'
import Button from '@/Components/Button/Button'
import { WebApplication } from '@/Application/WebApplication'
import { PurchaseFlowPane } from '@/Controllers/PurchaseFlow/PurchaseFlowPane'
import { observer } from 'mobx-react-lite'
import { ChangeEventHandler, FunctionComponent, useCallback, useEffect, useId, useRef, useState } from 'react'
import FloatingLabelInput from '@/Components/Input/FloatingLabelInput'
import { isEmailValid } from '@/Utils'
import { BlueDotIcon, CircleIcon, DiamondIcon, CreateAccountIllustration } from '@standardrednotes/icons'
import { useCaptcha } from '@/Hooks/useCaptcha'
import { AccountMenuPane } from '../../AccountMenu/AccountMenuPane'
import { isErrorResponse } from '@standardrednotes/snjs'
import { useTranslation } from 'react-i18next'
import { useDeploymentBranding } from '@/Branding/DeploymentBranding'
import { registrationErrorCopy } from '@/Components/AccountMenu/registrationErrorCopy'

type Props = {
  application: WebApplication
}

const CreateAccount: FunctionComponent<Props> = ({ application }) => {
  const { t, i18n } = useTranslation('auth')
  const { name } = useDeploymentBranding()
  const formId = useId()
  const { setCurrentPane } = application.purchaseFlowController
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [isCreatingAccount, setIsCreatingAccount] = useState(false)
  const [isEmailInvalid, setIsEmailInvalid] = useState(false)
  const [isPasswordNotMatching, setIsPasswordNotMatching] = useState(false)

  const [hvmToken, setHVMToken] = useState('')
  const [captchaURL, setCaptchaURL] = useState('')

  const register = useCallback(() => {
    setIsCreatingAccount(true)
    application
      .register(email, password, hvmToken, undefined, undefined, undefined, undefined, i18n.language)
      .then(() => {
        application.accountMenuController.closeAccountMenu()
        application.accountMenuController.setCurrentPane(AccountMenuPane.GeneralMenu)
        application.purchaseFlowController.closePurchaseFlow()
      })
      .catch((err) => {
        console.error(err)
        const { key, minimum } = registrationErrorCopy(err)
        alertDialog({ text: () => i18n.getFixedT(null, 'auth')(key, { minimum }) }).catch(console.error)
      })
      .finally(() => {
        setIsCreatingAccount(false)
      })
  }, [application, email, hvmToken, i18n, password])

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

  const checkIfCaptchaRequiredAndRegister = useCallback(() => {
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
  }, [application, register])

  const emailInputRef = useRef<HTMLInputElement>(null)
  const passwordInputRef = useRef<HTMLInputElement>(null)
  const confirmPasswordInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (emailInputRef.current) {
      emailInputRef.current?.focus()
    }
  }, [])

  const handleEmailChange: ChangeEventHandler<HTMLInputElement> = (e) => {
    setEmail(e.target.value)
    setIsEmailInvalid(false)
  }

  const handlePasswordChange: ChangeEventHandler<HTMLInputElement> = (e) => {
    setPassword(e.target.value)
  }

  const handleConfirmPasswordChange: ChangeEventHandler<HTMLInputElement> = (e) => {
    setConfirmPassword(e.target.value)
    setIsPasswordNotMatching(false)
  }

  const handleSignInInstead = () => {
    setCurrentPane(PurchaseFlowPane.SignIn)
  }

  const subscribeWithoutAccount = () => {
    void application.purchaseFlowController.openPurchaseWebpage()
  }

  const handleCreateAccount = async () => {
    if (!email) {
      emailInputRef?.current?.focus()
      return
    }

    if (!isEmailValid(email)) {
      setIsEmailInvalid(true)
      emailInputRef?.current?.focus()
      return
    }

    if (!password) {
      passwordInputRef?.current?.focus()
      return
    }

    if (!confirmPassword) {
      confirmPasswordInputRef?.current?.focus()
      return
    }

    if (password !== confirmPassword) {
      setConfirmPassword('')
      setIsPasswordNotMatching(true)
      confirmPasswordInputRef?.current?.focus()
      return
    }

    checkIfCaptchaRequiredAndRegister()
  }

  const CreateAccountForm = (
    <form
      id={formId}
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        void handleCreateAccount()
      }}
    >
      <div className="flex flex-col">
        <FloatingLabelInput
          className={`min-w-auto md:min-w-90 ${isEmailInvalid ? 'mb-2' : 'mb-4'}`}
          id="purchase-sign-in-email"
          type="email"
          label={t('account:email')}
          value={email}
          onChange={handleEmailChange}
          ref={emailInputRef}
          disabled={isCreatingAccount}
          isInvalid={isEmailInvalid}
        />
        {isEmailInvalid && (
          <div className="text-danger mb-4" role="alert">
            {t('signInValidEmail')}
          </div>
        )}
        <FloatingLabelInput
          className="mb-4 min-w-auto md:min-w-90"
          id="purchase-create-account-password"
          type="password"
          label={t('account:password')}
          value={password}
          onChange={handlePasswordChange}
          ref={passwordInputRef}
          disabled={isCreatingAccount}
        />
        <FloatingLabelInput
          className={`min-w-auto md:min-w-90 ${isPasswordNotMatching ? 'mb-2' : 'mb-4'}`}
          id="create-account-confirm"
          type="password"
          label={t('confirmPassword')}
          value={confirmPassword}
          onChange={handleConfirmPasswordChange}
          ref={confirmPasswordInputRef}
          disabled={isCreatingAccount}
          isInvalid={isPasswordNotMatching}
        />
        {isPasswordNotMatching ? (
          <div className="text-danger mb-4" role="alert">
            {t('registrationPasswordsMismatch')}
          </div>
        ) : null}
      </div>
    </form>
  )

  return (
    <div className="flex items-center">
      <CircleIcon className="absolute top-[40%] -left-28 h-8 w-8" />
      <BlueDotIcon className="absolute top-[35%] -left-10 h-4 w-4" />
      <DiamondIcon className="absolute -bottom-5 left-0 -z-[1] h-26 w-26 -translate-x-1/2" />

      <CircleIcon className="absolute -right-20 bottom-[35%] h-8 w-8" />
      <BlueDotIcon className="absolute -right-10 bottom-[25%] h-4 w-4" />
      <DiamondIcon className="absolute top-0 -right-2 -z-[1] h-18 w-18 translate-x-1/2" />

      <div className="me-0 lg:me-12">
        <h1 className="mt-0 mb-2 text-2xl font-bold">{t('createFreeAccount')}</h1>
        <div className="mb-4 text-sm font-medium">{t('signInContinueTo', { name })}</div>
        {captchaURL ? captchaIframe : CreateAccountForm}
        <div className="flex flex-col-reverse items-start justify-between md:flex-row md:items-center">
          <div className="flex flex-col">
            <button
              onClick={handleSignInInstead}
              disabled={isCreatingAccount}
              className="bg-default text-info mb-2 flex cursor-pointer items-start border-0 p-0 font-medium hover:underline"
            >
              {t('purchaseSignInInstead')}
            </button>
            {!application.isNativeIOS() && (
              <button
                onClick={subscribeWithoutAccount}
                disabled={isCreatingAccount}
                className="bg-default text-info flex cursor-pointer items-start border-0 p-0 font-medium hover:underline"
              >
                {t('purchaseSubscribeWithoutAccount')}
              </button>
            )}
          </div>
          <Button
            className="mb-4 py-2.5 md:mb-0"
            primary
            label={t(isCreatingAccount ? 'creatingAccount' : 'createAccount')}
            type="submit"
            form={formId}
            disabled={isCreatingAccount || !!captchaURL}
          />
        </div>
      </div>
      <CreateAccountIllustration className="hidden lg:block" />
    </div>
  )
}

export default observer(CreateAccount)
