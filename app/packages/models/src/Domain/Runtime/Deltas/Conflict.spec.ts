import { NoteType } from '@standardrednotes/features'
import { ContentType } from '@standardnotes/domain-core'
import { FillItemContent, ItemContent } from '../../Abstract/Content/ItemContent'
import { ConflictStrategy } from '../../Abstract/Item'
import {
  createLitePayloadFromDecrypted,
  DecryptedPayload,
  EncryptedPayload,
  FullyFormedPayloadInterface,
  isLitePayload,
  PayloadTimestampDefaults,
} from '../../Abstract/Payload'
import { NoteContent } from '../../Syncable/Note/NoteContent'
import { ItemsKeyContent } from '../../Syncable/ItemsKey/ItemsKeyInterface'
import { ImmutablePayloadCollection } from '../Collection/Payload/ImmutablePayloadCollection'
import { PayloadCollection } from '../Collection/Payload/PayloadCollection'
import { HistoryMap } from '../History'
import { ConflictDelta } from './Conflict'
import { UuidGenerator } from '@standardrednotes/utils'

UuidGenerator.SetGenerator(() => String(Math.random()))

describe('conflict delta', () => {
  const historyMap = {} as HistoryMap

  const createBaseCollection = (payload: FullyFormedPayloadInterface) => {
    const baseCollection = new PayloadCollection()
    baseCollection.set(payload)
    return ImmutablePayloadCollection.FromCollection(baseCollection)
  }

  const createDecryptedItemsKey = (uuid: string, key: string, timestamp = 0) => {
    return new DecryptedPayload<ItemsKeyContent>({
      uuid: uuid,
      content_type: ContentType.TYPES.ItemsKey,
      content: FillItemContent<ItemsKeyContent>({
        itemsKey: key,
      }),
      ...PayloadTimestampDefaults(),
      updated_at_timestamp: timestamp,
    })
  }

  const createErroredItemsKey = (uuid: string, timestamp = 0) => {
    return new EncryptedPayload({
      uuid: uuid,
      content_type: ContentType.TYPES.ItemsKey,
      content: '004:...',
      enc_item_key: '004:...',
      items_key_id: undefined,
      errorDecrypting: true,
      waitingForKey: false,
      ...PayloadTimestampDefaults(),
      updated_at_timestamp: timestamp,
    })
  }

  it('when apply is an items key, logic should be diverted to items key delta', () => {
    const basePayload = createDecryptedItemsKey('123', 'secret')

    const baseCollection = createBaseCollection(basePayload)

    const applyPayload = createDecryptedItemsKey('123', 'secret', 2)

    const delta = new ConflictDelta(baseCollection, basePayload, applyPayload, historyMap)

    const mocked = (delta.getConflictStrategy = jest.fn())

    delta.result()

    expect(mocked).toHaveBeenCalledTimes(0)
  })

  it('if apply payload is errored but base payload is not, should duplicate base and keep apply', () => {
    const basePayload = createDecryptedItemsKey('123', 'secret')

    const baseCollection = createBaseCollection(basePayload)

    const applyPayload = createErroredItemsKey('123', 2)

    const delta = new ConflictDelta(baseCollection, basePayload, applyPayload, historyMap)

    expect(delta.getConflictStrategy()).toBe(ConflictStrategy.DuplicateBaseKeepApply)
  })

  it('if base payload is errored but apply is not, should keep base duplicate apply', () => {
    const basePayload = createErroredItemsKey('123', 2)

    const baseCollection = createBaseCollection(basePayload)

    const applyPayload = createDecryptedItemsKey('123', 'secret')

    const delta = new ConflictDelta(baseCollection, basePayload, applyPayload, historyMap)

    expect(delta.getConflictStrategy()).toBe(ConflictStrategy.KeepBaseDuplicateApply)
  })

  it('if base and apply are errored, should keep apply', () => {
    const basePayload = createErroredItemsKey('123', 2)

    const baseCollection = createBaseCollection(basePayload)

    const applyPayload = createErroredItemsKey('123', 3)

    const delta = new ConflictDelta(baseCollection, basePayload, applyPayload, historyMap)

    expect(delta.getConflictStrategy()).toBe(ConflictStrategy.KeepApply)
  })

  const createDecryptedNote = (uuid: string, title: string, conflictOf?: string, timestamp = 0) => {
    return new DecryptedPayload({
      uuid: uuid,
      content_type: ContentType.TYPES.Note,
      content: FillItemContent({
        title,
        ...(conflictOf ? { conflict_of: conflictOf } : {}),
      } as Partial<ItemContent>),
      ...PayloadTimestampDefaults(),
      updated_at_timestamp: timestamp,
    })
  }

  it('dedupes against a NON-first existing conflict (scans all conflictsOf), not just the first', () => {
    const baseUuid = 'base-uuid'
    const basePayload = createDecryptedNote(baseUuid, 'base title')

    // Two existing conflict duplicates of the base item. The incoming content
    // matches the SECOND one; the old code only compared the first and would
    // have created a redundant duplicate.
    const firstConflict = createDecryptedNote('conflict-1', 'some other title', baseUuid)
    const secondConflict = createDecryptedNote('conflict-2', 'incoming title', baseUuid)

    const collection = new PayloadCollection()
    collection.set(basePayload)
    collection.set(firstConflict)
    collection.set(secondConflict)
    const baseCollection = ImmutablePayloadCollection.FromCollection(collection)

    // Incoming payload for the base uuid whose content matches secondConflict.
    const applyPayload = createDecryptedNote(baseUuid, 'incoming title', undefined, 5)

    const delta = new ConflictDelta(baseCollection, basePayload, applyPayload, historyMap)

    expect(delta.getConflictStrategy()).toBe(ConflictStrategy.KeepBase)
  })

  describe('identical notes after a server round trip', () => {
    const superBody = (format: number) =>
      JSON.stringify({ root: { type: 'root', children: [{ type: 'text', text: 'same', format }] } })
    const compact = '{"root":{"children":[{"text":"same","type":"text"}],"type":"root"}}'
    const resolve = (before: Partial<NoteContent>, after: Partial<NoteContent>) => {
      const row = (overrides: Partial<NoteContent>, dirty: boolean) =>
        new DecryptedPayload({
          ...createDecryptedNote('base', 'same').ejected(),
          content: FillItemContent<NoteContent>({ title: 'same', text: 'same', ...overrides }),
          dirty,
          updated_at_timestamp: dirty ? 1 : 5,
        })
      const local = row(before, true)
      return new ConflictDelta(createBaseCollection(local), local, row(after, false), historyMap).result().emits
    }

    it('does not fork when JSON drops unset fields from the same note', () => {
      expect(resolve({ editorIdentifier: undefined, spellcheck: undefined }, {})).toMatchObject([
        { uuid: 'base', dirty: false },
      ])
    })

    it('recognizes equivalent Super serialization despite regenerated previews', () => {
      expect(
        resolve(
          { noteType: NoteType.Super, text: compact, preview_plain: 'old' },
          { noteType: NoteType.Super, text: superBody(0), preview_plain: 'same' },
        ),
      ).toMatchObject([{ uuid: 'base', dirty: false }])
    })

    it('preserves formatting changes, plain JSON text edits and explicit settings', () => {
      expect(
        resolve({ noteType: NoteType.Super, text: compact }, { noteType: NoteType.Super, text: superBody(1) }),
      ).toHaveLength(2)
      expect(resolve({ text: compact }, { text: superBody(0) })).toHaveLength(2)
      expect(resolve({ spellcheck: false }, {})).toHaveLength(2)
    })
  })

  it('acknowledges converged edits even when an older copy also matches', () => {
    const peer = createDecryptedNote('base', 'same', undefined, 5)
    const local = new DecryptedPayload({ ...peer.ejected(), dirty: true, updated_at_timestamp: 1 })
    const sibling = createDecryptedNote('copy', 'same', 'base')
    const snapshot = ImmutablePayloadCollection.WithPayloads([local, sibling])
    expect(new ConflictDelta(snapshot, local, peer, historyMap).result().emits).toMatchObject([
      { uuid: 'base', dirty: false, updated_at_timestamp: 5 },
    ])
  })

  it('recognizes a previously copied peer across preview regeneration without losing the live draft', () => {
    const base = new DecryptedPayload({ ...createDecryptedNote('base', 'draft').ejected(), dirty: true })
    const peer = new DecryptedPayload<NoteContent>({
      ...base.ejected(),
      content: FillItemContent<NoteContent>({ title: 'peer', text: 'body', preview_plain: 'fresh' }),
      updated_at_timestamp: 5,
      dirty: false,
    })
    const sibling = peer.copy({
      uuid: 'copy',
      content: { ...peer.content, conflict_of: 'base', preview_plain: 'older' },
    })
    const resolve = (copy: typeof sibling) =>
      new ConflictDelta(ImmutablePayloadCollection.WithPayloads([base, copy]), base, peer, historyMap).result().emits
    expect(resolve(sibling)).toMatchObject([{ uuid: 'base', dirty: true, content: { title: 'draft' } }])
    expect(resolve(sibling.copy({ shared_vault_uuid: 'elsewhere' }))).toHaveLength(2)
    expect(resolve(sibling.copy({ content: { ...sibling.content, protected: true } }))).toHaveLength(2)
  })

  it('still creates a conflict when incoming matches no existing conflict', () => {
    const baseUuid = 'base-uuid-2'
    const basePayload = createDecryptedNote(baseUuid, 'base title')

    const firstConflict = createDecryptedNote('conflict-a', 'title a', baseUuid)
    const secondConflict = createDecryptedNote('conflict-b', 'title b', baseUuid)

    const collection = new PayloadCollection()
    collection.set(basePayload)
    collection.set(firstConflict)
    collection.set(secondConflict)
    const baseCollection = ImmutablePayloadCollection.FromCollection(collection)

    const applyPayload = createDecryptedNote(baseUuid, 'a brand new conflicting title', undefined, 5)

    const delta = new ConflictDelta(baseCollection, basePayload, applyPayload, historyMap)

    // No existing conflict equals the incoming content => not KeepBase-by-dedupe.
    expect(delta.getConflictStrategy()).not.toBe(ConflictStrategy.KeepBase)
  })

  const createDecryptedNoteWithText = (uuid: string, title: string, text: string, timestamp = 0) => {
    return new DecryptedPayload({
      uuid: uuid,
      content_type: ContentType.TYPES.Note,
      content: FillItemContent({ title, text } as Partial<ItemContent>),
      ...PayloadTimestampDefaults(),
      updated_at_timestamp: timestamp,
    })
  }

  describe('LAZY-DECRYPT data-loss guard at the conflict seam', () => {
    it('finalizes a lite base from the server full payload instead of running the conflict strategy', () => {
      const baseUuid = 'lite-note'
      const fullBase = createDecryptedNoteWithText(baseUuid, 'title', 'local body')
      const liteBase = createLitePayloadFromDecrypted(fullBase)
      expect(isLitePayload(liteBase)).toBe(true)

      const baseCollection = createBaseCollection(liteBase)
      const applyPayload = createDecryptedNoteWithText(baseUuid, 'title', 'server body', 5)

      const delta = new ConflictDelta(baseCollection, liteBase, applyPayload, historyMap)
      const strategySpy = jest.spyOn(delta, 'getConflictStrategy')

      const result = delta.result()

      // The conflict strategy is short-circuited for a lite base.
      expect(strategySpy).not.toHaveBeenCalled()

      // Exactly one emit: the server's full payload, finalized (clean, not a duplicate).
      expect(result.emits).toHaveLength(1)
      const emit = result.emits[0]
      expect(emit.uuid).toEqual(baseUuid)
      expect(isLitePayload(emit)).toBe(false)
      expect(emit.dirty).toBe(false)
      expect((emit.content as { text?: string }).text).toEqual('server body')

      // No phantom body-less duplicate / conflicted-copy is produced.
      expect((emit.content as { conflict_of?: string }).conflict_of).toBeUndefined()
      expect((emit as { duplicate_of?: string }).duplicate_of).toBeUndefined()
    })

    it('leaves a normal (non-lite) base on the ordinary conflict-strategy path', () => {
      const baseUuid = 'normal-note'
      const basePayload = createDecryptedNoteWithText(baseUuid, 'title', 'local body')
      expect(isLitePayload(basePayload)).toBe(false)

      const baseCollection = createBaseCollection(basePayload)
      const applyPayload = createDecryptedNoteWithText(baseUuid, 'title', 'server body', 5)

      const delta = new ConflictDelta(baseCollection, basePayload, applyPayload, historyMap)
      const strategySpy = jest.spyOn(delta, 'getConflictStrategy')

      delta.result()

      // A non-lite base is unaffected by the guard: the strategy is consulted as before.
      expect(strategySpy).toHaveBeenCalled()
    })
  })

  it('if keep base strategy, always use the apply payloads updated_at_timestamp', () => {
    const basePayload = createDecryptedItemsKey('123', 'secret', 2)

    const baseCollection = createBaseCollection(basePayload)

    const applyPayload = createDecryptedItemsKey('123', 'other secret', 1)

    const delta = new ConflictDelta(baseCollection, basePayload, applyPayload, historyMap)

    expect(delta.getConflictStrategy()).toBe(ConflictStrategy.KeepBaseDuplicateApply)

    const result = delta.result()

    expect(result.emits).toHaveLength(1)

    expect(result.emits[0].updated_at_timestamp).toEqual(applyPayload.updated_at_timestamp)
  })
})
