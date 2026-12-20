import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { efforts, type PersonalModel, validPersonalModel } from '@/Assistant/personalChatGPT'

type Props = {
  value: PersonalModel
  onChange: (selection: PersonalModel) => void
  disabled?: boolean
  reset?: () => void
}

export default function PersonalModelControls({ value, onChange, disabled, reset }: Props) {
  const { t } = useTranslation('settings')
  const models = useId()
  const valid = validPersonalModel(value)
  return (
    <fieldset disabled={disabled} className="flex min-w-0 flex-wrap items-end gap-2 text-sm">
      <label className="min-w-0 flex-1">
        {t('adminProfilesModel')}
        <input
          className="border-border bg-default text-text block w-full min-w-32 rounded border p-1.5"
          list={models}
          autoComplete="off"
          maxLength={96}
          value={value.model}
          aria-invalid={!valid}
          onChange={(event) => onChange({ ...value, model: event.target.value })}
        />
        <datalist id={models}>
          {['gpt-5.4', 'gpt-5.3-codex', 'gpt-5.2-codex', 'gpt-5-codex'].map((model) => (
            <option key={model} value={model} />
          ))}
        </datalist>
      </label>
      <label>
        {t('personalEffort')}
        <select
          className="border-border bg-default text-text block rounded border p-1.5"
          value={value.effort}
          onChange={(event) => onChange({ ...value, effort: event.target.value })}
        >
          {efforts.map((effort) => (
            <option key={effort} value={effort}>
              {effort || t('personalAuto')}
            </option>
          ))}
        </select>
      </label>
      {reset && (
        <button type="button" className="text-info p-1 underline" onClick={reset}>
          {t('personalReset')}
        </button>
      )}
      {!valid && (
        <span role="alert" className="text-danger w-full">
          {t('personalInvalid')}
        </span>
      )}
    </fieldset>
  )
}
