/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { initializeI18n, changeLanguage } from '@/Internationalization/i18n'
import { NavigationController } from '@/Controllers/Navigation/NavigationController'
import { TagsListItem } from './TagsListItem'

jest.mock('../ApplicationProvider', () => ({ useApplication: () => ({ items: {} }) }))
jest.mock('../FileDragNDropProvider', () => ({
  useFileDragNDrop: () => ({ addDragTarget: jest.fn(), removeDragTarget: jest.fn() }),
}))
jest.mock('@/Hooks/usePremiumModal', () => ({ usePremiumModal: () => ({ activate: jest.fn() }) }))
jest.mock('@/Logging', () => ({ LoggingDomain: { NavigationList: 'navigation-list' }, log: jest.fn() }))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('preserves topic disclosure across late children, rapid reversals and remounts without selecting the topic', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  let generation = 0
  let childrenLoaded = false
  const stored = { expanded: false }
  const topic = { uuid: 'topic', title: 'Topic A', expanded: false }
  const child = { uuid: 'child', title: 'Topic B' }
  const save = jest.fn(async (_item: unknown, mutate: (item: typeof stored) => void) => mutate(stored))
  const select = jest.fn(async () => undefined)
  const menu = jest.fn()
  const render = (type: 'favorites' | 'tags' = 'tags') =>
    act(async () => {
      const controller = {
        getChildren: (tag: typeof topic) => (childrenLoaded && tag.uuid === topic.uuid ? [child] : []),
        getNotesCount: () => 0,
        isTagHidden: () => false,
        isSearching: false,
        setSelectedTag: select,
        setExpanded: NavigationController.prototype.setExpanded,
        _changeAndSaveItem: { execute: save },
      }
      root.render(
        <TagsListItem
          key={generation}
          tag={topic as never}
          type={type}
          navigationController={controller as never}
          features={{ hasFolders: true } as never}
          linkingController={{} as never}
          level={0}
          onContextMenu={menu}
        />,
      )
    })
  const toggle = () => container.querySelector<HTMLButtonElement>('button[aria-expanded]')!
  const row = () => container.querySelector<HTMLDivElement>('[role="button"]')!
  try {
    await render()
    await act(async () => {
      row().dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 9, clientY: 15 }))
    })
    expect(menu).toHaveBeenCalledWith(topic, 'tags', 9, 15)
    await render('favorites')
    await act(async () => {
      row().dispatchEvent(new KeyboardEvent('keydown', { key: 'ContextMenu', bubbles: true }))
    })
    expect(menu).toHaveBeenCalledWith(topic, 'favorites', 0, 0)
    childrenLoaded = true
    await render()
    expect(toggle().getAttribute('aria-label')).toBe('Expand Topic A')
    expect(container.textContent).not.toContain('Topic B')
    await act(async () => toggle().click())
    expect(container.textContent).toContain('Topic B')
    await act(async () => toggle().click())
    expect(stored.expanded).toBe(false)
    expect(save).toHaveBeenCalledTimes(2)
    await act(async () => {
      row().dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    })
    expect(stored.expanded).toBe(true)
    // The preference lands in a new immutable item on the next launch.
    topic.expanded = stored.expanded
    generation++
    await render()
    expect(toggle().getAttribute('aria-expanded')).toBe('true')
    expect(container.textContent).toContain('Topic B')
    expect(select).not.toHaveBeenCalled()
    await act(() => changeLanguage('pt-PT'))
    expect(toggle().getAttribute('aria-label')).toBe('Recolher Topic A')
    expect(toggle().title).toBe('Recolher Topic A')
    expect(container.textContent).toContain('Topic B')
    await act(async () => row().click())
    expect(select).toHaveBeenCalledTimes(1)
  } finally {
    await act(async () => root.unmount())
    container.remove()
  }
})
