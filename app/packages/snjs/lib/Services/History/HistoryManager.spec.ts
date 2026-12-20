import { ContentType } from '@standardnotes/domain-core'
import { DecryptedPayload, FillItemContent, NoteContent, PayloadTimestampDefaults, SNNote } from '@standardrednotes/models'
import { HistoryManager } from './HistoryManager'

function setup() {
  let observe!: (data: { changed: SNNote[]; inserted: SNNote[] }) => void
  const manager = new HistoryManager(
    {
      addObserver: (_: string, callback: typeof observe) => {
        observe = callback
        return () => undefined
      },
    } as never,
    {} as never,
    {} as never,
    { addEventHandler: jest.fn() } as never,
  )
  return { manager, record: (note: SNNote) => observe({ changed: [], inserted: [note] }) }
}

function note(uuid: string, text: string) {
  return new SNNote(
    new DecryptedPayload<NoteContent>({
      uuid,
      content_type: ContentType.TYPES.Note,
      content: FillItemContent<NoteContent>({ title: uuid, text }),
      ...PayloadTimestampDefaults(),
    }),
  )
}

it('skips empty startup projections and copies a full note once, preserving its text on a clear', () => {
  const { manager, record } = setup()
  const empty = note('a', '')
  const full = note('a', 'Important body '.repeat(100))
  const copy = jest.spyOn(DecryptedPayload.prototype, 'copy')
  try {
    record(empty)
    expect(copy).not.toHaveBeenCalled()
    record(full)
    expect(copy).toHaveBeenCalledTimes(1)
    record(empty)
    expect(manager.sessionHistoryForItem(full)[0].payload.content.text).toBe(full.payload.content.text)
  } finally {
    copy.mockRestore()
  }
})

it('copies only requested session histories and isolates the arrays', () => {
  const { manager, record } = setup()
  for (const uuid of ['a', 'b']) {
    record(note(uuid, 'Long body '.repeat(100)))
    record(note(uuid, ''))
  }
  const subset = manager.getHistoryMapCopy(new Set(['a', 'missing']))
  expect(Object.keys(subset)).toEqual(['a'])
  subset.a.pop()
  const all = manager.getHistoryMapCopy()
  expect(all.a).toHaveLength(1)
  expect(all.b).toHaveLength(1)
})
