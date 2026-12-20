import { ContentType, Dates, Uuid } from '@standardrednotes/domain-core'

export interface RevisionMetadataProps {
  coalescedChanges?: number
  contentType: ContentType
  itemUuid: Uuid
  sharedVaultUuid: Uuid | null
  editedByUuid?: string | null
  dates: Dates
}
