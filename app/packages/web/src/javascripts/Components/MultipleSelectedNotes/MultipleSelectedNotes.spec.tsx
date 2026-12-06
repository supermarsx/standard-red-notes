/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { WebApplication } from '@/Application/WebApplication'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import MultipleSelectedNotes from './MultipleSelectedNotes'

jest.mock('../ChangeEditor/ChangeMultipleButton', () => () => null)
jest.mock('../NotesOptions/NotesOptionsPanel', () => () => null)
jest.mock('../KeyboardServiceProvider', () => ({
  useKeyboardService: () => ({ keyboardShortcutForCommand: () => undefined }),
}))
jest.mock('@/Hooks/useMediaQuery', () => ({
  ...jest.requireActual('@/Hooks/useMediaQuery'),
  useMediaQuery: () => false,
}))

it('keeps the pin and cancel actions available while the bulk selection changes language', async () => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  initializeI18n()
  await changeLanguage('en-US')

  const togglePinSelectedNotes = jest.fn()
  const cancelMultipleSelection = jest.fn()
  const application = {
    itemListController: { cancelMultipleSelection },
    notesController: {
      selectedNotes: [{ pinned: false }, { pinned: false }],
      selectedNotesCount: 12345,
      togglePinSelectedNotes,
    },
  } as unknown as WebApplication
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)

  try {
    act(() => root.render(<MultipleSelectedNotes application={application} />))
    const heading = container.querySelector('h1')
    const pin = container.querySelector<HTMLButtonElement>('[aria-label="Pin selected notes"]')
    const cancel = [...container.querySelectorAll('button')].find(
      (button) => button.textContent === 'Cancel multiple selection',
    )
    expect(heading?.textContent).toBe('Selected notes: 12,345')
    expect(pin).not.toBeNull()
    expect(cancel).toBeDefined()

    await act(() => changeLanguage('pt-PT'))
    expect(heading?.textContent).toBe(`Notas selecionadas: ${new Intl.NumberFormat('pt-PT').format(12345)}`)
    expect(pin?.getAttribute('aria-label')).toBe('Fixar notas selecionadas')
    expect(cancel?.textContent).toBe('Cancelar seleção múltipla')
    act(() => {
      pin?.click()
      cancel?.click()
    })
    expect(togglePinSelectedNotes).toHaveBeenCalledTimes(1)
    expect(cancelMultipleSelection).toHaveBeenCalledTimes(1)
  } finally {
    act(() => root.unmount())
    container.remove()
  }
})
