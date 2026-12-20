/** @jest-environment jsdom */
import { act, ReactNode } from 'react'
import { createRoot, Root } from 'react-dom/client'
import { SystemViewId } from '@standardrednotes/snjs'
import SmartViewsListItem from './SmartViewsListItem'
import NotificationsSectionButton from '../Notifications/NotificationsSectionButton'
import HomeSectionButton from '../Home/HomeSectionButton'
import VaultsSection from './VaultsSection'
import { AppPaneId } from '../Panes/AppPaneMetadata'

jest.mock(
  '../Popover/Popover',
  () =>
    ({ children }: { children: ReactNode }) =>
      children,
)
jest.mock('@/Hooks/useMediaQuery', () => ({
  useMediaQuery: () => false,
  MutuallyExclusiveMediaQueryBreakpoints: { sm: 'sm' },
}))
jest.mock('../Notifications/NotificationsPanel', () => () => null)
jest.mock('../ApplicationProvider', () => ({ useApplication: () => mockApp }))
jest.mock('../Icon/Icon', () => () => null)
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ i18n: { resolvedLanguage: 'en' }, t: (key: string) => key }),
}))

const note = { uuid: 'deleted', trashed: true, locked: false }
const vault = { uuid: 'v', name: 'Personal' }
const list = {
  selectedUuids: new Set(['other']),
  setSelectedUuids(ids: Set<string>) {
    this.selectedUuids = ids
  },
}
const restore = jest.fn()
const targets = jest.fn()
const mockApp = {
  items: { trashedItems: [note], getItems: jest.fn((): unknown[] => []), streamItems: jest.fn() },
  vaults: { getItemVault: jest.fn(), getVaults: () => [vault] },
  vaultUsers: { isCurrentUserReadonlyVaultMember: jest.fn() },
  vaultLocks: { isVaultLocked: () => false },
  vaultDisplayService: { isVaultExclusivelyShown: () => false, showOnlyVault: jest.fn() },
  preferencesController: { openPreferences: jest.fn() },
  isAuthorizedToRenderItem: jest.fn(() => true),
  itemListController: list,
  notesController: {
    get selectedNotes() {
      return list.selectedUuids.has(note.uuid) ? [note] : []
    },
    setTrashSelectedNotes: restore,
    emptyTrash: jest.fn(),
  },
  paneController: { viewTabs: [{ id: AppPaneId.Home }], openPaneTab: jest.fn(), closeViewTab: jest.fn() },
}
const tags = { setSelectedTag: jest.fn(), remove: jest.fn(async () => {}) }
const edit = jest.fn()
let host: HTMLElement
let root: Root
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
beforeEach(() => {
  mockApp.items.getItems.mockReturnValue([])
  mockApp.isAuthorizedToRenderItem.mockReturnValue(true)
  tags.remove.mockResolvedValue(undefined)
  restore.mockImplementation(async () => targets([...list.selectedUuids]))
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})
const view = (uuid: string) =>
  act(async () => {
    root.render(
      <SmartViewsListItem
        view={{ uuid, title: 'My view' } as never}
        features={{} as never}
        tagsState={tags as never}
        setEditingSmartView={edit}
      />,
    )
  })
const open = async (keyboard = false, selector = 'button') => {
  const row = host.querySelector<HTMLElement>(selector)!
  const event = keyboard
    ? new KeyboardEvent('keydown', { key: 'F10', shiftKey: true, bubbles: true, cancelable: true })
    : new MouseEvent('contextmenu', { clientX: 21, clientY: 45, bubbles: true, cancelable: true })
  await act(async () => {
    row.dispatchEvent(event)
  })
  expect(event.defaultPrevented).toBe(true)
}
const action = (text: string) =>
  Array.from(host.querySelectorAll<HTMLButtonElement>('[role=menuitem]')).find((el) => el.textContent === text)!
const click = (text: string) => act(async () => action(text).click())

