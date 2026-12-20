/** @jest-environment jsdom */
import { initializeI18n } from '@/Internationalization/i18n'
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { ApplicationEvent, ContentType } from '@standardrednotes/snjs'
import { NavigationController } from '@/Controllers/Navigation/NavigationController'
import TagsList from './TagsList'

jest.mock('@/Components/Icon/Icon', () => ({ __esModule: true, default: () => null }))
jest.mock('@/Hooks/usePremiumModal', () => ({ usePremiumModal: () => ({ activate: jest.fn() }) }))
jest.mock('@/Logging', () => ({ LoggingDomain: { NavigationList: 'navigation-list' }, log: jest.fn() }))
jest.mock('../FileDragNDropProvider', () => ({
  useFileDragNDrop: () => ({ addDragTarget: jest.fn(), removeDragTarget: jest.fn() }),
}))
jest.mock('./RootTagDropZone', () => ({ __esModule: true, default: () => null }))
jest.mock('../ApplicationProvider', () => ({ useApplication: () => mockApplication }))

const mockApplication = {} as Record<string, unknown>
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

beforeAll(async () => {
  await initializeI18n().changeLanguage('en')
})

describe('folder tags in the navigation sidebar', () => {
  it('expands direct labels, scopes selection to the folder, and hides locked contents immediately', async () => {
    const reference = (uuid: string) => ({ uuid })
    const folder = {
      uuid: 'parent',
      title: 'Projects',
      expanded: false,
      noteReferences: ['a', 'b', 'locked', 'archive'].map(reference),
    }
    const child = {
      uuid: 'child',
      parentId: folder.uuid,
      title: 'Clients',
      expanded: false,
      noteReferences: [reference('c')],
    }
    const tag = (uuid: string, title: string, notes: string[]) => ({
      uuid,
      title,
      noteReferences: notes.map(reference),
    })
    const work = { ...tag('work', 'Work', ['a', 'b']), expanded: false }
    const tags = [
      work,
      tag('in-child', 'Invoice', ['c']),
      tag('private', 'Confidential', ['locked']),
      tag('old', 'Old', ['archive']),
    ]
    const notes = ['a', 'b', 'locked', 'archive', 'c'].map((uuid) => ({
      uuid,
      content_type: ContentType.TYPES.Note,
      archived: uuid === 'archive',
    }))
    const locked = new Set(['locked', 'parent'])
    const setSelectedFolder = jest.fn(async () => undefined)
    const persisted = new Map<string, { expanded: boolean }>()
    const setFolderExpanded = jest.fn(NavigationController.prototype.setFolderExpanded)
    let notifyProtection: (event: ApplicationEvent) => Promise<void>
    let notifyNotes: (event: { changed: { uuid: string }[]; inserted: []; removed: [] }) => void
    const navigationController = {
      folders: [folder, child],
      allLocalRootFolders: [folder],
      allLocalFlatTags: tags,
      allLocalRootTags: [work],
      getChildren: () => [],
      getNotesCount: () => 0,
      isTagHidden: () => false,
      setExpanded: jest.fn(),
      setContextMenuTag: jest.fn(),
      setContextMenuFolder: jest.fn(),
      setContextMenuClickLocation: jest.fn(),
      setContextMenuOpen: jest.fn(),
      getFolderChildren(candidate: typeof folder) {
        return candidate.uuid === folder.uuid ? this.folders.filter((item) => item.uuid === child.uuid) : []
      },
      getFolderNotesCount: () => 0,
      isFolderHidden: () => false,
      setSelectedFolder,
      setFolderExpanded,
      _changeAndSaveItem: {
        execute: async (item: typeof folder, mutate: (stored: { expanded: boolean }) => void) => {
          const stored = { expanded: item.expanded }
          mutate(stored)
          persisted.set(item.uuid, stored)
        },
      },
    }
    Object.assign(mockApplication, {
      items: {
        findItem: (uuid: string) => notes.find((note) => note.uuid === uuid),
        isTemplateItem: () => false,
        addObserver: (type: string, callback: typeof notifyNotes) => {
          if (type === ContentType.TYPES.Note) {
            notifyNotes = callback
          }
          return () => undefined
        },
      },
      navigationController,
      featuresController: { hasFolders: true },
      linkingController: {},
      vaultDisplayService: { getOptions: () => ({ getOptions: () => ({ exclude: [], locked: [] }) }) },
      vaultLocks: { addEventObserver: () => () => undefined },
      isAuthorizedToRenderItem: (item: { uuid: string }) => !locked.has(item.uuid),
      addEventObserver: (callback: typeof notifyProtection) => {
        notifyProtection = callback
        return () => undefined
      },
    })
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    const labels = () => [...container.querySelectorAll<HTMLButtonElement>('button[aria-pressed]')]
    const disclosure = (name: string) => container.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`)
    try {
      await act(async () => root.render(createElement(TagsList, { type: 'folders' })))
      expect(labels()).toHaveLength(0)
      await act(async () => {
        locked.delete('parent')
        await notifyProtection(ApplicationEvent.UnprotectedSessionBegan)
      })
      expect(labels()).toHaveLength(0)
      expect(disclosure('Expand Projects')?.getAttribute('aria-expanded')).toBe('false')
      act(() => disclosure('Expand Projects')!.click())
      expect(setFolderExpanded).toHaveBeenLastCalledWith(folder, true, false)
      expect(setSelectedFolder).not.toHaveBeenCalled()
      expect(labels().map((node) => node.textContent)).toEqual(['Work'])
      act(() => labels()[0].dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 13, clientY: 23 })))
      expect(navigationController.setContextMenuTag).toHaveBeenCalledWith(work, 'folders')
      expect(navigationController.setContextMenuClickLocation).toHaveBeenCalledWith({ x: 13, y: 23 })
      expect(setSelectedFolder).not.toHaveBeenCalled()
      await act(async () => labels()[0].click())
      expect(setSelectedFolder).toHaveBeenCalledWith(folder, { userTriggered: true, tag: work })
      const childRow = [...container.querySelectorAll<HTMLElement>('div[role="button"]')].find((row) =>
        row.textContent?.startsWith('Clients'),
      )!
      act(() => childRow.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })))
      expect(labels().map((node) => node.textContent)).toEqual(['Invoice', 'Work'])
      act(() => childRow.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })))
      expect(labels().map((node) => node.textContent)).toEqual(['Work'])
      document.documentElement.dir = 'rtl'
      try {
        act(() => childRow.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })))
        expect(labels().map((node) => node.textContent)).toEqual(['Invoice', 'Work'])
        act(() => childRow.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })))
        expect(labels().map((node) => node.textContent)).toEqual(['Work'])
      } finally {
        document.documentElement.dir = 'ltr'
      }
      await act(async () => {
        locked.add('parent')
        await notifyProtection(ApplicationEvent.UnprotectedSessionExpired)
      })
      expect(labels()).toHaveLength(0)
      expect(container.textContent).not.toContain('Clients')
      expect(disclosure('Expand Projects')).toBeNull()
      await act(async () => {
        locked.delete('parent')
        await notifyProtection(ApplicationEvent.UnprotectedSessionBegan)
      })
      expect(labels().map((node) => node.textContent)).toEqual(['Work'])
      setSelectedFolder.mockClear()
      await act(async () => root.render(createElement(TagsList, { type: 'tags' })))
      expect(labels()).toHaveLength(0)
      act(() => disclosure('Expand Work')!.click())
      expect(navigationController.setExpanded).toHaveBeenCalledWith(work, true, false)
      expect(labels().map((node) => node.textContent)).toEqual(['Projects'])
      expect(container.textContent).not.toContain('Clients')
      await act(async () => labels()[0].click())
      expect(setSelectedFolder).toHaveBeenLastCalledWith(folder, { userTriggered: true, tag: work })
      act(() => labels()[0].dispatchEvent(new MouseEvent('contextmenu', { bubbles: true })))
      expect(navigationController.setContextMenuFolder).toHaveBeenCalledWith(folder, 'folders')
      expect(navigationController.setContextMenuOpen).toHaveBeenCalledWith(true)
      act(() => disclosure('Collapse Work')!.click())
      expect(labels()).toHaveLength(0)
      act(() => disclosure('Expand Work')!.click())
      await act(async () => {
        locked.add('parent')
        await notifyProtection(ApplicationEvent.UnprotectedSessionExpired)
      })
      expect(labels()).toHaveLength(0)
      expect(disclosure('Collapse Work')).toBeNull()
      await act(async () => {
        locked.delete('parent')
        await notifyProtection(ApplicationEvent.UnprotectedSessionBegan)
      })
      expect(labels()).toHaveLength(1)
      await act(async () => root.render(createElement(TagsList, { type: 'folders' })))
      act(() => disclosure('Expand Projects')!.click())
      act(() => {
        notes[0].archived = notes[1].archived = true
        notifyNotes({ changed: notes.slice(0, 2), inserted: [], removed: [] })
      })
      expect(labels()).toHaveLength(0)
      act(() => disclosure('Collapse Projects')!.click())
      expect(setFolderExpanded).toHaveBeenLastCalledWith(folder, false, true)
      expect(disclosure('Expand Projects')?.getAttribute('aria-expanded')).toBe('false')
      expect(disclosure('Expand Projects')?.title).toBe('Expand Projects')

      act(() => disclosure('Expand Projects')!.click())
      const restoredParent = { ...folder, ...persisted.get(folder.uuid) }
      const restoredChild = { ...child, ...persisted.get(child.uuid) }
      navigationController.folders = [restoredParent, restoredChild]
      navigationController.allLocalRootFolders = [restoredParent]
      await act(async () => root.render(createElement(TagsList, { type: 'folders', key: 'restored' })))
      expect(disclosure('Collapse Projects')?.getAttribute('aria-expanded')).toBe('true')
      expect(disclosure('Expand Clients')?.getAttribute('aria-expanded')).toBe('false')
      expect(container.textContent).toContain('Clients')
      expect(container.textContent).not.toContain('Invoice')
    } finally {
      act(() => root.unmount())
      container.remove()
    }
  })
})
