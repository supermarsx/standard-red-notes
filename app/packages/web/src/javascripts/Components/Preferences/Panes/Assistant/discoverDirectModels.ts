import { assistantProviderResponseDetail } from '@/Assistant/AssistantHttpError'
import { discoverableOpenAICompatibleModelIds, openAICompatibleEndpointURL } from '@/Assistant/OpenAICompatibleEndpoint'

export type DirectModelIssue = {
  key: string
  status?: number
  hint?: string
  detail?: string
}

export function describeDirectModelIssue(
  issue: DirectModelIssue,
  copy: (key: string, values: Record<string, string | number>) => string,
): string {
  const reason = copy(issue.key, issue.status === undefined ? {} : { status: issue.status })
  const hint = issue.hint && copy(issue.hint, {})
  const detail = issue.detail && copy('assistantEndpointProviderMessage', { detail: issue.detail })
  return [reason, hint, detail].filter(Boolean).join(' ')
}

export async function discoverDirectModels(
  baseURL: string,
  bearer: string,
): Promise<{ models?: string[]; issue?: DirectModelIssue }> {
  let url: string
  try {
    url = openAICompatibleEndpointURL(baseURL, 'models', (key) => key)
  } catch (error) {
    return { issue: { key: error instanceof Error ? error.message : 'adminProfilesFetchFailed' } }
  }
  try {
    const response = await fetch(url, { headers: bearer ? { Authorization: `Bearer ${bearer}` } : {} })
    if (!response.ok) {
      const { status } = response
      const hints: Record<number, string> = {
        401: 'assistantEndpointCheckCredential',
        403: 'assistantEndpointCheckCredential',
        404: 'assistantEndpointCheckRoute',
        405: 'assistantEndpointCheckRoute',
        429: 'assistantEndpointLimit',
      }
      return {
        issue: {
          key: 'assistantEndpointModelHttp',
          status,
          hint: hints[status],
          detail: await assistantProviderResponseDetail(response),
        },
      }
    }
    const models = discoverableOpenAICompatibleModelIds(await response.json())
    return models.length ? { models } : { models, issue: { key: 'adminProfilesFetchNoModels' } }
  } catch (error) {
    return { issue: { key: error instanceof TypeError ? 'assistantEndpointModelNetwork' : 'adminProfilesFetchFailed' } }
  }
}
