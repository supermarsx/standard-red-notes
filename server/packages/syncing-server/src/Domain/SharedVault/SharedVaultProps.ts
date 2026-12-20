import { Uuid, Timestamps } from '@standardrednotes/domain-core'

export interface SharedVaultProps {
  userUuid: Uuid
  fileUploadBytesUsed: number
  timestamps: Timestamps
}
