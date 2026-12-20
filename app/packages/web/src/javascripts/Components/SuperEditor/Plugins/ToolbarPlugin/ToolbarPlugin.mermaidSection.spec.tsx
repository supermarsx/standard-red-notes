/**
 * @jest-environment jsdom
 *
 * VANISH GUARD + SELECTION GATE for the dedicated "Mermaid" toolbar section
 * (t118).
 *
 * This section is the exact shape that has silently disappeared from this toolbar
 * twice: a group whose contents are all special-cased JSX rather than
 * renderer-backed buttons. Green `tsc` and green pure-logic tests are NOT evidence
 * that it appears. So this mounts the REAL ToolbarPlugin inside the real composer
 * and drives the whole pipeline — the mermaid selection listener, the
 * `effectiveContextualWidget` derivation, `hasContextualTab`, the tab strip, and
 * the captioned-segment renderer — then asserts on the resulting DOM.
 *
 * It gates BOTH WAYS, because "always visible" and "correctly gated" render
 * identically when a chart happens to be selected:
 *   - with a mermaid node selected, the Mermaid tab and its segments exist;
 *   - with nothing selected, the tab is gone.
 *
 * It also asserts the ICON MAPPING MISS cannot have happened: `Icon` renders its
 * `type` as literal text inside a <label> when the name is in neither icon map,
 * `VectorIconNameOrEmoji` admits any string so tsc is blind, and the names here
 * arrive as dynamic props so the IconNameCoverage sweep does not see them either.
 *
 * Decorators are not mounted (no ContentEditable in this tree), so the heavy
 * `mermaid` library is never imported — the section is driven purely off node
 * state, which is the point.
 */
import { initializeI18n, changeLanguage } from '@/Internationalization/i18n'
import { act, useEffect } from 'react'
import { createRoot, Root } from 'react-dom/client'
import { CREATE_NOTE_FROM_SELECTION_COMMAND } from '../NoteFromSelectionPlugin'
import {
  $createParagraphNode,
  $createTextNode,
  $getSelection,
  $createNodeSelection,
  $getRoot,
  $setSelection,
  LexicalEditor,
} from 'lexical'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { LocalPrefDefaults, PrefDefaults, PrefKey } from '@standardrednotes/snjs'
import { BlocksEditorComposer } from '../../BlocksEditorComposer'
import ToolbarPlugin from './ToolbarPlugin'
import ApplicationProvider from '@/Components/ApplicationProvider'
import AndroidBackHandlerProvider from '@/NativeMobileWeb/useAndroidBackHandler'
import { $createMermaidNode, $isMermaidNode, MermaidNode } from '../../Lexical/Nodes/MermaidNode'
import { useResponsiveAppPane } from '@/Components/Panes/ResponsivePaneProvider'
// The theme VOCABULARY is declared in MermaidSettings.ts and the control LIST in
// MermaidSettingsPanel.tsx. Both are imported here rather than retyped, so a mode
// or a control added there is asserted to appear instead of being asserted away.
import {
  DEFAULT_MERMAID_BACKGROUND,
  DEFAULT_MERMAID_SETTINGS,
  DEFAULT_MERMAID_THEME_MODE,
  DEFAULT_MERMAID_VIEW_MODE,
  MERMAID_BACKGROUNDS,
  MERMAID_LIBRARY_THEMES,
  MermaidBackground,
} from '../../Lexical/Nodes/MermaidSettings'
import { MermaidSettingsPanelProps, mermaidSettingsControls } from '../../Lexical/Nodes/MermaidSettingsPanel'
// The theme LABELS for all eleven of mermaid's themes, and the slider's commit
// delay, come from where they are declared rather than being retyped here.
import { MERMAID_LIBRARY_THEME_LABELS } from '../../Lexical/Nodes/MermaidConfigCatalog'
import { MERMAID_SLIDER_COMMIT_DELAY_MS } from '../../Lexical/Nodes/MermaidCustomisePanel'

/**
 * A COUNTER ON THE TOOLBAR'S OWN RENDERS. While a diagram is selected,
 * ToolbarPlugin calls `mermaidSettingsControls` exactly once per render, and
 * nothing else in this tree calls the exported binding (the settings panel
 * calls its own, internal one). So the number of calls to this spy is the
 * number of times the 5,900-line component re-rendered — which is what a
 * slider in the Customise panel must not cause on every tick.
 */
jest.mock('../../Lexical/Nodes/MermaidOracle', () =>
  jest.requireActual('../../Lexical/Nodes/MermaidOracle.fixture').createMermaidOracleMock(),
)

jest.mock('../../Lexical/Nodes/MermaidSettingsPanel', () => {
  const actual = jest.requireActual('../../Lexical/Nodes/MermaidSettingsPanel')
  // A plain counter, not a jest.fn: this package resets every mock before each
  // test, which would leave a spy returning undefined to the toolbar.
  const toolbarRenders = { count: 0 }
  return {
    ...actual,
    toolbarRenders,
    mermaidSettingsControls: (props: unknown) => {
      toolbarRenders.count++
      return actual.mermaidSettingsControls(props)
    },
  }
})

/**
 * Desktop layout — `isMobile` reads the MUTUALLY EXCLUSIVE `sm` query, which is
 * false here. The Popover this file now opens reads `MediaQueryBreakpoints.md`
 * instead, so the mock has to carry BOTH maps and answer true for the desktop
 * one, exactly as ToolbarPlugin.checklistSubsection.spec.tsx does.
 */
jest.mock('@/Hooks/useMediaQuery', () => {
  const MediaQueryBreakpoints = {
    sm: 'q-sm',
    md: 'q-md',
    lg: 'q-lg',
    xl: 'q-xl',
    '2xl': 'q-2xl',
    pointerFine: 'q-fine',
  }
  const MutuallyExclusiveMediaQueryBreakpoints = {
    sm: 'x-sm',
    md: 'x-md',
    lg: 'x-lg',
    xl: 'x-xl',
    '2xl': 'x-2xl',
    pointerFine: 'x-fine',
  }
  return {
    MediaQueryBreakpoints,
    MutuallyExclusiveMediaQueryBreakpoints,
    useMediaQuery: (query: string) => query === MediaQueryBreakpoints.md,
  }
})

// The FLOATING toolbar reaches SelectionTools, which needs the pane context. Stubbed
// on the SelectionTools.spec.tsx model rather than mounting a real PaneController.
jest.mock('@/Components/Panes/ResponsivePaneProvider', () => ({ useResponsiveAppPane: jest.fn() }))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
// Mounting the real ToolbarPlugin costs several seconds in jsdom; under a full
// parallel run that crossed jest's 5s default and failed as a TIMEOUT, which reads
// exactly like a broken toolbar. Headroom, not a wait for anything async.
jest.setTimeout(30000)

