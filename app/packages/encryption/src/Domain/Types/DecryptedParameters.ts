import { ItemContent, PersistentSignatureData } from '@standardrednotes/models'

export type DecryptedParameters<C extends ItemContent = ItemContent> = {
  uuid: string
  content: C
  signatureData: PersistentSignatureData
}
