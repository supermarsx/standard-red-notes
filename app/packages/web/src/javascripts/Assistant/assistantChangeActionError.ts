type AssistantChangeActionReason =
  'unavailable' | 'sessionReadOnly' | 'vaultReadOnly' | 'notRetained' | 'noteChanged' | 'storageLimit'

export type AssistantChangeActionErrorKey = `assistantReviewError_${AssistantChangeActionReason | 'generic'}`

export function assistantChangeActionErrorKey(error: unknown): AssistantChangeActionErrorKey {
  return error instanceof AssistantChangeActionError
    ? `assistantReviewError_${error.reason}`
    : 'assistantReviewError_generic'
}

/** Leave diagnostic messages intact for non-UI callers while allowing live UI translation. */
export class AssistantChangeActionError extends Error {
  constructor(
    public readonly reason: AssistantChangeActionReason,
    message: string,
  ) {
    super(message)
  }
}
