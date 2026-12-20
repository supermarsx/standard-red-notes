import { KeySystemPasswordType, classNames } from '@standardrednotes/snjs'
import StyledRadioInput from '@/Components/Radio/StyledRadioInput'
import DecoratedPasswordInput from '@/Components/Input/DecoratedPasswordInput'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

type PasswordTypePreference = {
  value: KeySystemPasswordType
  label: string
  description: string
}

const options: PasswordTypePreference[] = [
  {
    value: KeySystemPasswordType.Randomized,
    label: 'vaultModalKeyRandom',
    description: 'vaultModalKeyRandomHelp',
  },
  {
    value: KeySystemPasswordType.UserInputted,
    label: 'vaultModalKeyCustom',
    description: 'vaultModalKeyCustomHelp',
  },
]

export const PasswordTypePreference = ({
  value,
  onChange,
  onCustomKeyChange,
}: {
  value: KeySystemPasswordType
  onChange: (value: KeySystemPasswordType) => void
  onCustomKeyChange: (value: string) => void
}) => {
  const { t } = useTranslation('sharing')
  const [customKey, setCustomKey] = useState('')

  const onKeyInputChange = (value: string) => {
    setCustomKey(value)
    onCustomKeyChange(value)
  }

  return (
    <div>
      <div className="mb-3 text-lg">{t('vaultModalKeyTitle')}</div>
      <div role="radiogroup" aria-label={t('vaultModalKeyTitle')} className="mb-1 space-y-3">
        {options.map((option) => {
          const isSelected = value === option.value
          return (
            <label
              key={option.value}
              className="grid grid-cols-[auto_1fr] gap-x-[0.65rem] gap-y-1 text-base font-medium md:text-sm"
            >
              <StyledRadioInput
                className="col-start-1 col-end-2 place-self-center"
                name="vault-key-type"
                checked={isSelected}
                onChange={() => {
                  onChange(option.value)
                }}
              />
              <div className={classNames('select-none', isSelected ? 'font-semibold' : '')}>{t(option.label)}</div>
              <div className="col-start-2 row-start-2 text-sm opacity-80">{t(option.description)}</div>
            </label>
          )
        })}
      </div>
      {value === KeySystemPasswordType.UserInputted && (
        <div className="mt-2">
          <DecoratedPasswordInput
            placeholder={t('vaultModalPassword')}
            aria-label={t('vaultModalPassword')}
            id="key-input"
            value={customKey}
            onChange={onKeyInputChange}
            type="password"
          />
        </div>
      )}
    </div>
  )
}
