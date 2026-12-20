/** @jest-environment jsdom */

import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { ApplicationEvent, SystemViewId } from '@standardrednotes/snjs'
import type { WebApplication } from '@/Application/WebApplication'
import type { AnyTag } from '@/Controllers/Navigation/AnyTagType'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import ContentListHeader from './ContentListHeader'

jest.mock('../../Icon/Icon', () => () => null)
jest.mock('@/Components/Popover/Popover', () => () => null)
jest.mock('./DisplayOptionsMenu', () => () => null)
jest.mock('@/Components/NavigationMenu/NavigationMenu', () => ({ NavigationMenuButton: () => null }))
jest.mock('@/Components/Button/RoundIconButton', () => () => null)
jest.mock('@/Hooks/useMediaQuery', () => ({
  MediaQueryBreakpoints: { md: 'md', pointerFine: 'pointerFine' },
  MutuallyExclusiveMediaQueryBreakpoints: { sm: 'sm' },
  useMediaQuery: (breakpoint: string) => breakpoint === 'sm',
}))
jest.mock('@/Hooks/useIsTabletOrMobileScreen', () => () => ({ isTabletOrMobile: true }))
jest.mock('./AddItemMenuButton', () => () => null)
jest.mock('./SearchButton', () => () => null)
jest.mock('../ListItemVaultInfo', () => () => null)

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('relocalizes search, exclusions, and sync progress while preserving custom names', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  let onEvent: ((event: ApplicationEvent) => Promise<void>) | undefined
  const addEventObserver = jest.fn((callback: typeof onEvent) => {
    onEvent = callback
    return () => undefined
  })
  const addCommand = jest.fn((_id: string, _describe: () => string) => () => undefined)
  const application = {
    addEventObserver,
    commands: { add: addCommand },
    sync: {
      getSyncStatus: () => ({
        getStats: () => ({ localDataDone: false, localDataCurrent: 4000, localDataTotal: 5000 }),
      }),
    },
  } as unknown as WebApplication
  const allNotes = { uuid: SystemViewId.AllNotes, title: 'Notes' } as AnyTag
  const customTopic = { uuid: 'local-topic', title: 'Trash' } as AnyTag
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)

  const render = (selectedTag: AnyTag, searchResultCount?: number) => {
    act(() => {
      root.render(
        <ContentListHeader
          application={application}
          selectedTag={selectedTag}
          searchResultCount={searchResultCount}
          includePinned={false}
          includeProtected={false}
          addButtonLabel=""
          addNewItem={() => undefined}
          isTableViewEnabled={false}
          itemListController={application.itemListController}
          paneController={application.paneController}
        />,
      )
    })
  }

  try {
    render(allNotes, 12345)
    await act(async () => onEvent?.(ApplicationEvent.LocalDataIncrementalLoad))
    expect(container.querySelector('bdi')?.textContent).toBe('Search results (12,345)')
    expect(container.textContent).toContain('Excluding pinned and protected')
    expect(container.textContent).toContain('Loading 4,000/5,000 items')

    await act(() => changeLanguage('pt-PT'))
    const format = new Intl.NumberFormat('pt-PT')
    expect(container.querySelector('bdi')?.textContent).toBe(`Resultados da pesquisa (${format.format(12345)})`)
    expect(container.textContent).toContain('A excluir itens fixados e protegidos')
    expect(container.textContent).toContain(`A carregar ${format.format(4000)}/${format.format(5000)} itens`)
    expect(addEventObserver).toHaveBeenCalledTimes(1)
    expect(addCommand).toHaveBeenCalledTimes(1)
    expect(addCommand.mock.calls[0][1]()).toBe('Menu de opções de apresentação')

    render(allNotes, 0)
    expect(container.querySelector('bdi')?.textContent).toBe('Resultados da pesquisa (0)')
    render(allNotes)
    expect(container.querySelector('bdi')?.textContent).toBe('Notas')
    render(customTopic)
    expect(container.querySelector('bdi')?.textContent).toBe('Trash')
  } finally {
    act(() => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})
