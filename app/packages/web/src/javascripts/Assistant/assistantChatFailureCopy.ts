import { getAssistantCopy, type AssistantCopy } from './assistantCopy'
import { localizeAssistantProviderIssue } from './assistantProviderIssueCopy'
import providerIssues from '@/Internationalization/Resources/en/assistantProviderIssues'
import {
  assistantChatStorageMessage,
  formatChatStorageDiagnostic,
  type AssistantChatStorageFailure,
} from './assistantChatStorageFailure'

const chatErrorKeys = [
  'assistantSendAccountUnverified',
  'assistantSendAccountSettingsUnavailable',
  'assistantSendEditorRequestExpired',
  'assistantSendSourceNoteUnavailable',
  'assistantSendDraftSyncFailed',
  'assistantSendNoteFlushFailed',
  'assistantSendHistoryLoading',
  'assistantSendHistoryWriteFailed',
  'assistantSendChatDeleted',
  'assistantSendContextChanged',
  'assistantSendChatBusy',
  'assistantSendLeaseFailed',
  'assistantSendReserveFailed',
  'assistantSendPrepareFailed',
  'assistantSendRunFailed',
  'assistantRunRepeatedFailures',
  'assistantTransportProxyInterrupted',
  'assistantTransportProxyIncomplete',
  'assistantTransportDirectInterrupted',
  'assistantRunRawToolMarkup',
  'assistantRunNoCompletionReason',
  'assistantRunToolUseWithoutCall',
  'assistantRunProviderError',
  'assistantNotConfigured',
  'assistantAttachmentErrorCount',
  'assistantAttachmentErrorChatBudget',
  'assistantAttachmentErrorRequestBudget',
  'assistantAttachmentErrorImageDisabled',
  'assistantAttachmentErrorImageFormat',
  'assistantAttachmentErrorImageDimensions',
  'assistantAttachmentErrorImageBrowser',
  'assistantAttachmentErrorImageBudget',
  'assistantAttachmentErrorTextFormat',
  'assistantAttachmentErrorEncoding',
  'assistantAttachmentErrorBinary',
  'assistantAttachmentErrorUnreadable',
  'assistantAttachmentErrorInvalidImage',
] as const satisfies readonly Parameters<AssistantCopy>[0][]

type EditorChatErrorKey = (typeof chatErrorKeys)[number]
type ProviderIssueKey = keyof typeof providerIssues
export type AssistantChatErrorKey = EditorChatErrorKey | `settings:${ProviderIssueKey}`

const validChatErrorKeys: ReadonlySet<unknown> = new Set(chatErrorKeys)
const providerChatErrorKeys = new Map<string, ProviderIssueKey>(
  (Object.keys(providerIssues) as ProviderIssueKey[]).map((key) => [`settings:${key}`, key]),
)

function isEditorChatErrorKey(value: unknown): value is EditorChatErrorKey {
  return validChatErrorKeys.has(value)
}

export function isAssistantChatErrorKey(value: unknown): value is AssistantChatErrorKey {
  return isEditorChatErrorKey(value) || (typeof value === 'string' && providerChatErrorKeys.has(value))
}

export function renderAssistantChatError(
  key: AssistantChatErrorKey,
  copy: AssistantCopy = getAssistantCopy,
  storageFailure?: AssistantChatStorageFailure,
): string {
  if (key === 'assistantSendHistoryWriteFailed') {
    const detail = storageFailure
      ? assistantChatStorageMessage(storageFailure.code, copy)
      : copy('assistantRetryStorage')
    const summary = copy(key, { detail })
    return storageFailure ? `${summary} ${formatChatStorageDiagnostic(storageFailure, copy)}` : summary
  }
  if (isEditorChatErrorKey(key)) {
    return copy(key)
  }
  const providerKey = providerChatErrorKeys.get(key)
  return providerKey ? localizeAssistantProviderIssue(providerKey) : copy('assistantNotConfigured')
}

export class AssistantChatSendError extends Error {
  constructor(readonly key: AssistantChatErrorKey) {
    super(renderAssistantChatError(key))
    this.name = 'AssistantChatSendError'
  }
}
