import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import english from '@/Internationalization/Resources/en/assistantExtras'

export type AssistantCopy = (key: keyof typeof english, values?: Record<string, string | number>) => string

export function useAssistantCopy() {
  const { t } = useTranslation('editor')

  return useCallback<AssistantCopy>(
    (key, values) => {
      const defaultValue = values
        ? english[key].replace(/\{\{(\w+)\}\}/g, (placeholder, name: string) => String(values[name] ?? placeholder))
        : english[key]
      return t(key, { ...values, defaultValue })
    },
    [t],
  )
}
