/**
 * @jest-environment jsdom
 *
 * VANISH GUARD for the merged utility bar (task t101).
 *
 * The clipboard/history actions and the Office-ribbon tab strip used to be two
 * stacked full-width bands; they are now one bar, actions on the left and the
 * formatting tabs after them. (The strip was originally pushed hard right by an
 * auto margin; t111 centres it instead, for mouse travel, and falls back to flush
 * right on a narrow bar. Where the strip SITS is the subject of
 * ToolbarPlugin.tabStripAlignment.spec.tsx; this file only cares that both halves
 * share one bar and stay reachable.) Merging two rendered regions into one is
 * exactly the shape of change that has twice made a toolbar group silently
 * disappear from this file while `tsc` and the whole suite stayed green — the
 * tab strip in particular is the ONLY way to reach the Insert / Layout / AI /
 * Tools formatting groups, so losing it would hide most of the editor.
 *
 * So this mounts the REAL ToolbarPlugin and asserts, from the DOM: both halves
 * are present, they are in the SAME bar (not two bands again, and not one half
 * dropped), the tabs sit after the actions, and clicking a tab still swaps the
 * ribbon groups below.
 */
import { $createListItemNode, $createListNode, $isListNode } from '@lexical/list'
import { $getListStyle } from './listStyle'
import { act, useEffect } from 'react'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { RichTextPlugin } from '@lexical/react/LexicalRichTextPlugin'
import { ContentEditable } from '@lexical/react/LexicalContentEditable'
import { LexicalErrorBoundary } from '@lexical/react/LexicalErrorBoundary'
import { $createParagraphNode, $createTextNode, $getRoot, COMMAND_PRIORITY_EDITOR, LexicalEditor } from 'lexical'
import { createRoot, Root } from 'react-dom/client'
import { LocalPrefDefaults, PrefDefaults, PrefKey } from '@standardrednotes/snjs'
import { BlocksEditorComposer } from '../../BlocksEditorComposer'
import ToolbarPlugin from './ToolbarPlugin'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { loadNoteLayout, resetNoteLayout } from '../../Layout/layoutSettings'
import ApplicationProvider from '@/Components/ApplicationProvider'
import AndroidBackHandlerProvider from '@/NativeMobileWeb/useAndroidBackHandler'
import { BlocksEditor } from '../../BlocksEditor'
import { getSuperHistoryStore } from '../HistoryPlugin/SuperHistory'
jest.mock('../SearchPlugin/SearchPlugin', () => ({ SearchPlugin: () => null }))
import { OPEN_SUPER_SEARCH_COMMAND } from '../SearchPlugin/searchCommands'
import NoteSelectionPlugin from '../NoteSelectionPlugin'
jest.mock('./AssistantChangesToolbar', () => ({
  __esModule: true,
  default: () => <button aria-label="AI changes">AI changes</button>,
}))
jest.mock('@/Components/Panes/ResponsivePaneProvider', () => ({
  useResponsiveAppPane: () => ({ presentPane: () => undefined }),
}))

