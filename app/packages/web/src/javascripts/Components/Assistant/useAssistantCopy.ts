import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import english from '@/Internationalization/Resources/en/assistantExtras'
import i18n from '@/Internationalization/i18n'

export type AssistantCopy = (key: keyof typeof english, values?: Record<string, string | number>) => string

function englishCopy(key: keyof typeof english, values?: Record<string, string | number>) {
  return values
    ? english[key].replace(/\{\{(\w+)\}\}/g, (placeholder, name: string) => String(values[name] ?? placeholder))
    : english[key]
}

/** Resolve copy at the time an asynchronous action shows feedback. */
export const getAssistantCopy: AssistantCopy = (key, values) => {
  const defaultValue = englishCopy(key, values)
  return i18n.isInitialized ? i18n.t(key, { ...values, ns: 'editor', defaultValue }) : defaultValue
}

export function useAssistantCopy() {
  const { t } = useTranslation('editor')

  return useCallback<AssistantCopy>((key, values) => t(key, { ...values, defaultValue: englishCopy(key, values) }), [t])
}