class MockResizeObserver {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

/**
 * Docked by default. `docked = false` leaves the toolbar FLOATING, which is the
 * other surface the contextual buttons reach — a flat row rather than captioned
 * segments — and the one a mutation that empties the flat list would break.
 */
let docked = true

const fakeApp = {
  getPreference: (key: string, fallback: unknown) => {
    if (key === PrefKey.AlwaysShowSuperToolbar) {
      return docked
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
  items: { streamItems: () => () => undefined, addObserver: () => () => undefined },
  keyboardService: { addCommandHandler: () => () => undefined },
} as never

let container: HTMLElement
let root: Root
let editor: LexicalEditor | null
let originalAnimate: typeof HTMLElement.prototype.animate

const CaptureEditor = () => {
  const [lexicalEditor] = useLexicalComposerContext()
  useEffect(() => {
    editor = lexicalEditor
  }, [lexicalEditor])
  return null
}

beforeAll(async () => {
  initializeI18n()
  await changeLanguage('en-US')
})

beforeEach(() => {
  docked = true
  jest.mocked(useResponsiveAppPane).mockReturnValue({ presentPane: jest.fn() } as never)
  ;(globalThis as { ResizeObserver?: unknown }).ResizeObserver = MockResizeObserver
  // jsdom has no matchMedia, and the Popover's own hooks call it directly rather
  // than through the mocked useMediaQuery.
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => undefined,
    removeListener: () => undefined,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    dispatchEvent: () => false,
  })) as never
  // jsdom has no Web Animations API, and a Popover animates its way OUT. The
  // tests that only ever opened one never met this; closing one throws without
  // it. Finished at once: nothing here is about the fade.
  originalAnimate = HTMLElement.prototype.animate
  HTMLElement.prototype.animate = (() =>
    ({
      finished: Promise.resolve(),
      cancel: () => undefined,
      currentTime: 0,
    }) as unknown as Animation) as typeof HTMLElement.prototype.animate
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  editor = null
})

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  HTMLElement.prototype.animate = originalAnimate
})

const mount = async () => {
  await act(async () => {
    root.render(
      <ApplicationProvider application={fakeApp}>
        <AndroidBackHandlerProvider application={fakeApp}>
          <BlocksEditorComposer initialValue={undefined}>
            <ToolbarPlugin />
            <CaptureEditor />
          </BlocksEditorComposer>
        </AndroidBackHandlerProvider>
      </ApplicationProvider>,
    )
    await Promise.resolve()
  })
}

let mermaidKey = ''

/** Insert a diagram and select it as a NODE selection — what clicking it does. */
const insertAndSelectMermaid = async () => {
  await act(async () => {
    ;(editor as LexicalEditor).update(() => {
      const node = $createMermaidNode('graph TD\n  A --> B')
      $getRoot().append(node)
      mermaidKey = node.getKey()
      const selection = $createNodeSelection()
      selection.add(node.getKey())
      $setSelection(selection)
    })
    await Promise.resolve()
  })
}

const clearSelection = async () => {
  await act(async () => {
    ;(editor as LexicalEditor).update(() => {
      $setSelection(null)
    })
    await Promise.resolve()
  })
}

const tabLabels = () =>
  Array.from(container.querySelectorAll('[role="tablist"] [role="tab"]')).map((tab) => tab.textContent)

const mermaidTab = () =>
  Array.from(container.querySelectorAll('[role="tablist"] [role="tab"]')).find(
    (tab) => tab.textContent === 'Mermaid',
  ) as HTMLButtonElement | undefined

const activateMermaidTab = async () => {
  const tab = mermaidTab()
  expect(tab).toBeDefined()
  await act(async () => {
    tab!.click()
    await Promise.resolve()
  })
}

const segment = (caption: string) => container.querySelector(`[role="group"][aria-label="${caption}"]`)

/**
 * Drive a real <select> the way React's onChange sees it — the native value
 * setter plus a bubbling change event. `select.value = x` alone sets the DOM
 * property without notifying React, so a control that writes nothing would pass.
 */
const setSelectValue = async (field: HTMLSelectElement, value: string) => {
  const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set
  await act(async () => {
    setter?.call(field, value)
    field.dispatchEvent(new Event('change', { bubbles: true }))
    await Promise.resolve()
  })
}

/** Read the live node's settings back out of the editor state. */
const readNode = <T,>(read: (node: MermaidNode) => T): T => {
  let result: T | undefined
  ;(editor as LexicalEditor).getEditorState().read(() => {
    const node = $getRoot()
      .getChildren()
      .find((candidate) => $isMermaidNode(candidate))
    result = read(node as MermaidNode)
  })
  return result as T
}

/**
 * Props good enough to ENUMERATE the shared control list (its keys and captions).
 * Deliberately inert — nothing is clicked on the nodes it builds; the real
 * section's own props object is what the DOM assertions exercise.
 */
const probeControlProps = (): MermaidSettingsPanelProps => ({
  variant: 'panel',
  settings: DEFAULT_MERMAID_SETTINGS,
  onSettingsChange: () => undefined,
  viewMode: DEFAULT_MERMAID_VIEW_MODE,
  onViewModeChange: () => undefined,
  code: 'graph TD\n  A["A"]',
  onCodeChange: () => undefined,
  onStyleEdit: () => undefined,
  customiseOpen: false,
  onCustomise: () => undefined,
  width: undefined,
  onWidthChange: () => undefined,
  height: undefined,
  onHeightChange: () => undefined,
  showWidth: true,
})

describe('the Mermaid toolbar section is gated on a selected diagram', () => {
  it('offers no Mermaid tab with nothing selected', async () => {
    await mount()
    expect(tabLabels().length).toBeGreaterThan(1)
    expect(tabLabels()).not.toContain('Mermaid')
  })

  it('offers a Mermaid tab once a diagram is selected', async () => {
    await mount()
    await insertAndSelectMermaid()
    expect(tabLabels()).toContain('Mermaid')
  })

  it('takes the tab away again when the diagram is deselected', async () => {
    await mount()
    await insertAndSelectMermaid()
    expect(tabLabels()).toContain('Mermaid')
    await clearSelection()
    expect(tabLabels()).not.toContain('Mermaid')
  })

  it('wins over the generic decorator-block section, which would only offer zoom', async () => {
    await mount()
    await insertAndSelectMermaid()
    // Before this work a mermaid block resolved to the generic "Diagram" bucket.
    expect(tabLabels()).not.toContain('Diagram')
    expect(tabLabels()).toContain('Mermaid')
  })
})