it('restores exactly the trash snapshot and delegates empty confirmation without navigating', async () => {
  await view(SystemViewId.TrashedNotes)
  await open()
  expect(action('common:delete')).toBeUndefined()
  await click('common:restore allNotes (1)')
  expect(restore).toHaveBeenCalledWith(false)
  expect(targets).toHaveBeenCalledWith(['deleted'])
  expect([...list.selectedUuids]).toEqual(['other'])
  await open(true)
  expect(mockApp.notesController.emptyTrash).not.toHaveBeenCalled()
  await click('notes:emptyTrash')
  expect(mockApp.notesController.emptyTrash).toHaveBeenCalledTimes(1)
  expect(tags.setSelectedTag).not.toHaveBeenCalled()
})
it('rechecks locks at activation and refuses unauthorized files and read-only vaults', async () => {
  await view(SystemViewId.TrashedNotes)
  await open()
  note.locked = true
  await click('common:restore allNotes (1)')
  note.locked = false
  expect(restore).not.toHaveBeenCalled()
  mockApp.items.getItems.mockReturnValue([{ trashed: true }])
  mockApp.isAuthorizedToRenderItem.mockImplementation((item?: unknown) => item === note)
  await open()
  expect(action('notes:emptyTrash').disabled).toBe(true)
  await click('open')
  mockApp.vaults.getItemVault.mockReturnValue({ isSharedVaultListing: () => true })
  mockApp.vaultUsers.isCurrentUserReadonlyVaultMember.mockReturnValue(true)
  await open()
  expect(action('common:restore allNotes (1)').disabled).toBe(true)
  expect(action('notes:emptyTrash').disabled).toBe(true)
})
it('offers explicit edit and confirmed removal only for custom views', async () => {
  await view('mine')
  await open(true)
  expect(edit).not.toHaveBeenCalled()
  await click('common:edit')
  expect(edit).toHaveBeenCalledWith(expect.objectContaining({ uuid: 'mine' }))
  await open()
  await click('common:delete')
  expect(tags.remove).toHaveBeenCalledWith(expect.objectContaining({ uuid: 'mine' }), true)
  expect(tags.setSelectedTag).not.toHaveBeenCalled()
})
it('can close an open pane or manage a vault without activating either row', async () => {
  await act(async () => root.render(<HomeSectionButton application={mockApp as never} />))
  await open()
  await click('settings:closeTab')
  expect(mockApp.paneController.closeViewTab).toHaveBeenCalledWith(AppPaneId.Home)
  expect(mockApp.paneController.openPaneTab).not.toHaveBeenCalled()
  await act(async () => root.render(<VaultsSection />))
  await open(true, '[aria-pressed]')
  await click('sharing:openVaultSettings')
  expect(mockApp.preferencesController.openPreferences).toHaveBeenCalledWith('vaults')
  expect(mockApp.vaultDisplayService.showOnlyVault).not.toHaveBeenCalled()
})

it('dismisses the system menu with Escape and keeps the original click action', async () => {
  await view(SystemViewId.ArchivedNotes)
  await open(true)
  expect(action('common:edit')).toBeUndefined()
  await act(async () => {
    action('open').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  })
  expect(host.querySelector('menu')).toBeNull()
  const row = host.querySelector('button')!
  expect(document.activeElement).toBe(row)
  expect(tags.setSelectedTag).not.toHaveBeenCalled()
  await act(async () => row.click())
  expect(tags.setSelectedTag).toHaveBeenCalledWith(
    expect.objectContaining({ uuid: SystemViewId.ArchivedNotes }),
    'views',
    { userTriggered: true },
  )
})

it('marks notifications read only on explicit menu activation', async () => {
  const notificationsController = { unreadCount: 2, markAllRead: jest.fn(), openTab: jest.fn() }
  await act(async () => root.render(<NotificationsSectionButton application={{ notificationsController } as never} />))
  await open()
  expect(notificationsController.markAllRead).not.toHaveBeenCalled()
  await click('notificationMarkAllRead')
  expect(notificationsController.markAllRead).toHaveBeenCalledTimes(1)
  expect(notificationsController.openTab).not.toHaveBeenCalled()
})
