import { isDev } from '@/Utils'
import { observer } from 'mobx-react-lite'
import React, { FunctionComponent, KeyboardEventHandler, useCallback, useEffect, useRef, useState } from 'react'
import { AccountMenuPane } from './AccountMenuPane'
import Button from '@/Components/Button/Button'
import Checkbox from '@/Components/Checkbox/Checkbox'
import DecoratedInput from '@/Components/Input/DecoratedInput'
import DecoratedPasswordInput from '@/Components/Input/DecoratedPasswordInput'
import Icon from '@/Components/Icon/Icon'
import IconButton from '@/Components/Button/IconButton'
import AdvancedOptions from './AdvancedOptions'
import HorizontalSeparator from '../Shared/HorizontalSeparator'
import {
  getErrorFromErrorResponse,
  isErrorResponse,
  getCaptchaHeader,
  type RecoverAccountResult,
  type Result,
} from '@standardrednotes/snjs'
import { useApplication } from '../ApplicationProvider'
import { useCaptcha } from '@/Hooks/useCaptcha'
import MergeLocalDataCheckbox from './MergeLocalDataCheckbox'
import ConfirmNoMergeDialog from './ConfirmNoMergeDialog'
import { useTranslation } from 'react-i18next'
import { achievements, METRICS } from '@/Achievements'
import { renderSignInCopy, signInErrorCopy, type SignInCopy } from './signInCopy'
import { Authentik, useAuthentik } from './Authentik'

type Props = {
  onClose?: () => void
  setMenuPane: (pane: AccountMenuPane) => void
}

