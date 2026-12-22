import { ContentType } from '@standardnotes/domain-core'
import { SyncSource } from '@standardrednotes/services'
import {
  createLitePayloadFromDecrypted,
  DecryptedPayload,
  FillItemContent,
  getIncrementedDirtyIndex,
  NoteContent,
  PayloadTimestampDefaults,
} from '@standardrednotes/models'
import { SyncService } from './SyncService'

function note(uuid: string) {
  return new DecryptedPayload<NoteContent>({
    uuid,
    content_type: ContentType.TYPES.Note,
    ...PayloadTimestampDefaults(),
    dirty: false,
    content: FillItemContent<NoteContent>({ title: 'original', text: 'disk body' }),
  })
}

type Note = ReturnType<typeof note>
function fixture() {
  const disk = note('a')
  const lite = createLitePayloadFromDecrypted<NoteContent>(disk)
  const edit = new DecryptedPayload<NoteContent>({
    ...lite.ejected(),
    dirty: true,
    dirtyIndex: getIncrementedDirtyIndex(),
    content: { ...lite.content, title: 'edited' },
  })
  const live = new Map<string, Note>()
  live.set('a', edit)
  const findItem = (uuid: string) => {
    const payload = live.get(uuid)
    return payload && { uuid, payload, dirty: payload.dirty, payloadRepresentation: () => payload }
  }
  const emitPayloads = jest.fn(async ([payload]: Note[]) => {
    live.set(payload.uuid, payload)
  })
  const savePayloads = jest.fn(async (_payloads: Note[]) => undefined)
  const read = jest.fn(async (uuid: string) => (uuid === 'a' ? disk : note(uuid)))
  const service: SyncService = Object.assign(Object.create(SyncService.prototype), {
    itemManager: {
      getDirtyItems: () => [...live.keys()].map(findItem).filter((item) => item?.dirty),
      findItem,
    },
    syncBackoffService: { isItemInBackoff: () => false },
    logger: { error: jest.fn() },
    getFullContentPayload: read,
    payloadManager: { emitPayloads },
    storageService: { savePayloads },
  })
  const prepare = () => service['prepareForSync']({ source: SyncSource.External })
  return { disk, edit, live, emitPayloads, savePayloads, read, prepare }
}

describe('dirty lite sync races', () => {
  it.each(['removed', 'clean', 'full edit', 'lite edit'])('defers a note %s during body lookup', async (change) => {
    const { disk, edit, live, emitPayloads, savePayloads, read, prepare } = fixture()
    const other = note('b').copy({ dirty: true, dirtyIndex: getIncrementedDirtyIndex() })
    live.set('b', other)
    const pending = prepare()
    expect(read).toHaveBeenCalledWith('a')
    if (change === 'removed') {
      live.delete('a')
    } else if (change === 'clean') {
      live.set('a', disk)
    } else {
      const base = change === 'full edit' ? disk : edit
      live.set('a', base.copy({ dirty: true, dirtyIndex: edit.dirtyIndex, content: { ...base.content, title: 'new' } }))
    }
    const replacement = live.get('a')
    expect((await pending).items.map((item) => item.uuid)).toEqual(['b'])
    expect(live.get('a')).toBe(replacement)
    expect(emitPayloads).not.toHaveBeenCalled()
    expect(savePayloads).toHaveBeenCalledWith([other])
    if (change.endsWith('edit')) {
      live.delete('b')
      const retry = await prepare()
      expect(retry.items).toHaveLength(1)
      expect(savePayloads).toHaveBeenLastCalledWith([
        expect.objectContaining({ content: expect.objectContaining({ title: 'new', text: 'disk body' }) }),
      ])
    }
  })

  it('rechecks earlier recoveries after awaiting another note', async () => {
    const { live, read, savePayloads, prepare } = fixture()
    const second = note('b')
    live.set('b', createLitePayloadFromDecrypted(second).copy({ dirty: true, dirtyIndex: getIncrementedDirtyIndex() }))
    read.mockImplementation(async (uuid) => {
      if (uuid === 'b') {
        live.delete('a')
      }
      return note(uuid)
    })
    expect((await prepare()).items.map((item) => item.uuid)).toEqual(['b'])
    expect(savePayloads).toHaveBeenCalledWith([expect.objectContaining({ uuid: 'b' })])
  })

  it('does not upload a replacement made during the pre-sync save', async () => {
    const { live, savePayloads, prepare, disk } = fixture()
    savePayloads.mockImplementationOnce(async () => {
      live.set('a', disk)
      return undefined
    })
    expect((await prepare()).items).toEqual([])
    expect(live.get('a')).toBe(disk)
  })

  it('does not persist or upload a revision superseded by an emission observer', async () => {
    const { live, emitPayloads, savePayloads, prepare, disk } = fixture()
    const newer = disk.copy({ dirty: true, dirtyIndex: getIncrementedDirtyIndex() })
    emitPayloads.mockImplementationOnce(async () => {
      live.set('a', newer)
    })
    expect((await prepare()).items).toEqual([])
    expect(savePayloads).not.toHaveBeenCalled()
    expect(live.get('a')).toBe(newer)
  })
})
