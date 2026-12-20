import { ClientDisplayableError } from '@standardrednotes/responses'

export type FileDownloadFailure =
  'metadata' | 'configuration' | 'response' | 'authentication' | 'transport' | 'incomplete'

/** Keeps the diagnostic message available to callers while giving the UI stable copy to translate. */
export class FileDownloadError extends ClientDisplayableError {
  constructor(
    readonly reason: FileDownloadFailure,
    diagnostic: string,
  ) {
    super(diagnostic, undefined, `file-download-${reason}`)
  }
}
