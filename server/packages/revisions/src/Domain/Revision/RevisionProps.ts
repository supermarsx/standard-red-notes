import { ContentType, Dates, Uuid } from '@standardrednotes/domain-core'

import { SharedVaultAssociation } from '../SharedVault/SharedVaultAssociation'
import { KeySystemAssociation } from '../KeySystem/KeySystemAssociation'

export interface RevisionProps {
  sourceUpdatedAt?: number | null
  coalescedChanges?: number
  itemUuid: Uuid
  userUuid: Uuid | null
  editedByUuid?: string | null
  content: string | null
  contentType: ContentType
  itemsKeyId: string | null
  encItemKey: string | null
  authHash: string | null
  creationDate: Date
  dates: Dates
  sharedVaultAssociation?: SharedVaultAssociation
  keySystemAssociation?: KeySystemAssociation
}
