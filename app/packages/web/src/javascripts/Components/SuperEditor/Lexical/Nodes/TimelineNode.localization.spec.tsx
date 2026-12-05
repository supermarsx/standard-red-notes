import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { createHeadlessEditor } from '@lexical/headless'
import { $getNodeByKey, $getRoot, type LexicalEditor } from 'lexical'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { TimelineBlock } from '../../Plugins/Blocks/Timeline'
import {
  $createTimelineNode,
  $isTimelineNode,
  TimelineComponent,
  TimelineNode,
  type TimelineData,
} from './TimelineNode'

let mockEditor: LexicalEditor
jest.mock('@lexical/react/LexicalComposerContext', () => ({ useLexicalComposerContext: () => [mockEditor] }))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const makeEditor = () =>
  createHeadlessEditor({
    namespace: 'localized-embedded-timeline',
    nodes: [TimelineNode],
    onError: (error) => {
      throw error
    },
  })

it('relocalizes live controls, dates and numbers without rewriting the widget or its draft inputs', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  mockEditor = makeEditor()
  const data: TimelineData = {
    version: 1,
    title: 'Release notes',
    items: [
      { id: 'release', label: 'Author label', start: '2026-03-04', end: '2026-03-06', color: '#ef4444' },
      { id: 'step', label: 'Sequence', start: '12345.5', end: 12346 },
    ],
  }
  let nodeKey = ''
  mockEditor.update(
    () => {
      const node = $createTimelineNode(data)
      $getRoot().append(node)
      nodeKey = node.getKey()
    },
    { discrete: true },
  )
  const edit = jest.spyOn(mockEditor, 'update')
  const readNode = <Value,>(read: (node: TimelineNode) => Value): Value =>
    mockEditor.getEditorState().read(() => {
      const node = $getNodeByKey(nodeKey)
      if (!$isTimelineNode(node)) {
        throw new Error('Expected the timeline block')
      }
      return read(node)
    })
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)

  try {
    await act(async () => root.render(<TimelineComponent data={data} nodeKey={nodeKey} />))
    const title = container.querySelector<HTMLInputElement>('input[aria-label="Timeline title"]')
    expect(title?.value).toBe('Release notes')
    act(() => {
      if (title) {
        title.focus()
        title.value = 'Draft release notes'
      }
    })
    const plainBefore = readNode((node) => node.getTextContent())

    await act(() => changeLanguage('fr'))
    expect(container.querySelector('input[aria-label="Titre de la chronologie"]')).toBe(title)
    expect(document.activeElement).toBe(title)
    expect(title?.value).toBe('Draft release notes')
    expect(container.querySelector<HTMLInputElement>('input[aria-label="Début (date ou nombre)"]')?.value).toBe(
      '2026-03-04',
    )
    expect(container.querySelector('button[aria-label="Supprimer l’élément"]')).not.toBeNull()
    expect(container.textContent).toContain('mars')
    expect(container.textContent).toContain(new Intl.NumberFormat('fr').format(12345.5))
    expect(edit).not.toHaveBeenCalled()
    expect(readNode((node) => node.getData())).toEqual(data)
    expect(readNode((node) => node.getTextContent())).toBe(plainBefore)

    const add = [...container.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Ajouter un élément',
    )
    expect(add).toBeDefined()
    await act(async () => add?.click())
    expect(readNode((node) => node.getData().items.map(({ label }) => label))).toEqual([
      'Author label',
      'Sequence',
      'Nouvel élément',
    ])

    await act(() => changeLanguage('ar'))
    expect(container.querySelector('input[aria-label="الانتهاء (تاريخ أو رقم)"]')).not.toBeNull()
    expect(container.textContent).toContain('Author label')
  } finally {
    act(() => root.unmount())
    container.remove()
    edit.mockRestore()
    await changeLanguage('en-US')
  }
})

it('inserts a timeline with a title from the active locale', async () => {
  initializeI18n()
  await changeLanguage('pt-PT')
  const editor = makeEditor()
  try {
    editor.update(() => TimelineBlock.onSelect(editor), { discrete: true })
    expect(editor.getEditorState().toJSON().root.children[0]).toMatchObject({
      type: 'timeline',
      data: { title: 'Cronologia', items: [] },
    })
  } finally {
    await changeLanguage('en-US')
  }
})

it('preserves numeric bounds when fields are left unchanged and saves an actual edit', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  mockEditor = makeEditor()
  const data = {
    version: 1,
    title: 'Release notes',
    items: [{ id: 'release', label: 'Author label', start: 5, end: 9 }],
  }
  let nodeKey = ''
  mockEditor.update(
    () => {
      const node = $createTimelineNode(data)
      $getRoot().append(node)
      nodeKey = node.getKey()
    },
    { discrete: true },
  )
  const edit = jest.spyOn(mockEditor, 'update')
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)

  try {
    await act(async () => root.render(<TimelineComponent data={data} nodeKey={nodeKey} />))
    for (const input of container.querySelectorAll<HTMLInputElement>('input:not([type="color"])')) {
      act(() => {
        input.focus()
        input.blur()
      })
    }
    expect(edit).not.toHaveBeenCalled()
    expect(mockEditor.getEditorState().toJSON().root.children[0]).toMatchObject({ data })

    const end = container.querySelector<HTMLInputElement>('input[aria-label="End (date or number)"]')
    expect(end?.value).toBe('9')
    await act(async () => {
      if (end) {
        end.focus()
        end.value = '10'
        end.blur()
      }
    })
    expect(edit).toHaveBeenCalledTimes(1)
    expect(mockEditor.getEditorState().toJSON().root.children[0]).toMatchObject({
      data: { ...data, items: [{ ...data.items[0], end: '10' }] },
    })
  } finally {
    act(() => root.unmount())
    container.remove()
    edit.mockRestore()
  }
})
