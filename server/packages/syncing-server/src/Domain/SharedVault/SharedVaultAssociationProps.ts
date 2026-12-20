import { Uuid } from '@standardrednotes/domain-core'

export interface SharedVaultAssociationProps {
  lastEditedBy: Uuid
  sharedVaultUuid: Uuid
}
