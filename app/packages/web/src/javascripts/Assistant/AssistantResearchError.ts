import { getAssistantCopy, type AssistantCopy } from './assistantCopy'
import { AssistantActionNotAllowedError } from './AssistantActionNotAllowedError'
import { AssistantCompletionError } from './AssistantCompletionError'

type ResearchErrorKey = Extract<Parameters<AssistantCopy>[0], `assistantResearchError${string}`>

export class AssistantResearchError extends Error {
  constructor(readonly key: ResearchErrorKey) {
    super(getAssistantCopy(key))
    this.name = 'AssistantResearchError'
  }
}

export type ResearchRunFailure = { kind: 'unavailable' } | { kind: 'failed'; cause: unknown }

export function researchActionNotAllowed(key: ResearchErrorKey, diagnostic?: string): AssistantActionNotAllowedError {
  const describe = () => getAssistantCopy(key)
  return new AssistantActionNotAllowedError(diagnostic ?? describe(), describe)
}

export function describeResearchFailure(error: unknown, copy: AssistantCopy = getAssistantCopy): string {
  if (error instanceof AssistantResearchError) {
    return copy(error.key)
  }
  if (error instanceof AssistantCompletionError || error instanceof AssistantActionNotAllowedError) {
    const description = error.describe?.()
    if (description) {
      return description
    }
  }
  return copy('assistantResearchErrorFailed')
}
