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

const legacySizeUnits = { B: 'byte', KB: 'kilobyte', MB: 'megabyte', GB: 'gigabyte' } as const
const legacySizeMessageEnd = ' is too large to embed in a share link, so it is not included here.]'

function readLegacySize(
  message: string | undefined,
  fileName: string | undefined,
  language: string | undefined,
): { size?: string } | undefined {
  const start = fileName ? `[“${fileName}”` : '[An attachment'
  if (!message?.startsWith(start) || !message.endsWith(legacySizeMessageEnd)) {
    return undefined
  }
  const embeddedSize = message.slice(start.length, -legacySizeMessageEnd.length)
  if (!embeddedSize) {
    return {}
  }
  const match = /^ \(([0-9]{1,16}(?:\.[0-9]{2})?) (B|KB|MB|GB)\)$/.exec(embeddedSize)
  if (!match) {
    return undefined
  }
  const unit = legacySizeUnits[match[2] as keyof typeof legacySizeUnits]
  return {
    size: new Intl.NumberFormat(language, {
      style: 'unit',
      unit,
      unitDisplay: 'short',
      maximumFractionDigits: 2,
    }).format(Number(match[1])),
  }
}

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
  const legacy =
    reason === 'too-large' && sizeBytes === undefined ? readLegacySize(message, fileName, language) : undefined
  const size = reason === 'too-large' && sizeBytes !== undefined ? formatBytes(sizeBytes, language) : legacy?.size
  const label = size ? t('sharedAttachmentNameWithSize', { name, size }) : name
  const key = knownReason
    ? SHARE_ATTACHMENT_MESSAGES[reason]
    : src
      ? SHARE_ATTACHMENT_MESSAGES['unsafe-source']
      : 'sharedAttachmentUnavailable'
  // Keep unknown legacy copy as a diagnostic after recognizing the old generated size message.
  const legacyDetail =
    !knownReason || (reason === 'too-large' && sizeBytes === undefined && !legacy) ? message : undefined
  return { text: t(key, { name: label }), legacyDetail }
}
