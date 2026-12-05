import { useTranslation } from 'react-i18next'
import english from '@/Internationalization/Resources/en/checklistTotals'
import { useCallback } from 'react'

export type ChecklistTotalLabel = (key: keyof typeof english, values?: Record<string, string>) => string

export function useChecklistTotalTranslation() {
  const { t, i18n } = useTranslation('editor')
  const label: ChecklistTotalLabel = useCallback(
    (key, values) => t(key, { defaultValue: english[key], ...values }),
    [t],
  )
  return { label, locale: i18n?.language || 'en-US' }
}
