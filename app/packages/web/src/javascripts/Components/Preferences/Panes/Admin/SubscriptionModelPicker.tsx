import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { WebApplication } from '@/Application/WebApplication'
import { usePersonalModels } from '@/Assistant/personalChatGPT'
import { isValidSubscriptionId } from './aiBackendProfiles'

type Props = {
  application: WebApplication
  subscriptionId: string
  label: string
  placeholder: string
  value: string
  onChange: (model: string) => void
  disabled: boolean
}

export default function SubscriptionModelPicker({
  application,
  subscriptionId,
  label,
  placeholder,
  value,
  onChange,
  disabled,
}: Props) {
  const { t } = useTranslation('settings')
  // Subscription ids are editable. Hide the previous account's options immediately
  // and wait for typing to settle before refreshing credentials for another id.
  const [settledId, setSettledId] = useState(subscriptionId)
  useEffect(() => {
    if (settledId === subscriptionId) {
      return
    }
    const timer = setTimeout(() => setSettledId(subscriptionId), 450)
    return () => clearTimeout(timer)
  }, [subscriptionId, settledId])
  const ready = isValidSubscriptionId(subscriptionId) && settledId === subscriptionId
  const { models, loading, error, retry } = usePersonalModels(application, ready, subscriptionId)
  const missing = value && !models.some((model) => model.model === value)
  return (
    <div className="mt-1">
      <select
        aria-label={label}
        disabled={disabled || !ready || !models.length}
        className="border-border bg-default text-text w-full rounded border px-2 py-1.5 text-sm"
        value={value}
        onChange={(event) => onChange(event.currentTarget.value)}
      >
        <option value="">{loading ? t('personalModelsLoading') : placeholder}</option>
        {missing && (
          <option disabled value={value}>
            {value}
          </option>
        )}
        {models.map(({ model, label }) => (
          <option key={model} value={model}>
            {label}
          </option>
        ))}
      </select>
      {missing && models.length > 0 && <p role="status">{t('personalModelUnavailable')}</p>}
      {error && (
        <div role="alert">
          {t('personalModelsFailed')}{' '}
          <button type="button" className="text-info underline" disabled={disabled} onClick={retry}>
            {t('personalModelsRetry')}
          </button>
        </div>
      )}
    </div>
  )
}
