import {
  retrievedNoteBodiesEqual,
  reconcileRetrievedNoteContent,
  serializeRetrievedConflictPreservation,
  type RetrievedDurableState,
} from './RetrievedNoteReconciliation'

const doc = (...children: unknown[]) => JSON.stringify({ root: { type: 'root', children } })
const paragraph = (...children: unknown[]) => doc({ type: 'paragraph', children })
const compact = paragraph({ type: 'text', text: 'red notes' })
const expanded = JSON.stringify({
  selection: { anchor: 3 },
  root: {
    children: [
      {
        children: [
          { text: 'red ', detail: 0, format: 0, mode: 'normal', style: '', type: 'text', version: 1, __key: 'one' },
          { text: 'notes', type: 'text', version: 1 },
        ],
        direction: null,
        format: '',
        indent: 0,
        textStyle: '',
        textFormat: 0,
        version: 1,
        type: 'paragraph',
        $: {},
      },
    ],
    type: 'root',
    indent: 0,
    direction: null,
    version: 1,
    __cachedText: 'old',
  },
})

describe('retrieved editor body equality', () => {
  it('ignores key order, compact defaults, runtime metadata and ordinary run boundaries', () => {
    expect(retrievedNoteBodiesEqual(compact, expanded)).toBe(true)
    expect(retrievedNoteBodiesEqual(expanded, compact)).toBe(true)
    expect(
      retrievedNoteBodiesEqual(
        doc({ type: 'datatable', data: { columns: ['a'], rows: [['2']] } }),
        doc({ data: { rows: [['2']], columns: ['a'] }, type: 'datatable' }),
      ),
    ).toBe(true)
  })
  it.each([
    paragraph({ type: 'text', text: 'red  notes' }),
    paragraph({ type: 'text', text: 'red notes', format: 1 }),
    paragraph({ type: 'text', text: 'red notes', style: 'color:red' }),
    paragraph({ type: 'text', text: 'red notes', mode: 'token' }),
    paragraph({ type: 'text', text: 'red notes', $: { review: 'retain' } }),
    doc({ type: 'paragraph', direction: 'rtl', children: [{ type: 'text', text: 'red notes' }] }),
    doc({ type: 'heading', tag: 'h2', children: [{ type: 'text', text: 'red notes' }] }),
    doc({ type: 'paragraph', children: [{ type: 'text', text: 'red notes' }] }, { type: 'paragraph', children: [] }),
    paragraph({ type: 'link', url: 'https://example.com', children: [{ type: 'text', text: 'red notes' }] }),
  ])('preserves significant document changes %#', (changed) => {
    expect(retrievedNoteBodiesEqual(compact, changed)).toBe(false)
  })
  it('keeps task state, opaque widgets, arrays and unrecognized payloads distinct', () => {
    const task = (checked: boolean) => doc({ type: 'listitem', checked, children: [] })
    expect(retrievedNoteBodiesEqual(task(true), task(false))).toBe(false)
    const widget = (id: string) => doc({ type: 'datatable', data: { id, rows: [['1']] } })
    expect(retrievedNoteBodiesEqual(widget('a'), widget('b'))).toBe(false)
    const image = (src: string) => ({ type: 'image', src })
    expect(retrievedNoteBodiesEqual(doc(image('x'), image('y')), doc(image('y'), image('x')))).toBe(false)
    expect(retrievedNoteBodiesEqual('{"root":', '{"root": ')).toBe(false)
    expect(retrievedNoteBodiesEqual('{"a":1}', '{ "a":1}')).toBe(false)
    expect(retrievedNoteBodiesEqual('raw', 'raw ')).toBe(false)
  })
})

it.each([true, false])('keeps the live snapshot fence after compact HTTP echoes (matches %s)', async (matches) => {
  const { live, receive, durableState, preserve, changeEditor } = room()
  live.text = compact
  receive(expanded, 2)
  const matchesLiveBody = jest.fn((text: string) => matches && text === compact)
  const outcome = reconcileRetrievedNoteContent({
    text: paragraph({ type: 'text', text: 'next' }),
    serverUpdatedAtTimestamp: 3,
    durableState,
    collaboration: { isAttached: () => true },
    externalChange: { body: true, previousText: expanded, role: () => 'saver', matchesLiveBody },
    currentCollaborativeText: () => live.text,
    editorHasPendingChanges: () => false,
    flushEditorSerialize: jest.fn(),
    changeEditor,
    ignoreNextChangeRef: { current: undefined },
    preserveDivergentRetrieved: preserve,
  })
  await settle(durableState)
  expect(matchesLiveBody).toHaveBeenCalledWith(compact)
  expect(outcome).toBe(matches ? 'applied' : 'preserved-conflict')
  expect(changeEditor).toHaveBeenCalledTimes(matches ? 1 : 0)
  expect(preserve).toHaveBeenCalledTimes(matches ? 0 : 1)
})

