import { getAssistantCopy, type AssistantCopy } from './assistantCopy'
import type { ProviderEvent } from './types'

type ProviderFailure = Extract<ProviderEvent, { kind: 'error' }>

export function assistantProviderFailure(copy: Parameters<AssistantCopy>[0] | (() => string)): ProviderFailure {
  const describe = typeof copy === 'function' ? copy : () => getAssistantCopy(copy)
  return { kind: 'error', message: describe(), describe }
}

export class AssistantCompletionError extends Error {
  constructor(private readonly failure: ProviderFailure) {
    super(failure.message)
  }

  public describe(): string {
    return this.failure.describe?.() ?? this.message
  }
}
