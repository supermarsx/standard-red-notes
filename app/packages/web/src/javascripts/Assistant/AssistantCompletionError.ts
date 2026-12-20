import { getAssistantCopy, type AssistantCopy } from './assistantCopy'
import type { ProviderEvent } from './types'

type ProviderFailure = Extract<ProviderEvent, { kind: 'error' }>
type AssistantCopyKey = Parameters<AssistantCopy>[0]

// These messages promise a resumable partial chat answer, which a one-shot action may not retain.
const chatRecoveryMessages = new Set<AssistantCopyKey>([
  'assistantTransportRunOwnership',
  'assistantTransportTimeout',
  'assistantTransportSession',
  'assistantTransportStopped',
  'assistantTransportProxyInterrupted',
  'assistantTransportDirectInterrupted',
])

export function assistantProviderFailure(copy: AssistantCopyKey | (() => string)): ProviderFailure {
  const message = typeof copy === 'function' ? copy : () => getAssistantCopy(copy)
  return {
    kind: 'error',
    message: message(),
    ...(copy === 'assistantTransportProxyInterrupted' ||
    copy === 'assistantTransportDirectInterrupted' ||
    copy === 'assistantTransportProxyIncomplete'
      ? { errorKey: copy }
      : {}),
    describe: (context) => {
      if (context === 'one-shot' && typeof copy === 'string' && chatRecoveryMessages.has(copy)) {
        return undefined
      }
      return message()
    },
  }
}

export class AssistantCompletionError extends Error {
  constructor(private readonly failure: ProviderFailure) {
    super(failure.message)
  }

  public describe(): string | undefined {
    return this.failure.describe ? this.failure.describe('one-shot') : this.message
  }
}
