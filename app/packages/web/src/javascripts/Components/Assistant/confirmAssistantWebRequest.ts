import { confirmDialog } from '@standardrednotes/ui-services'
import { escapeHtmlString } from '@standardrednotes/utils'
import { getAssistantCopy } from './useAssistantCopy'

export function confirmAssistantWebRequest(
  action: 'search' | 'fetch',
  value: string,
  purpose: 'chat' | 'research' | 'research-topic' = 'chat',
): Promise<boolean> {
  const search = action === 'search'
  const searchTitle = purpose === 'chat' ? 'assistantWebSearchTitle' : 'assistantWebResearchSearchTitle'
  const escapedValue = escapeHtmlString(value)
  return confirmDialog({
    title: () => getAssistantCopy(search ? searchTitle : 'assistantWebReadTitle'),
    text: () => {
      const request = getAssistantCopy(search ? 'assistantWebSearchQuery' : 'assistantWebPageUrl', {
        value: escapedValue,
      })
      const disclosure = getAssistantCopy('assistantWebRequestDisclosure')
      const topicDisclosure =
        purpose === 'research-topic' && search ? getAssistantCopy('assistantWebTopicDisclosure') : ''
      return [request, disclosure, topicDisclosure].filter(Boolean).join('\n\n')
    },
    confirmButtonText: () => getAssistantCopy(search ? 'assistantWebSearchAction' : 'assistantWebReadAction'),
  })
}
