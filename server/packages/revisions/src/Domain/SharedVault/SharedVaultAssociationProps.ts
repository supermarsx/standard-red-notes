import { Uuid } from '@standardrednotes/domain-core'

export interface SharedVaultAssociationProps {
  editedBy: Uuid
  sharedVaultUuid: Uuid
}
