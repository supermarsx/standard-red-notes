/** @jest-environment jsdom */
import { act, createElement, ReactNode } from 'react'
import { createRoot, Root } from 'react-dom/client'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import NoteListItem from './NoteListItem'
import FileListItem from './FileListItem'
import NotesContextMenu from '../NotesContextMenu/NotesContextMenu'
import FileContextMenu from '../FileContextMenu/FileContextMenu'

jest.mock('../ApplicationProvider', () => ({ useApplication: () => mockApplication }))
jest.mock('../Panes/ResponsivePaneProvider', () => ({ useResponsiveAppPane: () => ({}) }))
jest.mock('../Popover/Popover', () => ({ open, children }: { open: boolean; children: ReactNode }) => {
  return open ? children : null
})
jest.mock(
  '../Menu/Menu',
  () =>
    ({ children }: { children: ReactNode }) =>
      children,
)
jest.mock('../NotesOptions/NotesOptions', () => () => 'normal notes')
jest.mock('../FileContextMenu/FileMenuOptions', () => () => 'normal files')
jest.mock('../Icon/Icon', () => () => null)
jest.mock('./ListItemConflictIndicator', () => () => null)
jest.mock('./ListItemFlagIcons', () => () => null)
jest.mock('./ListItemTags', () => () => null)
jest.mock('./ListItemMetadata', () => () => null)
jest.mock('./ListItemNotePreviewText', () => () => null)
jest.mock('./ListItemVaultInfo', () => () => null)
jest.mock('./ListItemTitle', () => ({ ListItemTitle: () => null }))
jest.mock('@/Hooks/useItem', () => () => undefined)
jest.mock('@/Hooks/useMediaQuery', () => ({
  useMediaQuery: () => false,
  MutuallyExclusiveMediaQueryBreakpoints: { sm: 'sm' },
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
let container: HTMLDivElement
let root: Root
let mockApplication: ReturnType<typeof fixture>
const item = (uuid: string) => ({ uuid, title: uuid, trashed: true, locked: false })
type Item = ReturnType<typeof item>
function fixture() {
  const notesController = {
    selectedNotes: [] as Item[],
    contextMenuOpen: false,
    contextMenuClickLocation: { x: 0, y: 0 },
    setContextMenuClickLocation: jest.fn(),
    setContextMenuOpen: (open: boolean) => {
      notesController.contextMenuOpen = open
    },
    setTrashSelectedNotes: jest.fn(),
    deleteNotesPermanently: jest.fn(),
  }
  const filesController = {
    showFileContextMenu: false,
    setFileContextMenuLocation: jest.fn(),
    setShowFileContextMenu: (open: boolean) => {
      filesController.showFileContextMenu = open
    },
    deleteFilesPermanently: jest.fn().mockResolvedValue({ failed: [] }),
  }
  return {
    notesController,
    filesController,
    itemListController: {
      selectNoteForContextMenu: jest.fn(),
      selectedFiles: [] as Item[],
      selectedUuids: new Set<string>(),
    },
    items: { itemsReferencingItem: () => [] },
    vaults: { getItemVault: jest.fn() },
    vaultUsers: { isCurrentUserReadonlyVaultMember: () => true },
    isAuthorizedToRenderItem: jest.fn(() => true),
    mutator: { changeItems: jest.fn().mockResolvedValue([]) },
    sync: { sync: jest.fn() },
  }
}
beforeAll(() => {
  initializeI18n()
})
beforeEach(async () => {
  await changeLanguage('en-US')
  mockApplication = fixture()
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})
afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

async function rightClick(kind: 'file' | 'note', selection: Item[] = []) {
  const { notesController, filesController, itemListController } = mockApplication
  const select = (items: Item[]) => {
    notesController.selectedNotes = items.filter((i) => i.uuid.startsWith('n'))
    itemListController.selectedFiles = items.filter((i) => i.uuid.startsWith('f'))
    itemListController.selectedUuids = new Set(items.map((i) => i.uuid))
  }
  select(selection)
  const target = selection[0] ?? item(kind)
  itemListController.selectNoteForContextMenu.mockImplementation(async (uuid: string) => {
    if (!itemListController.selectedUuids.has(uuid)) {
      select([target])
    }
    return true
  })
  const onSelect = jest.fn(async () => {
    select([target])
    return { didSelect: true }
  })
  const props = {
    application: mockApplication,
    notesController,
    filesController,
    item: target,
    selected: !!selection.length,
    tags: [],
    hideIcon: true,
    onSelect,
  }
  act(() =>
    root.render(
      kind === 'note' ? createElement(NoteListItem, props as never) : createElement(FileListItem, props as never),
    ),
  )
  await act(async () => {
    container
      .querySelector('[id]')!
      .dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 21, clientY: 45 }))
  })
  expect(onSelect).toHaveBeenCalledTimes(kind === 'note' || selection.length ? 0 : 1)
  if (kind === 'note') {
    expect(itemListController.selectNoteForContextMenu).toHaveBeenCalledWith(target.uuid)
  }
  expect(
    kind === 'note' ? notesController.setContextMenuClickLocation : filesController.setFileContextMenuLocation,
  ).toHaveBeenCalledWith({ x: 21, y: 45 })
  act(() =>
    root.render(
      kind === 'note'
        ? createElement(NotesContextMenu)
        : createElement(FileContextMenu, { filesController, itemListController } as never),
    ),
  )
  const buttons = Array.from(container.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'))
  expect(buttons).toHaveLength(2)
  expect(container.textContent).not.toContain('normal')
  return buttons
}
it.each(['note', 'file'] as const)('restores a right-clicked %s', async (kind) => {
  const [restore] = await rightClick(kind)
  expect(restore.textContent).toBe('Restore')
  await act(async () => restore.click())
  if (kind === 'note') {
    expect(mockApplication.notesController.setTrashSelectedNotes).toHaveBeenCalledWith(false)
    expect(mockApplication.notesController.contextMenuOpen).toBe(false)
  } else {
    const [files, mutate] = mockApplication.mutator.changeItems.mock.calls[0]
    expect(files).toEqual([item('file')])
    const draft = { trashed: true }
    mutate(draft)
    expect(draft.trashed).toBe(false)
    expect(mockApplication.sync.sync).toHaveBeenCalledTimes(1)
    expect(mockApplication.filesController.showFileContextMenu).toBe(false)
  }
})
it.each(['note', 'file'] as const)('preserves the multi-%s selection for confirmed deletion', async (kind) => {
  const items = [item(kind), item(kind + '2')]
  const [, remove] = await rightClick(kind, items)
  expect(remove.textContent).toBe('Delete selected permanently')
  await act(async () => remove.click())
  if (kind === 'note') {
    expect(mockApplication.notesController.deleteNotesPermanently).toHaveBeenCalledTimes(1)
  } else {
    expect(mockApplication.filesController.deleteFilesPermanently).toHaveBeenCalledWith(items)
  }
})
it.each(['cancel', 'changed', 'confirmed'])('guards mixed deletion after file confirmation (%s)', async (outcome) => {
  mockApplication.filesController.deleteFilesPermanently.mockImplementation(async () => {
    if (outcome === 'changed') {
      mockApplication.notesController.selectedNotes = [item('new')]
    }
    return outcome === 'cancel' ? undefined : { failed: [] }
  })
  const [, remove] = await rightClick('file', [item('file'), item('note')])
  await act(async () => remove.click())
  expect(mockApplication.notesController.deleteNotesPermanently).toHaveBeenCalledTimes(outcome === 'confirmed' ? 1 : 0)
})
it.each(['locked', 'live', 'unauthorized', 'readonly'])(
  'blocks the whole selection for a %s member',
  async (reason) => {
    const file = item('file')
    if (reason === 'locked') {
      file.locked = true
    }
    if (reason === 'live') {
      file.trashed = false
    }
    if (reason === 'unauthorized') {
      mockApplication.isAuthorizedToRenderItem.mockReturnValue(false)
    }
    if (reason === 'readonly') {
      mockApplication.vaults.getItemVault.mockReturnValue({ isSharedVaultListing: () => true })
    }
    const buttons = await rightClick('note', [item('note'), file])
    expect(buttons.every((button) => button.disabled)).toBe(true)
  },
)
it('restores both kinds from a mixed selection', async () => {
  const [restore] = await rightClick('note', [item('note'), item('file'), item('file2')])
  expect(restore.textContent).toBe('Restore selected')
  await act(async () => restore.click())
  expect(mockApplication.notesController.setTrashSelectedNotes).toHaveBeenCalledWith(false)
  expect(mockApplication.mutator.changeItems).toHaveBeenCalledWith([item('file'), item('file2')], expect.any(Function))
  expect(mockApplication.sync.sync).toHaveBeenCalledTimes(1)
})
it('rechecks access when clicking an already open menu', async () => {
  const [, remove] = await rightClick('file')
  mockApplication.isAuthorizedToRenderItem.mockReturnValue(false)
  await act(async () => remove.click())
  expect(mockApplication.filesController.deleteFilesPermanently).not.toHaveBeenCalled()
})
