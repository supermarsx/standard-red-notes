type DocumentImportFailureKey =
  | 'importUiRequiresEditor'
  | 'importUiDocxUnreadable'
  | 'importUiOdtUnreadable'
  | 'importUiOdtTooManyEntries'
  | 'importUiOdtEntryTooLarge'
  | 'importUiOdtExpandedTooLarge'
  | 'importUiOdtMissingBody'

/** Carries a UI translation key through preview and import with the original diagnostic available as its cause. */
export class DocumentImportError extends Error {
  constructor(
    readonly translationKey: DocumentImportFailureKey,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options)
  }
}
