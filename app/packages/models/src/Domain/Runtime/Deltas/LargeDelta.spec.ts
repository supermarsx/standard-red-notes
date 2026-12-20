import { ContentType } from '@standardnotes/domain-core'
import { ConflictType } from '@standardrednotes/responses'
import { UuidGenerator } from '@standardrednotes/utils'
import { FillItemContent } from '../../Abstract/Content/ItemContent'
import { ServerSyncPushContextualPayload } from '../../Abstract/Contextual/ServerSyncPush'
import { DecryptedPayload, PayloadTimestampDefaults } from '../../Abstract/Payload'
import { NoteContent } from '../../Syncable/Note'
import { compareConflictContent, ItemContentsEqual } from '../../Utilities/Item/ItemContentsEqual'
import { ImmutablePayloadCollection } from '../Collection/Payload/ImmutablePayloadCollection'
import { ConflictDelta } from './Conflict'
import { DeltaFileImport } from './FileImport'
import { DeltaRemoteDataConflicts } from './RemoteDataConflicts'
import { DeltaRemoteRetrieved } from './RemoteRetrieved'
import { DeltaRemoteUuidConflicts } from './RemoteUuidConflicts'

const note = (uuid: string, text = '') =>
  new DecryptedPayload<NoteContent>({
    uuid,
    content_type: ContentType.TYPES.Note,
    content: FillItemContent<NoteContent>({ title: '', text }),
    ...PayloadTimestampDefaults(),
    updated_at_timestamp: 10,
  })

beforeEach(() => {
  let index = 0
  UuidGenerator.SetGenerator(() => 'copy-' + ++index)
})

afterEach(() => {
  jest.restoreAllMocks()
})

it('preserves a clear against an active edit exactly once when the server repeats a conflict', () => {
  const local = note('a', 'device edit').copy({ dirty: true })
  const clear = note('a').copy({ updated_at_timestamp: 11 })
  const resolve = (rows: (typeof clear)[]) =>
    new DeltaRemoteDataConflicts(
      ImmutablePayloadCollection.WithPayloads([local]),
      rows.map((server_item) => ({
        type: ConflictType.ConflictingData,
        server_item,
        unsaved_item: undefined as never,
      })),
      {},
    ).result().emits

  expect(resolve([clear, clear.copy()])).toMatchObject([
    { uuid: 'a', dirty: true, content: { text: 'device edit' } },
    { uuid: 'copy-1', dirty: true, content: { text: '', conflict_of: 'a' } },
  ])
  const pinned = clear.copy({ content: { ...clear.content, pinned: true } })
  expect(resolve([clear, pinned])).toContainEqual(
    expect.objectContaining({
      content: expect.objectContaining({ text: '', pinned: true }),
    }),
  )
  expect(resolve([clear, clear.copy({ updated_at_timestamp: 12 })])).toHaveLength(4)
})

it('reads each upload UUID once for a disjoint retrieval page', () => {
  const size = 512
  let reads = 0
  const uploads = Array.from(
    { length: size },
    (_, i) =>
      ({
        get uuid() {
          reads++
          return 'upload-' + i
        },
      }) as ServerSyncPushContextualPayload,
  )
  const page = ImmutablePayloadCollection.WithPayloads(Array.from({ length: size }, (_, i) => note('remote-' + i)))
  const result = new DeltaRemoteRetrieved(ImmutablePayloadCollection.WithPayloads(), page, uploads, {}).result()
  expect(result.emits).toHaveLength(size)
  expect(reads).toBe(size)
})

it('indexes import results once and prefers the first conflict over a direct match', () => {
  const rows = Array.from({ length: 256 }, (_, i) => note('row-' + i))
  const first = note('first', 'match')
  const second = note('second', 'different')
  rows.push(
    first.copy({ content: { ...first.content, conflict_of: 'row-0' } }),
    second.copy({ content: { ...second.content, conflict_of: 'row-0' } }),
    note('row-0', 'match'),
  )
  const find = jest.spyOn(ImmutablePayloadCollection.prototype, 'find')
  let uuidReads = 0
  const tracked = rows.map(
    (row) =>
      new Proxy(row, {
        get(target, key, receiver) {
          if (key === 'uuid') {
            uuidReads++
          }
          return Reflect.get(target, key, receiver)
        },
      }),
  )
  const result = new DeltaFileImport(ImmutablePayloadCollection.WithPayloads(), tracked, {}).result()
  // Both old Array.find predicates read the input UUID on every candidate.
  expect(uuidReads).toBeLessThan(8 * rows.length)
  expect(result.emits).toHaveLength(rows.length)
  expect(find).toHaveBeenCalledTimes(rows.length - 1)
})

it('alternates chained UUIDs without snapshotting the graph per conflict', () => {
  const a = note('a')
  const b = note('b')
  const link = b.copy({ content: { ...b.content, references: [{ uuid: 'a', content_type: a.content_type }] } })
  const rows = [a, link, ...Array.from({ length: 126 }, (_, i) => note('other-' + i))]
  const base = ImmutablePayloadCollection.WithPayloads(rows)
  const snapshot = jest.spyOn(ImmutablePayloadCollection, 'FromCollection')
  const copy = jest.spyOn(ImmutablePayloadCollection.prototype, 'mutableCopy')
  const result = new DeltaRemoteUuidConflicts(
    base,
    rows.map((unsaved_item) => ({
      type: ConflictType.UuidConflict,
      unsaved_item,
      server_item: undefined as never,
    })),
  ).result()
  expect(snapshot).not.toHaveBeenCalled()
  expect(copy).toHaveBeenCalledTimes(1)
  expect(result.emits).toHaveLength(rows.length * 2)
  expect(result.emits.slice(0, 4)).toMatchObject([
    { uuid: 'copy-1' },
    { uuid: 'a', deleted: true },
    { uuid: 'copy-2', content: { references: [{ uuid: 'copy-1' }] } },
    { uuid: 'b', deleted: true },
  ])
  expect(base.find('b')?.content).toMatchObject({ references: [{ uuid: 'a' }] })
})

it('merges large reference sets in first occurrence order by UUID and type', () => {
  const original = note('a')
  const refs = Array.from({ length: 1000 }, (_, i) => ({ uuid: String(i), content_type: 'Note', extra: i }))
  const other = { uuid: '0', content_type: 'Tag' }
  const left = original.copy({ content: { ...original.content, references: refs } })
  const duplicate = { ...refs[0], extra: -1 }
  const right = original.copy({ content: { ...original.content, references: [duplicate, other, other] } })
  const result = new ConflictDelta(ImmutablePayloadCollection.WithPayloads([left]), left, right, {}).result()
  expect(result.emits).toMatchObject([{ content: { references: [...refs, other] } }])
})

it('reads each large body once while matching the two-pass conflict decision', () => {
  let reads = 0
  const content = (suffix: string) => ({
    references: [],
    get text() {
      reads++
      return 'x'.repeat(100_000) + suffix
    },
  })
  const local = content('local')
  const remote = content('remote')
  expect(ItemContentsEqual(local, remote, [], [])).toBe(false)
  expect(ItemContentsEqual(local, remote, ['references'], [])).toBe(false)
  expect(reads).toBe(4)
  reads = 0
  expect(compareConflictContent(local, remote, [], [])).toBe('different')
  expect(reads).toBe(2)
})
