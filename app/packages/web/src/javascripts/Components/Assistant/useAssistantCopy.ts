import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { englishAssistantCopy, type AssistantCopy } from '@/Assistant/assistantCopy'

export { getAssistantCopy, type AssistantCopy } from '@/Assistant/assistantCopy'

export function useAssistantCopy() {
  const { t } = useTranslation('editor')

  return useCallback<AssistantCopy>(
    (key, values) => t(key, { ...values, defaultValue: englishAssistantCopy(key, values) }),
    [t],
  )
}
