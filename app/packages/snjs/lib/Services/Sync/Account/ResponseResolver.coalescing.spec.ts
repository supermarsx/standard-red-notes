import { ContentType } from '@standardnotes/domain-core'
import { ConflictType, ConflictConflictingDataParams } from '@standardrednotes/responses'
import {
  DecryptedPayload,
  DeletedPayload,
  FillItemContent,
  FullyFormedPayloadInterface,
  ImmutablePayloadCollection,
  NoteContent,
  ServerSyncSavedContextualPayload,
  PayloadTimestampDefaults,
  isDecryptedPayload,
} from '@standardrednotes/models'
import { ServerSyncResponseResolver } from './ResponseResolver'

function note(uuid: string, timestamp = 100, links: string[] = []) {
  return new DecryptedPayload<NoteContent>({
    uuid,
    content_type: ContentType.TYPES.Note,
    ...PayloadTimestampDefaults(),
    updated_at_timestamp: timestamp,
    dirty: timestamp === 100,
    content: FillItemContent<NoteContent>({
      title: uuid,
      text: uuid + '-' + timestamp,
      references: links.map((uuid) => ({ uuid, content_type: ContentType.TYPES.Note })),
      appData: { 'org.standardnotes.sn': { client_updated_at: new Date(0).toISOString() } },
    }),
  })
}

function tombstone(uuid: string) {
  return new DeletedPayload({
    uuid,
    content_type: ContentType.TYPES.Note,
    deleted: true,
    content: undefined,
    ...PayloadTimestampDefaults(),
    updated_at_timestamp: 300,
  })
}

type Row = FullyFormedPayloadInterface

function resolve(
  base: Row[],
  retrievedPayloads: Row[],
  explicit: Row[],
  savedPayloads: ServerSyncSavedContextualPayload[] = [],
) {
  const conflicts = explicit.map(
    (server_item) => ({ type: ConflictType.ConflictingData, server_item }) as ConflictConflictingDataParams<Row>,
  )
  return new ServerSyncResponseResolver(
    { retrievedPayloads, savedPayloads, conflicts: { [ConflictType.ConflictingData]: conflicts } },
    ImmutablePayloadCollection.WithPayloads(base),
    [],
    {},
  ).result()
}

it.each([true, false])('resolves only the newest note revision (newest retrieved = %s)', (retrieved) => {
  const latest = note('a', 300)
  const older = note('a', 200)
  const result = resolve([note('a')], retrieved ? [latest, older] : [older], retrieved ? [older] : [latest, older])
  const rows = result.flatMap((delta) => delta.emits)
  expect(rows).toHaveLength(2)
  expect(rows.find((row) => row.uuid === 'a')?.updated_at_timestamp).toBe(300)
  expect(rows.map((row) => isDecryptedPayload<NoteContent>(row) && row.content.text).sort()).toEqual(['a-100', 'a-300'])
})

it.each([true, false])(
  'preserves one local draft for a replay with regenerated preview (retrieved = %s)',
  (retrieved) => {
    const peer = note('a', 200)
    const replay = peer.copy({ content: { ...peer.content, preview_plain: 'generated' } })
    const rows = resolve([note('a')], retrieved ? [replay] : [], retrieved ? [peer] : [peer, replay]).flatMap(
      (delta) => delta.emits,
    )
    expect(rows.filter((row) => row.duplicate_of === 'a')).toMatchObject([{ content: { text: 'a-100' } }])
    expect(rows.filter((row) => row.uuid === 'a')).toMatchObject([{ content: { text: 'a-200' } }])
  },
)

it('retains the active draft and distinct same-clock peer edits, including metadata-only differences', () => {
  const draft = note('a')
  const active = draft.copy({
    content: { ...draft.content, appData: { 'org.standardnotes.sn': { client_updated_at: new Date().toISOString() } } },
  })
  const peer = note('a', 200)
  const protectedPeer = peer.copy({ content: { ...peer.content, protected: true } })
  const cleared = peer.copy({ content: { ...peer.content, text: '' } })
  const rows = resolve([active], [cleared], [peer, protectedPeer]).flatMap((delta) => delta.emits)
  expect(rows.filter((row) => row.duplicate_of === 'a').map((row) => row.content)).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ text: '' }),
      { ...peer.content, conflict_of: 'a' },
      { ...protectedPeer.content, conflict_of: 'a' },
    ]),
  )
  expect(rows.find((row) => row.uuid === 'a')).toMatchObject({ dirty: true, content: { text: 'a-100' } })
})

