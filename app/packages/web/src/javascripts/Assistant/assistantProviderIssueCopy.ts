import i18n from '@/Internationalization/i18n'
import {
  englishAssistantProviderIssue,
  type AssistantProviderIssueCopy,
} from '@/Internationalization/Resources/en/assistantProviderIssues'

export const localizeAssistantProviderIssue: AssistantProviderIssueCopy = (key) => {
  const defaultValue = englishAssistantProviderIssue(key)
  return i18n.isInitialized ? i18n.t(key, { ns: 'settings', defaultValue }) : defaultValue
}
