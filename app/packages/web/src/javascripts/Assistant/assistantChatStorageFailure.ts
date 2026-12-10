import { getAssistantCopy, type AssistantCopy } from './assistantCopy'

/** Closed diagnostics: never expose exception text, note contents or provider credentials. */
const storageMessageKeys = {
  QUOTA_EXCEEDED: 'assistantStorageQuota',
  STORAGE_UNAVAILABLE: 'assistantStorageUnavailable',
  HISTORY_NOT_READY: 'assistantSendHistoryLoading',
  HISTORY_INVALID: 'assistantStorageHistoryInvalid',
  SESSION_CHANGED: 'assistantStorageSessionChanged',
  OWNERSHIP_LOST: 'assistantStorageOwnershipLost',
  ATTACHMENT_LIMIT: 'assistantStorageAttachmentLimit',
  WRITE_FAILED: 'assistantStorageWriteFailed',
  UNKNOWN_FAILURE: 'assistantStorageUnknownFailure',
  SYNC_FAILED: 'assistantStorageSyncFailed',
  READ_ONLY: 'assistantStorageReadOnly',
  CHAT_TRASHED: 'assistantStorageChatTrashed',
  CHAT_DELETED: 'assistantSendChatDeleted',
  CHAT_LIMIT: 'assistantStorageChatLimit',
  WRITER_LIMIT: 'assistantStorageWriterLimit',
  RECORD_SIZE_LIMIT: 'assistantStorageRecordSize',
  STORAGE_RECORD_LIMIT: 'assistantStorageRecordLimit',
  STORAGE_SIZE_LIMIT: 'assistantStorageSizeLimit',
  STORAGE_BUDGET: 'assistantStorageBudget',
  INVALID_CHAT: 'assistantStorageInvalidChat',
  WRITER_UNAVAILABLE: 'assistantStorageWriterUnavailable',
  CHECKPOINT_MISSING: 'assistantStorageCheckpointMissing',
} as const satisfies Record<string, Parameters<AssistantCopy>[0]>
export type AssistantChatStorageFailureCode = keyof typeof storageMessageKeys
export const ASSISTANT_CHAT_STORAGE_FAILURE_CODES = Object.keys(
  storageMessageKeys,
) as readonly AssistantChatStorageFailureCode[]
export const ASSISTANT_CHAT_STORAGE_FAILURE_STAGES = [
  'read',
  'validate',
  'write',
  'checkpoint',
  'writer',
  'access',
] as const
export type AssistantChatStorageFailureStage = (typeof ASSISTANT_CHAT_STORAGE_FAILURE_STAGES)[number]
export const ASSISTANT_CHAT_STORAGE_FAILURE_CAUSES = [
  'TypeError',
  'InvalidStateError',
  'AbortError',
  'SecurityError',
  'quota',
  'unknown',
] as const
export type AssistantChatStorageFailureCause = (typeof ASSISTANT_CHAT_STORAGE_FAILURE_CAUSES)[number]
export type AssistantChatStorageFailure = {
  cause?: AssistantChatStorageFailureCause
  code: AssistantChatStorageFailureCode
  stage: AssistantChatStorageFailureStage
}

export function assistantChatStorageMessage(code: AssistantChatStorageFailureCode, copy = getAssistantCopy): string {
  return copy(storageMessageKeys[code])
}

export function sanitizeAssistantChatStorageFailure(value: unknown): AssistantChatStorageFailure | undefined {
  if (!value || typeof value !== 'object') {
    return undefined
  }
  const { code, stage, cause } = value as Partial<AssistantChatStorageFailure>
  if (
    typeof code !== 'string' ||
    !Object.hasOwn(storageMessageKeys, code) ||
    !stage ||
    !ASSISTANT_CHAT_STORAGE_FAILURE_STAGES.includes(stage)
  ) {
    return undefined
  }
  return {
    code,
    stage,
    ...(cause && ASSISTANT_CHAT_STORAGE_FAILURE_CAUSES.includes(cause) ? { cause } : {}),
  }
}

export function formatChatStorageDiagnostic(failure: AssistantChatStorageFailure, copy: AssistantCopy): string {
  const stage = failure.cause ? `${failure.stage} / ${failure.cause}` : failure.stage
  return copy('assistantChatStorageDiagnostic', { code: failure.code, stage })
}
