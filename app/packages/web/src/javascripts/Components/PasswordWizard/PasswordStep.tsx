import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import DecoratedPasswordInput from '../Input/DecoratedPasswordInput'

export const PasswordStep = ({
  onCurrentPasswordChange,
  onNewPasswordChange,
  onNewPasswordConfirmationChange,
  disabled,
}: {
  onCurrentPasswordChange: (value: string) => void
  onNewPasswordChange: (value: string) => void
  onNewPasswordConfirmationChange: (value: string) => void
  disabled: boolean
}) => {
  const { t } = useTranslation('settings')
  const [currentPassword, setCurrentPassword] = useState<string>('')
  const [newPassword, setNewPassword] = useState<string>('')
  const [newPasswordConfirmation, setNewPasswordConfirmation] = useState<string>('')

  const handleCurrentPasswordChange = (value: string) => {
    setCurrentPassword(value)
    onCurrentPasswordChange(value)
  }

  const handleNewPasswordChange = (value: string) => {
    setNewPassword(value)
    onNewPasswordChange(value)
  }

  const handleNewPasswordConfirmationChange = (value: string) => {
    setNewPasswordConfirmation(value)
    onNewPasswordConfirmationChange(value)
  }

  return (
    <div className="flex flex-col pb-1.5">
      <form>
        <label htmlFor="password-wiz-current-password" className="mb-1 block">
          {t('accountRecoveryPassword')}
        </label>

        <DecoratedPasswordInput
          autofocus={true}
          id="password-wiz-current-password"
          disabled={disabled}
          value={currentPassword}
          onChange={handleCurrentPasswordChange}
          type="password"
        />

        <div className="min-h-2" />

        <label htmlFor="password-wiz-new-password" className="mb-1 block">
          {t('auth:signInRecoveryNewPassword')}
        </label>

        <DecoratedPasswordInput
          id="password-wiz-new-password"
          disabled={disabled}
          value={newPassword}
          onChange={handleNewPasswordChange}
          type="password"
        />

        <div className="min-h-2" />

        <label htmlFor="password-wiz-confirm-new-password" className="mb-1 block">
          {t('auth:signInRecoveryConfirmPassword')}
        </label>

        <DecoratedPasswordInput
          id="password-wiz-confirm-new-password"
          disabled={disabled}
          value={newPasswordConfirmation}
          onChange={handleNewPasswordConfirmationChange}
          type="password"
        />
      </form>
    </div>
  )
}
