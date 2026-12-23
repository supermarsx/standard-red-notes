/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { WebApplication } from '@/Application/WebApplication'
import ContentListView from './ContentListView'

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }))
jest.mock('../Panes/ResponsivePaneProvider', () => ({ useResponsiveAppPane: () => ({ panes: [] }) }))
jest.mock('../Panes/usePaneGesture', () => ({ usePaneSwipeGesture: () => [jest.fn()] }))
jest.mock('../FileDragNDropProvider', () => ({ useFileDragNDrop: () => ({ removeDragTarget: jest.fn() }) }))
jest.mock('../KeyboardShortcutIndicator/shortcutKeyLabel', () => ({ useShortcutLabel: () => () => '' }))
jest.mock('@/Hooks/useMediaQuery', () => ({
  useMediaQuery: () => false,
  MutuallyExclusiveMediaQueryBreakpoints: { sm: 'sm' },
}))
jest.mock('../Popover/Popover', () => () => null)
jest.mock('./Header/ContentListHeader', () => () => null)
jest.mock('../SearchBar/SearchBar', () => () => <input type="search" />)
jest.mock('../QuickActions/QuickActionsBar', () => () => null)
jest.mock('./ContentList', () => ({ compact }: { compact: boolean }) => <div data-compact={compact} />)
jest.mock('./Daily/DailyContentList', () => () => null)
jest.mock('../ContentTableView/ContentTableView', () => () => null)
jest.mock('./MobileMultiSelectionToolbar', () => () => null)
jest.mock('./TrashActionsBar', () => () => null)
jest.mock('./FloatingAddButton', () => () => null)
jest.mock('../Icon/Icon', () => () => null)
jest.mock('../StyledTooltip/StyledTooltip', () => () => null)
jest.mock('../Skeleton/Skeleton', () => ({ SkeletonList: () => null }))
jest.mock('../Spinner/Spinner', () => () => null)

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('keeps density across tab changes without resizing or changing the classic panel', () => {
  const host = document.createElement('div')
  const root = createRoot(host)
  const select = jest.fn()
  const width = jest.fn()
  const application = {
    itemListController: { items: [{}], webDisplayOptions: {}, displayOptions: {}, enableMultipleSelectionMode: select },
    navigationController: { isInAnySystemView: () => true },
    paneController: {},
    commands: { addWithShortcut: jest.fn() },
    keyboardService: { addCommandHandlers: jest.fn(), keyboardShortcutForCommand: jest.fn() },
    getPreference: () => 320,
    addWebEventObserver: jest.fn(),
  } as unknown as WebApplication
  const render = (explorer: boolean) =>
    act(() => {
      root.render(
        <ContentListView application={application} id="items-column" explorer={explorer} onPanelWidthLoad={width} />,
      )
    })
  const button = (label: string) => Array.from(host.querySelectorAll('button')).find((b) => b.textContent === label)!
  try {
    render(true)
    expect(host.querySelector('input[type=search]')).toBeTruthy()
    act(() => button('explorerCompact').click())
    expect(host.querySelector('[data-compact=true]')).toBeTruthy()
    act(() => button('explorerSelect').click())
    expect(select).toHaveBeenCalledTimes(1)
    act(() => root.render(null))
    render(true)
    expect(button('explorerCompact').getAttribute('aria-pressed')).toBe('true')
    expect(width).not.toHaveBeenCalled()
    render(false)
    expect(button('explorerCompact')).toBeUndefined()
    expect(host.querySelector('[data-compact=false]')).toBeTruthy()
    expect(width).toHaveBeenCalledWith(320)
  } finally {
    act(() => root.unmount())
  }
})
