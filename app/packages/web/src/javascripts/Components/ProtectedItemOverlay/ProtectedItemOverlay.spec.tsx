/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { initializeI18n } from '@/Internationalization/i18n'
import ProtectedItemOverlay from './ProtectedItemOverlay'

jest.mock('../NoteGroupView/MobileItemsListButton', () => () => null)
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('updates the protected note and file instructions as the active language changes', async () => {
  const i18n = initializeI18n()
  await i18n.changeLanguage('en')
  const element = document.createElement('div')
  const root = createRoot(element)
  const props = { showAccountMenu: jest.fn(), onViewItem: jest.fn(), hasProtectionSources: true, hasAppPasscode: true }
  try {
    await act(async () => root.render(<ProtectedItemOverlay {...props} itemType="note" requiresAppPasscode />))
    const heading = element.querySelector('h1')
    expect(heading?.textContent).toBe('This note is protected')
    await act(async () => {
      await i18n.changeLanguage('pt-PT')
    })
    expect(heading?.textContent).toBe('Esta nota está protegida')
    expect(element.textContent).toContain(
      'Introduza o código de acesso da aplicação neste dispositivo para ver esta nota.',
    )
    await act(async () => root.render(<ProtectedItemOverlay {...props} itemType="file" requiresAppPasscode />))
    expect(heading?.textContent).toBe('Este ficheiro está protegido')
    expect(element.textContent).toContain(
      'Introduza o código de acesso da aplicação neste dispositivo para ver este ficheiro.',
    )
  } finally {
    await act(async () => root.unmount())
  }
})
