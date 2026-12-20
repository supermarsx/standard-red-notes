/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { $getRoot, createEditor, UNDO_COMMAND, type LexicalEditor } from 'lexical'
import { registerHistory, createEmptyHistoryState } from '@lexical/history'
import { initializeI18n, changeLanguage } from '@/Internationalization/i18n'
import { DataTableNode, DataTableComponent, $createDataTableNode, type DataTableData } from './DataTableNode'
import { LinkedChartGrid } from './LinkedChartGrid'
import { parseSheetTSV, encodeSheetTSV, pasteSheetRange } from './SheetClipboard'
import { calculatedRows } from './DataTableFormulas'

it('round trips spreadsheet escaping, multiline cells and blank rows', () => {
  const values = [
    ['a"b', 'c\td', ''],
    ['', 'x\r\ny', ''],
  ]
  const text = '"a""b"\t"c\td"\t\r\n\t"x\r\ny"\t'
  expect(encodeSheetTSV(values)).toBe(text)
  expect(parseSheetTSV(text + '\r\n')).toEqual(values)
  expect(parseSheetTSV('1\t2\n\n3')).toEqual([
    ['1', '2'],
    ['', ''],
    ['3', ''],
  ])
  expect(parseSheetTSV(encodeSheetTSV([['foo'], [''], ['']]))).toEqual([['foo'], [''], ['']])
  expect(() => parseSheetTSV('"unterminated\n')).toThrow()
  expect(() => parseSheetTSV('\t'.repeat(500) + '\n'.repeat(500))).toThrow()
})

it('maps sorted filtered rows, preserves links and formulas outside the patch, and grows metadata', () => {
  const data: DataTableData = {
    columns: ['a', 'b'],
    columnTypes: ['auto', 'auto'],
    links: [null, { targetTableId: 't', targetKeyColumn: 0, displayColumn: 1 }],
    rows: [
      ['a', 'link'],
      ['=A1', 'hidden'],
      ['b', 'other'],
    ],
  }
  const result = pasteSheetRange(data, { row: 2, col: 0 }, parseSheetTSV('1\tx\t=A1\n2\ty\t\n3\tz\t4'), {
    order: [2, 0],
  })
  expect(result.rows).toEqual([
    ['2', 'link', ''],
    ['=A1', 'hidden', ''],
    ['1', 'other', '=A1'],
    ['3', '', '4'],
  ])
  expect(result.columnTypes).toEqual(['auto', 'auto', 'auto'])
  expect(result.links).toEqual([...data.links!, null])
  expect(data.rows[0]).toEqual(['a', 'link'])
  expect(() => pasteSheetRange(data, { row: 0, col: 0 }, [['1', '2']], { fields: [0, undefined] })).toThrow()
  expect(() => pasteSheetRange(data, { row: 0, col: 0 }, [['1'], ['2']], { endRow: 1 })).toThrow()
})

