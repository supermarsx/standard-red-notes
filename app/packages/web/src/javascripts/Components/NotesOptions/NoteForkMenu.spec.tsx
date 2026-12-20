/** @jest-environment jsdom */

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import type { SNNote } from '@standardrednotes/snjs'
import { toastStore, ToastType } from '@standardrednotes/toast'
import { canForkNote, forkNote, resolveForkSourceNote } from '@/Components/SuperEditor/Review/noteFork'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import NoteForkMenu from './NoteForkMenu'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const mockSelectItem = jest.fn()
const mockIsAuthorized = jest.fn()

jest.mock('@/Components/ApplicationProvider', () => ({
  useApplication: () => ({
    itemListController: { selectItem: mockSelectItem },
    isAuthorizedToRenderItem: mockIsAuthorized,
  }),
}))
jest.mock('@/Components/SuperEditor/Review/noteFork', () => ({
  canForkNote: jest.fn(),
  forkNote: jest.fn(),
  resolveForkSourceNote: jest.fn(),
}))
jest.mock('@/Components/SuperEditor/Review/ForkManager', () => ({
  ForkManager: ({ close }: { close: () => void }) => <button onClick={close}>Close manager</button>,
}))
jest.mock('@/Components/Popover/Popover', () => ({
  __esModule: true,
  default: ({ open, children }: { open: boolean; children: React.ReactNode }) => (open ? children : null),
}))
jest.mock('@standardrednotes/toast', () => jest.requireActual('@standardrednotes/toast/src/index'))

const note = { uuid: 'first', title: 'Release notes', trashed: false } as SNNote
const fork = { uuid: 'fork', title: 'Release notes (fork)', trashed: false } as SNNote
let container: HTMLElement
let root: Root

const findMenuItem = (label: string) =>
  Array.from(container.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')).find(
    (item) => item.textContent?.trim() === label,
  )

async function clickMenuItem(label: string) {
  const item = findMenuItem(label)
  expect(item).toBeDefined()
  await act(async () => item?.click())
}

beforeAll(async () => {
  initializeI18n()
  await changeLanguage('en-US')
})

beforeEach(() => {
  container = document.body.appendChild(document.createElement('div'))
  root = createRoot(container)
  mockIsAuthorized.mockReturnValue(true)
  jest.mocked(canForkNote).mockReturnValue(true)
  mockSelectItem.mockResolvedValue(undefined)
})

afterEach(async () => {
  await act(() => root.unmount())
  container.remove()
  toastStore.set([])
})

it('opens a dedicated keyboard-accessible submenu and creates a fork', async () => {
  const closeMenu = jest.fn()
  jest.mocked(forkNote).mockImplementation(async (_application, current, title) => {
    expect(title(current)).toBe('Release notes (fork)')
    return fork
  })
  await act(() => root.render(<NoteForkMenu note={note} closeMenu={closeMenu} />))
  const trigger = findMenuItem('Note forks')
  expect(trigger).toBeDefined()
  await act(() => {
    trigger?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
  })
  expect(container.querySelector('[role="menu"][aria-label="Note forks"]')).not.toBeNull()
  expect(findMenuItem('Open source note')).toBeUndefined()
  await clickMenuItem('Fork note')
  expect(closeMenu).toHaveBeenCalledTimes(1)
  expect(mockSelectItem).toHaveBeenCalledWith(fork.uuid, true)
})

it('offers the source on a readable fork and checks access again when opened', async () => {
  const closeMenu = jest.fn()
  jest.mocked(canForkNote).mockReturnValue(false)
  jest.mocked(resolveForkSourceNote).mockReturnValue(note)
  await act(() => root.render(<NoteForkMenu note={fork} closeMenu={closeMenu} />))
  await clickMenuItem('Note forks')
  expect(findMenuItem('Fork note')).toBeUndefined()
  jest.mocked(resolveForkSourceNote).mockReturnValue(undefined)
  await clickMenuItem('Open source note')
  expect(toastStore.get()).toEqual([
    expect.objectContaining({ type: ToastType.Error, message: 'Could not create or open the note fork.' }),
  ])
  expect(mockSelectItem).not.toHaveBeenCalled()
  expect(closeMenu).not.toHaveBeenCalled()
})

it('navigates to a source that is still available and closes the note menu', async () => {
  const closeMenu = jest.fn()
  jest.mocked(resolveForkSourceNote).mockReturnValue(note)
  await act(() => root.render(<NoteForkMenu note={fork} closeMenu={closeMenu} />))
  await clickMenuItem('Note forks')
  await clickMenuItem('Open source note')
  expect(mockSelectItem).toHaveBeenCalledWith(note.uuid, true)
  expect(closeMenu).toHaveBeenCalledTimes(1)
})

it('opens the fork manager without dismissing the note menu', async () => {
  const closeMenu = jest.fn()
  const lockClickOutside = jest.fn()
  await act(() =>
    root.render(<NoteForkMenu note={note} closeMenu={closeMenu} requestDisableClickOutside={lockClickOutside} />),
  )
  await clickMenuItem('Note forks')
  await clickMenuItem('Manage forks')
  expect(lockClickOutside).toHaveBeenCalledWith(true)
  const closeManager = Array.from(container.querySelectorAll('button')).find(
    (item) => item.textContent === 'Close manager',
  )
  expect(closeManager).toBeDefined()
  await act(() => closeManager?.click())
  expect(lockClickOutside).toHaveBeenLastCalledWith(false)
  expect(closeMenu).not.toHaveBeenCalled()
})
