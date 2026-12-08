/**
 * Standard Red Notes: which version of a sync conflict was this device's edit and
 * which came from the server.
 *
 * The stored items cannot answer that. `ConflictDelta` (models) resolves an
 * edit-vs-edit conflict one of two ways, chosen by
 * `GenericItem.strategyWhenConflictingWithItem`:
 *
 *  - KeepBaseDuplicateApply (the note was edited in the last 20 seconds): the
 *    original keeps THIS DEVICE's edit and stays dirty; the new conflicted copy
 *    holds the SERVER's version.
 *  - DuplicateBaseKeepApply (otherwise): the conflicted copy holds THIS DEVICE's
 *    edit; the original takes the SERVER's version and is clean.
 *
 * Both copies carry the same `conflict_of` / `duplicate_of` markers, so once synced
 * they look identical. The one moment the answer is provable is when the copy is
 * created: on the device that hit the conflict, the copy is inserted dirty (it has
 * never been uploaded) and the original is dirty exactly when it kept the local
 * edit. That device records the answer here, keyed by the copy's uuid, in local
 * storage. Another device, or this one after its storage was cleared, has no
 * record, and the versions are then labelled only as original and copy.
 */

/** Where the conflicted COPY's content came from, seen from the device that detected the conflict. */
export type ConflictCopyOrigin = 'local' | 'remote'

/** Where one displayed version came from; `undefined` when it cannot be proven. */
export type ConflictVersionOrigin = ConflictCopyOrigin | undefined

export type ConflictVersionLabel = {
  role: 'original' | 'copy'
  origin: ConflictVersionOrigin
}

export const CONFLICT_COPY_ORIGIN_STORAGE_KEY = 'srn:conflictCopyOrigins'
const MAX_RECORDS = 500

type OriginStorage = Pick<Storage, 'getItem' | 'setItem'>

const defaultStorage = (): OriginStorage | undefined => {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage
  } catch {
    return undefined
  }
}

/**
 * The copy's origin from the original note as it stands in the same emission that
 * inserted the copy. A dirty original kept the local edit, so the copy is the
 * server's; a clean one took the server's version, so the copy is the local edit.
 */
export const inferConflictCopyOrigin = (original: { dirty?: boolean } | undefined): ConflictVersionOrigin => {
  if (!original) {
    return undefined
  }
  return original.dirty ? 'remote' : 'local'
}

/**
 * The origins provable from one item emission. Only a dirty copy was created on
 * this device; a copy retrieved from the server (made by another device) arrives
 * clean and says nothing about this device's edits.
 */
export const conflictCopyOriginsFromEmission = (
  inserted: { uuid: string; conflictOf?: string; dirty?: boolean }[],
  findOriginal: (uuid: string) => { dirty?: boolean } | undefined,
): [string, ConflictCopyOrigin][] => {
  const result: [string, ConflictCopyOrigin][] = []
  for (const copy of inserted) {
    if (!copy.conflictOf || !copy.dirty) {
      continue
    }
    const origin = inferConflictCopyOrigin(findOriginal(copy.conflictOf))
    if (origin) {
      result.push([copy.uuid, origin])
    }
  }
  return result
}

const readRecords = (storage: OriginStorage | undefined): Record<string, ConflictCopyOrigin> => {
  try {
    const parsed: unknown = JSON.parse(storage?.getItem(CONFLICT_COPY_ORIGIN_STORAGE_KEY) ?? '{}')
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {}
    }
    const records: Record<string, ConflictCopyOrigin> = {}
    for (const [uuid, origin] of Object.entries(parsed)) {
      if (origin === 'local' || origin === 'remote') {
        records[uuid] = origin
      }
    }
    return records
  } catch {
    return {}
  }
}

export const recordConflictCopyOrigins = (
  entries: [string, ConflictCopyOrigin][],
  storage: OriginStorage | undefined = defaultStorage(),
): void => {
  if (!entries.length || !storage) {
    return
  }
  const records = readRecords(storage)
  for (const [uuid, origin] of entries) {
    delete records[uuid]
    records[uuid] = origin
  }
  const kept = Object.entries(records).slice(-MAX_RECORDS)
  try {
    storage.setItem(CONFLICT_COPY_ORIGIN_STORAGE_KEY, JSON.stringify(Object.fromEntries(kept)))
  } catch {
    /* storage full or unavailable: the labels fall back to original/copy */
  }
}

export const readConflictCopyOrigin = (
  copyUuid: string,
  storage: OriginStorage | undefined = defaultStorage(),
): ConflictVersionOrigin => readRecords(storage)[copyUuid]

/**
 * Labels for every version shown: the original and each conflicted copy.
 *
 * A copy's origin is its record. The original is the other side of those
 * conflicts: the server's version when every recorded copy was the local edit,
 * the local edit when every recorded copy came from the server. With no record,
 * or records that disagree (several conflicts resolved different ways), the
 * original's origin is not provable and stays unlabelled.
 */
export const labelConflictVersions = (
  originalUuid: string,
  copyUuids: string[],
  readOrigin: (copyUuid: string) => ConflictVersionOrigin,
): Map<string, ConflictVersionLabel> => {
  const labels = new Map<string, ConflictVersionLabel>()
  const copyOrigins = copyUuids.map((uuid) => [uuid, readOrigin(uuid)] as const)
  const known = new Set(copyOrigins.map(([, origin]) => origin))
  const originalOrigin: ConflictVersionOrigin =
    known.size === 1 && !known.has(undefined) ? (known.has('local') ? 'remote' : 'local') : undefined

  labels.set(originalUuid, { role: 'original', origin: originalOrigin })
  for (const [uuid, origin] of copyOrigins) {
    labels.set(uuid, { role: 'copy', origin })
  }
  return labels
}
