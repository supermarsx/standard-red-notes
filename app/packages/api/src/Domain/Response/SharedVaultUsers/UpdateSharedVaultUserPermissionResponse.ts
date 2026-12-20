import { SharedVaultUserServerHash } from '@standardrednotes/responses'

export type UpdateSharedVaultUserPermissionResponse = {
  /** The membership as it now stands, so a caller need not refetch to learn the result. */
  user: SharedVaultUserServerHash
}
