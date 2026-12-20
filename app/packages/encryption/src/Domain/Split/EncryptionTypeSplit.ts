import { DecryptedPayloadInterface, EncryptedPayloadInterface } from '@standardrednotes/models'

export interface EncryptionTypeSplit<T = EncryptedPayloadInterface | DecryptedPayloadInterface> {
  rootKeyEncryption?: T[]
  keySystemRootKeyEncryption?: T[]
  itemsKeyEncryption?: T[]
}
