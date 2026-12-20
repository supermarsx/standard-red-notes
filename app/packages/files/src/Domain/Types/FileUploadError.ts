import { ClientDisplayableError } from '@standardrednotes/responses'
import { socketUploadFailureText } from '../UseCase/SocketUploadFailureText'

export type FileUploadFailure = 'authorization' | 'start' | 'transfer' | 'finish' | 'realtime-retry' | 'realtime-check'

export const FILE_UPLOAD_START_FALLBACK = 'Failed to start an upload session.'

export class FileUploadError extends ClientDisplayableError {
  constructor(
    readonly reason: FileUploadFailure,
    diagnostic: string,
    readonly serverDetail?: string,
    readonly code?: string,
  ) {
    super(diagnostic, undefined, `file-upload-${reason}`)
  }

  static fromRealtimeFailure(code: string, safeToFallback: boolean): FileUploadError {
    return new FileUploadError(
      safeToFallback ? 'realtime-retry' : 'realtime-check',
      socketUploadFailureText(code, safeToFallback),
      undefined,
      code,
    )
  }
}
