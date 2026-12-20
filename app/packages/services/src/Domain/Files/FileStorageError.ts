import { ClientDisplayableError } from '@standardrednotes/responses'

const storageDiagnostics = {
  unavailable: 'Local file storage is not available on this device',
  'not-on-device': 'This file is kept on another device and is not available here.',
  quota: 'Not enough local storage space to keep this file on your device.',
  'save-failed': 'Could not save the file to local storage.',
  'local-integrity': 'Local file data failed its integrity check.',
  'cache-integrity': 'Cached file data failed its integrity check.',
  'backup-integrity': 'Backup file data failed its integrity check.',
}

export type FileStorageFailure = keyof typeof storageDiagnostics

export class FileStorageError extends ClientDisplayableError {
  constructor(readonly reason: FileStorageFailure) {
    super(storageDiagnostics[reason], undefined, `file-storage-${reason}`)
  }
}
