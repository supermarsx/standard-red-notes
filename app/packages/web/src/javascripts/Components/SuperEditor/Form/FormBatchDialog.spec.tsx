/** @jest-environment jsdom */
import { act, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { createEditor } from 'lexical'
import { NoteType, type SNNote } from '@standardnotes/snjs'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { getFullNoteText } from '@/Utils/Items/rehydrateLazyDecryptedNote'
import { FormBatchDialog } from './FormBatchDialog'

const mockForm = { uuid: 'form', title: 'Form' }
const mockSource = { uuid: 'source', title: 'Source', noteType: NoteType.Spreadsheet }
const mockApplication = {
  items: {
    findItem: (id: string) => [mockForm, mockSource].find((item) => item.uuid === id),
    getItems: () => [mockSource],
  },
  isAuthorizedToRenderItem: () => true,
  sessions: { getUser: () => undefined },
}

jest.mock('@/Components/ApplicationProvider', () => ({ useApplication: () => mockApplication }))
jest.mock('@/Utils/Items/rehydrateLazyDecryptedNote', () => ({ getFullNoteText: jest.fn() }))
jest.mock('@/Components/Modal/ModalOverlay', () => ({
  __esModule: true,
  default: ({ children }: { children: ReactNode }) => children,
}))
jest.mock('@/Components/Modal/Modal', () => ({
  __esModule: true,
  default: ({
    children,
    actions,
  }: {
    children: ReactNode
    actions: { label: string; type: string; disabled?: boolean; onClick: () => void }[]
  }) => (
    <>
      {children}
      {actions.map(({ label, type, disabled, onClick }) => (
        <button key={type} type="button" disabled={disabled} onClick={onClick}>
          {label}
        </button>
      ))}
    </>
  ),
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('explains duplicate worksheet headings and updates the existing error when the language changes', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  jest.mocked(getFullNoteText).mockResolvedValue(
    JSON.stringify({
      sheets: [{ name: 'Data', rows: [{ cells: [{ value: 'Group' }, { value: 'group' }] }] }],
    }),
  )

  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  try {
    await act(() =>
      root.render(<FormBatchDialog note={mockForm as SNNote} editor={createEditor()} close={jest.fn()} />),
    )
    const source = host.querySelector('select')!
    await act(async () => {
      source.value = 'note:source'
      source.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await act(() => {
      const download = [...host.querySelectorAll('button')].find((button) => button.textContent === 'Download PDFs')
      expect(download?.disabled).toBe(false)
      download?.click()
    })
    expect(host.querySelector('[role="alert"]')?.textContent).toBe(
      'Use a different name for each column in the first row.',
    )
    await act(() => changeLanguage('pt-PT'))
    expect(host.querySelector('[role="alert"]')?.textContent).toBe(
      'Use um nome diferente para cada coluna na primeira linha.',
    )
    expect(source.value).toBe('note:source')
  } finally {
    await act(() => root.unmount())
    host.remove()
    await changeLanguage('en-US')
  }
})