// Desktop layout; `alwaysShowToolbar` (below) then docks the full ribbon.
jest.mock('@/Hooks/useMediaQuery', () => ({
  ...jest.requireActual('@/Hooks/useMediaQuery'),
  useMediaQuery: () => false,
}))
jest.mock('@/Hooks/useLifecycleAnimation', () => ({
  useLifecycleAnimation: ({ open }: { open: boolean }) => [open, () => undefined],
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
/**
 * Mounting the real 5000-line ToolbarPlugin in jsdom costs several seconds per
 * test, and under a full parallel `yarn test` run it crossed jest's 5s default and
 * failed as a TIMEOUT rather than an assertion — a flake that reads exactly like a
 * broken toolbar. Six specs in this directory mount it, so the cause is shared and
 * the timeout is raised in all of them (precedent: the Collaboration integration
 * specs). This is headroom for a slow mount, not a wait for anything async.
 */
jest.setTimeout(30000)

class MockResizeObserver {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

const fakeApp = {
  hasAccount: () => false,
  getPreference: (key: string, fallback: unknown) => {
    if (key === PrefKey.AlwaysShowSuperToolbar) {
      return true
    }
    return PrefDefaults[key as PrefKey] ?? fallback
  },
  preferences: {
    getLocalValue: (key: string, fallback: unknown) => LocalPrefDefaults[key as never] ?? fallback,
    setLocalValue: () => undefined,
  },
  addEventObserver: () => () => undefined,
  addAndroidBackHandlerEventListener: () => () => undefined,
  setAndroidBackHandlerFallbackListener: () => undefined,
  addNativeMobileEventListener: () => () => undefined,
  isAuthorizedToRenderItem: () => true,
  vaultLocks: { addEventObserver: () => () => undefined },
  items: { streamItems: () => () => undefined, addObserver: () => () => undefined, findItem: () => undefined },
  keyboardService: { addCommandHandler: () => () => undefined },
} as never

let container: HTMLElement
let root: Root

const noteUuid = 'utility-bar-test'

beforeAll(async () => {
  initializeI18n()
  await changeLanguage('en-US')
})

beforeEach(() => {
  resetNoteLayout(noteUuid)
  ;(globalThis as { ResizeObserver?: unknown }).ResizeObserver = MockResizeObserver
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  resetNoteLayout(noteUuid)
})

let mountedEditor: LexicalEditor
const CaptureEditor = () => {
  const [editor] = useLexicalComposerContext()
  useEffect(() => {
    mountedEditor = editor
  }, [editor])
  return null
}
const mount = async (retainWhileReadonly = false, readonly = false, withContents = false) => {
  await act(async () => {
    root.render(
      <ApplicationProvider application={fakeApp}>
        <AndroidBackHandlerProvider application={fakeApp}>
          <BlocksEditorComposer
            initialValue={
              withContents
                ? () => $getRoot().append($createParagraphNode().append($createTextNode('Read this note')))
                : undefined
            }
            readonly={readonly}
          >
            <div id="super-editor">
              <CaptureEditor />
              <ToolbarPlugin noteUuid={noteUuid} retainWhileReadonly={retainWhileReadonly} />
              {withContents && (
                <>
                  <RichTextPlugin
                    contentEditable={<ContentEditable className="ContentEditable__root" />}
                    placeholder={null}
                    ErrorBoundary={LexicalErrorBoundary}
                  />
                  <NoteSelectionPlugin />
                </>
              )}
            </div>
          </BlocksEditorComposer>
        </AndroidBackHandlerProvider>
      </ApplicationProvider>,
    )
    await Promise.resolve()
  })
}

const utilityBar = () => container.querySelector('[data-super-toolbar-utility-bar]')
const clipboardTools = () => container.querySelector('[aria-label="AI change tools"]')
const tabStrip = () => container.querySelector('[role="tablist"]')
const tabLabels = () => Array.from(container.querySelectorAll('[role="tab"]')).map((tab) => tab.textContent?.trim())
const group = (label: string) => container.querySelector(`[role="group"][aria-label="${label}"]`)

const clickTab = async (label: string) => {
  const tab = Array.from(container.querySelectorAll('[role="tab"]')).find(
    (candidate) => candidate.textContent === label,
  )
  expect(tab).toBeDefined()
  await act(async () => {
    ;(tab as HTMLButtonElement).click()
    await Promise.resolve()
  })
}

describe('the merged clipboard + formatting-tabs bar', () => {
  it('updates the digit-placement labels in the open Sort Lines menu', async () => {
    await mount()
    const sort = [...container.querySelectorAll<HTMLButtonElement>('button[aria-labelledby]')].find(
      (button) =>
        document.getElementById(button.getAttribute('aria-labelledby')!)?.textContent === 'Sort & dedupe lines',
    )!
    expect(sort).toBeDefined()
    await act(async () => sort.click())
    const firstOption = [...container.querySelectorAll('[role="menuitem"]')].find(
      (item) => item.textContent?.trim() === 'Ascending, 0–9 first',
    )
    expect(firstOption).toBeDefined()
    try {
      await act(() => changeLanguage('ja'))
      expect(firstOption?.textContent?.trim()).toBe('昇順（0–9 が先）')
    } finally {
      await act(() => changeLanguage('en-US'))
    }
  })

  it('updates an open undo preview and its step number when the language changes', async () => {
    await mount(false, false, true)
    const before = mountedEditor.getEditorState()
    await act(async () => {
      mountedEditor.update(
        () => $getRoot().append($createParagraphNode().append($createTextNode('Original note text'))),
        { discrete: true },
      )
      const store = getSuperHistoryStore(mountedEditor)
      store.historyState.undoStack.push({ editor: mountedEditor, editorState: before })
      store.historyState.current = { editor: mountedEditor, editorState: mountedEditor.getEditorState() }
      store.refresh()
    })
    const history = container.querySelector<HTMLButtonElement>('[aria-label="Undo history"]')!
    try {
      await act(async () => history.click())
      expect(container.textContent).toContain('Typed “Original note text”')
      await act(() => changeLanguage('ar'))
      const row = Array.from(container.querySelectorAll('[role="menuitem"]')).find((item) =>
        item.textContent?.includes('كتابة «Original note text»'),
      )
      expect(row?.firstElementChild?.textContent).toBe(new Intl.NumberFormat('ar').format(1))
      expect(mountedEditor.getEditorState().read(() => $getRoot().getTextContent())).toContain('Original note text')
    } finally {
      await act(() => changeLanguage('en-US'))
    }
  })

  it('renders exactly one bar, not two stacked bands', async () => {
    await mount()
    expect(container.querySelectorAll('[data-super-toolbar-utility-bar]')).toHaveLength(1)
    expect(container.querySelectorAll('[role="tablist"]')).toHaveLength(1)
  })

  it('places compact history then clipboard actions before Smart Checklist on Home only', async () => {
    await mount()
    const tools = clipboardTools()
    expect(tools).not.toBeNull()
    expect(utilityBar()!.contains(tools!)).toBe(true)

    const text = (tools!.textContent ?? '').toLowerCase()
    expect(text).not.toContain('cut')
    expect(text).not.toContain('copy')
    expect(text).not.toContain('paste')
    expect(tools!.querySelectorAll('[role="separator"]')).toHaveLength(0)
    const block = group('Block style')!
    const clipboard = ['Cut', 'Copy', 'Paste'].map((label) =>
      block.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!,
    )
    expect(clipboard.every(Boolean)).toBe(true)
    // Each split button keeps its dropdown immediately after its icon action.
    const firstRow = clipboard[0].parentElement!.parentElement!
    const labels = [...firstRow.querySelectorAll('button')].map((button) => button.getAttribute('aria-label'))
    expect(labels.slice(0, 11)).toEqual([
      'Undo',
      'Undo history',
      'Redo',
      'Redo history',
      'Print',
      'Cut',
      'More cut options',
      'Copy',
      'More copy options',
      'Paste',
      'More paste options',
    ])
    expect(firstRow.querySelectorAll('button')[11]?.getAttribute('aria-label')).toBe('Smart checklist')
    expect(firstRow.classList.contains('flex-nowrap')).toBe(true)
    expect(firstRow.classList.contains('flex-wrap')).toBe(false)
    for (const button of clipboard) {
      expect(button.querySelector('.sr-only')).not.toBeNull()
    }
    await clickTab('Insert')
    expect(container.querySelector('button[aria-label="Cut"]')).toBeNull()
    expect(container.querySelector('button[aria-label="Copy"]')).toBeNull()
    expect(container.querySelector('button[aria-label="Paste"]')).toBeNull()
    expect(container.querySelector('button[aria-label="Undo"]')).toBeNull()
    expect(container.querySelector('button[aria-label="Redo"]')).toBeNull()
    expect(container.querySelector('button[aria-label="Print"]')).toBeNull()
    await clickTab('Home')
    expect(container.querySelectorAll('button[aria-label="Cut"]')).toHaveLength(1)
  })

  it('places AI changes at the right end of the same bar, after formatting tabs', async () => {
    await mount()
    const strip = tabStrip()
    expect(strip).not.toBeNull()
    expect(utilityBar()!.contains(strip!)).toBe(true)

    // One bar, not a separate row: the tabs follow the actions in DOM order.
    const position = strip!.compareDocumentPosition(clipboardTools()!)
    expect(position & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(utilityBar()!.lastElementChild).toBe(clipboardTools())
    expect(clipboardTools()!.querySelector('button[aria-label="AI changes"]')).not.toBeNull()
    // They are no longer pushed over by an auto margin — t111 centres the strip
    // using flexible siblings instead, and an auto margin would eat the free space
    // those siblings need. ToolbarPlugin.tabStripAlignment.spec.tsx owns that
    // contract; asserted here only so this file cannot quietly re-pin the strip.
    expect(strip!.className).not.toContain('ml-auto')
  })

  it('still renders every formatting tab', async () => {
    await mount()
    expect(tabLabels()).toEqual(['Home', 'Insert', 'Layout', 'AI', 'Tools', 'View'])
  })

  it('keeps Page controls in aligned command cells and changes orientation', async () => {
    await mount()
    await clickTab('Layout')
    const commands = group('Page setup')!.querySelector('.super-ribbon-commands')!
    const rows = [...commands.children]
    expect(rows).toHaveLength(3)
    const buttons = rows.map((row) => row.querySelector<HTMLButtonElement>('button')!)
    expect(buttons.map((button) => button.getAttribute('aria-label'))).toEqual(['Page size', 'Orientation', 'Margins'])
    expect(rows.every((row, i) => row.classList.contains('flex-nowrap') && buttons[i].parentElement === row)).toBe(true)
    const orientation = buttons[1]
    expect(orientation.textContent).toContain('Portrait')
    await act(async () => orientation.click())
    const landscape = [...document.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]')].find(
      (item) => item.textContent?.trim() === 'Landscape',
    )!
    expect(landscape.getAttribute('aria-checked')).toBe('false')
    await act(async () => landscape.click())
    expect(orientation.textContent).toContain('Landscape')
    expect(loadNoteLayout(noteUuid).orientation).toBe('landscape')
  })

  it('opens list tools for a normal list, updates its markers and numbering, and leaves on a paragraph', async () => {
    await mount(false, false, true)
    const original = Object.getOwnPropertyDescriptor(Range.prototype, 'getBoundingClientRect')
    Object.defineProperty(Range.prototype, 'getBoundingClientRect', { configurable: true, value: () => new DOMRect() })
    try {
      await act(async () => mountedEditor.getRootElement()!.focus())
      await act(async () => {
        mountedEditor.update(() => {
          const text = $createTextNode('An item')
          $getRoot().append($createListNode('bullet').append($createListItemNode().append(text)))
          text.selectEnd()
        })
      })
      expect(tabLabels()).toContain('Lists')
      const ribbon = () => container.querySelector('[role="toolbar"][aria-label="Lists"]')!
      const click = async (label: string) => {
        const button = Array.from(ribbon().querySelectorAll('button')).find(
          (b) => b.textContent === label || b.getAttribute('aria-label') === label,
        )!
        await act(async () => button.click())
      }
      await click('Numbered')
      await click('a, b, c')
      const start = ribbon().querySelector('input[type="number"]') as HTMLInputElement
      await act(async () => {
        start.value = '4'
        start.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
      })
      const read = () =>
        mountedEditor.getEditorState().read(() => {
          const list = $getRoot().getLastChild()
          return $isListNode(list) && [list.getListType(), $getListStyle(list), list.getStart()]
        })
      expect(read()).toEqual(['number', 'lower-alpha', 4])
      await click('Restart at 1')
      expect(read()).toEqual(['number', 'lower-alpha', 1])
      await act(async () => {
        mountedEditor.update(() => {
          $getRoot().getFirstChild()!.selectStart()
        })
      })
      expect(tabLabels()).not.toContain('Lists')
    } finally {
      if (original) {
        Object.defineProperty(Range.prototype, 'getBoundingClientRect', original)
      } else {
        Reflect.deleteProperty(Range.prototype, 'getBoundingClientRect')
      }
    }
  })

  it('lets tall AI, Painter and Customize Toolbar controls occupy the full command area', async () => {
    await mount()
    await clickTab('AI')
    expect(group('Agents & MCP')).not.toBeNull()
    const ai = group('Text actions')!
    const tools = ai.querySelector('[aria-label="AI actions for selected text"]')!
    expect(tools.parentElement?.classList.contains('row-span-3')).toBe(true)
    expect(tools.querySelector('[role="tabpanel"]')?.classList.contains('grid-rows-3')).toBe(true)
    expect(tools.querySelector('[role="tab"][aria-selected="true"] svg')).not.toBeNull()
    await clickTab('Tools')
    for (const label of ['Format painter', 'Toolbar']) {
      const commands = group(label)!.firstElementChild!
      expect(commands.firstElementChild?.classList.contains('row-span-3')).toBe(true)
    }
  })

  it('keeps Insert list rows together within the ribbon scrolling track', async () => {
    await mount()
    await clickTab('Insert')
    const lists = group('Text & structure')!
    const commands = lists.firstElementChild!
    expect(commands.children.length).toBeLessThanOrEqual(3)
    expect([...commands.children].every((row) => row.classList.contains('flex-nowrap'))).toBe(true)
    expect(lists.closest('[role="toolbar"]')?.classList.contains('overflow-x-auto')).toBe(true)
    expect(commands.querySelectorAll('button').length).toBeGreaterThan(2)
  })

  it('still switches the ribbon groups when a tab is clicked', async () => {
    await mount()

    // Home is the default tab.
    expect(group('Font')).not.toBeNull()
    expect(group('Find')).toBeNull()

    await clickTab('Tools')

    expect(group('Find')).not.toBeNull()
    expect(group('Selection')).not.toBeNull()
    expect(group('Font')).toBeNull()

    await clickTab('Home')

    expect(group('Font')).not.toBeNull()
    expect(group('Find')).toBeNull()
  })

  it('marks the active tab so the reader can tell which groups are showing', async () => {
    await mount()
    const selected = () =>
      Array.from(container.querySelectorAll('[role="tab"]'))
        .filter((tab) => tab.getAttribute('aria-selected') === 'true')
        .map((tab) => tab.textContent)

    expect(selected()).toEqual(['Home'])
    await clickTab('Layout')
    expect(selected()).toEqual(['Layout'])
  })

  it('renders the ribbon groups below the bar, not inside it', async () => {
    await mount()
    // A merge that accidentally nested the ribbon inside the one-line bar would
    // still satisfy every assertion above.
    expect(utilityBar()!.contains(group('Font')!)).toBe(false)
  })

  describe('the guard itself bites', () => {
    // A guard that cannot fail is not a guard. These prove the selectors above
    // are load-bearing: take each half of the bar back out of the rendered DOM
    // and the queries the assertions rest on stop finding anything.
    it('notices if the formatting tabs disappear', async () => {
      await mount()
      expect(tabStrip()).not.toBeNull()

      tabStrip()!.remove()

      expect(tabStrip()).toBeNull()
      expect(tabLabels()).toEqual([])
    })

    it('notices if the clipboard actions disappear', async () => {
      await mount()
      expect(clipboardTools()).not.toBeNull()

      clipboardTools()!.remove()

      expect(clipboardTools()).toBeNull()
    })

    it('notices if the two halves are split back into separate bands', async () => {
      await mount()
      const strip = tabStrip()!
      expect(utilityBar()!.contains(strip)).toBe(true)

      // Re-parent the tab strip as a sibling band, the pre-merge arrangement.
      utilityBar()!.parentElement!.appendChild(strip)

      expect(utilityBar()!.contains(strip)).toBe(false)
    })
  })
})

describe('collaborative ribbon recovery', () => {
  const fullTabs = ['Home', 'Insert', 'Layout', 'AI', 'Tools', 'View']
  it('updates all read-only ribbon tabs and the View settings when the language changes', async () => {
    await mount(true, true)
    await act(() => changeLanguage('ja'))
    try {
      expect(tabLabels()).toEqual(['ホーム', '挿入', 'レイアウト', 'AI', 'ツール', '表示'])
      await clickTab('表示')
      const tools = container.querySelector('[role="toolbar"][aria-label="表示ツール"]')
      expect(tools?.textContent).toContain('ページ幅')
      expect(tools?.textContent).toContain('表示の変更は、現在開いている読み取り専用のノートに適用されます。')
    } finally {
      await act(() => changeLanguage('en-US'))
    }
  })

  it('keeps the catalog name of a disabled read-only ribbon command when its translation matches English', async () => {
    await mount(true, true)
    await clickTab('Insert')
    const accessibleName = (button: HTMLButtonElement) =>
      document.getElementById(button.getAttribute('aria-labelledby') ?? '')?.textContent
    const link = [...container.querySelectorAll<HTMLButtonElement>('button[aria-labelledby]')].find(
      (button) => accessibleName(button) === 'Link',
    )!
    expect(link).toBeDefined()
    expect(link.matches(':disabled')).toBe(true)
    try {
      await act(() => changeLanguage('de'))
      expect(link.isConnected).toBe(true)
      expect(accessibleName(link)).toBe('Link')
      expect(link.matches(':disabled')).toBe(true)
    } finally {
      await act(() => changeLanguage('en-US'))
    }
  })

  it('keeps real ribbons browsable while the initial shared room has no canonical document', async () => {
    const onChange = jest.fn()
    await act(async () => {
      root.render(
        <ApplicationProvider application={fakeApp}>
          <AndroidBackHandlerProvider application={fakeApp}>
            <BlocksEditorComposer readonly collaborating initialValue={undefined}>
              <div id="super-editor">
                <BlocksEditor preparingRoom readonly retainToolbar onChange={onChange} />
              </div>
            </BlocksEditorComposer>
          </AndroidBackHandlerProvider>
        </ApplicationProvider>,
      )
    })
    expect(container.querySelector('[role="status"]')?.textContent).toContain('Loading encrypted note')
    expect(container.querySelector('[contenteditable]')).toBeNull()
    expect(tabLabels()).toEqual(fullTabs)
    expect(container.querySelector('button[aria-label="Print"]')?.matches(':disabled')).toBe(true)
    await clickTab('Insert')
    const insert = container.querySelector<HTMLButtonElement>('button[aria-label="Insert image"]')!
    expect(insert.matches(':disabled')).toBe(true)
    act(() => insert.click())
    expect(insert.getAttribute('aria-expanded')).toBe('false')
    expect(onChange).not.toHaveBeenCalled()
  })
  it('keeps viewing tools available while editing is suspended and restores the editing tab', async () => {
    await mount(true)
    await clickTab('Layout')
    const toolbar = container.querySelector('#super-mobile-toolbar')!
    const strip = tabStrip()
    await act(async () => mountedEditor.setEditable(false))
    expect(container.querySelector('#super-mobile-toolbar')).toBe(toolbar)
    expect(toolbar.classList.contains('hidden')).toBe(false)
    expect(toolbar.hasAttribute('inert')).toBe(false)
    expect(tabStrip()).toBe(strip)
    expect(tabLabels()).toEqual(fullTabs)
    expect(container.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe('Layout')
    const orientation = group('Page setup')!.querySelector<HTMLButtonElement>('button[aria-label="Orientation"]')!
    expect(orientation.matches(':disabled')).toBe(true)
    act(() => orientation.click())
    expect(orientation.getAttribute('aria-expanded')).toBe('false')
    expect(loadNoteLayout(noteUuid).orientation).toBe('portrait')
    await clickTab('Home')
    expect(container.querySelector('button[aria-label="Copy"]')).not.toBeNull()
    expect(container.querySelector('button[aria-label="Print"]')).not.toBeNull()
    expect(container.querySelector('button[aria-label="Cut"]')?.matches(':disabled')).toBe(true)
    expect(group('Font')).not.toBeNull()
    await clickTab('Layout')
    await act(async () => mountedEditor.setEditable(true))
    expect(toolbar.hasAttribute('inert')).toBe(false)
    expect(container.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe('Layout')
  })
  it('offers viewing tools on an initially read-only collaborative note', async () => {
    await mount(true, true)
    expect(container.querySelector('#super-mobile-toolbar')?.classList.contains('hidden')).toBe(false)
    expect(tabLabels()).toEqual(fullTabs)
    await clickTab('Tools')
    const findGroup = group('Find')!
    expect(findGroup).not.toBeNull()
    expect(group('Selection')).not.toBeNull()
    const replace = [...findGroup.querySelectorAll('button')].find((button) => /replace/i.test(button.textContent!))
    expect(replace?.matches(':disabled')).toBe(true)
    const find = jest.fn(() => true)
    const stop = mountedEditor.registerCommand(OPEN_SUPER_SEARCH_COMMAND, find, COMMAND_PRIORITY_EDITOR)
    try {
      const button = [...findGroup.querySelectorAll('button')].find((button) => button.textContent === 'Find')!
      await act(async () => button.click())
      expect(find).toHaveBeenCalledTimes(1)
      await act(() => changeLanguage('ar'))
      expect(container.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe('الأدوات')
      expect(group('بحث')).toBe(findGroup)
      expect(button.textContent).toBe('بحث')
      expect(button.matches(':disabled')).toBe(false)
      expect(replace?.textContent).toBe('بحث واستبدال')
      expect(replace?.matches(':disabled')).toBe(true)
      await act(async () => button.click())
      expect(find).toHaveBeenCalledTimes(2)
    } finally {
      stop()
      await act(() => changeLanguage('en-US'))
    }
  })
  it('offers viewing tools outside collaboration too', async () => {
    await mount()
    await act(async () => mountedEditor.setEditable(false))
    expect(container.querySelector('#super-mobile-toolbar')?.classList.contains('hidden')).toBe(false)
    expect(tabLabels()).toEqual(['Home', 'Review', 'Layout', 'Tools', 'View'])
  })

  it('drops a paste already awaiting the system clipboard when edit permission is withdrawn', async () => {
    const descriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
    let deliver!: (text: string) => void
    const readText = jest.fn(
      () =>
        new Promise<string>((resolve) => {
          deliver = resolve
        }),
    )
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { readText } })
    try {
      await mount(true, false, true)
      const before = mountedEditor.getEditorState().toJSON()
      await act(async () => {
        mountedEditor.update(() => $getRoot().selectEnd())
      })
      const paste = container.querySelector<HTMLButtonElement>('button[aria-label="Paste"]')!
      act(() => paste.click())
      expect(readText).toHaveBeenCalledTimes(1)
      await act(async () => mountedEditor.setEditable(false))
      await act(async () => deliver('An edit that must be discarded'))
      expect(mountedEditor.getEditorState().toJSON()).toEqual(before)
    } finally {
      if (descriptor) {
        Object.defineProperty(navigator, 'clipboard', descriptor)
      } else {
        Reflect.deleteProperty(navigator, 'clipboard')
      }
    }
  })

  it('selects all and copies the note through real read-mode toolbar buttons', async () => {
    const descriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
    const writeText = jest.fn(async () => undefined)
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    try {
      await mount(false, true, true)
      const before = mountedEditor.getEditorState().toJSON()
      await clickTab('Tools')
      const select = [...group('Selection')!.querySelectorAll('button')].find(
        (button) => button.textContent === 'Select all',
      )!
      await act(async () => select.click())
      expect(document.getSelection()?.toString()).toBe('Read this note')
      await clickTab('Home')
      const copy = container.querySelector<HTMLButtonElement>('button[aria-label="Copy"]')!
      expect(copy.getAttribute('aria-disabled')).not.toBe('true')
      await act(async () => copy.click())
      expect(writeText).toHaveBeenCalledWith('Read this note')
      expect(mountedEditor.getEditorState().toJSON()).toEqual(before)
    } finally {
      if (descriptor) {
        Object.defineProperty(navigator, 'clipboard', descriptor)
      } else {
        Reflect.deleteProperty(navigator, 'clipboard')
      }
    }
  })
})