describe('the Mermaid section renders its captioned segments — the vanish guard', () => {
  it('renders every segment the section declares', async () => {
    await mount()
    await insertAndSelectMermaid()
    await activateMermaidTab()
    // The inline clusters picked out of the shared control list...
    expect(segment('View mode')).not.toBeNull()
    expect(segment('Fit mode')).not.toBeNull()
    expect(segment('Diagram alignment')).not.toBeNull()
    // ...and the captioned segment wrappers themselves.
    const captions = Array.from(container.querySelectorAll('.super-toolbar-group')).map((group) =>
      group.getAttribute('aria-label'),
    )
    expect(captions).toContain('View')
    expect(captions).toContain('Appearance')
    expect(container.querySelectorAll('[data-mermaid-ribbon-control]')).toHaveLength(7)
    expect(captions).toContain('Diagram')
  })

  it('renders the Customise button on the ribbon as a glyph and a word, never the icon’s name', async () => {
    await mount()
    await insertAndSelectMermaid()
    await activateMermaidTab()
    const group = container.querySelector('[data-mermaid-ribbon-control="customise"]')
    expect(group).toBeDefined()
    const button = group!.querySelector('button[aria-label="Customize the diagram"]')
    expect(button).not.toBeNull()
    expect(button!.querySelector('svg')).not.toBeNull()
    // A mapping miss renders `<label>themes</label>` in place of the glyph.
    expect(button!.querySelector('label')).toBeNull()
    expect(button!.textContent).toBe('Customize…')
    // Closed until it is pressed: the ribbon carries the door, not the room.
    expect(document.querySelector('[data-mermaid-customise="panel"]')).toBeNull()
  })

  it('offers all fit modes in one compact select with the saved mode selected', async () => {
    await mount()
    await insertAndSelectMermaid()
    await activateMermaidTab()
    const select = segment('Fit mode')!.querySelector<HTMLSelectElement>('select')!
    expect([...select.options].map((option) => option.textContent)).toEqual(['Fit width', 'Fit both', 'Actual size'])
    expect(select.value).toBe('fitBoth')
  })

  it('renders the alignment buttons as real svg glyphs, never the icon name as text', async () => {
    await mount()
    await insertAndSelectMermaid()
    await activateMermaidTab()
    const buttons = Array.from(segment('Diagram alignment')!.querySelectorAll('button'))
    expect(buttons).toHaveLength(3)
    for (const button of buttons) {
      // A mapping miss renders `<label>align-left</label>` instead of an <svg>:
      // typechecks clean, and invisible to the IconNameCoverage sweep because the
      // name arrives as a dynamic prop.
      expect(button.querySelector('svg')).not.toBeNull()
      expect(button.querySelector('label')).toBeNull()
      for (const name of ['align-left', 'align-center', 'align-right']) {
        expect(button.textContent ?? '').not.toContain(name)
      }
    }
  })

  it('renders the settings button as a glyph, not the text "tune"', async () => {
    await mount()
    await insertAndSelectMermaid()
    await activateMermaidTab()
    const group = Array.from(container.querySelectorAll('.super-toolbar-group')).find(
      (candidate) => candidate.getAttribute('aria-label') === 'Diagram',
    )
    expect(group).toBeDefined()
    const button = group!.querySelector('button')
    expect(button).not.toBeNull()
    expect(button!.querySelector('svg')).not.toBeNull()
    expect(button!.querySelector('label')).toBeNull()
    expect(button!.textContent ?? '').not.toContain('tune')
  })

  it('resizes the selected diagram from the ribbon and clears both bounds together', async () => {
    await mount()
    await insertAndSelectMermaid()
    await activateMermaidTab()
    const layout = () => segment('Chart layout')!
    const enter = async (label: string, value: string) => {
      const field = layout().querySelector<HTMLInputElement>('input[aria-label="' + label + '"]')!
      await act(async () => {
        field.value = value
        field.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
      })
    }
    await enter('Width', '75%')
    await enter('Height (px)', '310')
    expect(readNode((node) => [node.getWidth(), node.getHeight()])).toEqual(['75%', 310])
    await act(async () => layout().querySelector('button')!.click())
    expect(readNode((node) => [node.getWidth(), node.getHeight()])).toEqual([undefined, undefined])
  })

  it('still ends with the block zoom affordance, as every contextual section does', async () => {
    await mount()
    await insertAndSelectMermaid()
    await activateMermaidTab()
    const captions = Array.from(container.querySelectorAll('.super-toolbar-group')).map((group) =>
      group.getAttribute('aria-label'),
    )
    expect(captions).toEqual(['View', 'Build', 'Appearance', 'Chart layout', 'Export', 'Diagram'])
    expect(segment('Export')!.querySelectorAll('button')).toHaveLength(3)
    expect(segment('Diagram')!.querySelectorAll('button').length).toBeGreaterThanOrEqual(2)
  })
})

/**
 * THEMING, INLINE (t121). The user reported this section as "missing the
 * theming". It was not missing — Theme and Background were reachable, but only
 * behind the settings button, and since t119 removed the chart's own bar the
 * popover is the only other surface there is, so popover-only read as gone.
 *
 * They are now captioned segments of their own, beside Source / Fit / Align.
 * These tests therefore assert the control is in the RIBBON before anything is
 * clicked — the popover assertions further down are a separate guarantee and
 * would pass with the inline segment deleted again.
 *
 * The OPTIONS are compared against MERMAID_LIBRARY_THEMES and its labels,
 * which is where the theme vocabulary lives, so a theme mermaid adds is
 * asserted to appear rather than asserted away.
 *
 * Since the Customise work the control shows the theme the diagram is DRAWN
 * in — the one its own text names, when it names one — and a choice is written
 * into that text. It used to show, and write, the block's stored theme only.
 */
