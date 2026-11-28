/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { Result } from '@standardnotes/snjs'
import NoteVaultPicker from './NoteVaultPicker'

const mockNote = { uuid: 'note', key_system_identifier: undefined }
const mockVault = {
  uuid: 'vault',
  systemIdentifier: 'key',
  name: 'Work',
  iconString: 'safe-square',
  isSharedVaultListing: () => false,
}
const mockReadonlyVault = {
  ...mockVault,
  uuid: 'readonly',
  systemIdentifier: 'readonly-key',
  name: 'Readonly',
  isSharedVaultListing: () => true,
}
const mockApp = {
  featuresController: { isVaultsEnabled: () => true },
  items: { isTemplateItem: jest.fn(() => false), findItem: () => mockNote },
  itemControllerGroup: {
    itemControllers: [{ item: mockNote, flushAndAwaitPendingSave: jest.fn().mockResolvedValue(undefined) }],
  },
  vaults: {
    getVaults: () => [mockVault, mockReadonlyVault],
    getItemVault: () => undefined,
    isItemInVault: () => false,
    moveItemToVault: jest.fn().mockResolvedValue(Result.ok(mockNote)),
  },
  vaultLocks: { isVaultLocked: jest.fn(() => false) },
  vaultUsers: { isCurrentUserReadonlyVaultMember: (vault: typeof mockVault) => vault.uuid === 'readonly' },
  vaultDisplayService: { unlockVault: jest.fn().mockResolvedValue(false) },
}
jest.mock('../ApplicationProvider', () => ({ useApplication: () => mockApp }))
jest.mock('../Popover/Popover', () => ({
  __esModule: true,
  default: ({ open, children }: { open: boolean; children: React.ReactNode }) => (open ? <div>{children}</div> : null),
}))
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
let root: Root, container: HTMLDivElement
beforeEach(() => {
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  mockApp.vaultLocks.isVaultLocked.mockReturnValue(false)
  mockApp.vaults.moveItemToVault.mockResolvedValue(Result.ok(mockNote))
  mockApp.vaultDisplayService.unlockVault.mockResolvedValue(false)
})
afterEach(() => {
  act(() => root.unmount())
  container.remove()
})
const open = async () => {
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Choose note vault"]')!.click())
}

it('flushes the editor and moves the note through the existing vault service', async () => {
  act(() => root.render(<NoteVaultPicker item={mockNote as never} />))
  await open()
  expect(mockApp.itemControllerGroup.itemControllers[0].flushAndAwaitPendingSave).toHaveBeenCalled()
  const work = [...container.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')].find((button) =>
    button.textContent?.includes('Work'),
  )!
  await act(async () => work.click())
  expect(mockApp.vaults.moveItemToVault).toHaveBeenCalledWith(mockVault, mockNote)
  expect(container.querySelector('[role="menuitem"]')).toBeNull()
})
it('does not move to a readonly vault or continue after cancelled unlocking', async () => {
  act(() => root.render(<NoteVaultPicker item={mockNote as never} />))
  await open()
  const buttons = [...container.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')]
  const readonly = buttons.find((button) => button.textContent?.includes('Readonly'))!
  await act(async () => readonly.click())
  expect(mockApp.vaults.moveItemToVault).not.toHaveBeenCalled()
  mockApp.vaultLocks.isVaultLocked.mockReturnValue(true)
  await act(async () => buttons.find((button) => button.textContent?.includes('Work'))!.click())
  expect(mockApp.vaultDisplayService.unlockVault).toHaveBeenCalledWith(mockVault)
  expect(mockApp.vaults.moveItemToVault).not.toHaveBeenCalled()
})
it('prevents a readonly source member from moving the note', () => {
  act(() => root.render(<NoteVaultPicker item={mockNote as never} vault={mockReadonlyVault as never} />))
  expect(container.querySelector<HTMLButtonElement>('[aria-label="Choose note vault"]')!.disabled).toBe(true)
})
