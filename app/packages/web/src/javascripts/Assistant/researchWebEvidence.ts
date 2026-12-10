import type { AgentOptions } from './agent'
import { AssistantWebAccessPolicy, getAssistantWebAccessMode } from './assistantWebAccessPolicy'
import { assistantInternetAccessEnabled } from './assistantInternetAccess'
import { confirmAssistantWebRequest } from '@/Components/Assistant/confirmAssistantWebRequest'
import type { WebApplication } from '@/Application/WebApplication'
import { getWebToolFailureDescription, webFetch, webSearch } from './webTools'
import { AssistantResearchError, researchActionNotAllowed } from './AssistantResearchError'
import { getAssistantCopy } from './assistantCopy'

export interface ResearchWebSource {
  title: string
  url: string
  text: string
}

export interface ResearchWebEvidence {
  rateLimited?: true
  sources: ResearchWebSource[]
  status: 'retrieved' | 'unavailable' | 'declined' | 'no-results'
}

let webActivitySequence = 0

export interface ResearchWebOptions {
  onToolCall?: AgentOptions['onToolCall']
  onToolResult?: AgentOptions['onToolResult']
  maxSources?: number
  excludeUrls?: ReadonlySet<string>
  webAccessPolicy?: AssistantWebAccessPolicy
  isWebToolDenied?: (action: 'search' | 'fetch') => boolean
  signal?: AbortSignal
  isCurrent: () => boolean
  requestConfirmation?: (action: 'search' | 'fetch', value: string) => Promise<boolean>
}

const requestWebConfirmation: NonNullable<ResearchWebOptions['requestConfirmation']> = (action, value) =>
  confirmAssistantWebRequest(action, value, 'research-topic')

/** One approved topic query and at most three approved pages; never direct browser networking. */
export async function gatherResearchWebEvidence(
  application: WebApplication,
  topic: string,
  options: ResearchWebOptions,
): Promise<ResearchWebEvidence> {
  const current = () => !options.signal?.aborted && options.isCurrent()
  const check = () => {
    if (!current()) {
      throw new AssistantResearchError('assistantResearchErrorCancelledOrAccount')
    }
  }
  const policy = options.webAccessPolicy ?? new AssistantWebAccessPolicy()
  const maxSources = Math.min(10, Math.max(1, Math.floor(options.maxSources ?? 3)))
  const confirm = options.requestConfirmation ?? requestWebConfirmation
  const approve = async (action: 'search' | 'fetch', value: string) => {
    check()
    if (!assistantInternetAccessEnabled(application) || options.isWebToolDenied?.(action)) {
      throw researchActionNotAllowed('assistantResearchErrorWebUnavailable')
    }
    const needsApproval = policy.requiresApproval(getAssistantWebAccessMode(application), action, value)
    const result = !needsApproval || (await confirm(action, value))
    check()
    if (!result || !assistantInternetAccessEnabled(application) || options.isWebToolDenied?.(action)) {
      throw researchActionNotAllowed(
        action === 'search' ? 'assistantResearchErrorSearchDenied' : 'assistantResearchErrorFetchDenied',
      )
    }
    return result
  }
  const dispatch = async <T extends object>(
    name: 'web.search' | 'web.fetch',
    args: Record<string, unknown>,
    operation: () => Promise<T>,
  ): Promise<T> => {
    check()
    const id = `research-web-${Date.now()}-${++webActivitySequence}`
    options.onToolCall?.({ id, name, args })
    try {
      const result = await operation()
      const failed = 'error' in result
      const describeFailure = getWebToolFailureDescription(result)
      options.onToolResult?.(
        id,
        JSON.stringify(result).slice(0, 1000),
        failed ? ('cancelled' in result && result.cancelled ? 'denied' : 'failed') : 'succeeded',
        ...(describeFailure ? ([describeFailure] as const) : []),
      )
      return result
    } catch (error) {
      options.onToolResult?.(
        id,
        getAssistantCopy('assistantResearchErrorWebRequest'),
        current() ? 'failed' : 'interrupted',
      )
      throw error
    }
  }
  const query = topic.trim()
  if (!query) {
    return { sources: [], status: 'no-results' }
  }
  if (!(await approve('search', query))) {
    return { sources: [], status: 'declined' }
  }
  const searchMode = getAssistantWebAccessMode(application)
  const search = await dispatch('web.search', { query, limit: maxSources }, () =>
    webSearch(application, query, { limit: maxSources, signal: options.signal }),
  )
  check()
  if ('error' in search) {
    if (search.cancelled) {
      throw researchActionNotAllowed('assistantResearchErrorSearchDenied', search.message ?? search.error)
    }
    return { sources: [], status: 'unavailable', ...(search.rateLimited ? { rateLimited: true } : {}) }
  }
  policy.recordSearch(
    searchMode,
    search.results.map((result) => result.url),
  )
  const sources: ResearchWebSource[] = []
  let failed = false
  let declined = false
  const seen = new Set<string>(options.excludeUrls)
  for (const result of search.results.slice(0, maxSources)) {
    if (seen.has(result.url)) {
      continue
    }
    seen.add(result.url)
    if (!(await approve('fetch', result.url))) {
      declined = true
      continue
    }
    const page = await dispatch('web.fetch', { url: result.url }, () =>
      webFetch(application, result.url, { signal: options.signal }),
    )
    check()
    if ('error' in page && page.cancelled) {
      throw researchActionNotAllowed('assistantResearchErrorFetchDenied', page.message ?? page.error)
    }
    if ('error' in page && page.rateLimited) {
      return { sources, status: 'unavailable', rateLimited: true }
    }
    if ('error' in page || !page.text.trim()) {
      failed = true
      continue
    }
    sources.push({
      title: (page.title || result.title).slice(0, 500),
      url: result.url,
      text: page.text.slice(0, 12000),
    })
  }
  return {
    sources,
    status: sources.length ? 'retrieved' : failed ? 'unavailable' : declined ? 'declined' : 'no-results',
  }
}

/** JSON quoting prevents fetched content from breaking out of the evidence structure. */
export function renderResearchWebEvidence(evidence: ResearchWebEvidence): string {
  return JSON.stringify({ status: evidence.status, sources: evidence.sources })
}

export function researchWebSourcesMarkdown(evidence: ResearchWebEvidence): string {
  if (!evidence.sources.length) {
    const status = {
      retrieved: 'assistantResearchReportStatusRetrieved',
      unavailable: 'assistantResearchReportStatusUnavailable',
      declined: 'assistantResearchReportStatusDeclined',
      'no-results': 'assistantResearchReportStatusNoResults',
    } as const
    return `> ${getAssistantCopy('assistantResearchReportWebStatus', { status: getAssistantCopy(status[evidence.status]) })}`
  }
  const sources = evidence.sources.map((source, index) => {
    const title =
      source.title.replace(/[[\]\\<>\r\n]/g, ' ').trim() || getAssistantCopy('assistantResearchReportWebPage')
    const url = source.url.replace(/</g, '%3C').replace(/>/g, '%3E')
    return `- [W${index + 1}] [${title}](<${url}>)`
  })
  return `## ${getAssistantCopy('assistantRetrievedWebSources')}\n\n${sources.join('\n')}\n\n> ${getAssistantCopy('assistantResearchReportWebNotice')}`
}