describe('the theming controls are inline in the section, not only in its popover', () => {
  /** The ribbon's captioned segment wrapper, by caption. */
  const captionedSegment = (caption: string) => container.querySelector(`[role="group"][aria-label="${caption}"]`)

  const openSection = async () => {
    await mount()
    await insertAndSelectMermaid()
    await activateMermaidTab()
    // No popover: whatever these tests find, they found it on the ribbon.
    expect(document.querySelector('[data-mermaid-settings="panel"]')).toBeNull()
  }

  it('puts the theme control on the ribbon itself, under its own caption', async () => {
    await openSection()
    const themeSegment = captionedSegment('Theme')
    expect(themeSegment).toBeDefined()
    const select = themeSegment!.querySelector('select[aria-label="Diagram theme"]')
    expect(select).not.toBeNull()
    // A mapping miss renders `<label>name</label>` instead of a glyph; this
    // cluster draws no Icon today, and this is what notices if one is added.
    expect(themeSegment!.querySelector('label')).toBeNull()
  })

  const themeSelect = () =>
    captionedSegment('Theme')!.querySelector('select[aria-label="Diagram theme"]') as HTMLSelectElement

  /** Write to the real node from outside the toolbar, as an undo or a collaborator would. */
  const writeNode = async (write: (node: MermaidNode) => void) => {
    await act(async () => {
      ;(editor as LexicalEditor).update(() => {
        write(
          $getRoot()
            .getChildren()
            .find((candidate) => $isMermaidNode(candidate)) as MermaidNode,
        )
      })
      await Promise.resolve()
    })
  }

  it('offers the app theme and every theme mermaid ships', async () => {
    await openSection()
    const select = themeSelect()
    expect(Array.from(select.options).map((option) => option.value)).toEqual(['app', ...MERMAID_LIBRARY_THEMES])
    expect(Array.from(select.options).map((option) => option.textContent)).toEqual([
      'App theme',
      ...MERMAID_LIBRARY_THEMES.map((theme) => MERMAID_LIBRARY_THEME_LABELS[theme].replace('colour', 'color')),
    ])
    expect(select.options).toHaveLength(12)
    // It shows the node's own theme, so the control is not write-only.
    expect(select.value).toBe(readNode((node) => node.getSettings().themeMode))
  })

  /**
   * ONE editor update for both halves of a theme choice. Two — the text in
   * one, the block's theme in the next — would be two undo steps with, between
   * them, a diagram whose text names a theme its block contradicts; and to a
   * collaborator, two separate edits.
   */
  it('writes a theme chosen on the ribbon into the diagram’s text AND the block, in one update', async () => {
    await openSection()
    expect(readNode((node) => node.getSettings().themeMode)).toBe(DEFAULT_MERMAID_THEME_MODE)
    const original = readNode((node) => node.getCode())
    const seen: { code: string; themeMode: string }[] = []
    const stop = (editor as LexicalEditor).registerUpdateListener(({ editorState }) => {
      editorState.read(() => {
        const node = $getRoot()
          .getChildren()
          .find((candidate) => $isMermaidNode(candidate)) as MermaidNode
        seen.push({ code: node.getCode(), themeMode: node.getSettings().themeMode })
      })
    })

    await setSelectValue(themeSelect(), 'forest')
    stop()

    const written = '---' + String.fromCharCode(10) + 'config:' + String.fromCharCode(10) + '  theme: forest'
    expect(readNode((node) => node.getCode())).toBe(
      written + String.fromCharCode(10) + '---' + String.fromCharCode(10) + original,
    )
    expect(readNode((node) => node.getSettings().themeMode)).toBe('forest')
    expect(readNode((node) => node.getKey())).toBe(mermaidKey)
    // Never a state with one half written and not the other.
    const halfWritten = seen.filter((state) => (state.code === original) !== (state.themeMode === 'app'))
    expect(halfWritten).toEqual([])
    expect(seen.length).toBeGreaterThan(0)
    expect(themeSelect().value).toBe('forest')
  })

  it('gives the block a theme of the same polarity for one of mermaid’s six newer themes', async () => {
    await openSection()
    await setSelectValue(themeSelect(), 'redux-dark')
    expect(readNode((node) => node.getCode())).toContain('  theme: redux-dark')
    expect(readNode((node) => node.getSettings().themeMode)).toBe('dark')
    expect(themeSelect().value).toBe('redux-dark')
  })

  it('goes back to the app theme by taking the theme out of the text again', async () => {
    await openSection()
    const original = readNode((node) => node.getCode())
    await setSelectValue(themeSelect(), 'forest')
    await setSelectValue(themeSelect(), 'app')
    expect(readNode((node) => node.getCode())).toBe(original)
    expect(readNode((node) => node.getSettings().themeMode)).toBe('app')
  })

  it('reflects a theme pinned on the block back onto the ribbon control', async () => {
    await openSection()
    await writeNode((node) => node.setSettings({ themeMode: 'neutral' }))
    expect(themeSelect().value).toBe('neutral')
  })

  /**
   * THE defect this control had: a block pinned to Forest whose text says
   * `theme: dark` is DRAWN dark, and the ribbon went on saying Forest.
   */
  it('shows the theme the diagram’s own text names, over the block’s', async () => {
    await openSection()
    await writeNode((node) => {
      node.setSettings({ themeMode: 'forest' })
      node.setCode(['---', 'config:', '  theme: dark', '---', 'graph TD', '  A --> B'].join(String.fromCharCode(10)))
    })
    expect(readNode((node) => node.getSettings().themeMode)).toBe('forest')
    expect(themeSelect().value).toBe('dark')
    expect(themeSelect().getAttribute('title')).toBe('Written in the diagram’s text, line 3.')
  })

  it('opens the Customise panel with the reason when a theme chosen on the ribbon cannot be written', async () => {
    await openSection()
    const directed = ['%%{init: {"theme":"forest"}}%%', 'graph TD', '  A --> B'].join(String.fromCharCode(10))
    await writeNode((node) => node.setCode(directed))
    expect(themeSelect().value).toBe('forest')
    expect(document.querySelector('[data-mermaid-customise="panel"]')).toBeNull()

    await setSelectValue(themeSelect(), 'dark')

    // Nothing was written...
    expect(readNode((node) => node.getCode())).toBe(directed)
    expect(readNode((node) => node.getSettings().themeMode)).toBe('app')
    expect(themeSelect().value).toBe('forest')
    // ...and the person is told why, where there is room to say it.
    const panel = document.querySelector('[data-mermaid-customise="panel"]')
    expect(panel).not.toBeNull()
    const refusal = panel!.querySelector('[role="alert"]')
    expect(refusal?.getAttribute('data-mermaid-customise-refusal')).toBe('directive-sets-key')
    expect(refusal?.textContent).toContain('Line 1 is an init directive that sets "theme" itself')
  })

  it('puts the background control on the ribbon too, and it writes to the node', async () => {
    await openSection()
    const backgroundSegment = captionedSegment('Background')
    expect(backgroundSegment).toBeDefined()
    const select = backgroundSegment!.querySelector('select[aria-label="Diagram background"]') as HTMLSelectElement
    expect(select).not.toBeNull()
    expect(backgroundSegment!.querySelector('label')).toBeNull()
    // Offered values come from the shared list, not from this test.
    expect(Array.from(select.options).map((option) => option.value)).toEqual([...MERMAID_BACKGROUNDS])

    expect(readNode((node) => node.getSettings().background)).toBe(DEFAULT_MERMAID_BACKGROUND)
    const target = MERMAID_BACKGROUNDS.find((value) => value !== DEFAULT_MERMAID_BACKGROUND) as MermaidBackground
    await setSelectValue(select, target)
    expect(readNode((node) => node.getSettings().background)).toBe(target)
    expect(readNode((node) => node.getSettings().themeMode)).toBe(DEFAULT_MERMAID_THEME_MODE)
  })

  /**
   * THE defect the two-state toggle actually had: from a third value it could
   * reach the other two and never come back, so the DEFAULT was a value the
   * control could not express. Asserted as a full reachability matrix over the
   * shared list — every value, from every value — rather than as one round trip,
   * because a cycle control passes a round trip and still cannot do this in one
   * action from an arbitrary starting point.
   */
  it('reaches every background value from every background value, including back to the default', async () => {
    await openSection()
    const select = () =>
      captionedSegment('Background')!.querySelector('select[aria-label="Diagram background"]') as HTMLSelectElement

    for (const from of MERMAID_BACKGROUNDS) {
      for (const to of MERMAID_BACKGROUNDS) {
        if (from === to) {
          continue
        }
        await setSelectValue(select(), from)
        expect([from, to, readNode((node) => node.getSettings().background)]).toEqual([from, to, from])
        await setSelectValue(select(), to)
        expect([from, to, readNode((node) => node.getSettings().background)]).toEqual([from, to, to])
        // And the control SHOWS what the node now holds, so the next move is
        // made from a truthful starting point.
        expect(select().value).toBe(to)
      }
    }
  })

  /**
   * The REACHABILITY sweep, derived rather than listed: every cluster in the one
   * shared control list has to be reachable from this section — as an inline
   * captioned segment, or inside the popover, or both. A control added to
   * `mermaidSettingsControls` and wired into neither surface is exactly the bug
   * that was reported, and this is the assertion that fails for it.
   */
  it('leaves no control in the shared list unreachable from this section', async () => {
    await openSection()
    const inlineCaptions = Array.from(container.querySelectorAll('[data-mermaid-ribbon-control]')).map((group) =>
      group.getAttribute('aria-label'),
    )
    await act(async () => {
      ;(captionedSegment('Diagram')!.querySelector('button') as HTMLButtonElement).click()
      await Promise.resolve()
    })
    const panel = document.querySelector('[data-mermaid-settings="panel"]')
    expect(panel).not.toBeNull()
    const panelCaptions = Array.from(panel!.querySelectorAll('span.text-passive-1')).map((span) => span.textContent)

    const declared = mermaidSettingsControls(probeControlProps())
    expect(declared.length).toBeGreaterThan(0)
    for (const control of declared) {
      expect([
        control.key,
        inlineCaptions.includes(control.caption) || panelCaptions.includes(control.caption),
      ]).toEqual([control.key, true])
    }
    // And the two theming controls specifically reached the RIBBON.
    const themeControl = declared.find((control) => control.key === 'theme')
    const backgroundControl = declared.find((control) => control.key === 'background')
    expect(themeControl).toBeDefined()
    expect(backgroundControl).toBeDefined()
    expect(inlineCaptions).toContain(themeControl!.caption)
    expect(inlineCaptions).toContain(backgroundControl!.caption)
  })
})

/**
 * THE BUILD CLUSTER — the operator's actual report: building a mermaid chart
 * VISUALLY, from the editor bar, was missing. The mode switch was on the ribbon;
 * no action that builds anything was.
 *
 * Every assertion is on the ribbon's own DOM and on the SELECTED NODE's source,
 * because this cluster is the one that writes the diagram rather than its
 * appearance. A cluster that renders and writes nothing, and a cluster that
 * writes to a copy of the state, both look identical to tsc.
 */