it('preserves a newer retrieval tombstone and one local draft', () => {
  const deleted = tombstone('a')
  const rows = resolve([note('a')], [deleted], [note('a', 200)]).flatMap((delta) => delta.emits)
  expect(rows).toHaveLength(2)
  expect(rows.find((row) => row.uuid === 'a')?.deleted).toBe(true)
  expect(rows.find((row) => row.duplicate_of === 'a')?.content).toMatchObject({ text: 'a-100' })
})

it.each([0, 1, 2])('keeps both copies linked in order with %i retrieved conflicts', (count) => {
  const links = note('links', 100, ['a', 'b'])
  const peers = [note('a', 200), note('b', 200)]
  const result = resolve([note('a'), note('b'), links], peers.slice(0, count), peers.slice(count))
  const rows = result.flatMap((delta) => delta.emits)
  const copies = rows.filter((row) => row.duplicate_of)
  expect(copies.map((row) => row.duplicate_of)).toEqual(['a', 'b'])
  const updates = rows.filter((row) => row.uuid === 'links')
  expect(updates).toHaveLength(1)
  expect(updates[0].dirty).toBe(true)
  expect(updates[0].content).toMatchObject({
    text: 'links-100',
    references: ['a', 'b', ...copies.map((row) => row.uuid)].map((uuid) => ({ uuid })),
  })
  expect(links.content.references).toHaveLength(2)
})

it('adds copy links to the resolved referrer without restoring removed links or stale text', () => {
  const links = note('links', 100, ['a', 'b']).copy({ dirty: false })
  const rows = resolve(
    [note('a'), note('b'), links],
    [note('links', 300, ['b', 'c'])],
    [note('a', 200), note('b', 200)],
  ).flatMap((delta) => delta.emits)
  const updates = rows.filter((row) => row.uuid === 'links')
  expect(updates).toHaveLength(1)
  expect(updates[0]).toMatchObject({
    dirty: true,
    updated_at_timestamp: 300,
    content: {
      text: 'links-300',
      references: [{ uuid: 'b' }, { uuid: 'c' }, { uuid: rows.find((row) => row.duplicate_of === 'b')!.uuid }],
    },
  })
})

it('checks ACKs against the highest retrieval clock even when an older replay comes last', () => {
  const ack = {
    uuid: 'a',
    content_type: ContentType.TYPES.Note,
    updated_at_timestamp: 250,
    updated_at: new Date(250),
    deleted: false,
  } as ServerSyncSavedContextualPayload
  const rows = resolve([note('a')], [note('a', 300), note('a', 200)], [note('a', 200)], [ack]).flatMap(
    (delta) => delta.emits,
  )
  expect(rows).toHaveLength(2)
  expect(rows.find((row) => row.uuid === 'a')?.updated_at_timestamp).toBe(300)
})

it('does not resurrect a deleted referrer with a copy link', () => {
  const deleted = tombstone('links')
  const rows = resolve(
    [note('a'), note('links', 100, ['a']).copy({ dirty: false })],
    [deleted],
    [note('a', 200)],
  ).flatMap((delta) => delta.emits)
  expect(rows.filter((row) => row.uuid === 'links')).toMatchObject([{ deleted: true }])
})

it('resolves repeated explicit tombstones only once and keeps the remaining conflicts in order', () => {
  const deleted = tombstone('a')
  const result = resolve([note('a'), note('b')], [deleted.copy()], [deleted, note('b', 200), deleted.copy()])
  expect(result[0].emits).toHaveLength(0)
  expect(result[3].emits.filter((row) => row.duplicate_of).map((row) => row.duplicate_of)).toEqual(['a', 'b'])
})
