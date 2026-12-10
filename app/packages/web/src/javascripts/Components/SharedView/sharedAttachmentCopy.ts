import type { TFunction } from 'i18next'
import { formatBytes } from '@/Utils/StorageQuota'
import type { SharedImageOmissionReason } from '../SuperEditor/Lexical/Nodes/SharedImageNode'

export const SHARE_ATTACHMENT_MESSAGES = {
  'not-found': 'shareLinkOmittedMissing',
  'not-an-image': 'shareLinkOmittedNonImage',
  'too-large': 'shareLinkOmittedLarge',
  'budget-exhausted': 'shareLinkOmittedBudget',
  'content-mismatch': 'shareLinkOmittedMismatch',
  'download-failed': 'shareLinkOmittedDownload',
  'unsafe-source': 'sharedAttachmentUnsafe',
} as const satisfies Record<SharedImageOmissionReason, string>

export function sharedAttachmentPlaceholder(
  {
    src,
    fileName,
    reason,
    message,
    sizeBytes,
  }: { src?: string; fileName?: string; reason?: SharedImageOmissionReason; message?: string; sizeBytes?: number },
  language?: string,
  t?: TFunction<'sharing'>,
): { text: string; legacyDetail?: string } {
  if (!t) {
    return { text: message || `[${fileName || 'An attachment'} is not included in this share link.]` }
  }

  const knownReason = reason && Object.hasOwn(SHARE_ATTACHMENT_MESSAGES, reason)
  const name = fileName || t('shareLinkAttachment')
  const label =
    reason === 'too-large' && sizeBytes !== undefined
      ? t('sharedAttachmentNameWithSize', { name, size: formatBytes(sizeBytes, language) })
      : name
  const key = knownReason
    ? SHARE_ATTACHMENT_MESSAGES[reason]
    : src
      ? SHARE_ATTACHMENT_MESSAGES['unsafe-source']
      : 'sharedAttachmentUnavailable'
  // Older envelopes could store the size only in the fallback sentence.
  const legacyDetail = !knownReason || (reason === 'too-large' && sizeBytes === undefined) ? message : undefined
  return { text: t(key, { name: label }), legacyDetail }
}
