import i18n from '@/Internationalization/i18n'
import assistantProviderIssues from '@/Internationalization/Resources/en/assistantProviderIssues'
import { AssistantCompletionError } from '@/Assistant/AssistantCompletionError'

// The provider layer returns diagnostic strings. Match its first-party copy
// while keeping any provider-supplied diagnostic intact.
export function describeAutoOrganizeFailure(error: unknown): string | undefined {
  if (error instanceof AssistantCompletionError) {
    const description = error.describe()
    if (description) {
      return description
    }
  }
  if (!(error instanceof Error)) {
    return undefined
  }
  const { message } = error
  const configurationIssue = Object.entries(assistantProviderIssues).find(([, english]) => english === message)?.[0]
  if (configurationIssue) {
    return i18n.t(`settings:${configurationIssue}`)
  }

  const http = /^(Assistant endpoint|Assistant server proxy) returned HTTP (\d{3})\.(.*)$/.exec(message)
  if (http) {
    const [, source, status, suffix] = http
    const proxy = source === 'Assistant server proxy'
    const numericStatus = Number(status)
    const parts = [i18n.t(proxy ? 'notes:autoOrganizeProxyHttp' : 'settings:assistantEndpointModelHttp', { status })]
    if (!proxy && (numericStatus === 404 || numericStatus === 405)) {
      parts.push(i18n.t('settings:assistantEndpointCheckRoute'))
    } else if (proxy && numericStatus === 404) {
      parts.push(i18n.t('notes:autoOrganizeProxyRoute'))
    } else if (numericStatus === 401 || numericStatus === 403) {
      parts.push(i18n.t(proxy ? 'notes:autoOrganizeSession' : 'settings:assistantEndpointCheckCredential'))
    } else if (numericStatus === 429) {
      parts.push(i18n.t('settings:assistantEndpointLimit'))
    }

    const detail = / Provider message: (.+)$/.exec(suffix)?.[1]
    if (detail) {
      parts.push(i18n.t('settings:assistantEndpointProviderMessage', { detail }))
    }
    return parts.join(' ')
  }

  if (message.startsWith('Could not reach the assistant endpoint.')) {
    return i18n.t('settings:assistantEndpointModelNetwork')
  }
  if (message.startsWith('Could not reach the assistant proxy.')) {
    return i18n.t('notes:autoOrganizeProxyNetwork')
  }
  if (message.startsWith('The assistant response reached its time limit.')) {
    return i18n.t('notes:autoOrganizeTimeout')
  }
  if (message.startsWith('The assistant response stopped because the session needs to be renewed.')) {
    return i18n.t('notes:autoOrganizeSession')
  }
  if (message === 'Assistant request was cancelled.' || message.startsWith('Assistant response was stopped.')) {
    return i18n.t('notes:autoOrganizeCanceled')
  }
  if (
    message === 'The assistant proxy returned malformed stream data.' ||
    message === 'The assistant proxy ended before reporting a completion reason.' ||
    message === 'The configured assistant provider ended before reporting a completion reason.' ||
    message.startsWith('The connection to the assistant ')
  ) {
    return i18n.t('notes:autoOrganizeInterrupted')
  }

  return undefined
}
