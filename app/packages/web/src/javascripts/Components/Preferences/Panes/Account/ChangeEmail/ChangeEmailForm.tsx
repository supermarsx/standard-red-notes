import DecoratedInput from '@/Components/Input/DecoratedInput'
import DecoratedPasswordInput from '@/Components/Input/DecoratedPasswordInput'
import { Dispatch, SetStateAction, FunctionComponent } from 'react'
import { useTranslation } from 'react-i18next'

type Props = {
  setNewEmail: Dispatch<SetStateAction<string>>
  setCurrentPassword: Dispatch<SetStateAction<string>>
  disabled: boolean
}

const labelClassName = 'block mb-1'

const ChangeEmailForm: FunctionComponent<Props> = ({ setNewEmail, setCurrentPassword, disabled }) => {
  const { t } = useTranslation('settings')
  return (
    <div className="flex w-full flex-col">
      <div className="mb-3">
        <label className={labelClassName} htmlFor="change-email-email-input">
          {t('changeEmailNewAddress')}
        </label>
        <DecoratedInput
          type="email"
          id="change-email-email-input"
          dir="ltr"
          disabled={disabled}
          onChange={(newEmail) => {
            setNewEmail(newEmail)
          }}
        />
      </div>
      <div className="mb-2">
        <label className={labelClassName} htmlFor="change-email-password-input">
          {t('accountRecoveryPassword')}
        </label>
        <DecoratedPasswordInput
          id="change-email-password-input"
          type="password"
          disabled={disabled}
          onChange={(currentPassword) => {
            setCurrentPassword(currentPassword)
          }}
        />
      </div>
    </div>
  )
}

export default ChangeEmailForm
