import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import type { AssistantWebAccessMode } from '@/Assistant/assistantWebAccessPolicy'

const descriptions: Record<AssistantWebAccessMode, string> = {
  allow: 'assistantWebAllowHelp',
  safe: 'assistantWebSafeHelp',
  strict: 'assistantWebStrictHelp',
}
export default function AssistantWebAccessSetting({
  value,
  disabled,
  onChange,
}: {
  value: AssistantWebAccessMode
  disabled: boolean
  onChange: (value: AssistantWebAccessMode) => void
}) {
  const id = useId()
  const { t } = useTranslation('settings')
  return (
    <div className="mt-3">
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={id} className="text-sm font-medium">
          {t('assistantWebApprovals')}
        </label>
        <select
          id={id}
          aria-describedby={`${id}-description`}
          value={value}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value as AssistantWebAccessMode)}
          className="border-border bg-default text-default rounded border px-2 py-1 text-sm disabled:opacity-60"
        >
          <option value="allow">{t('assistantWebAllow')}</option>
          <option value="safe">{t('assistantWebSafe')}</option>
          <option value="strict">{t('assistantWebStrict')}</option>
        </select>
      </div>
      <p id={`${id}-description`} className="text-passive-1 mt-1 text-xs">
        {t(descriptions[value])}
      </p>
    </div>
  )
}
