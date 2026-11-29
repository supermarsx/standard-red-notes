/** @jest-environment jsdom */
import { act, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { initializeI18n } from '@/Internationalization/i18n'
import MoveToFolderOption from './MoveToFolderOption'

jest.mock('../Popover/Popover', () => ({
  __esModule: true,
  default: ({ open, children }: { open: boolean; children: ReactNode }) => (open ? children : null),
}))
jest.mock('@/Hooks/useMediaQuery', () => ({ useMediaQuery: () => false, MutuallyExclusiveMediaQueryBreakpoints: {} }))
jest.mock('@/Components/Icon/Icon', () => ({ __esModule: true, default: () => null }))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('translates the open note folder picker in place and keeps the selected action usable', async () => {
  const i18n = initializeI18n()
  await i18n.changeLanguage('en')
  const folder = { uuid: 'invoices', title: 'March invoices' }
  const note = { uuid: 'invoice' }
  const navigation = {
    allLocalRootFolders: [folder],
    getFolderChildren: () => [],
    getNoteFolder: () => undefined,
    moveNoteToFolder: jest.fn().mockResolvedValue(undefined),
  }
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  try {
    await act(async () =>
      root.render(
        <MoveToFolderOption iconClassName="" navigationController={navigation as never} note={note as never} />,
      ),
    )
    const trigger = container.querySelector<HTMLButtonElement>('button[aria-haspopup]')!
    expect(trigger.textContent).toBe('Move to folder')
    await act(async () => trigger.click())
    const menu = container.querySelector('menu[aria-label="Folder selection menu"]')!
    expect(menu.textContent).toContain('No folder')
    for (const locale of ['pt-PT', 'pt-BR']) {
      await act(async () => {
        await i18n.changeLanguage(locale)
      })
      expect(trigger.textContent).toBe('Mover para pasta')
      expect(container.querySelector('menu[aria-label="Menu de seleção de pasta"]')).toBe(menu)
      expect(menu.textContent).toContain('Sem pasta')
    }
    const target = Array.from(menu.querySelectorAll('button')).find((button) => button.textContent === folder.title)!
    await act(async () => target.click())
    expect(navigation.moveNoteToFolder).toHaveBeenCalledWith(note, folder)
    expect(container.querySelector('menu')).toBeNull()
  } finally {
    act(() => root.unmount())
    container.remove()
    await i18n.changeLanguage('en')
  }
})
