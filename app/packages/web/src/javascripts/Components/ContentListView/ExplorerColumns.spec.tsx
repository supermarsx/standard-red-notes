/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { WebApplication } from '@/Application/WebApplication'
import { ColumnContext, defaults } from './ExplorerColumnOptions'
import { ExplorerHeader } from './ExplorerColumns'
import type { ExplorerSort } from '@/Controllers/ItemList/explorerSort'

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }) }))
jest.mock('@/Utils/noteTypePickerCopy', () => ({ useNoteTypePickerCopy: () => ({ copy: jest.fn() }) }))
jest.mock('./ListItemNotePreviewText', () => () => null)
jest.mock('./ListItemVaultInfo', () => () => null)
jest.mock('./ListItemTitle', () => ({ ListItemTitle: () => null }))
jest.mock('./ListItemFlagIcons', () => () => null)
jest.mock('./ListItemConflictIndicator', () => () => null)

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('toggles column directions, respects hidden fields and clears the transient sort on exit', () => {
  const host = document.createElement('div')
  const root = createRoot(host)
  const controller = {
    explorerSort: undefined as ExplorerSort | undefined,
    setExplorerSort(sort?: ExplorerSort) {
      this.explorerSort = sort
    },
  }
  const application = { itemListController: controller } as unknown as WebApplication
  const scrollRef = { current: document.createElement('div') }
  scrollRef.current.scrollTop = 500
  const render = (hide = false) =>
    act(() =>
      root.render(<ExplorerHeader application={application} hideTags={hide} hideDate={hide} scrollRef={scrollRef} />),
    )
  try {
    render()
    const click = (key: string) =>
      act(() => host.querySelector<HTMLButtonElement>('.explorer-' + key + ' button')!.click())
    click('modified')
    expect(controller.explorerSort).toMatchObject({ column: 'modified', descending: true })
    expect(scrollRef.current.scrollTop).toBe(0)
    // The test controller is plain, so change a prop to refresh the observer.
    act(() => root.render(<ExplorerHeader application={application} hideTags hideDate={false} scrollRef={scrollRef} />))
    expect(host.querySelector('[aria-sort=descending]')?.className).toBe('explorer-modified')
    click('modified')
    expect(controller.explorerSort?.descending).toBe(false)
    render(true)
    expect(host.querySelectorAll('button')).toHaveLength(1)
    expect(host.querySelector('.explorer-type')).toBeNull()
    act(() =>
      root.render(
        <ColumnContext.Provider value={{ ...defaults, type: true, pinned: true, protected: true, id: true }}>
          <ExplorerHeader application={application} hideTags hideDate scrollRef={scrollRef} />
        </ColumnContext.Provider>,
      ),
    )
    expect(host.querySelectorAll('button')).toHaveLength(5)
    click('type')
    expect(controller.explorerSort).toMatchObject({ column: 'type', descending: false })
  } finally {
    act(() => root.unmount())
  }
  expect(controller.explorerSort).toBeUndefined()
})