async function settle(state: RetrievedDurableState) {
  for (let tick = 0; tick < 30 && state.pending; tick++) await Promise.resolve()
  expect(state.pending).toBeUndefined()
}

function room() {
  const durableState: RetrievedDurableState = { text: 'older', serverUpdatedAtTimestamp: 1 }
  const preserve = jest.fn(async () => true)
  const live = { text: 'live' }
  const changeEditor = jest.fn()
  const receive = (text: string, revision: number) =>
    reconcileRetrievedNoteContent({
      text,
      serverUpdatedAtTimestamp: revision,
      durableState,
      collaboration: { isAttached: () => true },
      currentCollaborativeText: () => live.text,
      preserveDivergentRetrieved: preserve,
      editorHasPendingChanges: () => false,
      flushEditorSerialize: jest.fn(),
      changeEditor,
      ignoreNextChangeRef: { current: undefined },
    })
  return { durableState, preserve, live, receive, changeEditor }
}

it('advances equivalent HTTP echoes before and after the Yjs settling turn without replacing the editor', async () => {
  const { live, receive, durableState, preserve, changeEditor } = room()
  receive(compact, 2)
  live.text = expanded
  await settle(durableState)
  expect(receive(expanded, 3)).toBe('preserved-collaboration')
  live.text = compact
  expect(receive(expanded, 4)).toBe('preserved-collaboration')
  expect(durableState).toMatchObject({ text: expanded, serverUpdatedAtTimestamp: 4 })
  expect(preserve).not.toHaveBeenCalled()
  expect(changeEditor).not.toHaveBeenCalled()
})

it('preserves one divergent branch across queued and later metadata revisions and still secures new edits', async () => {
  const { live, receive, durableState, preserve } = room()
  receive(compact, 2)
  await Promise.resolve()
  receive(expanded, 3)
  await settle(durableState)
  expect(durableState).toMatchObject({ text: expanded, serverUpdatedAtTimestamp: 3 })
  live.text = 'more local typing'
  expect(receive(compact, 4)).toBe('preserved-collaboration')
  expect(preserve).toHaveBeenCalledTimes(1)
  receive(paragraph({ type: 'text', text: 'red notes', format: 1 }), 5)
  await settle(durableState)
  expect(preserve).toHaveBeenCalledTimes(2)
  expect(durableState.serverUpdatedAtTimestamp).toBe(5)
})

it('retries the latest equivalent revision after failed preservation', async () => {
  const { receive, durableState, preserve } = room()
  preserve.mockResolvedValueOnce(false)
  receive(compact, 2)
  receive(expanded, 3)
  await settle(durableState)
  expect(preserve).toHaveBeenCalledTimes(2)
  expect(durableState).toMatchObject({ text: expanded, serverUpdatedAtTimestamp: 3 })
})

it.each([true, false])('rechecks after earlier writes only with valid authorization (%s)', async (authorized) => {
  let release!: () => void
  const previous = new Promise<void>((resolve) => {
    release = resolve
  })
  const duplicate = jest.fn(async () => undefined)
  const save = jest.fn(async () => undefined)
  let live = 'different'
  const isAlreadyPreserved = jest.fn(() => retrievedNoteBodiesEqual(live, compact))
  const { work, tail } = serializeRetrievedConflictPreservation({
    previous,
    validateBeforeDuplicate: () => authorized,
    isAlreadyPreserved,
    duplicate,
    validateBeforeSave: () => true,
    getLatestValue: () => live,
    save,
  })
  expect(isAlreadyPreserved).not.toHaveBeenCalled()
  live = expanded
  release()
  expect(await work).toBe(authorized)
  await tail
  expect(isAlreadyPreserved).toHaveBeenCalledTimes(authorized ? 1 : 0)
  expect(duplicate).not.toHaveBeenCalled()
  expect(save).not.toHaveBeenCalled()
})