describe('the Mermaid section can BUILD the diagram, not only configure it', () => {
  const captionedSegment = (caption: string) => container.querySelector(`[role="group"][aria-label="${caption}"]`)

  const openSection = async () => {
    await mount()
    await insertAndSelectMermaid()
    await activateMermaidTab()
  }

  const buildSegment = () => captionedSegment('Build')
  const buildButton = (label: string) =>
    buildSegment()?.querySelector(`button[aria-label="${label}"]`) as HTMLButtonElement | null

  const clickButton = async (button: HTMLButtonElement | null) => {
    expect(button).not.toBeNull()
    await act(async () => {
      button!.click()
      await Promise.resolve()
    })
  }

  it('puts the build actions on the ribbon itself, under their own caption', async () => {
    await openSection()
    expect(buildSegment()).toBeDefined()
    expect(buildButton('Add a diagram node')).not.toBeNull()
    expect(buildButton('Add a diagram link')).not.toBeNull()
    expect(buildSegment()!.querySelector('select[aria-label="Flowchart direction"]')).not.toBeNull()
    // A mapping miss renders `<label>name</label>` in place of the glyph. Both
    // buttons draw one, so this is the probe that notices.
    expect(Array.from(buildSegment()!.querySelectorAll('label')).map((label) => label.textContent)).toEqual([])
    expect(buildButton('Add a diagram node')!.querySelector('svg')).not.toBeNull()
    expect(buildButton('Add a diagram link')!.querySelector('svg')).not.toBeNull()
  })

  it('adds a node to the SELECTED diagram from the ribbon', async () => {
    await openSection()
    expect(readNode((node) => node.getCode())).toBe('graph TD' + String.fromCharCode(10) + '  A --> B')
    await clickButton(buildButton('Add a diagram node'))
    const code = readNode((node) => node.getCode())
    expect(code).toContain('C[C]')
    expect(code).toContain('A --> B')
  })

  it('adds a link to the SELECTED diagram from the ribbon', async () => {
    await openSection()
    await clickButton(buildButton('Add a diagram node'))
    await clickButton(buildButton('Add a diagram link'))
    expect(readNode((node) => node.getCode())).toContain('B --> C')
  })

  it('changes the flow direction from the ribbon', async () => {
    await openSection()
    const select = buildSegment()!.querySelector('select[aria-label="Flowchart direction"]') as HTMLSelectElement
    await setSelectValue(select, 'LR')
    expect(readNode((node) => node.getCode()).split(String.fromCharCode(10))[0]).toBe('graph LR')
  })

  /**
   * Building is only meaningful where the result is visible. A click that writes
   * a node into a diagram the user is looking at in `preview` mode would look
   * like a button that did nothing.
   */
  it('opens the builder pane so the user sees what was built', async () => {
    await openSection()
    expect(readNode((node) => node.getViewMode())).not.toBe('graphical')
    await clickButton(buildButton('Add a diagram node'))
    expect(readNode((node) => node.getViewMode())).toBe('graphical')
  })

  /**
   * DEGRADE VISIBLY. An enabled "+ Node" over a sequence diagram is how a whole
   * diagram gets replaced in one click — which is exactly what the chart's own
   * builder used to do.
   */
  it('disables every build action over a diagram it cannot model, and says why', async () => {
    await openSection()
    await act(async () => {
      ;(editor as LexicalEditor).update(() => {
        const node = $getRoot()
          .getChildren()
          .find((candidate) => $isMermaidNode(candidate)) as MermaidNode
        node.setCode('sequenceDiagram' + String.fromCharCode(10) + '  U->>S: Request')
      })
      await Promise.resolve()
    })

    const addNode = buildButton('Add a diagram node')
    const addLink = buildButton('Add a diagram link')
    expect(addNode!.disabled).toBe(true)
    expect(addLink!.disabled).toBe(true)
    expect(
      (buildSegment()!.querySelector('select[aria-label="Flowchart direction"]') as HTMLSelectElement).disabled,
    ).toBe(true)
    expect(addNode!.getAttribute('title')).toBe(
      'Sequence diagram. Use the source editor to edit this diagram. The visual builder supports flowcharts.',
    )
    try {
      await act(() => changeLanguage('pt-PT'))
      expect(addNode!.getAttribute('title')).toBe(
        'Diagrama de sequência. Utilize o editor de código para editar este diagrama. O editor visual só suporta fluxogramas.',
      )
      expect(addNode!.disabled).toBe(true)
    } finally {
      await act(() => changeLanguage('en-US'))
    }

    // And a click on the disabled control changes nothing.
    await act(async () => {
      addNode!.click()
      await Promise.resolve()
    })
    expect(readNode((node) => node.getCode())).toBe('sequenceDiagram' + String.fromCharCode(10) + '  U->>S: Request')
  })
})

describe('Insert and AI ribbon groups', () => {
  const activateTab = async (label: string) => {
    const tab = Array.from(container.querySelectorAll('[role="tablist"] [role="tab"]')).find(
      (candidate) => candidate.textContent === label,
    ) as HTMLButtonElement | undefined
    expect(tab).toBeDefined()
    await act(async () => {
      tab!.click()
      await Promise.resolve()
    })
  }

  /**
   * A ToolbarButton's accessible name arrives through its StyledTooltip, i.e. via
   * `aria-labelledby` pointing at the tooltip element — not `aria-label` — so the
   * name has to be resolved rather than read off the button.
   */
  const accessibleName = (button: Element): string => {
    const direct = button.getAttribute('aria-label')
    if (direct) {
      return direct
    }
    const id = button.getAttribute('aria-labelledby')
    return (id ? (document.getElementById(id)?.textContent ?? '') : '') || ''
  }

  const mermaidCatalogButton = async () => {
    const section = Array.from(container.querySelectorAll('[role="group"]')).find(
      (group) => group.getAttribute('aria-label') === 'Data & visuals',
    )
    if (!section) {
      throw new Error('the Insert tab has no "Data & visuals" section at all')
    }
    const buttons = Array.from(section.querySelectorAll('button'))
    if (buttons.length === 0) {
      throw new Error('the "Data & visuals" section rendered no buttons at all')
    }
    const gallery = buttons.find((button) => accessibleName(button) === 'Diagrams & charts')
    expect(gallery).toBeDefined()
    await act(async () => {
      gallery!.click()
    })
    return Array.from(document.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === 'Mermaid Diagram',
    )
  }

  it('groups Insert commands and keeps the selected text for note creation, links and accordions', async () => {
    await mount()
    const active = editor as LexicalEditor
    await act(async () => {
      active.update(() => {
        const text = $createTextNode('selected words')
        $getRoot().clear().append($createParagraphNode().append(text))
        text.select(0, 8)
      })
    })
    await activateTab('Insert')
    const find = (group: string, label: string) => {
      const button = Array.from(
        container.querySelectorAll<HTMLButtonElement>(`[role="group"][aria-label="${group}"] button`),
      ).find((b) => b.textContent?.trim() === label)
      expect(button).toBeDefined()
      return button!
    }
    const selected = () => active.getEditorState().read(() => $getSelection()?.getTextContent())
    const dispatch = jest.spyOn(active, 'dispatchCommand')
    try {
      await act(async () => {
        find('Links & notes', 'Note from selection').click()
      })
      expect(dispatch).toHaveBeenCalledWith(CREATE_NOTE_FROM_SELECTION_COMMAND, undefined)
      expect(selected()).toBe('selected')
      await act(async () => {
        find('Links & notes', 'Link').click()
      })
      expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: 'TOGGLE_LINK_AND_EDIT_COMMAND' }), '')
      expect(selected()).toBe('selected')
      await act(async () => {
        find('Text & structure', 'Accordion zone').click()
      })
      expect(find('Text & structure', 'Accordion zone').getAttribute('aria-expanded')).toBe('true')
      expect(selected()).toBe('selected')
    } finally {
      dispatch.mockRestore()
    }
  })

  it('separates the assistant, permissions and selection actions on AI', async () => {
    await mount()
    await activateTab('AI')
    const group = (caption: string) => container.querySelector(`[role="group"][aria-label="${caption}"]`)
    expect(group('Assistant')?.textContent).toContain('Open AI assistant')
    expect(group('Agents & MCP')?.textContent).toContain('Assistant tool permissions')
    expect(group('Agents & MCP')?.textContent).toContain('MCP tokens')
    expect(group('Text actions')?.querySelectorAll('[role="tab"]')).toHaveLength(4)
  })

  it('renders a real svg, never the icon name as text', async () => {
    await mount()
    await activateTab('Insert')
    const button = await mermaidCatalogButton()
    expect(button).toBeDefined()
    expect(button!.querySelector('svg')).not.toBeNull()
    expect(button!.querySelector('label')).toBeNull()
    // `<label>diagram</label>` is what a mapping miss renders instead of the glyph.
    expect(button!.textContent ?? '').not.toContain('diagram')
    expect(button!.textContent?.trim()).toBe('Mermaid Diagram')
  })
})

