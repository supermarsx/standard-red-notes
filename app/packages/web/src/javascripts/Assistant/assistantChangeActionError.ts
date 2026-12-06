type AssistantChangeActionReason = 'unavailable' | 'sessionReadOnly' | 'vaultReadOnly' | 'notRetained' | 'noteChanged'

/** Leave diagnostic messages intact for non-UI callers while allowing live UI translation. */
export class AssistantChangeActionError extends Error {
  constructor(
    public readonly reason: AssistantChangeActionReason,
    message: string,
  ) {
    super(message)
  }
}
