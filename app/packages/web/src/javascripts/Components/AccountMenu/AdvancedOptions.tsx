import { observer } from 'mobx-react-lite'
import { FunctionComponent, ReactNode, useCallback, useEffect, useState } from 'react'
import Checkbox from '@/Components/Checkbox/Checkbox'
import DecoratedInput from '@/Components/Input/DecoratedInput'
import Icon from '@/Components/Icon/Icon'
import { useApplication } from '../ApplicationProvider'
import ServerPicker from './ServerPicker/ServerPicker'
import { useTranslation } from 'react-i18next'
import { alertDialog } from '@standardrednotes/ui-services'

type Props = {
  allowServerSelection?: boolean
  verifiedEmail?: boolean
  disabled?: boolean
  onPrivateUsernameModeChange?: (isPrivate: boolean, identifier?: string) => void
  onStrictSignInChange?: (isStrictSignIn: boolean) => void
  onRecoveryCodesChange?: (isRecoveryCodes: boolean, recoveryCodes?: string) => void
  children?: ReactNode
}

const AdvancedOptions: FunctionComponent<Props> = ({
  allowServerSelection = true,
  verifiedEmail = false,
  disabled = false,
  onPrivateUsernameModeChange,
  onStrictSignInChange,
  onRecoveryCodesChange,
  children,
}) => {
  const application = useApplication()
  const { t, i18n } = useTranslation('auth')

  const [showAdvanced, setShowAdvanced] = useState(true)

  const [isPrivateUsername, setIsPrivateUsername] = useState(false)
  const [privateUsername, setPrivateUsername] = useState('')

  const [isRecoveryCodes, setIsRecoveryCodes] = useState(false)
  const [recoveryCodes, setRecoveryCodes] = useState('')

  const [isStrictSignin, setIsStrictSignin] = useState(false)

  useEffect(() => {
    void application.homeServer?.isHomeServerRunning().then((isRunning) => {
      if (isRunning) {
        setShowAdvanced(true)
      }
    })
  }, [application.homeServer])

  useEffect(() => {
    const recomputePrivateUsername = async () => {
      const identifier = await application.computePrivateUsername(privateUsername)

      if (!identifier) {
        if (privateUsername?.length > 0) {
          alertDialog({ text: () => i18n.t('auth:unableToComputePrivateUsername') }).catch(console.error)
        }
        return
      }
      onPrivateUsernameModeChange?.(true, identifier)
    }

    if (privateUsername) {
      recomputePrivateUsername().catch(console.error)
    }
  }, [privateUsername, application, onPrivateUsernameModeChange, i18n])

  useEffect(() => {
    onPrivateUsernameModeChange?.(isPrivateUsername)
  }, [isPrivateUsername, onPrivateUsernameModeChange])

  const handleIsPrivateUsernameChange = useCallback(() => {
    setIsPrivateUsername(!isPrivateUsername)
  }, [isPrivateUsername])

  const handlePrivateUsernameNameChange = useCallback((name: string) => {
    setPrivateUsername(name)
  }, [])

  const handleIsRecoveryCodesChange = useCallback(() => {
    const newValue = !isRecoveryCodes
    setIsRecoveryCodes(newValue)
    onRecoveryCodesChange?.(newValue)

    if (!isRecoveryCodes) {
      setIsPrivateUsername(false)
      setIsStrictSignin(false)
    }
  }, [isRecoveryCodes, setIsPrivateUsername, setIsStrictSignin, onRecoveryCodesChange])

  const handleRecoveryCodesChange = useCallback(
    (recoveryCodes: string) => {
      setRecoveryCodes(recoveryCodes)
      if (recoveryCodes) {
        onRecoveryCodesChange?.(true, recoveryCodes)
      }
    },
    [onRecoveryCodesChange],
  )

  const handleStrictSigninChange = useCallback(() => {
    const newValue = !isStrictSignin
    setIsStrictSignin(newValue)
    onStrictSignInChange?.(newValue)
  }, [isStrictSignin, onStrictSignInChange])

  const toggleShowAdvanced = useCallback(() => {
    setShowAdvanced(!showAdvanced)
  }, [showAdvanced])

  return (
    <>
      <button
        type="button"
        aria-expanded={showAdvanced}
        className="text-text hover:bg-contrast hover:text-foreground focus:bg-info-backdrop flex w-full cursor-pointer items-center border-0 bg-transparent px-3 py-1.5 text-left text-sm font-bold focus:shadow-none"
        onClick={toggleShowAdvanced}
      >
        <div className="flex items-center">
          {t('advancedOptions')}
          <Icon type="chevron-down" className="text-passive-1 ms-1" />
        </div>
      </button>
      {showAdvanced ? (
        <>
          <div className="my-2 px-3">
            {children}

            <div className="mb-1 flex items-center justify-between">
              <Checkbox
                name="private-workspace"
                label={t('privateUsernameMode')}
                checked={isPrivateUsername && !verifiedEmail}
                disabled={disabled || isRecoveryCodes || verifiedEmail}
                onChange={handleIsPrivateUsernameChange}
              />
            </div>

            {isPrivateUsername && !verifiedEmail && (
              <>
                <DecoratedInput
                  className={{ container: 'mb-2' }}
                  left={[<Icon type="account-circle" className="text-neutral" />]}
                  type="text"
                  placeholder={t('username')}
                  aria-label={t('username')}
                  value={privateUsername}
                  onChange={handlePrivateUsernameNameChange}
                  disabled={disabled || isRecoveryCodes}
                  spellcheck={false}
                  autocomplete={false}
                />
              </>
            )}

            {onStrictSignInChange && (
              <div className="mb-1 flex items-center justify-between">
                <Checkbox
                  name="use-strict-signin"
                  label={t('useStrictSignIn')}
                  checked={isStrictSignin}
                  disabled={disabled || isRecoveryCodes}
                  onChange={handleStrictSigninChange}
                />
              </div>
            )}

            {onRecoveryCodesChange && (
              <div className="mb-1 flex items-center justify-between">
                <Checkbox
                  name="recovery-codes"
                  label={t('useRecoveryCode')}
                  checked={isRecoveryCodes}
                  disabled={disabled}
                  onChange={handleIsRecoveryCodesChange}
                />
              </div>
            )}

            {isRecoveryCodes && (
              <>
                <DecoratedInput
                  className={{ container: 'mb-2' }}
                  left={[<Icon type="security" className="text-neutral" />]}
                  type="text"
                  placeholder={t('recoveryCode')}
                  aria-label={t('recoveryCode')}
                  dir="ltr"
                  value={recoveryCodes}
                  onChange={handleRecoveryCodesChange}
                  disabled={disabled}
                  spellcheck={false}
                  autocomplete={false}
                />
              </>
            )}
          </div>
          {allowServerSelection && <ServerPicker />}
        </>
      ) : null}
    </>
  )
}

export default observer(AdvancedOptions)
