import i18n from '@/Internationalization/i18n'
import type { DeleteFileFailure, DeleteFileFailureKind, FileStorageFailure } from '@standardrednotes/services'
import type { FileDownloadFailure, FileUploadFailure } from '@standardrednotes/files'
import type { TFunction } from 'i18next'

const MAX_FILE_ERROR_DETAIL_LENGTH = 300

const fileStorageErrorKeys = {
  'file-storage-unavailable': 'fileStorageUnavailable',
  'file-storage-not-on-device': 'fileStorageOtherDevice',
  'file-storage-quota': 'fileStorageQuota',
  'file-storage-save-failed': 'fileStorageSaveFailed',
  'file-storage-local-integrity': 'fileStorageLocalIntegrity',
  'file-storage-cache-integrity': 'fileStorageCacheIntegrity',
  'file-storage-backup-integrity': 'fileStorageBackupIntegrity',
} as const satisfies Record<`file-storage-${FileStorageFailure}`, string>

type FileStorageErrorKey = (typeof fileStorageErrorKeys)[keyof typeof fileStorageErrorKeys]

const fileDownloadErrorKeys = {
  'file-download-metadata': 'fileDownloadInvalidMetadata',
  'file-download-configuration': 'fileDownloadServerConfiguration',
  'file-download-response': 'fileDownloadUnexpectedResponse',
  'file-download-authentication': 'fileDownloadAuthenticationFailed',
  'file-download-transport': 'fileDownloadTransferFailed',
  'file-download-incomplete': 'fileDownloadIncomplete',
} as const satisfies Record<`file-download-${FileDownloadFailure}`, string>

const fileUploadErrorKeys = {
  'file-upload-authorization': 'fileUploadAuthorizationFailed',
  'file-upload-start': 'fileUploadStartFailed',
  'file-upload-transfer': 'fileUploadSendFailed',
  'file-upload-finish': 'fileUploadFinishFailed',
  'file-upload-realtime-retry': 'fileUploadRealtimeRetry',
  'file-upload-realtime-check': 'fileUploadRealtimeCheck',
} as const satisfies Record<`file-upload-${FileUploadFailure}`, string>

export type FileDownloadErrorKey =
  FileStorageErrorKey | (typeof fileDownloadErrorKeys)[keyof typeof fileDownloadErrorKeys]

function errorKey<Keys extends Record<string, string>>(error: unknown, keys: Keys): Keys[keyof Keys] | undefined {
  const tag = error && typeof error === 'object' && 'tag' in error ? error.tag : undefined
  return typeof tag === 'string' && Object.prototype.hasOwnProperty.call(keys, tag)
    ? keys[tag as keyof Keys]
    : undefined
}

export function fileStorageErrorKey(error: unknown): FileStorageErrorKey | undefined {
  return errorKey(error, fileStorageErrorKeys)
}

export function fileDownloadErrorKey(error: unknown): FileDownloadErrorKey | undefined {
  return errorKey(error, fileDownloadErrorKeys) ?? fileStorageErrorKey(error)
}

export function fileUploadCopy(error: unknown, t = i18n.getFixedT(null, 'files')) {
  const key = errorKey(error, fileUploadErrorKeys)
  if (!key || !error || typeof error !== 'object') {
    const storageKey = fileStorageErrorKey(error)
    return { message: storageKey ? t(storageKey) : undefined }
  }

  const code = 'code' in error ? sanitizeFileErrorDetail(error.code) : undefined
  const detail = 'serverDetail' in error ? sanitizeFileErrorDetail(error.serverDetail) : undefined
  return { message: t(key), detail: code ?? detail }
}

const fileDeletionKeys = {
  network: 'fileDeletionNetwork',
  unauthorized: 'fileDeletionUnauthorized',
  forbidden: 'fileDeletionForbidden',
  'not-found': 'fileDeletionMissing',
  'server-error': 'fileDeletionServerError',
  refused: 'fileDeletionRefused',
} as const satisfies Record<DeleteFileFailureKind, string>

export function fileDeletionCopy(failure: DeleteFileFailure, t: TFunction<'files'>) {
  const detail =
    failure.kind === 'network' || failure.kind === 'not-found'
      ? undefined
      : sanitizeFileErrorDetail(failure.serverMessage)
  return { message: t(fileDeletionKeys[failure.kind]), detail }
}

function errorText(error: unknown): string | undefined {
  if (typeof error === 'string') {
    return error
  }
  if (error instanceof Error) {
    return error.message
  }
  if (error && typeof error === 'object' && typeof (error as { text?: unknown }).text === 'string') {
    return (error as { text: string }).text
  }
  return undefined
}

export function sanitizeFileErrorDetail(error: unknown): string | undefined {
  const rawDetail = errorText(error)
  if (!rawDetail) {
    return undefined
  }

  let printableDetail = ''
  for (const character of rawDetail) {
    const code = character.charCodeAt(0)
    printableDetail += code <= 0x1f || code === 0x7f ? ' ' : character
    if (printableDetail.length >= MAX_FILE_ERROR_DETAIL_LENGTH) {
      break
    }
  }

  const detail = printableDetail.replace(/\s+/g, ' ').trim()
  return detail || undefined
}

export class FileDownloadStalledError extends Error {
  constructor(readonly seconds: number) {
    super(`The file server sent no data for ${seconds} seconds, so the download was stopped.`)
  }
}

export function isFileDownloadCancelled(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError'
}

function localizedDownloadDetail(error: unknown, t: TFunction<'files'>): string | undefined {
  if (error instanceof FileDownloadStalledError) {
    return t('attachmentListDownloadStall', { seconds: error.seconds })
  }
  const key = fileDownloadErrorKey(error)
  return key ? t(key) : undefined
}

export function fileDownloadCopy(error: unknown, t = i18n.getFixedT(null, 'files')) {
  if (isFileDownloadCancelled(error)) {
    return { message: t('attachmentListDownloadCancelled') }
  }
  const reason = localizedDownloadDetail(error, t)
  return reason
    ? { message: t('attachmentListDownloadFailureDetail', { detail: reason }) }
    : { message: t('attachmentListDownloadFailure'), detail: sanitizeFileErrorDetail(error) }
}

export class FileArchiveDownloadError extends Error {
  constructor(public readonly reason: 'unsupported' | 'protected') {
    super(reason)
  }
}

export class FileArchiveEntryError extends Error {
  constructor(
    readonly fileName: string,
    readonly error: unknown,
  ) {
    super('Could not write an archive entry')
  }
}

export function formatFileArchiveDownloadError(error: unknown): string {
  const t = i18n.getFixedT(null, 'files')
  if (error instanceof FileArchiveDownloadError) {
    return t(error.reason === 'unsupported' ? 'archiveDownloadUnsupported' : 'archiveDownloadProtected')
  }
  if (error instanceof FileArchiveEntryError) {
    const message = t('archiveDownloadEntryFailed', { name: error.fileName })
    const detail = localizedDownloadDetail(error.error, t)
    return detail ? `${message} ${detail}` : message
  }
  return t('failedToDownloadArchive')
}
