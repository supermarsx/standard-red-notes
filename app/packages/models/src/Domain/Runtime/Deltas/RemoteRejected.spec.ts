import { ContentType } from '@standardnotes/domain-core'
import { FillItemContent } from '../../Abstract/Content/ItemContent'
import {
  createLitePayloadFromDecrypted,
  DecryptedPayload,
  FullyFormedPayloadInterface,
  PayloadTimestampDefaults,
} from '../../Abstract/Payload'
import { NoteContent } from '../../Syncable/Note'
import { PayloadCollection } from '../Collection/Payload/PayloadCollection'
import { DeltaRemoteRejected } from './RemoteRejected'
import { ImmutablePayloadCollection } from '../Collection/Payload/ImmutablePayloadCollection'
import { ConflictParams, ConflictType } from '@standardrednotes/responses'
import { UuidGenerator } from '@standardrednotes/utils'

UuidGenerator.SetGenerator(() => String(Math.random()))

describe('remote rejected delta', () => {
  const note = new DecryptedPayload<NoteContent>({
    uuid: 'local',
    content_type: ContentType.TYPES.Note,
    dirty: true,
    content: FillItemContent<NoteContent>({ title: 'Title', text: 'Body' }),
    ...PayloadTimestampDefaults(),
    updated_at_timestamp: 1,
  })
  const remote = note.copy({ dirty: false, updated_at_timestamp: 2 })
  const reject = (base: typeof note, conflict: ConflictParams<FullyFormedPayloadInterface>) =>
    new DeltaRemoteRejected(ImmutablePayloadCollection.WithPayloads([base]), [conflict]).result().emits

  it('accepts a matching read-only server note without creating a dirty conflict', () => {
    const rows = reject(note, { type: ConflictType.ReadOnlyError, server_item: remote, unsaved_item: note })
    expect(rows).toMatchObject([{ uuid: note.uuid, dirty: false, updated_at_timestamp: 2 }])
  })

  it('does not export an unchanged shared note into a private copy on permission rejection', () => {
    const shared = note.copy({ shared_vault_uuid: 'vault', key_system_identifier: 'key' })
    const server = shared.copy({ dirty: false, content: { ...shared.content, preview_plain: 'generated' } })
    const rows = reject(shared, {
      type: ConflictType.SharedVaultInsufficientPermissionsError,
      server_item: server,
      unsaved_item: shared,
    })
    expect(rows).toMatchObject([{ uuid: note.uuid, dirty: false, shared_vault_uuid: 'vault' }])
  })

  it.each([
    remote.copy({ content: { ...remote.content, text: '' } }),
    remote.copy({ content: { ...remote.content, protected: true } }),
    remote.copy({
      content: { ...remote.content, references: [{ uuid: 'other', content_type: ContentType.TYPES.Note }] },
    }),
    remote.copy({ shared_vault_uuid: 'other' }),
    remote.copy({ key_system_identifier: 'other' }),
    createLitePayloadFromDecrypted(remote),
  ])('recovers the current draft when equality is unproven (case %#)', (server) => {
    const rows = reject(note, { type: ConflictType.ReadOnlyError, server_item: server, unsaved_item: server })
    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatchObject({ dirty: true, duplicate_of: note.uuid, content: { text: 'Body' } })
  })

  it('keeps recovery for two incomplete projections even if their titles match', () => {
    const partial = note.copy({ content: FillItemContent<NoteContent>({ title: 'Title' }) })
    expect(
      reject(partial, { type: ConflictType.ReadOnlyError, server_item: partial, unsaved_item: partial }),
    ).toHaveLength(2)
  })

  it('recovers a newer shared draft privately even when the rejected upload matches the server', () => {
    const shared = note.copy({ shared_vault_uuid: 'vault', key_system_identifier: 'key' })
    const draft = shared.copy({ content: { ...shared.content, text: 'Edited during sync' } })
    const rows = reject(draft, {
      type: ConflictType.SharedVaultInsufficientPermissionsError,
      server_item: shared,
      unsaved_item: shared,
    })
    expect(rows).toMatchObject([
      { dirty: true, duplicate_of: note.uuid, content: { text: 'Edited during sync' } },
      { dirty: false, uuid: note.uuid, content: { text: 'Body' } },
    ])
    expect(rows[0].shared_vault_uuid).toBeUndefined()
    expect(rows[0].key_system_identifier).toBeUndefined()
  })

  it('keeps private recovery when the vault provides no canonical item', () => {
    const shared = note.copy({ shared_vault_uuid: 'vault', key_system_identifier: 'key' })
    const rows = reject(shared, { type: ConflictType.SharedVaultInsufficientPermissionsError, unsaved_item: shared })
    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatchObject({ dirty: true, duplicate_of: note.uuid, content: { text: 'Body' } })
    expect(rows[0].shared_vault_uuid).toBeUndefined()
  })

  it('rejected payloads should not map onto app state', async () => {
    const baseCollection = new PayloadCollection()
    const basePayload = new DecryptedPayload<NoteContent>({
      uuid: '123',
      content_type: ContentType.TYPES.Note,
      dirty: true,
      content: FillItemContent<NoteContent>({
        title: 'foo',
      }),
      ...PayloadTimestampDefaults(),
      updated_at_timestamp: 1,
    })

    baseCollection.set(basePayload)

    const rejectedPayload = basePayload.copy({
      content: FillItemContent<NoteContent>({
        title: 'rejected',
      }),
      updated_at_timestamp: 3,
      dirty: true,
    })

    const entry: ConflictParams<FullyFormedPayloadInterface> = {
      type: ConflictType.ContentTypeError,
      unsaved_item: rejectedPayload,
    } as unknown as ConflictParams<FullyFormedPayloadInterface>

    const delta = new DeltaRemoteRejected(ImmutablePayloadCollection.FromCollection(baseCollection), [entry])

    const result = delta.result()
    const payload = result.emits[0] as DecryptedPayload<NoteContent>

    expect(payload.content.title).toBe('foo')
    expect(payload.updated_at_timestamp).toBe(1)
    expect(payload.dirty).toBeFalsy()
  })
})
