import { DecryptedItem } from '../../Abstract/Item'
import { SNTag } from '../../Syncable/Tag'
import { CompoundPredicate } from '../Predicate/CompoundPredicate'
import { ItemWithTags } from './Search/ItemWithTags'
import { isItemPasscodeProtectedInCollection, createSearchFilter, itemPassesFilters } from './Search/SearchUtilities'
import { ItemFilter, ReferenceLookupCollection, SearchableDecryptedItem } from './Search/Types'
import { NotesAndFilesDisplayOptions } from './DisplayOptions'
import { SystemViewId } from '../../Syncable/SmartView'
import { ContentType } from '@standardnotes/domain-core'
import { SearchableItem } from './Search/SearchableItem'

// Native tags and folders test direct UUID membership with a linear find.
// Index each immutable selection once per filter, never across revisions.
function referenceFilter(owner: DecryptedItem): ItemFilter {
  if (owner.isReferencingItem !== DecryptedItem.prototype.isReferencingItem) {
    return (item) => owner.isReferencingItem(item)
  }
  let members: Set<string> | undefined
  return (item) => {
    if (!members) {
      members = new Set<string>()
      for (const reference of owner.references) {
        members.add(reference.uuid)
      }
    }
    return members.has(item.uuid)
  }
}

// Lives here (rather than in SearchUtilities) so SearchUtilities has no import
// of computeFiltersForDisplayOptions — that edge formed a runtime circular
// dependency between SearchUtilities <-> DisplayOptionsToFilters.
export function notesAndFilesMatchingOptions(
  options: NotesAndFilesDisplayOptions,
  fromItems: SearchableDecryptedItem[],
  collection: ReferenceLookupCollection,
): SearchableItem[] {
  const filters = computeFiltersForDisplayOptions(options, collection)

  return fromItems.filter((item) => {
    return itemPassesFilters(item, filters)
  })
}

export function computeUnifiedFilterForDisplayOptions(
  options: NotesAndFilesDisplayOptions,
  collection: ReferenceLookupCollection,
  additionalFilters: ItemFilter[] = [],
): ItemFilter {
  const filters = computeFiltersForDisplayOptions(options, collection).concat(additionalFilters)

  return (item: SearchableDecryptedItem) => {
    return itemPassesFilters(item, filters)
  }
}

export function computeFiltersForDisplayOptions(
  options: NotesAndFilesDisplayOptions,
  collection: ReferenceLookupCollection,
): ItemFilter[] {
  const filters: ItemFilter[] = []

  let viewsPredicate: CompoundPredicate<DecryptedItem> | undefined = undefined

  if (options.views && options.views.length > 0) {
    const compoundPredicate = new CompoundPredicate(
      'and',
      options.views.map((t) => t.predicate),
    )
    viewsPredicate = compoundPredicate

    const needsTags = compoundPredicate.keypathIncludesString('tags')
    filters.push((item) => {
      if (needsTags) {
        const noteWithTags = ItemWithTags.Create(
          item.payload,
          item,
          collection.elementsReferencingElement(item, ContentType.TYPES.Tag) as SNTag[],
        )
        return compoundPredicate.matchesItem(noteWithTags)
      } else {
        return compoundPredicate.matchesItem(item)
      }
    })
  }

  if (options.tags && options.tags.length > 0) {
    for (const tag of options.tags) {
      filters.push(referenceFilter(tag))
    }
  }

  if (options.folders && options.folders.length > 0) {
    for (const folder of options.folders) {
      filters.push(referenceFilter(folder))
    }
  }

  if (options.includePinned === false && !viewsPredicate?.keypathIncludesString('pinned')) {
    filters.push((item) => !item.pinned)
  }

  if (options.includeProtected === false && !viewsPredicate?.keypathIncludesString('protected')) {
    filters.push((item) => !item.protected && !isItemPasscodeProtectedInCollection(item, collection))
  }

  if (options.includeTrashed === false && !viewsPredicate?.keypathIncludesString('trashed')) {
    filters.push((item) => !item.trashed)
  }

  if (options.includeArchived === false && !viewsPredicate?.keypathIncludesString('archived')) {
    filters.push((item) => !item.archived)
  }

  if (options.searchQuery) {
    filters.push(createSearchFilter(options.searchQuery, collection))
  }

  /**
   * Conflicted copies are kept out of ordinary lists. Trash shows them so a deleted copy
   * is still findable, and Conflicts exists precisely to list them — without that second
   * exemption the Conflicts view inherited this filter and showed every note EXCEPT the
   * conflicts it is named for. A user-authored predicate naming `conflict_of` opts out too.
   */
  const viewIsExemptFromConflictFilter = options.views?.some(
    (v) => v.uuid === SystemViewId.TrashedNotes || v.uuid === SystemViewId.Conflicts,
  )

  if (!viewsPredicate?.keypathIncludesString('conflict_of') && !viewIsExemptFromConflictFilter) {
    filters.push((item) => !item.conflictOf)
  }

  return filters
}
