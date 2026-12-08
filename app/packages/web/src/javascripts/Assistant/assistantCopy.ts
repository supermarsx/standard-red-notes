import englishExtras from '@/Internationalization/Resources/en/assistantExtras'
import englishReview from '@/Internationalization/Resources/en/assistantReview'
import englishRunNotices from '@/Internationalization/Resources/en/assistantRunNotices'
import i18n from '@/Internationalization/i18n'

const english = { ...englishExtras, ...englishReview, ...englishRunNotices }

export type AssistantCopy = (key: keyof typeof english, values?: Record<string, string | number>) => string

export const englishAssistantCopy: AssistantCopy = (key, values) => {
  return values
    ? english[key].replace(/\{\{(\w+)\}\}/g, (placeholder, name: string) => String(values[name] ?? placeholder))
    : english[key]
}

/** Resolve copy at the time an asynchronous action shows feedback. */
export const getAssistantCopy: AssistantCopy = (key, values) => {
  const defaultValue = englishAssistantCopy(key, values)
  return i18n.isInitialized ? i18n.t(key, { ...values, ns: 'editor', defaultValue }) : defaultValue
}
