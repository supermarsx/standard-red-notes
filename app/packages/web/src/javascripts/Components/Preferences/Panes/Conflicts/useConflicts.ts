import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ContentType,
  ConflictResolutionStrategyValue,
  isErrorResponse,
  isLitePayload,
  isNote,
  NoteMutator,
  NoteType,
  PrefKey,
  SNNote,
} from '@standardrednotes/snjs'
import { WebApplication } from '@/Application/WebApplication'
import englishSyncCopy from '@/Internationalization/Resources/en/syncExtras'

type ConflictResolutionErrorKey =
  | 'conflictReviewStale'
  | 'conflictReviewOtherCopies'
  | 'conflictTextMergeUnavailable'
  | 'conflictMergedPending'
  | 'conflictCopyNoLongerIdentical'

export class ConflictResolutionError extends Error {
  constructor(readonly translationKey: ConflictResolutionErrorKey) {
    super(englishSyncCopy[translationKey])
  }
}

// The raw server-setting name for the conflict-resolution default. This is a
// string literal (not SettingName.NAMES) because the published @standardnotes/
// domain-core bundle the web client consumes does not carry Standard Red Notes'
// added setting names; it must match the server's SettingName.NAMES value exactly.
// See the same pattern in Components/Preferences/Panes/Admin/Admin.tsx.
const CONFLICT_RESOLUTION_STRATEGY_SETTING = 'CONFLICT_RESOLUTION_STRATEGY'

/**
 * A single sync-conflict pair: the original note and the conflicted copy that
 * the sync layer created (the copy carries `conflictOf === original.uuid`).
 *
 * The conflict relationship identifies the original and the copy. Either
 * version may contain the edits made on this device.
 */
export type ConflictPair = {
  /** Stable identity for list keys: the conflicted copy uuid. */
  id: string
  /**
   * The note the copy diverged from, or undefined when it no longer exists —
   * it was deleted while the copy was being made, or its identity was discarded
   * by a sync that regenerated it. The copy is then the ONLY surviving carrier
   * of that content, which is precisely when the user most needs to be shown it,
   * so these are listed rather than skipped.
   */
  original: SNNote | undefined
  conflictedCopy: SNNote
}

/** A pair whose original survives, so the two versions can be diffed and merged. */
export type ComparableConflictPair = ConflictPair & { original: SNNote }

export const isComparableConflictPair = (pair: ConflictPair): pair is ComparableConflictPair =>
  pair.original !== undefined

export function groupConflictPairs(pairs: ConflictPair[]): Map<string, ConflictPair[]> {
  const groups = new Map<string, ConflictPair[]>()
  for (const pair of pairs) {
    const root = pair.conflictedCopy.conflictOf ?? pair.id
    const group = groups.get(root)
    if (group) {
      group.push(pair)
    } else {
      groups.set(root, [pair])
    }
  }
  return groups
}

export function canReviewConflictContent(note: SNNote): boolean {
  return !note.protected && !isLitePayload(note.payload)
}

function canWriteConflictNotes({ original, conflictedCopy }: ComparableConflictPair): boolean {
  return (
    [original, conflictedCopy].every(
      (note) => canReviewConflictContent(note) && !note.locked && !note.trashed && !note.payload.shared_vault_uuid,
    ) && original.payload.key_system_identifier === conflictedCopy.payload.key_system_identifier
  )
}

export function canMergeConflict(pair: ComparableConflictPair): boolean {
  const { original, conflictedCopy } = pair
  const type = original.noteType ?? NoteType.Plain
  return (
    canWriteConflictNotes(pair) &&
    (type === NoteType.Plain || type === NoteType.Markdown || type === NoteType.Code) &&
    type === (conflictedCopy.noteType ?? NoteType.Plain) &&
    original.editorIdentifier === conflictedCopy.editorIdentifier
  )
}

/** Match the entire stored content, including format, metadata and references. */
export function isIdenticalConflict(
  pair: ComparableConflictPair,
  getTags?: (note: SNNote) => readonly { uuid: string }[],
): boolean {
  if (!canWriteConflictNotes(pair)) {
    return false
  }
  const comparable = (note: SNNote) => {
    const content = { ...note.content }
    delete content.conflict_of
    return JSON.stringify(content)
  }
  const tags = (note: SNNote) =>
    getTags?.(note)
      .map(({ uuid }) => uuid)
      .sort()
      .join(',')
  return (
    comparable(pair.original) === comparable(pair.conflictedCopy) && tags(pair.original) === tags(pair.conflictedCopy)
  )
}