describe('the Mermaid section writes to the selected node, not to a copy of its state', () => {
  it('changing the fit mode reaches the node', async () => {
    await mount()
    await insertAndSelectMermaid()
    await activateMermaidTab()
    expect(readNode((node) => node.getSettings().fitMode)).toBe('fitBoth')

    await setSelectValue(segment('Fit mode')!.querySelector('select')!, 'fitWidth')
    expect(readNode((node) => node.getSettings().fitMode)).toBe('fitWidth')
    expect(readNode((node) => node.getKey())).toBe(mermaidKey)
  })

  it('changing the alignment reaches the node', async () => {
    await mount()
    await insertAndSelectMermaid()
    await activateMermaidTab()
    const centre = Array.from(segment('Diagram alignment')!.querySelectorAll('button')).find(
      (button) => button.getAttribute('aria-label') === 'Align center',
    ) as HTMLButtonElement
    await act(async () => {
      centre.click()
      await Promise.resolve()
    })
    expect(readNode((node) => node.getSettings().alignment)).toBe('center')
  })

  it('changing the view mode reaches the node, so "show source" is one setting', async () => {
    await mount()
    await insertAndSelectMermaid()
    await activateMermaidTab()
    expect(readNode((node) => node.getViewMode())).toBe('split')
    await setSelectValue(segment('View mode')!.querySelector('select')!, 'preview')
    expect(readNode((node) => node.getViewMode())).toBe('preview')
  })

  it('reflects the node back on the toolbar, so the two surfaces agree', async () => {
    await mount()
    await insertAndSelectMermaid()
    await act(async () => {
      ;(editor as LexicalEditor).update(() => {
        const node = $getRoot()
          .getChildren()
          .find((candidate) => $isMermaidNode(candidate)) as MermaidNode
        node.setSettings({ alignment: 'right' })
      })
      await Promise.resolve()
    })
    await activateMermaidTab()
    const pressed = Array.from(segment('Diagram alignment')!.querySelectorAll('button')).filter(
      (button) => button.getAttribute('aria-pressed') === 'true',
    )
    expect(pressed).toHaveLength(1)
    expect(pressed[0].getAttribute('aria-label')).toBe('Align right')
  })
})

/**
 * REACHABILITY (t119). The chart container no longer mounts a configuration
 * surface — see MermaidNode.selection.spec.tsx, which asserts its absence. That
 * makes this section the single home of every mermaid setting, so "the section
 * exists" is no longer enough: each control the chart used to carry has to be
 * reachable HERE, through the real popover, and has to write to the real node.
 *
 * Five of them (Source, Fit, Align, Theme, Background) are also inline segments
 * above, as of t121. The other three — maximum height, pan & zoom and the width
 * strip — exist nowhere else in the product, so this is the only thing standing
 * between them and being unreachable.
 */
describe('every setting the chart no longer shows is reachable from this section', () => {
  const diagramGroup = () =>
    Array.from(container.querySelectorAll('.super-toolbar-group')).find(
      (candidate) => candidate.getAttribute('aria-label') === 'Diagram',
    )

  const openSettings = async () => {
    const button = diagramGroup()!.querySelector('button') as HTMLButtonElement
    expect(button).not.toBeNull()
    await act(async () => {
      button.click()
      await Promise.resolve()
    })
  }

  /** The popover renders outside `container`, so it is found on the document. */
  const panel = () => document.querySelector('[data-mermaid-settings="panel"]')
  const inPanel = (selector: string) => panel()!.querySelector(selector)

  const openPanel = async () => {
    await mount()
    await insertAndSelectMermaid()
    await activateMermaidTab()
    await openSettings()
    expect(panel()).not.toBeNull()
  }

  /** Drive a real <select>/<input> the way React's onChange sees it. */
  const setFieldValue = async (field: HTMLInputElement | HTMLSelectElement, value: string) => {
    const prototype = field instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype
    const setter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set
    await act(async () => {
      setter?.call(field, value)
      field.dispatchEvent(new Event(field instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }))
      await Promise.resolve()
    })
  }

  it('renders no panel until the settings button is pressed', async () => {
    await mount()
    await insertAndSelectMermaid()
    await activateMermaidTab()
    expect(diagramGroup()).toBeDefined()
    expect(panel()).toBeNull()
  })

  it('opens the shared panel, holding every control the chart used to carry', async () => {
    await openPanel()
    for (const selector of [
      '[role="group"][aria-label="View mode"]',
      '[role="group"][aria-label="Fit mode"]',
      '[role="group"][aria-label="Diagram alignment"]',
      'select[aria-label="Maximum diagram height"]',
      'select[aria-label="Diagram theme"]',
      'select[aria-label="Diagram background"]',
      'button[aria-label="Customize the diagram"]',
      'button[aria-label="Pan and zoom over the diagram"]',
      '[data-mermaid-width-section="true"]',
      'input[aria-label="Diagram width"]',
    ]) {
      expect([selector, inPanel(selector) !== null]).toEqual([selector, true])
    }
  })

  it('writes the theme to the node from the popover too: the text and the block together', async () => {
    await openPanel()
    expect(readNode((node) => node.getSettings().themeMode)).toBe('app')
    await setFieldValue(inPanel('select[aria-label="Diagram theme"]') as HTMLSelectElement, 'forest')
    expect(readNode((node) => node.getSettings().themeMode)).toBe('forest')
    expect(readNode((node) => node.getCode())).toContain('  theme: forest')
  })

  it('writes the maximum height to the node, and offers the pixel field once fixed', async () => {
    await openPanel()
    expect(readNode((node) => node.getSettings().maxHeight)).toBeUndefined()
    await setFieldValue(inPanel('select[aria-label="Maximum diagram height"]') as HTMLSelectElement, 'none')
    expect(readNode((node) => node.getSettings().maxHeight)).toBe('none')
    await setFieldValue(inPanel('select[aria-label="Maximum diagram height"]') as HTMLSelectElement, 'fixed')
    expect(readNode((node) => node.getSettings().maxHeight)).toBe(600)
    expect(inPanel('input[aria-label="Maximum diagram height in pixels"]')).not.toBeNull()
  })

  it('writes the background and the pan/zoom toggles to the node', async () => {
    await openPanel()
    expect(readNode((node) => node.getSettings().background)).toBe(DEFAULT_MERMAID_BACKGROUND)
    await setFieldValue(inPanel('select[aria-label="Diagram background"]') as HTMLSelectElement, 'themed')
    expect(readNode((node) => node.getSettings().background)).toBe('themed')
    // And back to the default, which the old two-state toggle could not express.
    await setFieldValue(
      inPanel('select[aria-label="Diagram background"]') as HTMLSelectElement,
      DEFAULT_MERMAID_BACKGROUND,
    )
    expect(readNode((node) => node.getSettings().background)).toBe(DEFAULT_MERMAID_BACKGROUND)

    expect(readNode((node) => node.getSettings().zoomPan)).toBe(true)
    await act(async () => {
      ;(inPanel('button[aria-label="Pan and zoom over the diagram"]') as HTMLButtonElement).click()
      await Promise.resolve()
    })
    expect(readNode((node) => node.getSettings().zoomPan)).toBe(false)
  })

  it('writes a width typed into the strip to the node, normalized', async () => {
    await openPanel()
    expect(readNode((node) => node.getWidth())).toBeUndefined()
    const field = inPanel('input[aria-label="Diagram width"]') as HTMLInputElement
    await setFieldValue(field, '420')
    await act(async () => {
      field.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
      await Promise.resolve()
    })
    // A bare number is pixels, and the node stores the normalized spelling.
    expect(readNode((node) => node.getWidth())).toBe('420px')
  })

  it('also reaches the width presets and the Fit-to-container reset', async () => {
    await openPanel()
    const presets = document.querySelector('[role="group"][aria-label="Width presets"]')
    expect(presets).not.toBeNull()
    const half = Array.from(presets!.querySelectorAll('button')).find(
      (button) => button.textContent === '50%',
    ) as HTMLButtonElement
    await act(async () => {
      half.click()
      await Promise.resolve()
    })
    expect(readNode((node) => node.getWidth())).toBe('50%')

    const reset = Array.from(panel()!.querySelectorAll('button')).find(
      (button) => button.textContent === 'Fit to container',
    ) as HTMLButtonElement
    expect(reset).toBeDefined()
    await act(async () => {
      reset.click()
      await Promise.resolve()
    })
    expect(readNode((node) => node.getWidth())).toBeUndefined()
  })
})

