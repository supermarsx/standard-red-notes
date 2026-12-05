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