/**
 * Build the conflict list from the note set. A conflicted copy is listed whether or
 * not its original still exists: requiring the original to be present used to hide
 * exactly the copies that matter most, since a vanished original is what leaves the
 * copy holding the only version of that content.
 */
export const buildConflictPairs = (notes: SNNote[], findNote: (uuid: string) => SNNote | undefined): ConflictPair[] => {
  const result: ConflictPair[] = []

  for (const note of notes) {
    if (!note.conflictOf || note.trashed) {
      continue
    }

    const original = findNote(note.conflictOf)
    result.push({ id: note.uuid, original: original?.trashed ? undefined : original, conflictedCopy: note })
  }

  return result
}

export type ConflictResolutionController = {
  pairs: ConflictPair[]
  count: number
  /** The raw stored client preference (what the strategy control should display). */
  clientStrategy: ConflictResolutionStrategyValue
  /** Effective default strategy: client pref wins, else server default, else 'ask'. */
  effectiveStrategy: ConflictResolutionStrategyValue
  serverDefaultStrategy: ConflictResolutionStrategyValue | undefined
  autoResolveEnabled: boolean
  setStrategy: (value: ConflictResolutionStrategyValue) => void
  setAutoResolveEnabled: (value: boolean) => void
  /** Keep the conflicted copy and move the original to Trash. */
  keepLocal: (pair: ConflictPair) => Promise<void>
  /** Keep the original and move the conflicted copy to Trash. */
  keepRemote: (pair: ConflictPair) => Promise<void>
  /** Leave both notes; just clear the conflict relationship on the copy. */
  keepBoth: (pair: ConflictPair) => Promise<void>
  /** Save merged title/text onto the original and move the copy to Trash. */
  saveMerged: (pair: ConflictPair, mergedTitle: string, mergedText: string) => Promise<void>
  consolidateIdentical: (pairs: ComparableConflictPair[]) => Promise<void>
}

function assertConflictUnchanged(application: WebApplication, pair: ConflictPair): void {
  const copy = application.items.findItem<SNNote>(pair.id)
  const original = copy?.conflictOf ? application.items.findItem<SNNote>(copy.conflictOf) : undefined
  const survivingOriginal = original && isNote(original) && !original.trashed ? original : undefined
  if (
    !copy ||
    !isNote(copy) ||
    copy.trashed ||
    copy.payload !== pair.conflictedCopy.payload ||
    copy.conflictOf !== pair.conflictedCopy.conflictOf ||
    survivingOriginal?.payload !== pair.original?.payload
  ) {
    throw new ConflictResolutionError('conflictReviewStale')
  }
}

const isStrategyValue = (value: string | undefined): value is ConflictResolutionStrategyValue =>
  value === 'ask' || value === 'keepBoth' || value === 'keepLocal' || value === 'keepRemote'

