/** @jest-environment jsdom */

/**
 * THE VISUAL BUILDER, asserted where it has to hold: a REAL LexicalComposer
 * containing a REAL MermaidNode in `graphical` view mode, driven through the
 * DOM, with the node's own source read back out of the editor afterwards.
 *
 * Why not the pure logic alone: `MermaidGraphBuilder.spec.ts` can be entirely
 * green while this pane renders nothing at all. It has happened on this toolbar
 * twice, and the defect this file was written for is the same family — the
 * `graphical` mode rendered a form with NO diagram beside it, so "building a
 * chart visually" showed the user no chart. tsc cannot see that, and neither can
 * a test that only checks a component mounted.
 *
 * So every assertion here is on rendered DOM or on the node's committed source:
 *
 *   1. the builder AND the live diagram are both on screen in `graphical` mode;
 *   2. each visual action writes the source it claims to;
 *   3. a hand-written source survives a visual edit — comments, shapes, styling;
 *   4. a diagram the builder cannot model gets NO editing control whatsoever,
 *      and cannot be destroyed without an explicit confirmation;
 *   5. the round trip runs the OTHER way too — a source edit reaches the form.
 *
 * jsdom has no layout engine, so nothing here asserts geometry.
 */
import { ContentEditable } from '@lexical/react/LexicalContentEditable'
import { bindSheetAwareness } from '../../Collaboration/SheetAwareness'
import * as Y from 'yjs'
import { Awareness } from 'y-protocols/awareness'
import { LexicalComposer } from '@lexical/react/LexicalComposer'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { LexicalErrorBoundary } from '@lexical/react/LexicalErrorBoundary'
import { RichTextPlugin } from '@lexical/react/LexicalRichTextPlugin'
import { $getNodeByKey, $getRoot, type LexicalEditor } from 'lexical'
import { act, createElement, useEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { $createDataTableNode, DataTableNode } from './DataTableNode'
import { $createMermaidNode, $isMermaidNode, MermaidNode } from './MermaidNode'
import { MERMAID_FLOW_BRACKET_SHAPES } from './MermaidFlowEdits'
import { COMPLEX_CORPORATE_FLOW } from './MermaidComplexFlow.fixture'
import { MermaidFlowDiagnosticMessage } from './MermaidFlowDiagnosticMessage'
import { inspectMermaidFlowchart } from './MermaidOracle'

jest.mock('./MermaidOracle', () => jest.requireActual('./MermaidOracle.fixture').createMermaidOracleMock())

/** Real newlines in fixture sources, built rather than escaped. */
const src = (...lines: string[]): string => lines.join('\n')

/**
 * Carries a marker id nothing else in the tree can own, so "the diagram is on
 * screen" cannot be satisfied by one of the pane's own `Icon` glyphs — which are
 * `<svg>` elements too, and which made a naive `querySelector('svg')` probe
 * report a preview that was never rendered.
 */
const DIAGRAM_SVG =
  '<svg id="srn-rendered-diagram" width="100%" style="max-width: 600px;" viewBox="0 0 600 300" xmlns="http://www.w3.org/2000/svg"><g><rect width="10" height="10"/></g></svg>'

// Typed with its real arguments (`id`, `source`), so the assertion that the
// diagram rendered is the diagram the node HOLDS can read the second one.
const mermaidRender = jest.fn(async (..._args: unknown[]) => ({ svg: DIAGRAM_SVG }))
const mermaidInitialize = jest.fn()

jest.mock('mermaid', () => ({
  __esModule: true,
  default: {
    mermaidAPI: { reset: () => undefined },
    initialize: (...args: unknown[]) => mermaidInitialize(...(args as [])),
    render: (...args: unknown[]) => mermaidRender(...(args as [])),
  },
}))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

class MockResizeObserver {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

let editor: LexicalEditor | undefined
let mermaidKey = ''
let container: HTMLElement
let root: Root
let seedSource = ''

function CaptureAndSeed() {
  const [composerEditor] = useLexicalComposerContext()
  useEffect(() => {
    editor = composerEditor
    composerEditor.update(
      () => {
        const node = $createMermaidNode(seedSource, 'app', 'graphical')
        $getRoot().clear().append(node)
        mermaidKey = node.getKey()
      },
      { discrete: true },
    )
  }, [composerEditor])
  return null
}

function Harness() {
  return createElement(
    LexicalComposer,
    {
      initialConfig: {
        namespace: 'mermaid-visual-builder',
        nodes: [MermaidNode, DataTableNode],
        onError: (error: Error) => {
          throw error
        },
      },
    },
    createElement(RichTextPlugin, {
      contentEditable: createElement(ContentEditable, { 'aria-label': 'editor' }),
      placeholder: null,
      ErrorBoundary: LexicalErrorBoundary,
    }),
    createElement(CaptureAndSeed),
  )
}

/** Mounts the editor on a given source. Each test states the diagram it is about. */
const mountWith = async (source: string) => {
  seedSource = source
  container = document.createElement('div')
  document.body.appendChild(container)
  await act(async () => {
    root = createRoot(container)
    root.render(createElement(Harness))
  })
  await act(async () => {
    await Promise.resolve()
  })
}

beforeAll(async () => {
  initializeI18n()
  await changeLanguage('en-US')
})

beforeEach(() => {
  ;(globalThis as { ResizeObserver?: unknown }).ResizeObserver = MockResizeObserver
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia
  // jest.config.js sets `resetMocks: true`, which wipes a jest.fn's
  // IMPLEMENTATION before every test. Without this the render resolves to
  // undefined from the second test on, the component lands in its error branch,
  // and the preview silently disappears — which is exactly what this file
  // exists to catch, so it must not be caused here.
  mermaidRender.mockImplementation(async () => ({ svg: DIAGRAM_SVG }))
})

afterEach(async () => {
  await act(async () => {
    root.unmount()
  })
  container.remove()
  editor = undefined
  mermaidKey = ''
})

/** The source the NODE now holds — not the form's local draft. */
const committedSource = (): string => {
  let source = ''
  editor?.getEditorState().read(() => {
    const node = $getNodeByKey(mermaidKey)
    if ($isMermaidNode(node)) {
      source = node.getCode()
    }
  })
  return source
}

const builder = () => container.querySelector('[data-mermaid-graphical="true"]')
const blockedBuilder = () => container.querySelector('[data-mermaid-graphical="blocked"]')
const byLabel = (label: string) => container.querySelector(`[aria-label="${label}"]`)

it('switches the builder to Russian without changing the open diagram or its shape values', async () => {
  const diagram = src(
    'graph TD',
    '  subgraph Steps["Draft steps"]',
    '    A["Start"]',
    '    B["End"]',
    '  end',
    '  A --> B',
    '  classDef hot fill:#f99',
  )
  await mountWith(diagram)
  const direction = byLabel('Flowchart direction') as HTMLSelectElement
  expect(direction).not.toBeNull()
  await act(() => changeLanguage('ru'))
  try {
    expect(byLabel('Направление блок-схемы')).toHaveProperty('value', direction.value)
    expect(byLabel('Направление группы Steps')).not.toBeNull()
    expect(builder()?.textContent).toContain('Стили (1)')
    expect(builder()?.textContent).toContain('Draft steps')
    const shape = byLabel('Узел 1: Форма') as HTMLSelectElement
    expect(shape.selectedOptions[0].textContent).toBe('Прямоугольник')
    expect(committedSource()).toBe(diagram)
    await choose(shape, 'diamond')
    expect(committedSource()).toContain('A{"Start"}')
  } finally {
    await act(() => changeLanguage('en-US'))
  }
})
const buttonSaying = (text: string) =>
  Array.from(container.querySelectorAll('button')).find((candidate) => (candidate.textContent ?? '').includes(text))

const click = async (element: Element | null | undefined) => {
  expect(element).toBeTruthy()
  await act(async () => {
    ;(element as HTMLElement).dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await Promise.resolve()
  })
}

/**
 * Changes a select the way a user does. React's value tracker treats a direct
 * `.value` write as its own, so the change event is dropped and `onChange` never
 * fires — a silent false green.
 */
const choose = async (element: Element | null, value: string) => {
  expect(element).not.toBeNull()
  const select = element as HTMLSelectElement
  const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set
  if (!setter) {
    throw new Error('no native value setter on HTMLSelectElement — the probe would be unfailable')
  }
  await act(async () => {
    setter.call(select, value)
    select.dispatchEvent(new Event('change', { bubbles: true }))
    await Promise.resolve()
  })
}

const typeInto = async (element: Element | null, value: string) => {
  expect(element).not.toBeNull()
  const field = element as HTMLInputElement | HTMLTextAreaElement
  const prototype = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  const setter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set
  if (!setter) {
    throw new Error('no native value setter on HTMLInputElement — the probe would be unfailable')
  }
  await act(async () => {
    setter.call(field, value)
    field.dispatchEvent(new Event('input', { bubbles: true }))
    await Promise.resolve()
  })
}

it('reports the source address while editing a linked chart grid and clears it on Escape', async () => {
  await mountWith('pie title Original\n  "Old": 3')
  await act(async () =>
    editor!.update(
      () => {
        $getRoot().append(
          $createDataTableNode({
            id: 'sales',
            columns: ['Region', 'Sales'],
            spreadsheet: true,
            rows: [
              ['East', '42'],
              ['West', '=B1+B1'],
            ],
          }),
        )
      },
      { discrete: true },
    ),
  )
  await choose(byLabel('Table'), 'sales')
  const doc = new Y.Doc()
  const awareness = new Awareness(doc)
  const stop = bindSheetAwareness(editor!, awareness)
  try {
    await act(async () => {
      ;(byLabel('Source B2') as HTMLButtonElement).click()
    })
    const cell = { row: 1, col: 1 }
    expect(awareness.getLocalState()?.sheetSelection).toEqual({ id: 'sales', first: cell, last: cell, editing: true })
    await act(async () => {
      byLabel('Edit B2')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(awareness.getLocalState()?.sheetSelection).toBeUndefined()
  } finally {
    stop()
    doc.destroy()
  }
})

it('groups linked Sankey flows, persists the mapping and returns to direct flows', async () => {
  const manual = 'sankey-beta\nOld,New,1'
  await mountWith(manual)
  await act(async () =>
    editor!.update(
      () => {
        $getRoot().append(
          $createDataTableNode({
            id: 'flows',
            columns: ['From', 'To', 'Weight', 'Category'],
            rows: [['Income', 'Rent', '9', 'Home']],
          }),
        )
      },
      { discrete: true },
    ),
  )
  await choose(byLabel('Table'), 'flows')
  const category = byLabel('Group by category') as HTMLSelectElement
  expect(category.options[0].textContent).toBe('No grouping')
  expect(category.options[1].disabled).toBe(true)
  await choose(category, '3')
  const source = container.querySelector<HTMLTextAreaElement>('textarea[data-mermaid-code-input]')!
  expect(source.readOnly).toBe(true)
  expect(container.querySelector('.MermaidCode__number')).toBeTruthy()
  expect(source.value).toContain('Income,Home,9\nHome,Rent,9')
  expect(byLabel('Source D1')?.textContent).toContain('Home')
  const saved = () => editor!.getEditorState().toJSON().root.children[0]
  expect(saved()).toMatchObject({ code: manual, tableLink: { categoryColumn: 3 } })
  await choose(byLabel('Group by category'), '')
  expect(saved()).not.toHaveProperty('tableLink.categoryColumn')
  expect(container.querySelector('pre')?.textContent).toContain('Income,Rent,9')
})

it('links a pie to computed spreadsheet cells, updates it and restores handwritten source', async () => {
  const manual = 'pie title Original\n  "Old": 3'
  await mountWith(manual)
  const data = {
    id: 'sales',
    columns: ['Region', 'Sales'],
    spreadsheet: true,
    rows: [
      ['North', '4'],
      ['West', '=B1+B1'],
    ],
  }
  await act(async () =>
    editor!.update(
      () => {
        $getRoot().append($createDataTableNode(data))
      },
      { discrete: true },
    ),
  )
  await choose(byLabel('Table'), 'sales')
  expect(byLabel('Group by category')).toBeNull()
  expect(container.querySelector('pre')?.textContent).toContain('"West": 8')
  expect(byLabel('Source B2')?.textContent).toContain('8')
  await act(async () => {
    ;(byLabel('Source B1') as HTMLButtonElement).click()
  })
  const value = byLabel('Edit B1') as HTMLInputElement
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(value, '6')
    value.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await act(async () => {
    value.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  })
  expect(byLabel('Source B2')?.textContent).toContain('12')
  expect(container.querySelector('pre')?.textContent).toContain('"West": 12')
  await settlePreview()
  const diagram = container.querySelector('[data-mermaid-svg-host] svg')!
  const slice = () => document.createElementNS('http://www.w3.org/2000/svg', 'path')
  const paths = [slice(), slice()]
  paths.forEach((path) => {
    path.setAttribute('class', 'pieCircle')
    diagram.appendChild(path)
  })
  await act(async () => {
    paths[1].dispatchEvent(new MouseEvent('click', { bubbles: true }))
  })
  expect(container.querySelector<HTMLElement>('[data-sheet-cell="B2"]')?.style.outline).toBeTruthy()
  expect(container.querySelector<HTMLElement>('[data-sheet-cell="B1"]')?.style.outline).toBeFalsy()
  const saved = editor!.getEditorState().toJSON().root.children[0]
  expect(saved).toMatchObject({ code: manual, tableLink: { id: 'sales', label: 0, value: 1 } })
  await act(async () =>
    editor!.update(
      () => {
        const table = $getRoot().getLastChild() as DataTableNode
        table.setData({
          ...data,
          rows: [
            ['North', '9'],
            ['West', '=B1+B1'],
          ],
        })
      },
      { discrete: true },
    ),
  )
  expect(container.querySelector('pre')?.textContent).toContain('"West": 18')
  await choose(byLabel('Table'), '')
  expect(committedSource()).toBe(manual)
  expect(editor!.getEditorState().toJSON().root.children[0]).not.toHaveProperty('tableLink')
})

it('relocalizes a blocked link edit with its source line and the selected node ID', async () => {
  const source = src('flowchart TB', '  subgraph plan', '    A --> B', '  end', '  Outside')
  await mountWith(source)
  await choose(byLabel('Link 1: To'), 'Outside')
  const alert = builder()?.querySelector('[role="alert"]')
  expect(alert?.textContent).toBe(
    'Line 3: This link is written inside a group "Outside" is not in; remove it and add a new one.',
  )
  expect(committedSource()).toBe(source)
  try {
    await act(() => changeLanguage('pt-PT'))
    expect(alert?.textContent).toBe(
      'Linha 3: Esta ligação está definida num grupo ao qual «Outside» não pertence. Remova a ligação e adicione uma nova.',
    )
    expect(committedSource()).toBe(source)
  } finally {
    await act(() => changeLanguage('en-US'))
  }
})

it('relocalizes a style validation error while retaining its draft for correction', async () => {
  const source = src('flowchart TB', '  A --> B')
  await mountWith(source)
  const summary = [...builder()!.querySelectorAll('summary')].find((item) => item.textContent === 'Styles (0)')
  await act(async () => {
    summary!.click()
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
  await click(buttonSaying('Add style'))
  const form = summary!.parentElement!
  const id = form.querySelector('input')!
  const declarations = form.querySelector('textarea')!
  await typeInto(id, 'review')
  await typeInto(declarations, 'broken')
  await click(buttonSaying('Create style'))

  const alert = builder()?.querySelector('[role="alert"]')
  expect(alert?.textContent).toBe('Use Mermaid style declarations such as fill:#fff,stroke:#333.')
  expect(committedSource()).toBe(source)
  try {
    await act(() => changeLanguage('pt-PT'))
    expect(alert?.textContent).toBe('Use declarações de estilo Mermaid, como fill:#fff,stroke:#333.')
    expect(id.value).toBe('review')
    expect(declarations.value).toBe('broken')
    expect(committedSource()).toBe(source)
    await typeInto(declarations, 'fill:#fff,stroke:#333')
    await click(buttonSaying('Criar estilo'))
    expect(committedSource()).toContain('classDef review fill:#fff,stroke:#333')
  } finally {
    await act(() => changeLanguage('en-US'))
  }
})

/** A key pressed in a field, as React hears it. */
const pressKey = async (element: Element | null, key: string) => {
  expect(element).not.toBeNull()
  await act(async () => {
    ;(element as HTMLElement).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
    await Promise.resolve()
  })
}

it('searches without changing source and duplicates nodes and links while preserving styles and reversing a link', async () => {
  const original = src('flowchart TD', '  A{Choice} -->|Yes| B[Finish]', '  %% keep this', '  linkStyle 0 stroke:red')
  await mountWith(original)
  await typeInto(byLabel('Find nodes, links or groups'), 'Finish')
  expect(byLabel('Node 1: ID')).toBeNull()
  expect(byLabel('Node 2: ID')).not.toBeNull()
  expect(committedSource()).toBe(original)
  await click(byLabel('Duplicate node (Node 2)'))
  await typeInto(byLabel('Find nodes, links or groups'), '')
  expect(byLabel('Node 3: Label')).toHaveProperty('value', 'Finish')
  await click(byLabel('Reverse link (Link 1)'))
  expect(committedSource()).toContain('B -->|Yes| A')
  await click(byLabel('Duplicate link (Link 1)'))
  expect(byLabel('Link 2: From')).toHaveProperty('value', 'B')
  expect(committedSource()).toContain('linkStyle 0 stroke:red')
  expect(committedSource()).toContain('%% keep this')
  expect(committedSource()).toContain('A{Choice}')
})

it('matches Turkish casing and equivalent Unicode spellings in the live builder search', async () => {
  const original = src(
    'flowchart TD',
    '  subgraph plan[Plan]',
    '    A["ışık"] -->|"ışık"| B["Café"]',
    '  end',
    '  C[Elsewhere]',
  )
  await mountWith(original)
  const search = builder()?.querySelector<HTMLInputElement>('input[type="search"]') ?? null
  const labels = () =>
    [...(builder()?.querySelectorAll<HTMLTextAreaElement>('fieldset textarea') ?? [])].map(({ value }) => value)
  await typeInto(search, 'IŞIK')
  expect(labels()).toEqual([])

  try {
    await act(() => changeLanguage('tr'))
    expect(search?.value).toBe('IŞIK')
    expect(labels()).toEqual(['ışık', 'ışık'])
    expect(builder()?.querySelector('li')?.textContent).toContain('Plan')

    await typeInto(search, 'Cafe\u0301')
    expect(labels()).toEqual(['Café'])
    expect(builder()?.querySelector('li')?.textContent).toContain('Plan')
    expect(committedSource()).toBe(original)
  } finally {
    await act(() => changeLanguage('en-US'))
  }
})

/** Focus leaving a field. React's `onBlur` listens for `focusout`, which is the one that bubbles. */
const leave = async (element: Element | null) => {
  expect(element).not.toBeNull()
  await act(async () => {
    ;(element as HTMLElement).dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
    await Promise.resolve()
  })
}

/** One character at a time, the way a keyboard delivers them — each one its own change. */
const typeKeyByKey = async (element: Element | null, keys: string[]) => {
  for (const value of keys) {
    await typeInto(element, value)
  }
}

const idRefusal = () => builder()?.querySelector('[role="alert"]') ?? null
const templateConfirmation = () => container.querySelector('[data-mermaid-template-confirm="true"]')
const idField = (label: string) => byLabel(label) as HTMLInputElement

/** The preview only exists once the debounced mermaid render has resolved. */
const settlePreview = async () => {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 600))
  })
}

describe('the visual builder puts both halves on screen', () => {
  /**
   * THE defect. `graphical` was the one view mode with no preview branch at all,
   * so the pane that exists to build a chart visually showed no chart. A test
   * that the component mounted would have passed throughout.
   */
  it('shows the builder AND the live diagram beside it', async () => {
    await mountWith(src('graph TD', '  A["Start"]', '  B["End"]', '  A --> B'))
    await settlePreview()

    expect(builder()).not.toBeNull()
    expect(container.querySelector('[data-mermaid-viewport="true"]')).not.toBeNull()
    expect(container.querySelector('#srn-rendered-diagram')).not.toBeNull()
    // And the diagram that was rendered is the diagram the node holds.
    expect(mermaidRender).toHaveBeenCalled()
    expect(String(mermaidRender.mock.calls[mermaidRender.mock.calls.length - 1][1])).toContain('A --> B')
  })

  it('offers every editing control the form claims to have', async () => {
    await mountWith(src('graph TD', '  A["Start"]', '  B["End"]', '  A --> B'))
    for (const label of [
      'Flowchart direction',
      'Node 1: ID',
      'Node 1: Label',
      'Node 1: Shape',
      'Remove node (Node 1)',
      'Link 1: From',
      'Link 1: Line style',
      'Link 1: To',
      'Link 1: Label',
      'Remove link (Link 1)',
    ]) {
      expect([label, byLabel(label) !== null]).toEqual([label, true])
    }
    expect(buttonSaying('Add node')).toBeTruthy()
    expect(buttonSaying('Add link')).toBeTruthy()
  })

  /**
   * An unmapped `Icon type` falls through to a `<label>` holding its own NAME as
   * literal text, and both tsc (the prop admits any string) and an Icon-mocking
   * spec are blind to it. So the probe is the fallthrough itself: no label in
   * this pane may hold a glyph name, and the glyphs that should be here have to
   * have resolved to real `<svg>` elements.
   *
   * Searching the pane's TEXT for the names would be wrong in both directions —
   * "link" is this pane's own word for an edge, so it is present legitimately,
   * and the fallthrough label is what actually proves the miss.
   */
  it('resolves every glyph it renders, with no icon name falling through as text', async () => {
    await mountWith(src('graph TD', '  A["Start"]', '  B["End"]', '  A --> B'))
    const labelTexts = Array.from(container.querySelectorAll('label')).map((label) => label.textContent)
    for (const iconName of ['close', 'warning', 'add', 'link', 'arrow-right', 'tune']) {
      expect([iconName, labelTexts.includes(iconName)]).toEqual([iconName, false])
    }
    // Two remove buttons (one node, one edge... two nodes and one edge here), so
    // every one of them resolved to a glyph rather than a label.
    const removeButtons = Array.from(container.querySelectorAll('button[aria-label^="Remove "]'))
    expect(removeButtons.length).toBe(3)
    for (const button of removeButtons) {
      expect([button.getAttribute('aria-label'), button.querySelector('svg') !== null]).toEqual([
        button.getAttribute('aria-label'),
        true,
      ])
      expect(button.textContent).toBe('')
    }
  })

  it('resolves the warning glyph on the blocked state too', async () => {
    await mountWith(src('sequenceDiagram', '  U->>S: Request'))
    const banner = container.querySelector('[data-mermaid-graphical="blocked"]')
    expect(banner).not.toBeNull()
    expect(banner!.querySelector('svg')).not.toBeNull()
    expect(Array.from(banner!.querySelectorAll('label')).map((label) => label.textContent)).not.toContain('warning')
  })
})

describe('each visual action writes the source it claims to', () => {
  it('adds a node', async () => {
    await mountWith(src('graph TD', '  A["Start"]'))
    await click(buttonSaying('Add node'))
    expect(committedSource()).toBe(src('graph TD', '  A["Start"]', '  B[B]'))
    // And the new row is on screen, so the form reflects what it wrote.
    expect(byLabel('Node 2: ID')).not.toBeNull()
  })

  it('adds a link between the two most recent nodes', async () => {
    await mountWith(src('graph TD', '  A["Start"]', '  B["End"]'))
    await click(buttonSaying('Add link'))
    expect(committedSource()).toContain('A --> B')
    expect(byLabel('Link 1: From')).not.toBeNull()
  })

  it('changes a node label', async () => {
    await mountWith(src('graph TD', '  A["Start"]'))
    await typeInto(byLabel('Node 1: Label'), 'Kick off')
    await leave(byLabel('Node 1: Label'))
    expect(committedSource()).toContain('A["Kick off"]')
  })

  it('changes a node shape to each modelled shape', async () => {
    await mountWith(src('graph TD', '  A["Start"]'))
    for (const shape of Object.keys(MERMAID_FLOW_BRACKET_SHAPES)) {
      await choose(byLabel('Node 1: Shape'), shape)
      expect([shape, (byLabel('Node 1: Shape') as HTMLSelectElement).value]).toEqual([shape, shape])
    }
    // The last one chosen is in the source, in mermaid's own delimiters.
    await choose(byLabel('Node 1: Shape'), 'diamond')
    expect(committedSource()).toContain('A{"Start"}')
  })

  it('changes a link style to each modelled kind', async () => {
    await mountWith(src('graph TD', '  A["Start"]', '  B["End"]', '  A --> B'))
    const connectors = { normal: '-->', dotted: '-.->', thick: '==>', invisible: '~~~' }
    for (const [style, connector] of Object.entries(connectors)) {
      await choose(byLabel('Link 1: Line style'), style)
      expect(committedSource()).toContain(`A ${connector} B`)
    }
    await choose(byLabel('Link 1: Line style'), 'normal')
    await choose(byLabel('Link 1: End markers'), 'none')
    expect(committedSource()).toContain('A --- B')
  })

  it('changes the direction', async () => {
    await mountWith(src('graph TD', '  A["Start"]'))
    await choose(byLabel('Flowchart direction'), 'LR')
    expect(committedSource().split('\n')[0]).toBe('graph LR')
  })

  it('removes a node and the links that touched it', async () => {
    await mountWith(src('graph TD', '  A["Start"]', '  B["End"]', '  A --> B'))
    await click(byLabel('Remove node (Node 1)'))
    const source = committedSource()
    expect(source).not.toContain('A["Start"]')
    expect(source).not.toContain('-->')
    expect(source).toContain('B["End"]')
  })

  it('removes a link without touching its nodes', async () => {
    await mountWith(src('graph TD', '  A["Start"]', '  B["End"]', '  A --> B'))
    await click(byLabel('Remove link (Link 1)'))
    const source = committedSource()
    expect(source).toContain('A["Start"]')
    expect(source).toContain('B["End"]')
    expect(source).not.toContain('-->')
  })

  /**
   * Renaming a node used to leave its links pointing at an id that no longer
   * existed, and generation drops unknown links — so correcting a name DELETED
   * the connections, on screen, with nothing to say so.
   */
  it('keeps a link when its node is renamed', async () => {
    await mountWith(src('graph TD', '  A["Start"]', '  B["End"]', '  A -->|go| B'))
    await typeInto(byLabel('Node 1: ID'), 'Kickoff')
    await pressKey(byLabel('Node 1: ID'), 'Enter')
    const source = committedSource()
    expect(source).toContain('Kickoff["Start"]')
    expect(source).toContain('Kickoff -->|go| B')
  })
})

describe('a node id is committed once, when the user has finished typing it', () => {
  const THREE_NODES = src('graph TD', '  A["Start"]', '  B["End"]', '  C["Other"]', '  A --> B', '  C --> A')

  /**
   * THE defect, as measured in the running app with real key input before this
   * change: renaming B to `A2` while a node `A` exists. Every keystroke was a
   * committed rename, the keystroke that spelled `A` merged B into A, and the
   * next one took A's links along — `A2 --> A2`, `C --> A2`, node A unlinked.
   */
  it('renames B to A2 without passing through A', async () => {
    await mountWith(THREE_NODES)
    await typeKeyByKey(byLabel('Node 2: ID'), ['', 'A', 'A2'])
    // Nothing has reached the diagram yet: three keystrokes, no rename.
    expect(committedSource()).toBe(THREE_NODES)
    await pressKey(byLabel('Node 2: ID'), 'Enter')
    expect(committedSource()).toBe(
      src('graph TD', '  A["Start"]', '  A2["End"]', '  C["Other"]', '  A --> A2', '  C --> A'),
    )
    expect(idRefusal()).toBeNull()
  })

  it('commits when the field is left, too', async () => {
    await mountWith(THREE_NODES)
    await typeInto(byLabel('Node 2: ID'), 'Finish')
    await leave(byLabel('Node 2: ID'))
    expect(committedSource()).toContain('A --> Finish')
  })

  it('refuses an id another node has, says why, and puts the old id back', async () => {
    await mountWith(THREE_NODES)
    await typeInto(byLabel('Node 2: ID'), 'A')
    await pressKey(byLabel('Node 2: ID'), 'Enter')
    expect(committedSource()).toBe(THREE_NODES)
    expect(idField('Node 2: ID').value).toBe('B')
    expect(idRefusal()?.textContent).toBe('There is already a box called "A".')
    expect(idRefusal()?.getAttribute('role')).toBe('alert')
    try {
      await act(() => changeLanguage('pt-PT'))
      expect(idRefusal()?.textContent).toBe('Já existe uma caixa chamada «A».')
      expect(committedSource()).toBe(THREE_NODES)
    } finally {
      await act(() => changeLanguage('en-US'))
    }
  })

  it('refuses an id that only DIFFERS from another before it is sanitised', async () => {
    await mountWith(src('graph TD', '  a_b["One"]', '  B["Two"]', '  a_b --> B'))
    await typeInto(byLabel('Node 2: ID'), 'a-b')
    await leave(byLabel('Node 2: ID'))
    expect(committedSource()).toContain('a_b --> B')
    expect(idRefusal()?.textContent).toContain('a_b')
  })

  it('refuses an empty id rather than inventing one', async () => {
    await mountWith(THREE_NODES)
    await typeInto(byLabel('Node 3: ID'), '')
    await pressKey(byLabel('Node 3: ID'), 'Enter')
    expect(committedSource()).toBe(THREE_NODES)
    expect(idField('Node 3: ID').value).toBe('C')
    expect(idRefusal()?.textContent).toBe('An ID is required.')
  })

  it('shows the id as it was written, not as it was typed', async () => {
    await mountWith(THREE_NODES)
    await typeInto(byLabel('Node 2: ID'), 'my node')
    await pressKey(byLabel('Node 2: ID'), 'Enter')
    expect(committedSource()).toContain('A --> my_node')
    expect(idField('Node 2: ID').value).toBe('my_node')
  })

  it('drops what was typed on Escape, and leaving the field then changes nothing', async () => {
    await mountWith(THREE_NODES)
    await typeInto(byLabel('Node 2: ID'), 'A')
    await pressKey(byLabel('Node 2: ID'), 'Escape')
    expect(idField('Node 2: ID').value).toBe('B')
    await leave(byLabel('Node 2: ID'))
    expect(committedSource()).toBe(THREE_NODES)
    expect(idRefusal()).toBeNull()
  })

  it('takes the refusal away with the next change that lands', async () => {
    await mountWith(THREE_NODES)
    await typeInto(byLabel('Node 2: ID'), 'A')
    await pressKey(byLabel('Node 2: ID'), 'Enter')
    expect(idRefusal()).not.toBeNull()
    await typeInto(byLabel('Node 2: Label'), 'Finish line')
    await leave(byLabel('Node 2: Label'))
    expect(idRefusal()).toBeNull()
  })
})

describe('removing a link keeps numbered link styles on the links they styled', () => {
  /**
   * Measured in the running app before this change: removing the first link of
   * this diagram left `linkStyle 1` pointing past the end of the list, and
   * mermaid stopped drawing the whole diagram with `Cannot set properties of
   * undefined (setting 'style')`.
   */
  it('renumbers the style that followed the removed link', async () => {
    await mountWith(src('flowchart LR', '  A --> B', '  B --> C', '  linkStyle 1 stroke:#f00,stroke-width:4px'))
    await click(byLabel('Remove link (Link 1)'))
    const source = committedSource()
    expect(source).toContain('B --> C')
    expect(source).not.toContain('A --> B')
    expect(source).toContain('linkStyle 0 stroke:#f00,stroke-width:4px')
    expect(source).not.toContain('linkStyle 1')
  })

  it('removes the style with the link when it styled nothing else', async () => {
    await mountWith(src('flowchart LR', '  A --> B', '  B --> C', '  linkStyle 0 stroke:#f00'))
    await click(byLabel('Remove link (Link 1)'))
    expect(committedSource()).not.toContain('linkStyle')
  })

  it('does the same when links go because their node was removed', async () => {
    await mountWith(src('flowchart LR', '  A --> B', '  B --> C', '  C --> D', '  linkStyle 2 stroke:#f00'))
    // Node A takes link 0 with it; the styled link, C --> D, moves from 2 to 1.
    await click(byLabel('Remove node (Node 1)'))
    const source = committedSource()
    expect(source).toContain('C --> D')
    expect(source).toContain('linkStyle 1 stroke:#f00')
  })
})

it('relocalizes an unsafe rewrite warning while retaining the technical details', async () => {
  const diagram = src('flowchart LR', '  A[Start]')
  await mountWith(diagram)
  await typeInto(byLabel('Node 1: Label'), '`code`')
  await leave(byLabel('Node 1: Label'))
  expect(idRefusal()?.textContent).toBe('The proposed edit would change other parts of the diagram.')
  const details = idRefusal()?.parentElement?.querySelector('details')
  expect(details?.querySelector('pre')?.textContent).toContain('label of A:')
  const diagnostic = details?.querySelector('pre')?.textContent
  try {
    await act(() => changeLanguage('pt-PT'))
    expect(idRefusal()?.textContent).toBe('A alteração proposta afetaria outras partes do diagrama.')
    expect(details?.querySelector('pre')?.textContent).toBe(diagnostic)
    expect(committedSource()).toBe(diagram)
  } finally {
    await act(() => changeLanguage('en-US'))
  }
})

it('relocalizes a box editing warning for a source declaration', async () => {
  const diagram = src('flowchart TD', '  A@{ shape: cyl } --> B')
  await mountWith(diagram)
  await choose(byLabel('Node 1: Shape'), 'diamond')
  expect(idRefusal()?.textContent).toBe('Line 2: "A" uses an @{ … } declaration. Edit this box in the source.')
  try {
    await act(() => changeLanguage('pt-PT'))
    expect(idRefusal()?.textContent).toBe('Linha 2: «A» usa uma declaração @{ … }. Edite esta caixa no código-fonte.')
    expect(committedSource()).toBe(diagram)
  } finally {
    await act(() => changeLanguage('en-US'))
  }
})

it('relocalizes a group removal diagnostic and preserves its source line and diagram', async () => {
  const diagram = src('flowchart TB', '  subgraph one', '    a', '  end', '  one --> z')
  await mountWith(diagram)
  await click(byLabel('Remove group one'))
  expect(idRefusal()?.textContent).toBe('Line 5: A link goes to or from the group "one"; remove that link first.')
  try {
    await act(() => changeLanguage('pt-PT'))
    expect(idRefusal()?.textContent).toBe(
      'Linha 5: Há uma ligação de ou para o grupo «one». Remova primeiro essa ligação.',
    )
    expect(committedSource()).toBe(diagram)
  } finally {
    await act(() => changeLanguage('en-US'))
  }
})

describe('a template does not replace somebody’s diagram without being asked twice', () => {
  const OWN = src('graph TD', '  X["My own diagram"] --> Y["Do not lose me"]')
  const templatePicker = () => byLabel('Insert a template diagram')
  const pick = async (trigger: Element | null, id: string) => {
    await click(trigger)
    await click(
      document.querySelector(
        '[data-template-group="' + { 'org-chart': 'Hierarchy', sequence: 'Systems', flowchart: 'Flows' }[id] + '"]',
      ),
    )
    await click(document.querySelector('[data-template="' + id + '"]'))
  }

  it('searches across categories and applies a radar chart without opening other groups', async () => {
    await mountWith('')
    await click(templatePicker())
    expect(document.querySelectorAll('[data-template-group]')).toHaveLength(5)
    expect(document.querySelector('[data-template="radar"]')).toBeNull()
    const gallery = document.querySelector('[data-template-group="Charts"]')!.closest('[role="dialog"]')!
    await typeInto(gallery.querySelector('input[type="search"]'), 'radar')
    expect(document.querySelectorAll('[data-template]')).toHaveLength(1)
    await click(document.querySelector('[data-template="radar"]'))
    expect(committedSource()).toContain('radar-beta')
  })

  it('asks first, and changes nothing until it is answered', async () => {
    await mountWith(OWN)
    await pick(templatePicker(), 'org-chart')
    expect(committedSource()).toBe(OWN)
    expect(templateConfirmation()?.textContent).toContain('Org chart')
    expect(templateConfirmation()?.textContent).toContain('discards the current source')
  })

  it('updates the visible template confirmation while keeping the pending template and authored source', async () => {
    await mountWith(OWN)
    const templatePickerElement = templatePicker()
    await pick(templatePickerElement, 'org-chart')
    const confirmation = templateConfirmation()
    expect(confirmation?.querySelector('strong')?.textContent).toBe('Org chart')
    try {
      await act(() => changeLanguage('pt-PT'))
      expect(byLabel('Inserir um modelo de diagrama')).toBe(templatePickerElement)
      expect(templateConfirmation()).toBe(confirmation)
      expect(confirmation?.querySelector('strong')?.textContent).toBe('Organograma')
      expect(confirmation?.textContent).toContain('Substituir este diagrama')
      expect(committedSource()).toBe(OWN)
      expect(buttonSaying('Manter o meu diagrama')).not.toBeNull()
      await click(buttonSaying('Substituir o meu diagrama'))
      expect(committedSource()).toContain('ENG["Engenharia"]')
      expect(committedSource()).toContain('CEO --> CTO')
      expect(templateConfirmation()).toBeNull()
    } finally {
      await act(() => changeLanguage('en-US'))
    }
    expect(committedSource()).toContain('ENG["Engenharia"]')
    await pick(templatePickerElement, 'sequence')
    expect(templateConfirmation()).toBeNull()
    expect(committedSource()).toContain('U->>S: Request')
  })

  it('keeps the diagram on "Keep my diagram"', async () => {
    await mountWith(OWN)
    await pick(templatePicker(), 'org-chart')
    await click(buttonSaying('Keep my diagram'))
    expect(committedSource()).toBe(OWN)
    expect(templateConfirmation()).toBeNull()
  })

  it('replaces it on the confirmed second action', async () => {
    await mountWith(OWN)
    await pick(templatePicker(), 'org-chart')
    await click(buttonSaying('Replace my diagram'))
    expect(committedSource()).toContain('CEO["CEO"]')
    expect(committedSource()).not.toContain('Do not lose me')
    expect(templateConfirmation()).toBeNull()
  })

  it('does not ask over a starter diagram nobody has edited', async () => {
    // The source a freshly inserted block holds.
    await mountWith('graph TD\n  A[Start] --> B{Decision}\n  B -->|Yes| C[OK]\n  B -->|No| D[Rethink]')
    await pick(templatePicker(), 'sequence')
    expect(templateConfirmation()).toBeNull()
    expect(committedSource()).toContain('sequenceDiagram')
    // Nor from one untouched template to another.
    await pick(templatePicker(), 'org-chart')
    expect(templateConfirmation()).toBeNull()
    expect(committedSource()).toContain('CEO["CEO"]')
  })

  it('does not ask over an empty diagram', async () => {
    await mountWith('')
    await pick(templatePicker(), 'flowchart')
    expect(templateConfirmation()).toBeNull()
    expect(committedSource()).toContain('B{"Decision"}')
  })
})

describe('a visual edit never silently destroys hand-written source', () => {
  /**
   * The reported case, end to end. Before this work, ONE click on "Add node"
   * over this exact source produced
   *   graph TD / A["Start"] / B["Decide"] / C["C"] / A --> B
   * — the comment gone, the decision rhombus flattened to a box, and no warning
   * anywhere, because the parse had "succeeded".
   */
  it('keeps a comment and a decision shape through an Add node', async () => {
    await mountWith(src('%% quarterly plan — do not delete', 'graph TD', '  A["Start"]', '  B{"Decide"}', '  A --> B'))
    await click(buttonSaying('Add node'))
    const source = committedSource()
    expect(source).toContain('%% quarterly plan — do not delete')
    expect(source).toContain('B{"Decide"}')
    expect(source).toContain('C[C]')
    expect(source).toContain('A --> B')
  })

  it('keeps YAML frontmatter through a visual edit', async () => {
    await mountWith(src('---', 'title: Release flow', '---', 'graph TD', '  A["Start"]'))
    await click(buttonSaying('Add node'))
    expect(committedSource().startsWith(src('---', 'title: Release flow', '---', 'graph TD'))).toBe(true)
  })

  it('keeps styling statements and shows the class on its node', async () => {
    await mountWith(src('graph TD', '  A["Start"]', '  B["End"]', '  A --> B', 'classDef hot fill:#f99', 'class A hot'))
    expect(byLabel('Node 1: ID')?.closest('fieldset')?.querySelector('summary')?.textContent).toContain('hot')

    await click(buttonSaying('Add node'))
    const source = committedSource()
    expect(source).toContain('classDef hot fill:#f99')
    expect(source).toContain('class A hot')
  })

  it('removes the class assignment when its node is deleted', async () => {
    await mountWith(src('graph TD', '  A["Start"]', '  B["End"]', '  A --> B', 'class A hot'))
    await click(byLabel('Remove node (Node 1)'))
    expect(committedSource()).not.toContain('class A hot')
  })
})

describe('what the builder cannot model, it refuses to touch', () => {
  const SEQUENCE = src('sequenceDiagram', '  participant U as User', '  participant S as Server', '  U->>S: Request')

  it('renders no editing control at all over a sequence diagram', async () => {
    await mountWith(SEQUENCE)
    expect(builder()).toBeNull()
    expect(blockedBuilder()).not.toBeNull()
    // Not one control that could write the source exists in this state. The
    // builder used to render the full form seeded from an EMPTY model, so one
    // click replaced the whole diagram.
    expect(buttonSaying('Add node')).toBeUndefined()
    expect(buttonSaying('Add link')).toBeUndefined()
    expect(byLabel('Flowchart direction')).toBeNull()
    expect(byLabel('Node 1: ID')).toBeNull()
  })

  it('names the diagram type and what it supports, in the UI', async () => {
    await mountWith(SEQUENCE)
    const text = blockedBuilder()!.textContent ?? ''
    expect(blockedBuilder()?.querySelector('code')?.textContent).toBe('sequence')
    expect(text).toContain('flowchart')
    const blockers = container.querySelector('[data-mermaid-blockers="true"]')
    expect(blockers!.textContent).toBeTruthy()
  })

  it('relocalizes a read failure while preserving parser details and diagram source', async () => {
    const invalid = src('flowchart LR', '  A -->')
    await mountWith(invalid)
    const blocker = blockedBuilder()?.querySelector('[data-mermaid-blockers]')
    const details = blockedBuilder()?.querySelector('details')
    const originalDetail = details?.querySelector('pre')?.textContent
    expect(blocker?.textContent).toBe('Line 2: Mermaid does not expect the text to end here.')
    expect(details?.querySelector('summary')?.textContent).toBe('Technical details')
    expect(details?.open).toBe(false)
    expect(originalDetail).toBeTruthy()

    details!.open = true
    try {
      await act(() => changeLanguage('pt-PT'))
      expect(blocker?.textContent).toBe('Linha 2: O Mermaid não espera que o texto termine aqui.')
      expect(details?.querySelector('summary')?.textContent).toBe('Detalhes técnicos')
      expect(details?.querySelector('pre')?.textContent).toBe(originalDetail)
      expect(details?.open).toBe(true)
      expect(committedSource()).toBe(invalid)
      expect(builder()).toBeNull()
    } finally {
      await act(() => changeLanguage('en-US'))
    }
  })

  it('relocalizes a built-in source rule with its link index and line number', async () => {
    const valid = src('flowchart LR', '  A --> B')
    const baseline = await inspectMermaidFlowchart(valid)
    if (!baseline.ok) {
      throw new Error('Expected the baseline flowchart to be readable')
    }

    const oracle = jest.requireActual<typeof import('./MermaidOracle')>('./MermaidOracle')
    const diagnostic = await oracle.inspectMermaidFlowchart(src(valid, '  linkStyle 5 stroke:red'), async () => ({
      ok: true,
      reading: baseline.reading,
    }))
    if (diagnostic.ok) {
      throw new Error('Expected the invalid linkStyle to be refused')
    }

    container = document.body.appendChild(document.createElement('div'))
    root = createRoot(container)
    await act(() => root.render(<MermaidFlowDiagnosticMessage diagnostic={diagnostic} />))
    const warning = container.querySelector('[data-mermaid-blockers]')
    expect(warning?.textContent).toBe('Line 3: linkStyle 5 refers to a link that does not exist.')

    try {
      await act(() => changeLanguage('fr'))
      expect(warning?.textContent).toBe('Ligne 3 : linkStyle 5 désigne un lien inexistant.')
    } finally {
      await act(() => changeLanguage('en-US'))
    }
  })

  it('edits multiline labels in the corporate chart and keeps its other statements', async () => {
    await mountWith(COMPLEX_CORPORATE_FLOW)
    const minority = Array.from(builder()!.querySelectorAll('textarea')).find(
      (field) => field.value === 'Minority Shareholders\n<50% voting power',
    )
    expect(minority).toBeDefined()
    await typeInto(minority!, 'Minority Shareholders\nBelow 50% of votes')
    expect(committedSource()).toBe(COMPLEX_CORPORATE_FLOW)
    await leave(minority!)
    const updated = committedSource()
    expect(updated).toContain('Below 50% of votes')
    expect(updated).toContain('theme: dark')
    expect(updated).toContain('classDef director')
    expect(updated).toContain('subgraph PctShareholders')
    expect(updated).toContain('SH1 -.-> P1')
  })

  it('cannot replace the diagram without an explicit confirmation', async () => {
    await mountWith(SEQUENCE)
    await click(buttonSaying('Replace it with a new flowchart'))
    // Step one changes NOTHING. It only asks.
    expect(committedSource()).toBe(SEQUENCE)
    expect(container.textContent).toContain('discards the current source')

    // And the way out is offered beside the way through.
    await click(buttonSaying('Keep my diagram'))
    expect(committedSource()).toBe(SEQUENCE)
    expect(blockedBuilder()).not.toBeNull()
  })

  it('replaces only on the confirmed second action', async () => {
    await mountWith(SEQUENCE)
    await click(buttonSaying('Replace it with a new flowchart'))
    await click(buttonSaying('Discard and start a flowchart'))
    expect(committedSource()).toBe(src('graph TD', '  A["A"]'))
    // And the form is now live on the new flowchart.
    expect(builder()).not.toBeNull()
    expect(byLabel('Node 1: ID')).not.toBeNull()
  })

  it('still renders the diagram beside the refusal, so the user can see it', async () => {
    await mountWith(SEQUENCE)
    await settlePreview()
    expect(container.querySelector('#srn-rendered-diagram')).not.toBeNull()
  })
})

describe('the round trip runs both ways', () => {
  it('reflects a source edit made outside the builder', async () => {
    await mountWith(src('graph TD', '  A["Start"]'))
    expect(byLabel('Node 2: ID')).toBeNull()
    await click(buttonSaying('Add node'))
    const ownSource = committedSource()

    await act(async () => {
      editor?.update(
        () => {
          const node = $getNodeByKey(mermaidKey)
          if ($isMermaidNode(node)) {
            node.setCode(src('graph LR', '  A["Start"]', '  Z{"Ship?"}', '  A -.->|maybe| Z'))
          }
        },
        { discrete: true },
      )
      await Promise.resolve()
    })

    expect((byLabel('Flowchart direction') as HTMLSelectElement).value).toBe('LR')
    expect((byLabel('Node 2: ID') as HTMLInputElement).value).toBe('Z')
    expect((byLabel('Node 2: Label') as HTMLInputElement).value).toBe('Ship?')
    expect((byLabel('Node 2: Shape') as HTMLSelectElement).value).toBe('diamond')
    expect((byLabel('Link 1: Line style') as HTMLSelectElement).value).toBe('dotted')
    expect((byLabel('Link 1: Label') as HTMLInputElement).value).toBe('maybe')
    // Undo may return to a source previously emitted by the form after an external edit.
    await act(async () => {
      editor?.update(
        () => {
          const node = $getNodeByKey(mermaidKey)
          if ($isMermaidNode(node)) {
            node.setCode(ownSource)
          }
        },
        { discrete: true },
      )
    })
    expect(byLabel('Node 2: ID')).toHaveProperty('value', 'B')
  })

  it('blocks when a source edit turns the diagram into one it cannot model', async () => {
    await mountWith(src('graph TD', '  A["Start"]'))
    expect(builder()).not.toBeNull()
    await act(async () => {
      editor?.update(
        () => {
          const node = $getNodeByKey(mermaidKey)
          if ($isMermaidNode(node)) {
            node.setCode(src('gantt', '  title Roadmap'))
          }
        },
        { discrete: true },
      )
      await Promise.resolve()
    })
    expect(builder()).toBeNull()
    expect(blockedBuilder()?.querySelector('code')?.textContent).toBe('gantt')
  })

  it('names every modelled shape in the picker, from the shared list', async () => {
    await mountWith(src('graph TD', '  A["Start"]'))
    const options = Array.from((byLabel('Node 1: Shape') as HTMLSelectElement).options)
    expect(options.map((option) => option.value)).toEqual(Object.keys(MERMAID_FLOW_BRACKET_SHAPES))
  })
})
