import {
  DecryptedPayload,
  FillItemContent,
  ItemsKeyContent,
  NoteContent,
  PayloadEmitSource,
  PayloadTimestampDefaults,
} from '@standardrednotes/models'
import { PayloadManager } from './PayloadManager'
import { InternalEventBusInterface } from '@standardrednotes/services'
import { ContentType } from '@standardnotes/domain-core'
import { LoggerInterface } from '@standardrednotes/utils'

describe('payload manager', () => {
  let payloadManager: PayloadManager
  let internalEventBus: InternalEventBusInterface
  let logger: LoggerInterface

  beforeEach(() => {
    internalEventBus = {} as jest.Mocked<InternalEventBusInterface>
    internalEventBus.publish = jest.fn()

    logger = {} as jest.Mocked<LoggerInterface>
    logger.debug = jest.fn()

    payloadManager = new PayloadManager(logger, internalEventBus)
  })

  it('retains the competing note, its copies and referrers without snapshotting unrelated records', () => {
    const note = (uuid: string, fields: Partial<NoteContent> = {}) =>
      new DecryptedPayload<NoteContent>({
        uuid,
        content_type: ContentType.TYPES.Note,
        content: FillItemContent<NoteContent>({ title: uuid, text: uuid, ...fields }),
        ...PayloadTimestampDefaults(),
      })
    const root = note('root')
    const copy = note('copy', { conflict_of: root.uuid })
    const link = note('link', { references: [{ uuid: root.uuid, content_type: ContentType.TYPES.Note }] })
    payloadManager.collection.set([root, copy, link])
    for (let i = 0; i < 1000; i++) {
      payloadManager.collection.set(note(String(i)))
    }
    const snapshot = payloadManager.getMasterCollection([], new Set([root.uuid]))
    expect(snapshot.all()).toHaveLength(3)
    expect(snapshot.conflictsOf(root.uuid)).toEqual([copy])
    expect(snapshot.elementsReferencingElement(root)).toEqual([link])
    expect(snapshot.find(root.uuid)).toBe(root)
  })

  it('emitting a payload should emit as-is and not merge on top of existing payload', async () => {
    const decrypted = new DecryptedPayload({
      uuid: '123',
      content_type: ContentType.TYPES.ItemsKey,
      content: FillItemContent<ItemsKeyContent>({
        itemsKey: 'secret',
      }),
      ...PayloadTimestampDefaults(),
      updated_at_timestamp: 1,
      dirty: true,
    })

    await payloadManager.emitPayload(decrypted, PayloadEmitSource.LocalInserted)

    const nondirty = new DecryptedPayload({
      uuid: '123',
      content_type: ContentType.TYPES.ItemsKey,
      ...PayloadTimestampDefaults(),
      updated_at_timestamp: 2,
      content: FillItemContent<ItemsKeyContent>({
        itemsKey: 'secret',
      }),
    })

    await payloadManager.emitPayload(nondirty, PayloadEmitSource.LocalChanged)

    const result = payloadManager.findOne('123')

    expect(result?.dirty).toBeFalsy()
  })
})