const SignInPane: FunctionComponent<Props> = ({ setMenuPane, onClose }) => {
  const application = useApplication()
  const close = onClose ?? application.accountMenuController.closeAccountMenu
  const { t } = useTranslation('auth')
  const { t: tSettings } = useTranslation('settings')

  const { notesAndTagsCount } = application.accountMenuController
  const [isRecoverySignIn, setIsRecoverySignIn] = useState(false)
  const auth = useAuthentik(undefined, isRecoverySignIn ? 'recovery' : undefined)
  const { canSubmit, recheck } = auth
  const [manualEmail, setEmail] = useState('')
  const email = auth.email ?? manualEmail
  const [password, setPassword] = useState('')
  // Standard Red Notes: optional workspace name for "multiple accounts per
  // email" (server flag WORKSPACES_PER_EMAIL_ENABLED). Always shown as optional;
  // leave blank for the default workspace. Ignored server-side when the flag is
  // off. NOTE: only the normal sign-in path carries this; recovery-code sign-in
  // resolves accounts differently and does not support workspace disambiguation.
  const [workspaceIdentifier, setWorkspaceIdentifier] = useState('')
  const [recoveryCodes, setRecoveryCodes] = useState('')
  const [accountRecoveryCode, setAccountRecoveryCode] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [newPasswordConfirmation, setNewPasswordConfirmation] = useState('')
  const [freshAccountRecoveryCode, setFreshAccountRecoveryCode] = useState('')
  const [savedFreshRecoveryCode, setSavedFreshRecoveryCode] = useState(false)
  const [recoveryNotice, setRecoveryNotice] = useState<{ key: string; followup?: SignInCopy }>()
  const [copyFailed, setCopyFailed] = useState(false)
  const [error, setError] = useState<SignInCopy>()
  const [isEphemeral, setIsEphemeral] = useState(false)

  const [isStrictSignin, setIsStrictSignin] = useState(false)
  const [isSigningIn, setIsSigningIn] = useState(false)
  const [shouldMergeLocal, setShouldMergeLocal] = useState(true)
  const [isPrivateUsername, setIsPrivateUsername] = useState(false)

  const [isAccountRecovery, setIsAccountRecovery] = useState(false)
  const [showNoMergeConfirmation, setShowNoMergeConfirmation] = useState(false)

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
    if (emailInputRef?.current) {
      emailInputRef.current?.focus()
    }
    if (isDev && window.devAccountEmail) {
      setEmail(window.devAccountEmail)
      setPassword(window.devAccountPassword as string)
    }
  }, [])

  const resetInvalid = useCallback(() => {
    setError(undefined)
  }, [])

  const handleEmailChange = useCallback((text: string) => {
    setEmail(text)
  }, [])

  const handlePasswordChange = useCallback((text: string) => {
    setError(undefined)
    setPassword(text)
  }, [])

  // Standard Red Notes: optional workspace name (WORKSPACES_PER_EMAIL_ENABLED).
  const handleWorkspaceIdentifierChange = useCallback((text: string) => {
    setWorkspaceIdentifier(text)
  }, [])

  const handleEphemeralChange = useCallback(() => {
    setIsEphemeral(!isEphemeral)
  }, [isEphemeral])

  const handleStrictSigninChange = useCallback(() => {
    setIsStrictSignin(!isStrictSignin)
  }, [isStrictSignin])

  const onRecoveryCodesChange = useCallback(
    (newIsRecoverySignIn: boolean, recoveryCodes?: string) => {
      setIsRecoverySignIn(newIsRecoverySignIn)
      if (newIsRecoverySignIn && recoveryCodes) {
        setRecoveryCodes(recoveryCodes)
      }
    },
    [setRecoveryCodes],
  )

  const handleShouldMergeChange = useCallback(() => {
    setShouldMergeLocal(!shouldMergeLocal)
  }, [shouldMergeLocal])

  const signIn = useCallback(() => {
    setIsSigningIn(true)
    emailInputRef?.current?.blur()
    passwordInputRef?.current?.blur()

    application
      // Standard Red Notes: pass the optional workspace name through to sign-in.
      // Empty string means the default workspace; ignored server-side unless
      // WORKSPACES_PER_EMAIL_ENABLED is on.
      .signIn(
        email,
        password,
        isStrictSignin,
        isEphemeral,
        shouldMergeLocal,
        false,
        hvmToken,
        workspaceIdentifier || undefined,
      )
      .then((response) => {
        const captchaURL = getCaptchaHeader(response)
        if (captchaURL) {
          setCaptchaURL(captchaURL)
        }
        if (isErrorResponse(response)) {
          throw new Error(getErrorFromErrorResponse(response).message)
        }
        close()
      })
      .catch((err) => {
        console.error(err)
        achievements.increment(METRICS.failedLoginsTotal)
        setError(signInErrorCopy(err, 'signInFailed'))
        recheck()
        setPassword('')
        setHVMToken('')
        passwordInputRef?.current?.blur()
      })
      .finally(() => {
        setIsSigningIn(false)
      })
  }, [
    application,
    close,
    email,
    hvmToken,
    isEphemeral,
    isStrictSignin,
    password,
    recheck,
    shouldMergeLocal,
    workspaceIdentifier,
  ])

  const recoverySignIn = useCallback(() => {
    setIsSigningIn(true)
    emailInputRef?.current?.blur()
    passwordInputRef?.current?.blur()

    application.signInWithRecoveryCodes
      .execute({
        recoveryCodes,
        username: email,
        password: password,
        hvmToken,
        mergeLocal: shouldMergeLocal,
      })
      .then((result: Result<void>) => {
        if (result.isFailed()) {
          const error = result.getError()
          try {
            const parsed = JSON.parse(error)
            if (parsed.captchaURL) {
              setHVMToken('')
              recheck()
              setCaptchaURL(parsed.captchaURL)
              return
            }
          } catch {
            setCaptchaURL('')
          }
          throw new Error(error)
        }
        close()
      })
      .catch((error: unknown) => {
        recheck()
        console.error(error)
        achievements.increment(METRICS.failedLoginsTotal)
        setError(signInErrorCopy(error, 'signInRecoveryFailed'))
        setPassword('')
        setHVMToken('')
        passwordInputRef?.current?.blur()
      })
      .finally(() => {
        setIsSigningIn(false)
      })
  }, [close, application.signInWithRecoveryCodes, email, hvmToken, password, recheck, recoveryCodes, shouldMergeLocal])

  const recoverAccount = useCallback(() => {
    setIsSigningIn(true)
    setError(undefined)
    application.recoverAccount
      .execute({
        recoveryCode: accountRecoveryCode,
        newPassword,
        newPasswordConfirmation,
        mergeLocal: shouldMergeLocal,
      })
      .then((result: Result<RecoverAccountResult>) => {
        if (result.isFailed()) {
          setHVMToken('')
          recheck()
          setError(signInErrorCopy(result.getError(), 'signInRecoveryFailed'))
          return
        }

        const outcome = result.getValue()
        setAccountRecoveryCode('')
        setNewPassword('')
        setNewPasswordConfirmation('')
        if (!outcome.passwordReset) {
          setRecoveryNotice({
            key: 'signInRecoveryPasswordUnchanged',
            followup: signInErrorCopy(outcome.passwordResetError, 'signInRecoveryPasswordRetry'),
          })
          return
        }
        if (outcome.reenrollmentError) {
          setRecoveryNotice({
            key: 'signInRecoveryPasswordChangedWithoutCode',
            followup:
              outcome.reenrollmentError === 'The password changed, but a fresh recovery code could not be created.'
                ? undefined
                : signInErrorCopy(outcome.reenrollmentError, 'signInRecoveryReenable'),
          })
          return
        }
        if (outcome.recoveryCode) {
          setFreshAccountRecoveryCode(outcome.recoveryCode)
          setSavedFreshRecoveryCode(false)
          setRecoveryNotice(undefined)
          setCopyFailed(false)
          return
        }

        setRecoveryNotice({ key: 'signInRecoveryPasswordChangedWithoutCode' })
      })
      .catch(() => {
        setHVMToken('')
        recheck()
        setError({ key: 'signInRecoveryFailed' })
      })
      .finally(() => {
        setIsSigningIn(false)
      })
  }, [accountRecoveryCode, application.recoverAccount, newPassword, newPasswordConfirmation, recheck, shouldMergeLocal])

  const onPrivateUsernameChange = useCallback(
    (newisPrivateUsername: boolean, privateUsernameIdentifier?: string) => {
      setIsPrivateUsername(newisPrivateUsername)
      if (newisPrivateUsername && privateUsernameIdentifier) {
        setEmail(privateUsernameIdentifier)
      }
    },
    [setEmail],
  )

  const performSignIn = useCallback(() => {
    if (!canSubmit()) {
      return
    }
    if (isAccountRecovery) {
      if (!accountRecoveryCode || !newPassword || !newPasswordConfirmation) {
        setError({ key: 'signInRecoveryFieldsRequired' })
        return
      }
      if (notesAndTagsCount > 0 && !shouldMergeLocal) {
        setShowNoMergeConfirmation(true)
        return
      }
      recoverAccount()
      return
    }

    if (!email || email.length === 0) {
      emailInputRef?.current?.focus()
      return
    }

    if (!password || password.length === 0) {
      passwordInputRef?.current?.focus()
      return
    }

    if (notesAndTagsCount > 0 && !shouldMergeLocal) {
      setShowNoMergeConfirmation(true)
      return
    }

    if (isRecoverySignIn) {
      recoverySignIn()
      return
    }

    signIn()
  }, [
    accountRecoveryCode,
    canSubmit,
    email,
    isAccountRecovery,
    isRecoverySignIn,
    newPassword,
    newPasswordConfirmation,
    notesAndTagsCount,
    password,
    recoverAccount,
    recoverySignIn,
    shouldMergeLocal,
    signIn,
  ])

  const handleSignInFormSubmit = useCallback(
    (e: React.SyntheticEvent) => {
      e.preventDefault()

      if (!canSubmit()) {
        return
      }
      if (captchaURL) {
        setShowCaptcha(true)
        return
      }

      performSignIn()
    },
    [canSubmit, captchaURL, performSignIn],
  )

  const handleKeyDown: KeyboardEventHandler = useCallback(
    (e) => {
      if (e.key === 'Enter') {
        handleSignInFormSubmit(e)
      }
    },
    [handleSignInFormSubmit],
  )

  useEffect(() => {
    if (!hvmToken) {
      return
    }

    performSignIn()
  }, [hvmToken, performSignIn])

  const copyFreshRecoveryCode = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(freshAccountRecoveryCode)
      setCopyFailed(false)
    } catch {
      setCopyFailed(true)
    }
  }, [freshAccountRecoveryCode])

  const finishRecoveredSignIn = useCallback(() => {
    if (!savedFreshRecoveryCode) {
      return
    }
    close()
  }, [close, savedFreshRecoveryCode])

  const accountRecoveryForm = (
    <div className="mb-1 px-3">
      <div className="border-warning bg-warning-faded mb-3 rounded border border-solid p-3 text-sm">
        {t('signInRecoveryTrustWarning')}
      </div>
      <DecoratedInput
        className={{ container: `mb-2 ${error ? 'border-danger' : ''}` }}
        left={[<Icon type="restore" className="text-neutral" />]}
        type="text"
        aria-label={t('signInRecoveryCode')}
        placeholder={t('signInRecoveryCode')}
        dir="ltr"
        value={accountRecoveryCode}
        onChange={(value) => {
          setAccountRecoveryCode(value)
          resetInvalid()
        }}
        onKeyDown={handleKeyDown}
        disabled={isSigningIn}
        spellcheck={false}
      />
      <DecoratedPasswordInput
        className={{ container: `mb-2 ${error ? 'border-danger' : ''}` }}
        disabled={isSigningIn}
        left={[<Icon type="password" className="text-neutral" />]}
        onChange={(value) => {
          setNewPassword(value)
          resetInvalid()
        }}
        onKeyDown={handleKeyDown}
        aria-label={t('signInRecoveryNewPassword')}
        placeholder={t('signInRecoveryNewPassword')}
        value={newPassword}
      />
      <DecoratedPasswordInput
        className={{ container: `mb-2 ${error ? 'border-danger' : ''}` }}
        disabled={isSigningIn}
        left={[<Icon type="password" className="text-neutral" />]}
        onChange={(value) => {
          setNewPasswordConfirmation(value)
          resetInvalid()
        }}
        onKeyDown={handleKeyDown}
        aria-label={t('signInRecoveryConfirmPassword')}
        placeholder={t('signInRecoveryConfirmPassword')}
        value={newPasswordConfirmation}
      />
      {error ? (
        <div className="text-danger my-2" role="alert">
          {renderSignInCopy(t, error)}
        </div>
      ) : null}
      {recoveryNotice ? (
        <div className="text-warning my-2" role="status">
          {t(recoveryNotice.key)}
          {recoveryNotice.followup ? ' ' + renderSignInCopy(t, recoveryNotice.followup) : null}
        </div>
      ) : null}
      <Button
        className="mt-1 mb-3"
        label={t(isSigningIn ? 'signInRecoveryProgress' : 'signInRecoverySubmit')}
        primary
        onClick={handleSignInFormSubmit}
        disabled={isSigningIn || auth.blocked}
        fullWidth
      />
      {notesAndTagsCount > 0 ? (
        <MergeLocalDataCheckbox
          checked={shouldMergeLocal}
          onChange={handleShouldMergeChange}
          disabled={isSigningIn}
          notesAndTagsCount={notesAndTagsCount}
        />
      ) : null}
      {recoveryNotice ? <Button className="mt-3" label={t('close')} onClick={close} fullWidth /> : null}
      {!recoveryNotice ? (
        <button
          type="button"
          className="text-info mt-4 w-full cursor-pointer border-0 bg-transparent text-center"
          onClick={() => {
            setIsAccountRecovery(false)
            setError(undefined)
            setRecoveryNotice(undefined)
          }}
        >
          {t('signInRecoveryBack')}
        </button>
      ) : null}
    </div>
  )

  const freshRecoveryCodeForm = (
    <div className="mb-1 px-3">
      <div className="border-warning bg-warning-faded mb-3 rounded border border-solid p-3">
        <div className="font-bold">{tSettings('accountRecoverySaveCode')}</div>
        <div className="mt-1 text-sm">{t('signInRecoveryReplacementWarning')}</div>
      </div>
      <textarea
        className="border-border bg-default min-h-24 w-full resize-y rounded border border-solid p-3 font-mono text-sm"
        readOnly
        value={freshAccountRecoveryCode}
        aria-label={tSettings('accountRecoveryNewCode')}
        dir="ltr"
      />
      <Button
        className="mt-2"
        label={tSettings('accountRecoveryCopyCode')}
        onClick={() => void copyFreshRecoveryCode()}
        fullWidth
      />
      {copyFailed ? (
        <div className="text-danger mt-2" role="alert">
          {tSettings('accountRecoveryCopyFailed')}
        </div>
      ) : null}
      <div className="mt-3">
        <Checkbox
          name="fresh-account-recovery-code-saved"
          label={tSettings('accountRecoveryCodeSaved')}
          checked={savedFreshRecoveryCode}
          onChange={() => setSavedFreshRecoveryCode((value) => !value)}
        />
      </div>
      <Button
        className="mt-3"
        primary
        label={tSettings('accountRecoveryFinish')}
        disabled={!savedFreshRecoveryCode}
        onClick={finishRecoveredSignIn}
        fullWidth
      />
    </div>
  )

  const signInForm = (
    <>
      <div className="mb-1 px-3">
        <DecoratedInput
          className={{ container: `mb-2 ${error ? 'border-danger' : null}` }}
          left={[<Icon type="email" className="text-neutral" />]}
          type="email"
          placeholder={t('account:email')}
          aria-label={t('account:email')}
          value={email}
          onChange={handleEmailChange}
          onFocus={resetInvalid}
          onKeyDown={handleKeyDown}
          disabled={isSigningIn || isPrivateUsername || !!auth.email}
          ref={emailInputRef}
          spellcheck={false}
        />
        <DecoratedPasswordInput
          className={{ container: `mb-2 ${error ? 'border-danger' : null}` }}
          disabled={isSigningIn}
          left={[<Icon type="password" className="text-neutral" />]}
          onChange={handlePasswordChange}
          onFocus={resetInvalid}
          onKeyDown={handleKeyDown}
          placeholder={t('account:password')}
          aria-label={t('account:password')}
          ref={passwordInputRef}
          value={password}
        />
        {/*
          Standard Red Notes: optional workspace name. On a server with
          WORKSPACES_PER_EMAIL_ENABLED, this selects which account ("workspace")
          under this email to sign into. Leave blank for the default workspace.
          Ignored on servers with the feature off.
        */}
        <DecoratedInput
          className={{ container: 'mb-2' }}
          left={[<Icon type="user" className="text-neutral" />]}
          type="text"
          placeholder={t('workspaceNameOptional')}
          aria-label={t('workspaceNameOptional')}
          value={workspaceIdentifier}
          onChange={handleWorkspaceIdentifierChange}
          onFocus={resetInvalid}
          onKeyDown={handleKeyDown}
          disabled={isSigningIn}
          spellcheck={false}
        />
        {error ? (
          <div className="text-danger my-2" role="alert">
            {renderSignInCopy(t, error)}
          </div>
        ) : null}
        <Button
          className="mt-1 mb-3"
          label={isSigningIn ? t('signingIn') : t('account:signIn')}
          primary
          onClick={handleSignInFormSubmit}
          disabled={isSigningIn || auth.blocked}
          fullWidth={true}
        />
        <Checkbox
          name="is-ephemeral"
          label={t('staySignedIn')}
          checked={!isEphemeral}
          disabled={isSigningIn || isRecoverySignIn}
          onChange={handleEphemeralChange}
        />
        {notesAndTagsCount > 0 ? (
          <MergeLocalDataCheckbox
            checked={shouldMergeLocal}
            onChange={handleShouldMergeChange}
            disabled={isSigningIn}
            notesAndTagsCount={notesAndTagsCount}
          />
        ) : null}
      </div>
      <HorizontalSeparator classes="my-2" />
      <AdvancedOptions
        disabled={isSigningIn}
        verifiedEmail={!!auth.email}
        onPrivateUsernameModeChange={onPrivateUsernameChange}
        onStrictSignInChange={handleStrictSigninChange}
        onRecoveryCodesChange={onRecoveryCodesChange}
      />
      <button
        type="button"
        className="text-info mt-3 w-full cursor-pointer border-0 bg-transparent px-3 text-center"
        disabled={isSigningIn}
        onClick={() => {
          setIsAccountRecovery(true)
          setIsRecoverySignIn(false)
          setError(undefined)
        }}
      >
        {t('signInRecoveryEntry')}
      </button>
    </>
  )

  const closeNoMergeConfirmation = useCallback(() => {
    setShowNoMergeConfirmation(false)
  }, [])

  const confirmSignInWithoutMerge = useCallback(() => {
    setShowNoMergeConfirmation(false)
    if (!canSubmit()) {
      return
    }
    if (isAccountRecovery) {
      recoverAccount()
    } else if (isRecoverySignIn) {
      recoverySignIn()
    } else {
      signIn()
    }
  }, [canSubmit, isAccountRecovery, isRecoverySignIn, recoverAccount, recoverySignIn, signIn])

  return (
    <>
      <div className="mt-1 mb-3 flex items-center px-3">
        <IconButton
          icon="arrow-left"
          title={t('goBack')}
          className="text-neutral me-2 flex p-0 rtl:rotate-180"
          onClick={() => setMenuPane(AccountMenuPane.GeneralMenu)}
          focusable={true}
          disabled={isSigningIn}
        />
        <div className="text-base font-bold">
          {showCaptcha
            ? t('humanVerification')
            : isAccountRecovery
              ? freshAccountRecoveryCode
                ? tSettings('accountRecoverySaveCode')
                : t('signInRecoveryHeading')
              : t('account:signIn')}
        </div>
      </div>
      {!showCaptcha && !freshAccountRecoveryCode && !recoveryNotice && <Authentik auth={auth} disabled={isSigningIn} />}
      {showCaptcha ? (
        <div className="p-[10px]">{captchaIframe}</div>
      ) : freshAccountRecoveryCode ? (
        freshRecoveryCodeForm
      ) : isAccountRecovery ? (
        accountRecoveryForm
      ) : (
        signInForm
      )}
      {!showCaptcha && !isAccountRecovery && !isRecoverySignIn && !recoveryNotice && auth.logoutUrl && (
        <form
          className="mt-3 border-t border-border px-3 pt-3 text-sm"
          method="post"
          action={auth.logoutUrl}
          target="_blank"
          rel="noopener"
          onSubmit={(event) => {
            if (isSigningIn || !auth.matchesHost() || event.currentTarget.action !== auth.logoutUrl) {
              event.preventDefault()
            }
          }}
        >
          <button type="submit" className="text-info underline disabled:opacity-50" disabled={isSigningIn}>
            {t('authentikBrowserLogout')}
          </button>
          <p className="text-passive-1 mt-1">{t('authentikBrowserLogoutHelp')}</p>
        </form>
      )}
      {showNoMergeConfirmation && (
        <ConfirmNoMergeDialog onClose={closeNoMergeConfirmation} onConfirm={confirmSignInWithoutMerge} />
      )}
    </>
  )
}

export default observer(SignInPane)
