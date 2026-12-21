import { ContentType } from '@standardnotes/domain-core'
import { FillItemContent } from '../../../Abstract/Content/ItemContent'
import { DecryptedPayload, FullyFormedPayloadInterface, PayloadTimestampDefaults } from '../../../Abstract/Payload'
import { NoteContent } from '../../../Syncable/Note'
import { ImmutablePayloadCollection } from './ImmutablePayloadCollection'
import { PayloadCollection } from './PayloadCollection'

describe('ImmutablePayloadCollection copy aliasing', () => {
  const createNote = (uuid: string, title: string): FullyFormedPayloadInterface => {
    return new DecryptedPayload<NoteContent>({
      uuid,
      content_type: ContentType.TYPES.Note,
      content: FillItemContent<NoteContent>({
        title,
        text: '',
      }),
      ...PayloadTimestampDefaults(),
    })
  }

  it('keeps latest-write order through repeated sync updates, snapshot copies and stale discards', () => {
    const type = ContentType.TYPES.Note
    const original = new PayloadCollection()
    const a = createNote('a', 'first')
    const b = createNote('b', 'second')
    const c = createNote('c', 'third')
    const changed = createNote('a', 'updated')
    original.set([a, b, c, changed, b])
    const snapshot = ImmutablePayloadCollection.FromCollection(original)
    const copy = snapshot.mutableCopy()
    copy.set([b, c, b])
    expect(copy.all(type)).toEqual([changed, c, b])
    copy.discard(a)
    expect(copy.all(type)).toEqual([c, b])
    expect(copy.find('a')).toBeUndefined()
    expect(snapshot.all(type)).toEqual([c, changed, b])
    expect(original.all(type)).toEqual([c, changed, b])
    expect(snapshot.find('a')).toBe(changed)
  })

  it('keeps conflict and reference lookups independent across snapshot edits', () => {
    const parent = createNote('a', 'original')
    const conflict = new DecryptedPayload<NoteContent>({
      ...PayloadTimestampDefaults(),
      uuid: 'b',
      content_type: ContentType.TYPES.Note,
      content: FillItemContent<NoteContent>({
        title: 'draft',
        text: 'unsaved edit',
        conflict_of: 'a',
        references: [{ uuid: 'a', content_type: ContentType.TYPES.Note }],
      }),
    })
    const snapshot = ImmutablePayloadCollection.WithPayloads([parent, conflict])
    const copy = snapshot.mutableCopy()
    copy.set(createNote('b', 'resolved'))
    expect(copy.conflictsOf('a')).toEqual([])
    expect(copy.uuidsThatReferenceUuid('a')).toEqual([])
    expect(snapshot.conflictsOf('a')).toEqual([conflict])
    expect(snapshot.uuidsThatReferenceUuid('a')).toEqual(['b'])
    expect(snapshot.all(ContentType.TYPES.Note)).toEqual([parent, conflict])
  })

  it('mutating a mutableCopy must not corrupt the immutable source typed-map arrays', () => {
    const source = ImmutablePayloadCollection.WithPayloads([createNote('a', 'A')])
    expect(source.all(ContentType.TYPES.Note).length).toBe(1)

    const copy = source.mutableCopy()
    copy.set(createNote('b', 'B'))

    /** The copy gains the new note... */
    expect(copy.all(ContentType.TYPES.Note).length).toBe(2)
    /** ...but the (frozen) immutable source must be unaffected — proving arrays are not shared. */
    expect(source.all(ContentType.TYPES.Note).length).toBe(1)
  })

  it('discarding from a mutableCopy must not remove items from the immutable source', () => {
    const note = createNote('a', 'A')
    const source = ImmutablePayloadCollection.WithPayloads([note])

    const copy = source.mutableCopy()
    copy.discard(note)

    expect(copy.all(ContentType.TYPES.Note).length).toBe(0)
    expect(source.all(ContentType.TYPES.Note).length).toBe(1)
  })

  it('FromCollection copy must be independent of the originating collection', () => {
    const original = new PayloadCollection()
    original.set(createNote('a', 'A'))

    const immutable = ImmutablePayloadCollection.FromCollection(original)
    expect(immutable.all(ContentType.TYPES.Note).length).toBe(1)

    /** Mutating the original after the snapshot must not leak into the immutable copy. */
    original.set(createNote('b', 'B'))

    expect(immutable.all(ContentType.TYPES.Note).length).toBe(1)
    expect(original.all(ContentType.TYPES.Note).length).toBe(2)
  })
})
