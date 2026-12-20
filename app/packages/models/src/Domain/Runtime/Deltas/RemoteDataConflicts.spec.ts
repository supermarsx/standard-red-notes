import { ContentType } from '@standardnotes/domain-core'
import { ConflictType } from '@standardrednotes/responses'
import { UuidGenerator } from '@standardrednotes/utils'
import { FillItemContent } from '../../Abstract/Content/ItemContent'
import { DecryptedPayload, FullyFormedPayloadInterface, PayloadTimestampDefaults } from '../../Abstract/Payload'
import { NoteContent } from '../../Syncable/Note'
import { PayloadCollection } from '../Collection/Payload/PayloadCollection'
import { ImmutablePayloadCollection } from '../Collection/Payload/ImmutablePayloadCollection'
import { HistoryMap } from '../History'
import { DeltaRemoteDataConflicts } from './RemoteDataConflicts'
import { ConflictConflictingDataParams } from '@standardrednotes/responses'

UuidGenerator.SetGenerator(() => String(Math.random()))

describe('remote data conflicts delta', () => {
  const baseCollection = () => {
    const collection = new PayloadCollection()
    collection.set(
      new DecryptedPayload<NoteContent>({
        uuid: '123',
        content_type: ContentType.TYPES.Note,
        content: FillItemContent<NoteContent>({ title: 'foo' }),
        ...PayloadTimestampDefaults(),
        updated_at_timestamp: 1,
      }),
    )
    return ImmutablePayloadCollection.FromCollection(collection)
  }

  it('accepts a newer remote revision without copying a previously saved clean note', () => {
    const local = new DecryptedPayload<NoteContent>({
      uuid: '123',
      content_type: ContentType.TYPES.Note,
      content: FillItemContent<NoteContent>({ title: 'foo', text: 'already saved' }),
      ...PayloadTimestampDefaults(),
      updated_at_timestamp: 10,
      dirty: false,
    })
    const incoming = local.copy({ content: { ...local.content, text: 'peer edit' }, updated_at_timestamp: 11 })
    const result = new DeltaRemoteDataConflicts(
      ImmutablePayloadCollection.WithPayloads([local]),
      [{ type: ConflictType.ConflictingData, server_item: incoming, unsaved_item: undefined as never }],
      {},
    ).result()
    expect(result.emits).toMatchObject([{ uuid: '123', dirty: false, content: { text: 'peer edit' } }])
  })

  it.each([9, 10])('does not fork a dirty note for a replay of server revision %i', (revision) => {
    const local = new DecryptedPayload<NoteContent>({
      uuid: '123',
      content_type: ContentType.TYPES.Note,
      content: FillItemContent<NoteContent>({ title: 'foo', text: 'unsaved edit' }),
      ...PayloadTimestampDefaults(),
      updated_at_timestamp: 10,
      dirty: true,
    })
    const incoming = local.copy({
      content: { ...local.content, text: 'older server text' },
      dirty: false,
      updated_at_timestamp: revision,
    })
    const result = new DeltaRemoteDataConflicts(
      ImmutablePayloadCollection.WithPayloads([local]),
      [{ type: ConflictType.ConflictingData, server_item: incoming, unsaved_item: undefined as never }],
      {},
    ).result()
    expect(result.emits).toHaveLength(0)
  })

  it('does not throw and ignores a conflicting_data conflict missing its server_item', () => {
    // Regression: a server_item dropped by payload filtering must never crash resolution.
    const conflict = {
      type: ConflictType.ConflictingData,
      server_item: undefined,
    } as unknown as ConflictConflictingDataParams<FullyFormedPayloadInterface>

    const delta = new DeltaRemoteDataConflicts(baseCollection(), [conflict], {} as HistoryMap)

    const result = delta.result()

    expect(result.emits).toHaveLength(0)
    expect(result.ignored).toHaveLength(0)
  })
})
