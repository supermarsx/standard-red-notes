import { SharedVaultUserServerHash, SharedVaultServerHash } from '@standardrednotes/responses'

export type CreateSharedVaultResponse = {
  sharedVault: SharedVaultServerHash
  sharedVaultUser: SharedVaultUserServerHash
}
