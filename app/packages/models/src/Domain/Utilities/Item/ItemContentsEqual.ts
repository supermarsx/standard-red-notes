import { isEqual } from 'lodash'
import { NoteType } from '@standardrednotes/features'
import { omitInPlace, superNoteBodiesEqual } from '@standardrednotes/utils'
import { ItemContent } from '../../Abstract/Content/ItemContent'
import { DefaultAppDomain } from '../../Abstract/Item/Types/DefaultAppDomain'
import { AppDataField } from '../../Abstract/Item/Types/AppDataField'
import type { NoteContent } from '../../Syncable/Note/NoteContent'

export function ItemContentsEqual<C extends ItemContent = ItemContent>(
  leftContent: C,
  rightContent: C,
  keysToIgnore: (keyof C)[],
  appDataKeysToIgnore: AppDataField[],
) {
  const left = comparableContent(leftContent, keysToIgnore, appDataKeysToIgnore)
  const right = comparableContent(rightContent, keysToIgnore, appDataKeysToIgnore)
  return isEqual(left, right)
}

// Use the same equivalence for a fork, a history checkpoint and a replay.
// Only an existing conflict copy has a different conflict_of by design.
export function compareNoteConflictContent(left: ItemContent, right: ItemContent, ignoreConflictOf = false) {
  const ignored: (keyof NoteContent)[] = ignoreConflictOf ? ['conflict_of'] : []
  const a = left as NoteContent
  const b = right as NoteContent
  const body = a.text
  // Plain notes can contain literal JSON. Only normalize confirmed Super bodies.
  const sameBody =
    body === b.text ||
    (a.noteType === NoteType.Super &&
      b.noteType === NoteType.Super &&
      typeof body === 'string' &&
      typeof b.text === 'string' &&
      superNoteBodiesEqual(body, b.text))
  // On damaged or cleared notes the preview may be the only readable text.
  if (typeof body === 'string' && body.length > 0 && sameBody) {
    ignored.push('text', 'preview_plain', 'preview_html')
  }
  return compareConflictContent<NoteContent>(
    a,
    b,
    ignored,
    [AppDataField.UserModifiedDate, AppDataField.CollaborationRevision],
    true,
  )
}

// References are a separate top-level field. Compare them separately so a
// differing body never requires a second sort, deep copy and serialization.
export function compareConflictContent<C extends ItemContent = ItemContent>(
  leftContent: C,
  rightContent: C,
  keysToIgnore: (keyof C)[],
  appDataKeysToIgnore: AppDataField[],
  note = false,
): 'equal' | 'references' | 'different' {
  const left = comparableContent(leftContent, keysToIgnore, appDataKeysToIgnore, note)
  const right = comparableContent(rightContent, keysToIgnore, appDataKeysToIgnore, note)
  const leftRefs = left.references
  const rightRefs = right.references
  delete left.references
  delete right.references
  if (!isEqual(left, right)) {
    return 'different'
  }
  return isEqual(leftRefs, rightRefs) ? 'equal' : 'references'
}

function comparableContent<C extends ItemContent>(
  content: C,
  keysToIgnore: (keyof C)[],
  appDataKeysToIgnore: AppDataField[],
  note = false,
): Partial<C> {
  // Only these levels are edited. Leave large bodies, arrays and nested metadata
  // shared and compare structurally so object insertion order cannot cause a fork.
  const copy: Partial<C> = { ...content }
  // Only flags read as false by default in DecryptedItem. Other false fields
  // (e.g. spellcheck) can be explicit overrides of inherited preferences.
  if (note) {
    for (const key of ['protected', 'trashed', 'starred'] as const) {
      if (copy[key] === false) {
        delete copy[key]
      }
    }
  }
  if (copy.appData) {
    const domainData = { ...copy.appData[DefaultAppDomain] }
    omitInPlace(domainData, appDataKeysToIgnore)
    if (note) {
      for (const key of [AppDataField.Pinned, AppDataField.Archived, AppDataField.Locked, AppDataField.LocalOnly]) {
        if (domainData[key] === false) {
          delete domainData[key]
        }
      }
    }
    /**
     * We don't want to disqualify comparison if one object contains an empty domain object
     * and the other doesn't contain a domain object. This can happen if you create an item
     * without setting dirty, which means it won't be initialized with a client_updated_at
     */
    if (!Object.keys(domainData).length && Object.keys(copy.appData).every((key) => key === DefaultAppDomain)) {
      delete copy.appData
    } else {
      copy.appData = { ...copy.appData, [DefaultAppDomain]: domainData }
    }
  }
  omitInPlace<Partial<C>>(copy, keysToIgnore)

  return copy
}