/**
 * THE CUSTOMISE PANEL, through the real toolbar. MermaidCustomisePanel.spec.tsx
 * mounts the panel alone; what only this file can show is the wiring: that the
 * ribbon button opens it, that what it hands on reaches the SELECTED node in
 * one update, that it marks its anchor the way a collapsed ribbon needs, and
 * that dragging a slider in it does not re-render the toolbar.
 */
describe('the Customise panel opens from the section and writes to the selected diagram', () => {
  const captionedSegment = (caption: string) => container.querySelector(`[role="group"][aria-label="${caption}"]`)
  const customiseButton = () =>
    captionedSegment('Customize')!.querySelector('button[aria-label="Customize the diagram"]') as HTMLButtonElement
  const settingsButton = () => captionedSegment('Diagram')!.querySelector('button') as HTMLButtonElement
  /** The popover renders outside `container`, so it is found on the document. */
  const customisePanel = () => document.querySelector('[data-mermaid-customise="panel"]') as HTMLElement | null
  const settingsPanel = () => document.querySelector('[data-mermaid-settings="panel"]') as HTMLElement | null
  const preset = (id: string) => customisePanel()!.querySelector(`[data-mermaid-preset="${id}"]`) as HTMLButtonElement

  /**
   * A click, and then a turn of the event loop: a popover that closes leaves
   * the page only when its exit animation's promise has settled.
   */
  const press = async (button: HTMLElement | null) => {
    expect(button).not.toBeNull()
    await act(async () => {
      button!.click()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  }

  const settle = async () => {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  }

  const openSection = async () => {
    await mount()
    await insertAndSelectMermaid()
    await activateMermaidTab()
  }

  const NEWLINE = String.fromCharCode(10)
  const SOURCE = 'graph TD' + NEWLINE + '  A --> B'
  const frontmatter = (...yaml: string[]) => ['---', ...yaml, '---', SOURCE].join(NEWLINE)

  it('opens under the ribbon button, and closes when that button is pressed again', async () => {
    await openSection()
    expect(customisePanel()).toBeNull()
    await press(customiseButton())
    expect(customisePanel()).not.toBeNull()
    expect(customisePanel()!.textContent).toContain('a flowchart')
    await press(customiseButton())
    expect(customisePanel()).toBeNull()
  })

  /**
   * A COLLAPSED ribbon keeps its revealed panel open for as long as a control
   * inside it carries `aria-expanded="true"` (useToolbarAutoHide). Without the
   * mark on this button, the commands would slide away from under the popover
   * 400ms after the pointer moved into it.
   */
  it('marks the button it hangs off as expanded, which is what holds a collapsed ribbon open', async () => {
    await openSection()
    expect(customiseButton().getAttribute('aria-expanded')).toBeNull()
    await press(customiseButton())
    expect(customiseButton().getAttribute('aria-expanded')).toBe('true')
    expect(customiseButton().className).toContain('bg-info')
    await press(customiseButton())
    expect(customiseButton().getAttribute('aria-expanded')).toBeNull()
  })

  it('writes a preset into the SELECTED diagram’s text, and shows it as the one in force', async () => {
    await openSection()
    await press(customiseButton())
    expect(readNode((node) => node.getCode())).toBe(SOURCE)
    await press(preset('presentation'))
    expect(readNode((node) => node.getCode())).toBe(
      frontmatter(
        'config:',
        '  themeVariables:',
        '    fontSize: "20px"',
        '  flowchart:',
        '    nodeSpacing: 80',
        '    rankSpacing: 80',
      ),
    )
    expect(readNode((node) => node.getKey())).toBe(mermaidKey)
    // The panel stays open across its own write, and reads the new text back.
    expect(preset('presentation').getAttribute('aria-pressed')).toBe('true')
    expect(preset('app').getAttribute('aria-pressed')).toBe('false')
  })

  it('writes a themed preset to the text and the block together, and Reset takes both back to the byte', async () => {
    await openSection()
    await press(customiseButton())
    await press(preset('monochrome'))
    expect(readNode((node) => node.getCode())).toBe(frontmatter('config:', '  theme: neutral'))
    expect(readNode((node) => node.getSettings().themeMode)).toBe('neutral')
    // The ribbon's own Theme control, beside the panel, agrees at once.
    expect(
      (captionedSegment('Theme')!.querySelector('select[aria-label="Diagram theme"]') as HTMLSelectElement).value,
    ).toBe('neutral')

    await press(customisePanel()!.querySelector('[data-mermaid-customise-reset="true"]') as HTMLButtonElement)
    expect(readNode((node) => node.getCode())).toBe(SOURCE)
    expect(readNode((node) => node.getSettings().themeMode)).toBe('app')
  })

  it('refuses a frontmatter it cannot keep exactly, in the panel, and leaves the node alone', async () => {
    await openSection()
    const commented = ['---', '# agreed with Sam', 'config:', '  look: classic', '---', SOURCE].join(NEWLINE)
    await act(async () => {
      ;(editor as LexicalEditor).update(() => {
        ;(
          $getRoot()
            .getChildren()
            .find((candidate) => $isMermaidNode(candidate)) as MermaidNode
        ).setCode(commented)
      })
      await Promise.resolve()
    })
    await press(customiseButton())
    expect(customisePanel()!.querySelector('[data-mermaid-customise-standing="frontmatter"]')).not.toBeNull()
    await press(preset('monochrome'))
    const refusal = customisePanel()!.querySelector('[role="alert"]')
    expect(refusal?.getAttribute('data-mermaid-customise-refusal')).toBe('yaml-comment')
    expect(refusal?.textContent).toContain('a YAML comment on line 2')
    expect(readNode((node) => node.getCode())).toBe(commented)
    expect(readNode((node) => node.getSettings().themeMode)).toBe('app')
  })

  it('goes away with the selection, and does not come back for the next diagram', async () => {
    await openSection()
    await press(customiseButton())
    expect(customisePanel()).not.toBeNull()
    await clearSelection()
    await settle()
    expect(customisePanel()).toBeNull()
    await insertAndSelectMermaid()
    await settle()
    expect(customisePanel()).toBeNull()
  })

  /**
   * From INSIDE the settings popover the panel replaces that popover, and hangs
   * off the button that opened it — the row it was pressed on is about to be
   * unmounted, and a popover anchored to nothing lands in the corner of the page.
   */
  it('replaces the settings popover when opened from inside it, hanging off the settings button', async () => {
    await openSection()
    await press(settingsButton())
    expect(settingsPanel()).not.toBeNull()
    await press(settingsPanel()!.querySelector('button[aria-label="Customize the diagram"]') as HTMLButtonElement)
    expect(settingsPanel()).toBeNull()
    expect(customisePanel()).not.toBeNull()
    expect(settingsButton().getAttribute('aria-expanded')).toBe('true')
    expect(settingsButton().isConnected).toBe(true)
    // And it works from there.
    await press(preset('compact'))
    expect(readNode((node) => node.getCode())).toContain('    fontSize: "14px"')
  })

  it('is reachable from the floating toolbar too, through its settings button', async () => {
    docked = false
    await mount()
    await insertAndSelectMermaid()
    const flat = Array.from(container.querySelectorAll('[aria-label="Mermaid tools"] button')).find(
      (button) =>
        (button.getAttribute('aria-labelledby')
          ? (document.getElementById(button.getAttribute('aria-labelledby') as string)?.textContent ?? '')
          : '') === 'Mermaid settings',
    ) as HTMLButtonElement | undefined
    expect(flat).toBeDefined()
    await press(flat as HTMLButtonElement)
    expect(settingsPanel()).not.toBeNull()
    await press(settingsPanel()!.querySelector('button[aria-label="Customize the diagram"]') as HTMLButtonElement)
    expect(customisePanel()).not.toBeNull()
    expect((flat as HTMLButtonElement).getAttribute('aria-expanded')).toBe('true')
    await press(preset('monochrome'))
    expect(readNode((node) => node.getSettings().themeMode)).toBe('neutral')
  })

  /**
   * THE PER-TICK TRAP. A `useState` in ToolbarPlugin once made a single hover
   * take most of a second, because every change re-rendered the whole toolbar.
   * A slider fires an `input` event for every pixel of a drag. The panel keeps
   * that movement in its own state and writes once when the drag has ended.
   */
  it('does not re-render the toolbar while a slider is dragged, and writes once when it is let go', async () => {
    const toolbarRenders = () =>
      (jest.requireMock('../../Lexical/Nodes/MermaidSettingsPanel') as { toolbarRenders: { count: number } })
        .toolbarRenders.count
    await openSection()
    await press(customiseButton())
    const slider = customisePanel()!.querySelector('input[aria-label="Text size, fine"]') as HTMLInputElement
    expect(slider).not.toBeNull()
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
    const before = toolbarRenders()
    expect(before).toBeGreaterThan(0)

    for (const size of [17, 18, 19, 20, 21, 22, 23, 24]) {
      await act(async () => {
        setter?.call(slider, String(size))
        slider.dispatchEvent(new Event('input', { bubbles: true }))
        await Promise.resolve()
      })
    }
    // Eight ticks: the readout has followed the thumb...
    expect(customisePanel()!.querySelector('[data-mermaid-customise-row="Text size"] output')?.textContent).toBe(
      '150% · 24px',
    )
    // ...the toolbar has not rendered once, and the diagram has not been touched.
    expect(toolbarRenders()).toBe(before)
    expect(readNode((node) => node.getCode())).toBe(SOURCE)

    // The drag ends: one native `change`, then the commit delay.
    await act(async () => {
      slider.dispatchEvent(new Event('change', { bubbles: true }))
      await new Promise((resolve) => setTimeout(resolve, MERMAID_SLIDER_COMMIT_DELAY_MS + 60))
    })
    expect(readNode((node) => node.getCode())).toBe(frontmatter('config:', '  themeVariables:', '    fontSize: "24px"'))
    // The write itself re-renders the toolbar, as any change to the diagram does.
    expect(toolbarRenders()).toBeGreaterThan(before)
    expect(toolbarRenders() - before).toBeLessThanOrEqual(3)
  })
})

/**
 * The FLOATING toolbar's flat contextual row. It carries the same actions without
 * captioned segments, and it is a separate code path from the ribbon's — the
 * ribbon's Mermaid tab survives on the generic zoom button alone, so a mutation
 * that empties the flat list is invisible to every assertion above. This closes
 * that gap.
 */
describe('the floating toolbar also surfaces the Mermaid settings action', () => {
  const contextualRow = () => container.querySelector('[aria-label="Mermaid tools"]')

  /**
   * A ToolbarButton's name arrives through its StyledTooltip as `aria-labelledby`,
   * not `aria-label`, so it has to be resolved. A probe that read only
   * `aria-label` would find nothing and could never fail for the right reason.
   */
  const accessibleName = (button: Element): string =>
    button.getAttribute('aria-label') ??
    (button.getAttribute('aria-labelledby')
      ? (document.getElementById(button.getAttribute('aria-labelledby') as string)?.textContent ?? '')
      : '')

  it('renders a Mermaid contextual row with a settings button when the toolbar floats', async () => {
    docked = false
    await mount()
    await insertAndSelectMermaid()
    const row = contextualRow()
    expect(row).not.toBeNull()
    const buttons = Array.from(row!.querySelectorAll('button'))
    // The settings action plus the generic zoom affordance.
    expect(buttons.length).toBeGreaterThanOrEqual(2)
    expect(buttons.map(accessibleName)).toContain('Mermaid settings')
  })

  it('renders no Mermaid contextual row with nothing selected', async () => {
    docked = false
    await mount()
    expect(contextualRow()).toBeNull()
  })

  it('draws the settings action as a glyph there too, not the text "tune"', async () => {
    docked = false
    await mount()
    await insertAndSelectMermaid()
    const button = Array.from(contextualRow()!.querySelectorAll('button')).find(
      (candidate) => accessibleName(candidate) === 'Mermaid settings',
    )
    expect(button).toBeDefined()
    expect(button!.querySelector('svg')).not.toBeNull()
    expect(button!.querySelector('label')).toBeNull()
    expect(button!.textContent ?? '').toBe('')
  })
})
