import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import type { BlockPickerOption } from './BlockPickerOption'
import BlockPickerMenuPlugin from './BlockPickerPlugin'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const mockEditor = { dispatchCommand: jest.fn() }
let mockSearch: (query: string) => void
let mockOptions: BlockPickerOption[]
let mockRenderOptions = false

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
    if (!mockRenderOptions) {
      return null
    }
    const { BlockPickerMenuItem } = jest.requireActual('./BlockPickerMenuItem')
    return (
      <ul>
        {options.map((option, index) => (
          <BlockPickerMenuItem
            key={option.key}
            option={option}
            index={index}
            isSelected={false}
            onMouseEnter={() => undefined}
            onClick={() => option.onSelect('')}
          />
        ))}
      </ul>
    )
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
    await act(() => mockSearch('сворачиваемый блок'.normalize('NFD')))
    expect(mockOptions.map((option) => option.key)).toContain('Collapsible')
    await act(() => mockSearch('accordion'))
    expect(mockOptions.map((option) => option.key)).toContain('Collapsible')
  } finally {
    act(() => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})

it('updates the title of a table dialog opened from the slash picker when the language changes', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)

  try {
    await act(() => root.render(<BlockPickerMenuPlugin />))
    await act(() => mockOptions.find((option) => option.key === 'Table')!.onSelect(''))
    const dialog = document.querySelector('[role="dialog"][aria-labelledby]')!
    const title = document.getElementById(dialog.getAttribute('aria-labelledby')!)
    const columns = dialog.querySelector('input[type="number"]')
    expect(title?.textContent).toBe('Insert Table')
    await act(() => changeLanguage('zh-CN'))
    expect(title?.textContent).toBe('插入表格')
    expect(columns).not.toBeNull()
    expect(dialog.querySelector('input[type="number"]')).toBe(columns)
    await act(() => mockSearch('表格'))
    expect(mockOptions.map((option) => option.key)).toContain('Table')
  } finally {
    await act(() => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})

it('localizes generated suggestions without changing their identity or numeric action values', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  const suggestion = (label: string) =>
    [...container.querySelectorAll('[role="option"]')].find((item) => item.textContent?.includes(label))
  mockRenderOptions = true
  try {
    await act(() => root.render(<BlockPickerMenuPlugin />))
    await act(() => mockSearch('3x5'))
    const table = suggestion('3 × 5 Table')
    expect(table).toBeDefined()

    await act(() => changeLanguage('ar'))
    const numbers = new Intl.NumberFormat('ar')
    const translatedTable = `جدول (${numbers.format(3)} × ${numbers.format(5)})`
    expect(suggestion(translatedTable)).toBe(table)
    await act(() => mockSearch('٣×٥'))
    expect(suggestion(translatedTable)).toBe(table)
    expect(mockOptions[0].key).toBe('3x5 Table')

    await act(() => mockSearch('١٢'))
    const password = suggestion(`إنشاء كلمة مرور آمنة تشفيريًا بالطول التالي: ${numbers.format(12)}`)
    expect(password).toBeDefined()
    await act(() => password?.dispatchEvent(new MouseEvent('click', { bubbles: true })))
    expect(mockEditor.dispatchCommand).toHaveBeenLastCalledWith(expect.anything(), '12')
  } finally {
    act(() => root.unmount())
    mockRenderOptions = false
    container.remove()
    await changeLanguage('en-US')
  }
})
