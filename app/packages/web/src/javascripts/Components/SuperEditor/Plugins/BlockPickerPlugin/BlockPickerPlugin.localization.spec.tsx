import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import type { BlockPickerOption } from './BlockPickerOption'
import BlockPickerMenuPlugin from './BlockPickerPlugin'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const mockEditor = {}
let mockSearch: (query: string) => void
let mockOptions: BlockPickerOption[]

jest.mock('@lexical/react/LexicalComposerContext', () => ({ useLexicalComposerContext: () => [mockEditor] }))
jest.mock('@lexical/react/LexicalTypeaheadMenuPlugin', () => ({
  ...jest.requireActual('@lexical/react/LexicalTypeaheadMenuPlugin'),
  useBasicTypeaheadTriggerMatch: () => () => null,
  LexicalTypeaheadMenuPlugin: ({
    onQueryChange,
    options,
  }: {
    onQueryChange: (query: string) => void
    options: BlockPickerOption[]
  }) => {
    mockSearch = onQueryChange
    mockOptions = options
    return null
  },
}))
jest.mock('@/Components/ApplicationProvider', () => ({
  useApplication: () => ({ isNativeMobileWeb: () => false }),
}))

it('matches a displayed Kanban name after a language switch and continues to accept the original name', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  const kanban = () => mockOptions.find((option) => option.title === 'Kanban Board')
  try {
    await act(() => root.render(<BlockPickerMenuPlugin />))
    await act(() => mockSearch('quadro'))
    expect(kanban()).toBeUndefined()
    await act(() => changeLanguage('pt-PT'))
    expect(kanban()?.key).toBe('Kanban Board')
    await act(() => mockSearch('kanban board'))
    expect(kanban()?.key).toBe('Kanban Board')
    await act(() => mockSearch('['))
    expect(kanban()).toBeUndefined()
  } finally {
    act(() => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})

it('matches page breaks and shipment tracking by their current localized names', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)

  try {
    await act(() => root.render(<BlockPickerMenuPlugin />))
    await act(() => mockSearch('saut de page'))
    expect(mockOptions).toHaveLength(0)
    await act(() => changeLanguage('fr'))
    expect(mockOptions.map((option) => option.key)).toContain('Page break')
    await act(() => mockSearch('suivi de colis'))
    expect(mockOptions.map((option) => option.key)).toContain('Shipment Tracking')
    await act(() => changeLanguage('ru'))
    expect(mockOptions).toHaveLength(0)
    await act(() => mockSearch('разрыв страницы'))
    expect(mockOptions.map((option) => option.key)).toContain('Page break')
  } finally {
    act(() => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})

it('finds the collapsible block by its localized name without changing the catalog identity', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)

  try {
    await act(() => root.render(<BlockPickerMenuPlugin />))
    await act(() => mockSearch('сворачиваемый блок'))
    expect(mockOptions).toHaveLength(0)
    await act(() => changeLanguage('ru'))
    expect(mockOptions.map((option) => option.key)).toContain('Collapsible')
    await act(() => mockSearch('accordion'))
    expect(mockOptions.map((option) => option.key)).toContain('Collapsible')
  } finally {
    act(() => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})
