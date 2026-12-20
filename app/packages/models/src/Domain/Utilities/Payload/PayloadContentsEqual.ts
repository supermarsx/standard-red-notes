import { persistedJsonValuesEqual } from '@standardrednotes/utils'
import { ContentType } from '@standardnotes/domain-core'
import type { FullyFormedPayloadInterface } from '../../Abstract/Payload'
import { isDecryptedPayload } from '../../Abstract/Payload/Interfaces/TypeCheck'
import { isLitePayload } from '../../Abstract/Payload/Lite/LitePayload'
import { compareNoteConflictContent } from '../Item/ItemContentsEqual'
import { DecryptedPayloadInterface } from '../../Abstract/Payload/Interfaces/DecryptedPayload'
import { CreateDecryptedItemFromPayload } from '../Item/ItemGenerator'

// A replay must match the complete persisted envelope (including scope, author,
// signature and revision). Only full note bodies can use conflict equivalence.
export function sameServerNoteRevision(a: FullyFormedPayloadInterface, b: FullyFormedPayloadInterface): boolean {
  if (
    a.updated_at_timestamp !== b.updated_at_timestamp ||
    a.content_type !== ContentType.TYPES.Note ||
    b.content_type !== a.content_type ||
    isLitePayload(a) ||
    isLitePayload(b)
  ) {
    return false
  }
  if (!isDecryptedPayload(a) || !isDecryptedPayload(b)) {
    return persistedJsonValuesEqual(a.ejected(), b.ejected())
  }
  return (
    persistedJsonValuesEqual({ ...a.ejected(), content: undefined }, { ...b.ejected(), content: undefined }) &&
    compareNoteConflictContent(a.content, b.content) === 'equal'
  )
}

/**
 * Compares the .content fields for equality, creating new SNItem objects
 * to properly handle .content intricacies.
 */
export function PayloadContentsEqual(
  payloadA: DecryptedPayloadInterface,
  payloadB: DecryptedPayloadInterface,
): boolean {
  const itemA = CreateDecryptedItemFromPayload(payloadA)
  const itemB = CreateDecryptedItemFromPayload(payloadB)
  return itemA.isItemContentEqualWith(itemB)
}
