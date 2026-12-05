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
