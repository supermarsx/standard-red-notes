import { alertDialog } from '@standardrednotes/ui-services'
import Button from '@/Components/Button/Button'
import { WebApplication } from '@/Application/WebApplication'
import { PurchaseFlowPane } from '@/Controllers/PurchaseFlow/PurchaseFlowPane'
import { observer } from 'mobx-react-lite'
import { ChangeEventHandler, FunctionComponent, useEffect, useRef, useState } from 'react'
import FloatingLabelInput from '@/Components/Input/FloatingLabelInput'
import { isEmailValid } from '@/Utils'
import { BlueDotIcon, CircleIcon, DiamondIcon } from '@standardrednotes/icons'
import { isErrorResponse, getCaptchaHeader } from '@standardrednotes/snjs'
import { useCaptcha } from '@/Hooks/useCaptcha'
import { useDeploymentBranding } from '@/Branding/DeploymentBranding'
import { useTranslation } from 'react-i18next'
import { renderSignInCopy, signInErrorCopy } from '@/Components/AccountMenu/signInCopy'

type Props = {
  application: WebApplication
}

const SignIn: FunctionComponent<Props> = ({ application }) => {
  const { t, i18n } = useTranslation('auth')
  const { name } = useDeploymentBranding()
  const { setCurrentPane } = application.purchaseFlowController
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [isSigningIn, setIsSigningIn] = useState(false)
  const [isEmailInvalid, setIsEmailInvalid] = useState(false)
  const [isPasswordInvalid, setIsPasswordInvalid] = useState(false)
  const [invalidCredentials, setInvalidCredentials] = useState(false)

  const [captchaURL, setCaptchaURL] = useState('')
  const [showCaptcha, setShowCaptcha] = useState(false)
  const [hvmToken, setHVMToken] = useState('')
  const captchaIframe = useCaptcha(captchaURL, (token) => {
    setHVMToken(token)
    setShowCaptcha(false)
    setCaptchaURL('')
  })

  const emailInputRef = useRef<HTMLInputElement>(null)
  const passwordInputRef = useRef<HTMLInputElement>(null)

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
    setIsPasswordInvalid(false)
    setInvalidCredentials(false)
  }

  const handleCreateAccountInstead = () => {
    if (isSigningIn) {
      return
    }
    setCurrentPane(PurchaseFlowPane.CreateAccount)
  }

  const handleSignIn = async () => {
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

    if (captchaURL) {
      setShowCaptcha(true)
      return
    }

    setIsSigningIn(true)

    try {
      const response = await application.signIn(email, password, undefined, undefined, undefined, undefined, hvmToken)
      const captchaURL = getCaptchaHeader(response)
      if (captchaURL) {
        setCaptchaURL(captchaURL)
        return
      } else {
        setCaptchaURL('')
      }
      if (isErrorResponse(response)) {
        throw new Error(response.data.error?.message)
      } else {
        application.purchaseFlowController.closePurchaseFlow()
        void application.purchaseFlowController.openPurchaseFlow()
      }
    } catch (err) {
      console.error(err)
      const copy = signInErrorCopy(err, 'signInFailed')
      if (copy.key === 'signInInvalidCredentials') {
        setIsEmailInvalid(true)
        setIsPasswordInvalid(true)
        setInvalidCredentials(true)
        setPassword('')
      } else {
        alertDialog({ text: () => renderSignInCopy(i18n.getFixedT(null, 'auth'), copy) }).catch(console.error)
      }
    } finally {
      setIsSigningIn(false)
    }
  }

  const signInForm = (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        void handleSignIn()
      }}
    >
      <div className="flex flex-col">
        <FloatingLabelInput
          className={`min-w-auto sm:min-w-90 ${isEmailInvalid && !invalidCredentials ? 'mb-2' : 'mb-4'}`}
          id="purchase-sign-in-email"
          type="email"
          label={t('account:email')}
          value={email}
          onChange={handleEmailChange}
          ref={emailInputRef}
          disabled={isSigningIn}
          isInvalid={isEmailInvalid}
        />
        {isEmailInvalid && !invalidCredentials ? (
          <div className="text-danger mb-4" role="alert">
            {t('signInValidEmail')}
          </div>
        ) : null}
        <FloatingLabelInput
          className={`min-w-auto sm:min-w-90 ${invalidCredentials ? 'mb-2' : 'mb-4'}`}
          id="purchase-sign-in-password"
          type="password"
          label={t('account:password')}
          value={password}
          onChange={handlePasswordChange}
          ref={passwordInputRef}
          disabled={isSigningIn}
          isInvalid={isPasswordInvalid}
        />
        {invalidCredentials ? (
          <div className="text-danger mb-4" role="alert">
            {t('signInInvalidCredentials')}
          </div>
        ) : null}
      </div>
      <Button
        className={`${isSigningIn ? 'min-w-30' : 'min-w-24'} mb-5 py-2.5`}
        primary
        label={t(isSigningIn ? 'signingIn' : 'account:signIn')}
        type="submit"
        disabled={isSigningIn}
      />
    </form>
  )

  return (
    <div className="flex items-center">
      <CircleIcon className="absolute top-[35%] -left-56 h-8 w-8" />
      <BlueDotIcon className="absolute top-[30%] -left-40 h-4 w-4" />
      <DiamondIcon className="absolute -bottom-5 left-0 -z-[1] h-26 w-26 -translate-x-1/2" />

      <CircleIcon className="absolute -right-56 bottom-[30%] h-8 w-8" />
      <BlueDotIcon className="absolute -right-44 bottom-[20%] h-4 w-4" />
      <DiamondIcon className="absolute top-0 -right-2 -z-[1] h-18 w-18 translate-x-1/2" />

      <div>
        <h1 className="mt-0 mb-2 text-2xl font-bold">{t('account:signIn')}</h1>
        <div className="mb-4 text-sm font-medium">{t('signInContinueTo', { name })}</div>
        {showCaptcha ? captchaIframe : signInForm}
        <div className="text-passive-1 text-sm font-medium">
          {t('signInNoAccount')}{' '}
          <button
            type="button"
            className="text-info cursor-pointer border-0 bg-transparent p-0 disabled:cursor-not-allowed"
            onClick={handleCreateAccountInstead}
            disabled={isSigningIn}
          >
            {t('createAccount')}
          </button>
        </div>
      </div>
    </div>
  )
}

export default observer(SignIn)
