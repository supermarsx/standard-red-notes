import { ContentType } from '@standardnotes/domain-core'
import { DecryptedItemInterface, ItemInterface } from '../../Abstract/Item'
import { isFolderItem } from './SNFolder'

export function requiresItemPasscode(
  item: DecryptedItemInterface,
  referencingItems: (item: DecryptedItemInterface) => ItemInterface[],
  findItem: (uuid: string) => DecryptedItemInterface | undefined,
): boolean {
  if (item.key_system_identifier !== undefined || item.shared_vault_uuid !== undefined) {
    return false
  }
  if (isFolderItem(item)) {
    return hasProtectedAncestor(item, findItem, new Set())
  }
  if (item.content_type !== ContentType.TYPES.Note && item.content_type !== ContentType.TYPES.File) {
    return false
  }
  if (item.content?.passcodeProtected === true) {
    return true
  }
  const seen = new Set<string>()
  return referencingItems(item).some((parent) => hasProtectedAncestor(parent, findItem, seen))
}

function hasProtectedAncestor(
  item: ItemInterface | undefined,
  findItem: (uuid: string) => DecryptedItemInterface | undefined,
  seen: Set<string>,
): boolean {
  let cursor = item
  while (cursor && isFolderItem(cursor) && !seen.has(cursor.uuid)) {
    if (cursor.key_system_identifier !== undefined || cursor.shared_vault_uuid !== undefined) {
      return false
    }
    if (cursor.content?.passcodeProtected === true) {
      return true
    }
    seen.add(cursor.uuid)
    cursor = cursor.parentId ? findItem(cursor.parentId) : undefined
  }
  return false
}