let mockEditor: LexicalEditor
jest.mock(
  '@/Components/Popover/Popover',
  () =>
    ({ children, open }: { children: React.ReactNode; open: boolean }) =>
      open ? <div>{children}</div> : null,
)
jest.mock('@/Hooks/useMediaQuery', () => ({
  useMediaQuery: () => false,
  MutuallyExclusiveMediaQueryBreakpoints: { sm: 'sm', md: 'md' },
  MediaQueryBreakpoints: { md: 'md' },
}))
jest.mock('@lexical/react/LexicalComposerContext', () => ({ useLexicalComposerContext: () => [mockEditor] }))
let container: HTMLDivElement, root: Root, stop: () => void
const data: DataTableData = {
  id: 'test',
  spreadsheet: true,
  columns: ['A', 'B'],
  rows: [
    ['2', ''],
    ['4', '=A1+A2'],
  ],
}
beforeEach(async () => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  initializeI18n()
  await changeLanguage('en-US')
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  mockEditor = createEditor({ nodes: [DataTableNode] })
  stop = registerHistory(mockEditor, createEmptyHistoryState(), 500)
})
afterEach(() => {
  act(() => root.unmount())
  stop()
  container.remove()
})
function read() {
  return mockEditor.getEditorState().read(() => ($getRoot().getFirstChild() as DataTableNode).getData())
}
async function mount(chart = false) {
  let key = ''
  mockEditor.update(
    () => {
      const node = $createDataTableNode(data)
      $getRoot().append(node)
      key = node.getKey()
    },
    { discrete: true },
  )
  await act(async () =>
    root.render(
      chart ? (
        <LinkedChartGrid
          editor={mockEditor}
          table={{ ...data, id: 'test', sourceKey: key, raw: data, rows: calculatedRows(data.rows) }}
          link={{ id: 'test', label: 1, value: 0 }}
          fields={[
            ['label', 'Name'],
            ['value', 'Amount'],
          ]}
          highlight={jest.fn()}
          change={jest.fn()}
          editable
          optionalExtra={false}
        />
      ) : (
        <DataTableComponent data={data} nodeKey={key} />
      ),
    ),
  )
}
function cell(name: string) {
  return container.querySelector<HTMLElement>('[data-sheet-cell="' + name + '"], [data-sheet-source="' + name + '"]')!
}
function pointer(name: string, type: string) {
  act(() => {
    cell(name).dispatchEvent(new MouseEvent(type, { bubbles: true, buttons: 1, button: 0 }))
  })
}
async function clipboard(target: Element, text?: string) {
  const event = new Event(text === undefined ? 'copy' : 'paste', { cancelable: true, bubbles: true })
  const setData = jest.fn()
  Object.defineProperty(event, 'clipboardData', { value: { getData: () => text, setData } })
  await act(async () => {
    target.dispatchEvent(event)
  })
  return { handled: event.defaultPrevented, setData }
}

describe('embedded sheet context menu', () => {
  async function open(address: string, keyboard = false) {
    const event = keyboard
      ? new KeyboardEvent('keydown', { key: 'F10', shiftKey: true, bubbles: true, cancelable: true })
      : new MouseEvent('contextmenu', { button: 2, clientX: 35, clientY: 45, bubbles: true, cancelable: true })
    await act(async () => {
      cell(address).dispatchEvent(event)
    })
    expect(event.defaultPrevented).toBe(true)
    expect(container.querySelector('menu')).not.toBeNull()
  }
  async function choose(label: string) {
    const button = [...container.querySelectorAll<HTMLButtonElement>('menu button')].find(
      (item) => item.textContent === label,
    )
    expect(button).toBeDefined()
    await act(async () => button!.click())
  }
  it('copies a sorted rectangle in display order through the context menu', async () => {
    await mount()
    const sort = container.querySelector<HTMLButtonElement>('button[aria-label^="Sort by this column"]')!
    act(() => sort.click())
    act(() => sort.click())
    pointer('A2', 'pointerdown')
    pointer('B1', 'pointerover')
    pointer('B1', 'pointerup')
    const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
    const writeText = jest.fn()
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    try {
      await open('A1')
      await choose('Copy')
      expect(writeText).toHaveBeenCalledWith('4\t6\r\n2\t')
    } finally {
      if (original) {
        Object.defineProperty(navigator, 'clipboard', original)
      } else {
        Reflect.deleteProperty(navigator, 'clipboard')
      }
    }
  })
  it('keeps the active range for a context click inside and clears it as one undoable change', async () => {
    await mount()
    pointer('B2', 'pointerdown')
    pointer('A1', 'pointerover')
    pointer('A1', 'pointerup')
    await open('A2')
    await choose('Clear')
    expect(read().rows).toEqual([
      ['', ''],
      ['', ''],
    ])
    await act(async () => {
      mockEditor.dispatchCommand(UNDO_COMMAND, undefined)
    })
    expect(read()).toEqual(data)
  })
  it('retargets outside the selection, honors keyboard access and leaves input context menus native', async () => {
    await mount()
    pointer('B2', 'pointerdown')
    pointer('B2', 'pointerup')
    await open('A1')
    await choose('Select row')
    expect((await clipboard(cell('A1'))).setData).toHaveBeenCalledWith('text/plain', '2\t')
    await open('A2', true)
    await choose('Clear')
    expect(read().rows).toEqual([
      ['2', ''],
      ['', '=A1+A2'],
    ])
    act(() => cell('A1').querySelector('button')!.click())
    const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
    cell('A1').querySelector('input')!.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(false)
    expect(container.querySelector('menu')).toBeNull()
  })
})

