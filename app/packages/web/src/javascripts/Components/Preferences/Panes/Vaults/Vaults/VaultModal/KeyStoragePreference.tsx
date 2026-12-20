import { KeySystemRootKeyStorageMode, classNames } from '@standardrednotes/snjs'
import StyledRadioInput from '@/Components/Radio/StyledRadioInput'
import { useTranslation } from 'react-i18next'

type KeyStorageOption = {
  value: KeySystemRootKeyStorageMode
  label: string
  description: string
}

const options: KeyStorageOption[] = [
  {
    value: KeySystemRootKeyStorageMode.Synced,
    label: 'vaultModalStorageSynced',
    description: 'vaultModalStorageSyncedHelp',
  },
  {
    value: KeySystemRootKeyStorageMode.Local,
    label: 'vaultModalStorageLocal',
    description: 'vaultModalStorageLocalHelp',
  },
  {
    value: KeySystemRootKeyStorageMode.Ephemeral,
    label: 'vaultModalStorageEphemeral',
    description: 'vaultModalStorageEphemeralHelp',
  },
]

export const KeyStoragePreference = ({
  value,
  onChange,
}: {
  value: KeySystemRootKeyStorageMode
  onChange: (value: KeySystemRootKeyStorageMode) => void
}) => {
  const { t } = useTranslation('sharing')
  return (
    <div>
      <div className="mb-3 text-lg">{t('vaultModalStorageTitle')}</div>
      <div role="radiogroup" aria-label={t('vaultModalStorageTitle')} className="space-y-3">
        {options.map((option) => {
          const isSelected = value === option.value
          return (
            <label
              key={option.value}
              className="grid grid-cols-[auto_1fr] gap-x-[0.65rem] gap-y-1 text-base font-medium md:text-sm"
            >
              <StyledRadioInput
                className="col-start-1 col-end-2 place-self-center"
                name="vault-key-storage-mode"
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
    </div>
  )
}
