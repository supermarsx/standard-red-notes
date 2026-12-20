import { useTranslation } from 'react-i18next'
import { resolvePersonalModel, type PersonalModel, type PersonalModelDiscovery } from '@/Assistant/personalChatGPT'

type Props = {
  discovery: PersonalModelDiscovery
  value: PersonalModel
  onChange: (selection: PersonalModel) => void
  disabled?: boolean
  reset?: () => void
}

export default function PersonalModelControls({ discovery, value, onChange, disabled, reset }: Props) {
  const { t } = useTranslation('settings')
  const { models, loading, error, retry } = discovery
  if (loading) {
    return <span role="status">{t('personalModelsLoading')}</span>
  }
  if (error) {
    return (
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span role="alert" className="text-danger">
          {t('personalModelsFailed')}
        </span>
        <button type="button" className="text-info p-1 underline" disabled={disabled} onClick={retry}>
          {t('personalModelsRetry')}
        </button>
      </div>
    )
  }
  const selected = resolvePersonalModel(value, models)
  const option = models.find((candidate) => candidate.model === selected?.model)
  if (!selected || !option) {
    return null
  }
  const stale = (value.model && value.model !== selected.model) || (value.effort && value.effort !== selected.effort)
  return (
    <fieldset disabled={disabled} className="flex min-w-0 flex-wrap items-end gap-2 text-sm">
      <label className="min-w-0 flex-1">
        {t('adminProfilesModel')}
        <select
          className="border-border bg-default text-text block w-full min-w-0 rounded border p-1.5"
          value={selected.model}
          onChange={(event) => {
            const next = models.find((candidate) => candidate.model === event.currentTarget.value)
            if (next) {
              onChange({ model: next.model, effort: next.defaultEffort })
            }
          }}
        >
          {models.map(({ model, label, isDefault }) => (
            <option key={model} value={model}>
              {label}
              {isDefault && ' · ' + t('personalPlanDefault')}
            </option>
          ))}
        </select>
      </label>
      {option.efforts.length > 0 && (
        <label>
          {t('personalEffort')}
          <select
            className="border-border bg-default text-text block rounded border p-1.5"
            value={selected.effort}
            onChange={(event) => {
              const effort = event.currentTarget.value
              if (effort === option.defaultEffort || option.efforts.includes(effort)) {
                onChange({ model: option.model, effort })
              }
            }}
          >
            {option.efforts.map((effort) => (
              <option key={effort} value={effort}>
                {effort}
                {effort === option.defaultEffort && ' · ' + t('personalAuto')}
              </option>
            ))}
          </select>
        </label>
      )}
      {reset && (
        <button type="button" className="text-info p-1 underline" onClick={reset}>
          {t('personalReset')}
        </button>
      )}
      {stale && (
        <span role="status" className="text-passive-1 w-full">
          {t('personalModelsChanged')}
        </span>
      )}
    </fieldset>
  )
}