export const useConflicts = (application: WebApplication): ConflictResolutionController => {
  const [version, setVersion] = useState(0)
  const [serverDefaultStrategy, setServerDefaultStrategy] = useState<ConflictResolutionStrategyValue | undefined>(
    undefined,
  )

  // Recompute the pair list whenever items change (e.g. after a resolution or a sync).
  useEffect(() => {
    const removeObserver = application.items.addObserver<SNNote>(ContentType.TYPES.Note, () => {
      setVersion((current) => current + 1)
    })
    return () => {
      removeObserver()
    }
  }, [application])

  // Read the server-provided default once. Failure is non-fatal: we simply fall
  // back to the client default ('ask'). We read it through the raw-string
  // getSetting path because the new setting name is not in the published
  // domain-core bundle's SettingName.NAMES (same constraint as Admin.tsx).
  useEffect(() => {
    let cancelled = false
    const load = async () => {
      try {
        const user = application.sessions.getUser()
        if (!user) {
          return
        }
        const response = await application.legacyApi.getSetting(user.uuid, CONFLICT_RESOLUTION_STRATEGY_SETTING)
        if (isErrorResponse(response)) {
          return
        }
        const value = (response as { data?: { setting?: { value?: string | null } } }).data?.setting?.value
        if (!cancelled && isStrategyValue(value ?? undefined)) {
          setServerDefaultStrategy(value as ConflictResolutionStrategyValue)
        }
      } catch {
        /* server default is optional; ignore */
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [application])

  const pairs = useMemo<ConflictPair[]>(() => {
    void version
    const notes = application.items.getItems<SNNote>(ContentType.TYPES.Note)
    return buildConflictPairs(notes, (uuid) => {
      const item = application.items.findItem(uuid)
      return item && isNote(item) ? item : undefined
    })
  }, [application, version])

  const clientStrategy = application.getPreference(
    PrefKey.ConflictResolutionStrategy,
    'ask',
  ) as ConflictResolutionStrategyValue

  // Precedence: an explicit client preference always wins. 'ask' is the neutral
  // default, so when the client pref is 'ask' we defer to the server default if
  // the server provided one; otherwise we keep 'ask'.
  const effectiveStrategy: ConflictResolutionStrategyValue =
    clientStrategy !== 'ask' ? clientStrategy : (serverDefaultStrategy ?? 'ask')

  const autoResolveEnabled = application.getPreference(PrefKey.ConflictResolutionAutoResolve, false)

  const setStrategy = useCallback(
    (value: ConflictResolutionStrategyValue) => {
      void application.setPreference(PrefKey.ConflictResolutionStrategy, value)
    },
    [application],
  )

  const setAutoResolveEnabled = useCallback(
    (value: boolean) => {
      void application.setPreference(PrefKey.ConflictResolutionAutoResolve, value)
    },
    [application],
  )

  const clearConflictRelationship = useCallback(
    async (copy: SNNote) => {
      await application.mutator.changeItem(copy, (mutator) => {
        mutator.conflictOf = undefined
      })
    },
    [application],
  )

  const keepLocal = useCallback(
    async (pair: ConflictPair) => {
      assertConflictUnchanged(application, pair)
      // Recheck the siblings because another may have arrived after the view rendered.
      if (
        pair.original &&
        application.items
          .getItems<SNNote>(ContentType.TYPES.Note)
          .some((note) => !note.trashed && note.uuid !== pair.id && note.conflictOf === pair.original?.uuid)
      ) {
        throw new ConflictResolutionError('conflictReviewOtherCopies')
      }
      await clearConflictRelationship(pair.conflictedCopy)
      if (pair.original) {
        await application.mutator.changeItem(pair.original, (mutator) => {
          mutator.trashed = true
        })
      }
      await application.sync.sync()
    },
    [application, clearConflictRelationship],
  )

  const keepRemote = useCallback(
    async (pair: ConflictPair) => {
      assertConflictUnchanged(application, pair)
      await application.mutator.changeItem(pair.conflictedCopy, (mutator) => {
        mutator.trashed = true
      })
      await application.sync.sync()
    },
    [application],
  )

  const keepBoth = useCallback(
    async (pair: ConflictPair) => {
      assertConflictUnchanged(application, pair)
      // Leave both notes in place; just drop the conflict relationship so the
      // copy is no longer flagged as a "Conflicted Copy".
      await clearConflictRelationship(pair.conflictedCopy)
      await application.sync.sync()
    },
    [application, clearConflictRelationship],
  )

  const saveMerged = useCallback(
    async (pair: ConflictPair, mergedTitle: string, mergedText: string) => {
      assertConflictUnchanged(application, pair)
      if (!isComparableConflictPair(pair) || !canMergeConflict(pair)) {
        throw new ConflictResolutionError('conflictTextMergeUnavailable')
      }
      if (pair.original.title !== mergedTitle || pair.original.text !== mergedText) {
        await application.mutator.changeItem<NoteMutator, SNNote>(pair.original, (mutator) => {
          mutator.title = mergedTitle
          mutator.text = mergedText
        })
      }

      await application.sync.sync()
      const saved = application.items.findItem<SNNote>(pair.original.uuid)
      if (
        !saved ||
        saved.trashed ||
        saved.title !== mergedTitle ||
        saved.text !== mergedText ||
        (application.sessions.getUser() && (saved.dirty || application.sync.getSyncStatus().error))
      ) {
        throw new ConflictResolutionError('conflictMergedPending')
      }
      assertConflictUnchanged(application, { ...pair, original: saved })

      await application.mutator.changeItem(pair.conflictedCopy, (mutator) => {
        mutator.trashed = true
      })
      await application.sync.sync()
    },
    [application],
  )

  const consolidateIdentical = useCallback(
    async (candidates: ComparableConflictPair[]) => {
      for (const pair of candidates) {
        assertConflictUnchanged(application, pair)
        if (!isIdenticalConflict(pair, (note) => application.getItemTags(note))) {
          throw new ConflictResolutionError('conflictCopyNoLongerIdentical')
        }
      }
      await application.mutator.changeItems(
        candidates.map((pair) => pair.conflictedCopy),
        (mutator) => {
          mutator.trashed = true
        },
      )
      await application.sync.sync()
    },
    [application],
  )

  return {
    pairs,
    count: pairs.length,
    clientStrategy,
    effectiveStrategy,
    serverDefaultStrategy,
    autoResolveEnabled,
    setStrategy,
    setAutoResolveEnabled,
    keepLocal,
    keepRemote,
    keepBoth,
    saveMerged,
    consolidateIdentical,
  }
}
