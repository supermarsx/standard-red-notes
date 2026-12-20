/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { $getRoot, createEditor, UNDO_COMMAND, type LexicalEditor } from 'lexical'
import { registerHistory, createEmptyHistoryState } from '@lexical/history'
import { initializeI18n, changeLanguage } from '@/Internationalization/i18n'
import { ObjectFrame, ObjectLayoutControls } from './ObjectLayout'
import { useObjectRibbon } from './ObjectRibbon'
import { DataTableNode, DataTableComponent, $createDataTableNode, type DataTableData } from './DataTableNode'

let mockEditor: LexicalEditor
jest.mock('@lexical/react/LexicalComposerContext', () => ({ useLexicalComposerContext: () => [mockEditor] }))
jest.mock('echarts', () => {
  throw new Error('offline')
})

let container: HTMLDivElement, root: Root
beforeEach(async () => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  initializeI18n()
  await changeLanguage('en-US')
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})
afterEach(() => {
  act(() => root.unmount())
  container.remove()
  jest.restoreAllMocks()
})
const one = (selector: string) => container.querySelector<HTMLElement>(selector)!
function pointer(target: HTMLElement, type: string, x: number, y: number) {
  act(() => {
    const e = new MouseEvent(type, { bubbles: true, clientX: x, clientY: y })
    Object.defineProperty(e, 'pointerId', { value: 1 })
    target.dispatchEvent(e)
  })
}
it('previews drag locally, cancels and commits once with aligned bounds', () => {
  const onChange = jest.fn()
  act(() =>
    root.render(
      <ObjectFrame label="Chart" layout={{ align: 'center' }} onChange={onChange}>
        content
      </ObjectFrame>,
    ),
  )
  const frame = one('[data-object-frame]')
  const grip = one('button')
  jest.spyOn(frame, 'getBoundingClientRect').mockReturnValue({ width: 400, height: 300 } as DOMRect)
  expect(frame.style.width).toBe('100%')
  expect(frame.style.marginInlineStart).toBe('auto')
  pointer(grip, 'pointerdown', 10, 10)
  pointer(grip, 'pointermove', 60, 90)
  expect(frame.style.width).toBe('500px')
  expect(frame.style.height).toBe('380px')
  expect(onChange).not.toHaveBeenCalled()
  pointer(grip, 'pointercancel', 60, 90)
  expect(frame.style.width).toBe('100%')
  pointer(grip, 'pointerdown', 100, 100)
  pointer(grip, 'pointermove', 50, 50)
  pointer(grip, 'pointerup', -200, 10000)
  expect(onChange).toHaveBeenCalledTimes(1)
  expect(onChange).toHaveBeenCalledWith({ fit: 'fixed', align: 'center', width: 160, height: 8192 })
  act(() => {
    grip.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'ArrowDown' }))
  })
  expect(onChange.mock.lastCall[0]).toMatchObject({ fit: 'full', height: 310 })
})
it('uses localized labels, intrinsic fit, end alignment and disabled controls', async () => {
  await act(async () => changeLanguage('pt-PT'))
  const props = {
    label: 'Tabela',
    layout: { fit: 'content', align: 'end', height: -1 } as const,
    onChange: jest.fn(),
    disabled: true,
  }
  act(() =>
    root.render(
      <>
        <ObjectLayoutControls {...props} />
        <ObjectFrame {...props}>content</ObjectFrame>
      </>,
    ),
  )
  expect(one('[data-object-frame]').style.width).toBe('fit-content')
  expect(one('[data-object-frame]').style.height).toBe('96px')
  expect(parseFloat(one('[data-object-frame]').style.marginInlineEnd)).toBe(0)
  expect(one('[data-object-frame] button')).toBeNull()
  expect(one('input[aria-label="Tabela · Largura (px)"]')).toBeTruthy()
  expect(container.querySelectorAll(':disabled')).toHaveLength(5)
})
function Host() {
  const ribbon = useObjectRibbon(mockEditor, true)
  return <div ref={ribbon.mount} data-host />
}
it('persists independent table and chart layout through edits, export, undo and reset', async () => {
  mockEditor = createEditor({ nodes: [DataTableNode] })
  const stop = registerHistory(mockEditor, createEmptyHistoryState(), 500)
  const data: DataTableData = {
    id: 'a',
    columns: ['Name', 'Value'],
    rows: [['A', '2']],
    spreadsheet: true,
    chart: { type: 'bar', xColumn: 0, yColumns: [1] },
  }
  let key = ''
  mockEditor.update(
    () => {
      const node = $createDataTableNode(data)
      key = node.getKey()
      $getRoot().append(node)
    },
    { discrete: true },
  )
  jest.spyOn(mockEditor, 'registerRootListener').mockImplementation((listener) => {
    const editorRoot = one('[data-datatable-block]')
    listener(editorRoot, null)
    return () => listener(null, editorRoot)
  })
  jest.spyOn(mockEditor, 'getElementByKey').mockReturnValue(container)
  function read() {
    return mockEditor.getEditorState().read(() => ($getRoot().getFirstChild() as DataTableNode).exportJSON().data)
  }
  async function render() {
    await act(async () =>
      root.render(
        <>
          <Host />
          <DataTableComponent data={read()} nodeKey={key} />
        </>,
      ),
    )
  }
  await render()
  pointer(one('table'), 'pointerdown', 1, 1)
  const group = (label: string) => one('[data-host] [role=group][aria-label="' + label + '"] .super-ribbon-commands')
  async function click(label: string, name: string) {
    const button = Array.from(group(label).querySelectorAll('button')).find((b) => b.textContent?.trim() === name)!
    await act(async () => button.click())
    await render()
  }
  async function set(label: string, axis: number, value: string) {
    const input = group(label).querySelectorAll('input')[axis]
    await act(async () => {
      input.focus()
      input.value = value
      input.blur()
    })
    await render()
  }
  expect(group('Table layout').children).toHaveLength(5)
  expect(group('Table style').children).toHaveLength(6)
  await set('Table layout', 0, '510')
  await set('Chart layout', 1, '410')
  async function select(axis: number, value: string) {
    const control = group('Table layout').querySelectorAll('select')[axis]
    await act(async () => {
      control.value = value
      control.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await render()
  }
  await select(0, 'content')
  expect(one('[data-object-frame="Table layout"]').style.width).toBe('fit-content')
  await select(0, 'fixed')
  await select(1, 'center')
  await click('Table style', 'Banded rows')
  await click('Table style', 'Freeze header')
  expect(one('table').dataset.format).toBe('banded freeze')
  expect(one('[data-object-frame="Table layout"]').style.width).toBe('510px')
  expect(one('[data-object-frame="Chart layout"]').style.height).toBe('410px')
  await click('Spreadsheet', 'Add row')
  expect(read().rows).toHaveLength(2)
  expect(JSON.parse(JSON.stringify(read()))).toMatchObject({
    tableLayout: { fit: 'fixed', width: 510, align: 'center' },
    chartLayout: { height: 410 },
    tableStyle: { freeze: true, banded: true },
  })
  await click('Table layout', 'Reset layout')
  expect(read().tableLayout).toBeUndefined()
  expect(read().chartLayout?.height).toBe(410)
  await act(async () => {
    mockEditor.dispatchCommand(UNDO_COMMAND, undefined)
  })
  expect(read().tableLayout?.width).toBe(510)
  act(() => mockEditor.setEditable(false))
  expect(container.querySelector('[data-object-frame] > button')).toBeNull()
  stop()
})
