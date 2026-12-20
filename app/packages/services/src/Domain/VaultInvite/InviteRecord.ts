import { AsymmetricMessageSharedVaultInvite } from '@standardrednotes/models'
import { SharedVaultInviteServerHash } from '@standardrednotes/responses'

export type InviteRecord = {
  invite: SharedVaultInviteServerHash
  message: AsymmetricMessageSharedVaultInvite
  trusted: boolean
}
