/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { registerRichText } from '@lexical/rich-text'
import { $createListItemNode, $createListNode, $isListNode } from '@lexical/list'
import { createEmptyHistoryState, registerHistory } from '@lexical/history'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import {
  $createParagraphNode,
  $createTextNode,
  $getNodeByKey,
  $getRoot,
  $getSelection,
  $isTextNode,
  $setSelection,
  createEditor,
  type BaseSelection,
  type TextNode,
} from 'lexical'
import { BlockEditorNodes } from '../Lexical/Nodes/AllNodes'
import EditorContextEditActions, { useEditorContextHistory } from './EditorContextEditActions'

jest.mock('@/Components/Menu/MenuSubmenu', () => ({
  __esModule: true,
  default: ({ children, label }: { children: React.ReactNode; label: string }) => (
    <>
      <span>{label}</span>
      {children}
    </>
  ),
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const clipboardDescriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
const clipboard = (value: Partial<Clipboard>) =>
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value })
const cleanup: (() => Promise<void>)[] = []

beforeEach(async () => {
  initializeI18n()
  await changeLanguage('en-US')
})

afterEach(async () => {
  for (const stop of cleanup.splice(0)) {
    await stop()
  }
  if (clipboardDescriptor) {
    Object.defineProperty(navigator, 'clipboard', clipboardDescriptor)
  } else {
    Reflect.deleteProperty(navigator, 'clipboard')
  }
  jest.restoreAllMocks()
})

async function setup(select: 'elsewhere' | 'partial' | 'caret' = 'elsewhere', rowType?: 'check' | 'bullet') {
  const element = document.createElement('div')
  const menu = document.createElement('div')
  document.body.append(element, menu)
  const editor = createEditor({
    namespace: 'context-edit',
    nodes: BlockEditorNodes,
    onError: (error) => {
      throw error
    },
  })
  editor.setRootElement(element)
  const stopRich = registerRichText(editor)
  const stopHistory = registerHistory(editor, createEmptyHistoryState(), 0)
  const close = jest.fn()
  const flush = jest.fn()
  let targetKey = ''
  let textKey = ''
  let openingSelection: BaseSelection | null = null
  editor.update(
    () => {
      const elsewhere = $createTextNode('Other row')
      const target = $createTextNode('Some bold text').toggleFormat('bold')
      const block = (rowType ? $createListItemNode(false) : $createParagraphNode()).append(target)
      $getRoot().append($createParagraphNode().append(elsewhere))
      if (rowType) {
        const childList = $createListNode(rowType).append(
          $createListItemNode(false).append($createTextNode('Child task')),
        )
        const sibling = $createListItemNode(false).append($createTextNode('Independent sibling'))
        $getRoot().append($createListNode(rowType).append(block, $createListItemNode().append(childList), sibling))
      } else {
        $getRoot().append(block)
      }
      targetKey = block.getKey()
      textKey = target.getKey()
      if (select === 'elsewhere') {
        elsewhere.select(0, 5)
      } else {
        target.select(5, select === 'partial' ? 9 : 5)
      }
      openingSelection = $getSelection()?.clone() ?? null
    },
    { discrete: true },
  )
  const root = createRoot(menu)
  const Menu = () => {
    const history = useEditorContextHistory(editor)
    return (
      <EditorContextEditActions
        editor={editor}
        history={history}
        targetKey={targetKey}
        openingSelection={openingSelection}
        close={close}
        flushChanges={flush}
      />
    )
  }
  await act(async () => root.render(<Menu />))
  const button = (label: string) =>
    Array.from(menu.querySelectorAll('button')).find((button) => button.textContent === label)!
  cleanup.push(async () => {
    await act(async () => root.unmount())
    stopHistory()
    stopRich()
    editor.setRootElement(null)
    element.remove()
    menu.remove()
  })
  return {
    editor,
    menu,
    element,
    textKey,
    targetKey,
    flush,
    close,
    button,
    click: (label: string) =>
      act(async () => {
        button(label).click()
      }),
    text: () =>
      editor.read(() =>
        $getRoot()
          .getChildren()
          .map((node) => node.getTextContent()),
      ),
  }
}

it('copies the clicked block when the menu opened on another row; cuts only after success', async () => {
  const writeText = jest.fn().mockRejectedValueOnce(new Error('denied')).mockResolvedValue(undefined)
  clipboard({ writeText })
  const ui = await setup()
  await ui.click('Cut')
  expect(writeText).toHaveBeenLastCalledWith('Some bold text')
  expect(ui.text()).toEqual(['Other row', 'Some bold text'])
  expect(ui.menu.querySelector('[role=status]')?.textContent).toContain('keyboard shortcut')
  expect(ui.close).not.toHaveBeenCalled()
  await ui.click('Cut')
  expect(ui.text()).toEqual(['Other row'])
  expect(ui.close).toHaveBeenCalledTimes(1)
  expect(ui.flush).toHaveBeenCalledTimes(1)
})

it('cuts only the opening range even after the menu takes focus; Undo and Redo follow the real editor history', async () => {
  const writeText = jest.fn().mockResolvedValue(undefined)
  clipboard({ writeText })
  const ui = await setup('partial')
  expect(ui.button('Redo').disabled).toBe(true)
  ui.button('Cut').focus()
  expect(document.activeElement).toBe(ui.button('Cut'))
  ui.editor.update(() => $setSelection(null), { discrete: true })
  await ui.click('Cut')
  expect(writeText).toHaveBeenCalledWith('bold')
  expect(ui.text()).toEqual(['Other row', 'Some  text'])
  expect(ui.button('Undo').disabled).toBe(false)
  await ui.click('Undo')
  expect(ui.text()).toEqual(['Other row', 'Some bold text'])
  expect(ui.button('Redo').disabled).toBe(false)
  await ui.click('Redo')
  expect(ui.text()).toEqual(['Other row', 'Some  text'])
})

it.each(['check', 'bullet'] as const)(
  'cuts a whole %s row together with its nested rows and leaves following peers alone',
  async (kind) => {
    const writeText = jest.fn().mockResolvedValue(undefined)
    clipboard({ writeText })
    const ui = await setup('elsewhere', kind)
    await ui.click('Cut')
    expect(writeText.mock.calls[0][0]).toContain('Some bold text')
    expect(writeText.mock.calls[0][0]).toContain('Child task')
    expect(writeText.mock.calls[0][0]).not.toContain('Independent sibling')
    expect(
      ui.editor.read(() => {
        const list = $getRoot().getLastChild()
        return $isListNode(list) && list.getChildren().map((item) => item.getTextContent())
      }),
    ).toEqual(['Independent sibling'])
  },
)

it('retains a row updated while its cut permission prompt was open', async () => {
  let finish!: () => void
  clipboard({
    writeText: () =>
      new Promise<void>((resolve) => {
        finish = resolve
      }),
  })
  const ui = await setup()
  await ui.click('Cut')
  await act(async () =>
    ui.editor.update(() => ($getNodeByKey(ui.textKey) as TextNode | null)?.setTextContent('Changed remotely'), {
      discrete: true,
    }),
  )
  await act(async () => finish())
  expect(ui.text()).toEqual(['Other row', 'Changed remotely'])
})

it('keeps Copy available in read-only mode and blocks a pending paste after the mode changes', async () => {
  let finish!: (text: string) => void
  const writeText = jest.fn().mockResolvedValue(undefined)
  clipboard({
    writeText,
    readText: () =>
      new Promise<string>((resolve) => {
        finish = resolve
      }),
  })
  const ui = await setup('partial')
  await ui.click('Plain text')
  await act(async () => ui.editor.setEditable(false))
  await act(async () => finish('unexpected'))
  expect(ui.text()).toEqual(['Other row', 'Some bold text'])
  for (const action of ['Cut', 'Paste', 'Plain text', 'Markdown', 'Undo', 'Redo']) {
    expect(ui.button(action).disabled).toBe(true)
  }
  await ui.click('Copy')
  expect(writeText).toHaveBeenCalledWith('bold')
})

it('pastes plain text literally at the target caret', async () => {
  clipboard({ readText: jest.fn().mockResolvedValue('**X**') })
  const ui = await setup('caret')
  await ui.click('Plain text')
  expect(ui.text()).toEqual(['Other row', 'Some **X**bold text'])
})

it('relocalizes the paste menu and a visible clipboard access error', async () => {
  const readText = jest.fn().mockRejectedValue(new Error('Clipboard access denied'))
  clipboard({ readText })
  const ui = await setup('caret')
  expect(ui.menu.textContent).toContain('Paste special')
  await ui.click('Plain text')
  const status = ui.menu.querySelector('[role=status]')
  expect(status?.textContent).toContain('Use the keyboard shortcut in the editor.')

  await act(async () => changeLanguage('es'))
  expect(ui.menu.textContent).toContain('Pegado especial')
  expect(ui.button('Texto sin formato')).toBeDefined()
  expect(ui.button('Markdown')).toBeDefined()
  expect(ui.menu.querySelector('[role=status]')).toBe(status)
  expect(status?.textContent).toBe('No se puede acceder al portapapeles. Usa el atajo de teclado en el editor.')
  expect(readText).toHaveBeenCalledTimes(1)
  expect(ui.text()).toEqual(['Other row', 'Some bold text'])
})

it('imports markdown at the clicked block without replacing the rest of the document', async () => {
  clipboard({ readText: jest.fn().mockResolvedValue(' *formatted*') })
  const ui = await setup()
  await ui.click('Markdown')
  expect(ui.text().join('\n')).toContain('formatted')
  expect(ui.text()[0]).toBe('Other row')
  expect(ui.text().join('\n')).toContain('Some bold text')
  expect(
    ui.editor.read(() =>
      $getRoot()
        .getAllTextNodes()
        .some((node) => $isTextNode(node) && node.hasFormat('italic')),
    ),
  ).toBe(true)
})

it('round-trips selected rich text through the clipboard and the normal Lexical paste command', async () => {
  const previous = ['ClipboardItem', 'ClipboardEvent', 'DataTransfer', 'DragEvent'].map(
    (key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const,
  )
  class TestClipboardItem {
    static supports = () => true
    readonly types: string[]
    constructor(private readonly values: Record<string, Blob>) {
      this.types = Object.keys(values)
    }
    getType(type: string) {
      return {
        text: () =>
          new Promise<string>((resolve) => {
            const reader = new FileReader()
            reader.onload = () => resolve(String(reader.result))
            reader.readAsText(this.values[type])
          }),
      }
    }
  }
  class TestTransfer {
    private readonly data = new Map<string, string>()
    files = []
    items = []
    get types() {
      return [...this.data.keys()]
    }
    setData(type: string, text: string) {
      this.data.set(type, text)
    }
    getData(type: string) {
      return this.data.get(type) ?? ''
    }
  }
  class TestClipboardEvent extends Event {
    readonly clipboardData: DataTransfer | null
    constructor(type: string, options: ClipboardEventInit) {
      super(type, options)
      this.clipboardData = options.clipboardData ?? null
    }
  }
  for (const [key, value] of Object.entries({
    ClipboardItem: TestClipboardItem,
    DataTransfer: TestTransfer,
    ClipboardEvent: TestClipboardEvent,
    DragEvent: class extends Event {},
  })) {
    Object.defineProperty(globalThis, key, { configurable: true, value })
  }
  try {
    let entries: ClipboardItems = []
    clipboard({
      write: async (items) => {
        entries = [...items]
      },
      read: async () => entries,
    })
    const source = await setup('partial')
    await source.click('Copy')
    expect(entries[0].types).toEqual(
      expect.arrayContaining(['text/html', 'text/plain', 'web application/x-lexical-editor']),
    )
    expect(await (await entries[0].getType('text/html')).text()).toContain('<b>')
    const destination = await setup()
    destination.editor.update(
      () => {
        ;($getNodeByKey(destination.textKey) as TextNode | null)?.setFormat(0)
      },
      { discrete: true },
    )
    await act(async () => {
      const pasted = new Promise<void>((resolve) => destination.close.mockImplementationOnce(resolve))
      destination.button('Paste').click()
      await pasted
    })
    expect(destination.text()).toEqual(['Other row', 'Some bold textbold'])
    expect(destination.editor.read(() => ($getRoot().getLastDescendant() as TextNode | null)?.hasFormat('bold'))).toBe(
      true,
    )
  } finally {
    for (const [key, descriptor] of previous) {
      if (descriptor) {
        Object.defineProperty(globalThis, key, descriptor)
      } else {
        Reflect.deleteProperty(globalThis, key)
      }
    }
  }
})