it.each([false, true])(
  'copies a reverse drag and pastes from the focused grid in one undo (chart %s)',
  async (chart) => {
    await mount(chart)
    const first = chart ? 'B1' : 'A1',
      last = chart ? 'A2' : 'B2'
    pointer(last, 'pointerdown')
    pointer(first, 'pointerover')
    pointer(first, 'pointerup')
    const target = document.activeElement!
    expect((await clipboard(target)).setData).toHaveBeenCalledWith('text/plain', chart ? '\t2\r\n6\t4' : '2\t\r\n4\t6')
    expect((await clipboard(target, 'x\t1\n\t=A1\ny\t3')).handled).toBe(true)
    expect(read().rows).toEqual(
      chart
        ? [
            ['1', 'x'],
            ['=A1', ''],
            ['3', 'y'],
          ]
        : [
            ['x', '1'],
            ['', '=A1'],
            ['y', '3'],
          ],
    )
    await act(async () => {
      mockEditor.dispatchCommand(UNDO_COMMAND, undefined)
    })
    expect(read()).toEqual(data)
  },
)

it.each([false, true])(
  'preserves native text editing and prevents stale blur after block paste (chart %s)',
  async (chart) => {
    await mount(chart)
    act(() => cell('A1').querySelector('button')!.click())
    const input = cell('A1').querySelector('input')!
    input.select()
    expect((await clipboard(input)).handled).toBe(false)
    expect((await clipboard(input, 'a\tb')).handled).toBe(false)
    input.setSelectionRange(1, 1)
    expect((await clipboard(input, 'single')).handled).toBe(false)
    expect((await clipboard(input, 'new\nnext')).handled).toBe(true)
    act(() => input.blur())
    expect(read().rows).toEqual([
      ['new', ''],
      ['next', '=A1+A2'],
    ])
  },
)

it.each([false, true])('blocks paste when the editor becomes read-only (chart %s)', async (chart) => {
  await mount(chart)
  mockEditor.setEditable(false)
  expect((await clipboard(cell('A1'), 'a\nb')).handled).toBe(true)
  expect(read()).toBe(data)
})

it.each([false, true])('does not replace a newer source revision (chart %s)', async (chart) => {
  await mount(chart)
  const updated = {
    ...data,
    rows: [
      ['remote', ''],
      ['4', '=A1+A2'],
    ],
  }
  await act(async () => {
    mockEditor.update(() => {
      ;($getRoot().getFirstChild() as DataTableNode).setData(updated)
    })
  })
  await clipboard(cell('A1'), 'new\nnext')
  expect(read()).toBe(updated)
  expect(container.querySelector('[role=alert]')?.textContent).toContain('Source changed')
})

it.each([false, true])('keeps multiline paste native once typing starts (chart %s)', async (chart) => {
  await mount(chart)
  act(() => cell('A1').querySelector('button')!.click())
  const input = cell('A1').querySelector('input')!
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'draft')
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  expect((await clipboard(input, 'a\tb\nc\td')).handled).toBe(false)
  await act(async () => input.blur())
  expect(read().rows[0][0]).toBe('draft')
})

it('pastes a single value without opening the cell editor', async () => {
  await mount()
  await clipboard(cell('B2'), '=SUM(A1:A2)')
  expect(read().rows[1][1]).toBe('=SUM(A1:A2)')
})

it('copies and pastes in descending display order and expands columns', async () => {
  await mount()
  const sort = container.querySelector<HTMLButtonElement>('button[aria-label^="Sort by this column"]')!
  act(() => sort.click())
  act(() => sort.click())
  pointer('A2', 'pointerdown')
  pointer('B1', 'pointerover')
  pointer('B1', 'pointerup')
  const target = document.activeElement!
  expect((await clipboard(target)).setData).toHaveBeenCalledWith('text/plain', '4\t6\r\n2\t')
  await clipboard(target, 'x\t"line\nbreak"\tz\ny\t\t')
  expect(read().rows).toEqual([
    ['y', '', ''],
    ['x', 'line\nbreak', 'z'],
  ])
  expect(read().columns).toHaveLength(3)
})
