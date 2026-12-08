import { act, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import type { WebApplication } from '@/Application/WebApplication'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import EmptyTabView from './EmptyTabView'
import PaneLayoutMenu from './PaneLayoutMenu'
import { TileLayout } from './TileLayout'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

jest.mock('../Popover/Popover', () => ({
  __esModule: true,
  default: ({ open, children }: { open: boolean; children: ReactNode }) => (open ? children : null),
}))
jest.mock('@/Hooks/useMediaQuery', () => ({
  MutuallyExclusiveMediaQueryBreakpoints: { sm: 'sm' },
  useMediaQuery: () => false,
}))

it('relabels the open layout menu and the same empty tab while keeping their actions available', async () => {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  const onLayoutChange = jest.fn()
  const openNewNoteInNewTile = jest.fn()
  const closeViewTab = jest.fn()
  const application = {
    itemListController: { openNewNoteInNewTile },
    paneController: { closeViewTab },
  } as unknown as WebApplication

  try {
    await act(async () => {
      await initializeI18n()
      await changeLanguage('en-US')
      root.render(
        <>
          <PaneLayoutMenu
            layout={TileLayout.Single}
            tileCount={2}
            onLayoutChange={onLayoutChange}
            onAddTile={jest.fn()}
            canAddTile
            canSplit
          />
          <EmptyTabView application={application} tabId="empty-tab" />
        </>,
      )
    })
    const trigger = host.querySelector<HTMLButtonElement>('[aria-label="Tab and tile layouts"]')!
    act(() => trigger.click())
    const menu = host.querySelector('menu')!
    const [selected, columns] = menu.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]')
    // The menu moves focus to its checked item on a 20 ms timer after opening.
    // Let that land first: a slow (coverage-instrumented) run otherwise fires it
    // during the language change below and it takes focus back from Columns.
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)))
    expect(document.activeElement).toBe(selected)
    act(() => columns.focus())
    expect(columns.textContent).toContain('Columns')

    await act(async () => {
      await changeLanguage('pt-PT')
    })

    expect(host.querySelector('menu')).toBe(menu)
    expect(trigger.getAttribute('aria-expanded')).toBe('true')
    expect(trigger.getAttribute('aria-label')).toBe('Disposição de separadores e painéis')
    expect(document.activeElement).toBe(columns)
    expect(columns.textContent).toContain('Colunas')
    expect(menu.textContent).toContain('Notas abertas: 2')
    expect(host.querySelector('h2')?.textContent).toBe('Separador vazio')

    act(() => columns.click())
    expect(onLayoutChange).toHaveBeenCalledWith(TileLayout.Columns)
    const createNote = Array.from(host.querySelectorAll('button')).find(
      (button) => button.textContent === 'Criar uma nova nota',
    )!
    act(() => createNote.click())
    expect(openNewNoteInNewTile).toHaveBeenCalledTimes(1)
    expect(closeViewTab).toHaveBeenCalledWith('empty-tab')
  } finally {
    await act(async () => {
      root.unmount()
      await changeLanguage('en-US')
    })
    host.remove()
  }
})
