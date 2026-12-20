/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { Result } from '@standardrednotes/snjs'
import { alertDialog } from '@standardrednotes/ui-services'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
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
const mockController = {
  item: mockNote,
  flushAndAwaitPendingSave: jest.fn().mockResolvedValue(undefined),
  isTemplateNote: false,
  insertTemplatedNote: jest.fn().mockResolvedValue(undefined),
}
const mockApp = {
  featuresController: { isVaultsEnabled: () => true },
  items: { isTemplateItem: jest.fn(() => false), findItem: jest.fn((): typeof mockNote | undefined => mockNote) },
  itemControllerGroup: {
    itemControllers: [mockController],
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
jest.mock('@standardrednotes/ui-services', () => ({
  ...jest.requireActual('@standardrednotes/ui-services'),
  alertDialog: jest.fn().mockResolvedValue(undefined),
}))
jest.mock('../Popover/Popover', () => ({
  __esModule: true,
  default: ({ open, title, children }: { open: boolean; title: string; children: React.ReactNode }) => {
    return open ? (
      <div role="dialog" aria-label={title}>
        {children}
      </div>
    ) : null
  },
}))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
let root: Root, container: HTMLDivElement
beforeEach(async () => {
  initializeI18n()
  await changeLanguage('en-US')
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  mockController.flushAndAwaitPendingSave.mockResolvedValue(undefined)
  mockController.insertTemplatedNote.mockResolvedValue(undefined)
  mockController.isTemplateNote = false
  mockApp.items.isTemplateItem.mockReturnValue(false)
  mockApp.items.findItem.mockReturnValue(mockNote)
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

it('keeps waiting for a draft save when switching languages and opens with the newly saved note', async () => {
  let finishFlush!: () => void
  let finishInsert!: () => void
  const savedDraft = { ...mockNote, title: 'Saved draft title' }
  mockController.flushAndAwaitPendingSave.mockImplementationOnce(
    () => new Promise<void>((resolve) => (finishFlush = resolve)),
  )
  mockController.insertTemplatedNote.mockImplementationOnce(
    () => new Promise<void>((resolve) => (finishInsert = resolve)),
  )
  mockController.isTemplateNote = true
  mockApp.items.isTemplateItem.mockReturnValue(true)
  mockApp.items.findItem.mockReturnValue(undefined)

  act(() => root.render(<NoteVaultPicker item={mockNote as never} />))
  const picker = container.querySelector<HTMLButtonElement>('[aria-label="Choose note vault"]')!
  expect(picker.textContent).toContain('Add to vault')
  await open()
  expect(picker.disabled).toBe(true)
  expect(picker.getAttribute('aria-busy')).toBe('true')
  expect(container.querySelector('[role=dialog]')).toBeNull()
  expect(mockController.insertTemplatedNote).not.toHaveBeenCalled()

  await act(() => changeLanguage('pt-PT'))
  expect(container.querySelector('[aria-label="Escolher cofre para a nota"]')).toBe(picker)
  expect(picker.textContent).toContain('Adicionar a um cofre')
  expect(picker.disabled).toBe(true)
  expect(mockController.flushAndAwaitPendingSave).toHaveBeenCalledTimes(1)
  await act(async () => finishFlush())
  expect(mockController.insertTemplatedNote).toHaveBeenCalledTimes(1)
  expect(container.querySelector('[role=dialog]')).toBeNull()

  await act(async () => {
    mockApp.items.findItem.mockReturnValue(savedDraft)
    finishInsert()
  })
  expect(picker.disabled).toBe(false)
  const dialog = container.querySelector('[role=dialog]')
  expect(dialog?.getAttribute('aria-label')).toBe('Escolher cofre para a nota')
  expect(dialog?.querySelector('menu')?.getAttribute('aria-label')).toBe('Menu de seleção de cofre')
  const work = [...container.querySelectorAll<HTMLButtonElement>('[role=menuitem]')].find((item) =>
    item.textContent?.includes('Work'),
  )!
  await act(() => changeLanguage('ru'))
  expect(dialog?.getAttribute('aria-label')).toBe('Выбрать хранилище для заметки')
  expect(dialog?.querySelector('menu')?.getAttribute('aria-label')).toBe('Меню выбора хранилища')
  await act(() => changeLanguage('ja'))
  expect(dialog?.getAttribute('aria-label')).toBe('ノートの保管庫を選択')
  expect(dialog?.querySelector('menu')?.getAttribute('aria-label')).toBe('保管庫選択メニュー')
  expect(work.textContent).toContain('Work')
  expect(mockController.flushAndAwaitPendingSave).toHaveBeenCalledTimes(1)
  await act(async () => work.click())
  expect(mockApp.vaults.moveItemToVault).toHaveBeenCalledWith(mockVault, savedDraft)
})

it('reports a save that fails after a language switch in the new language without opening the picker', async () => {
  let rejectFlush!: (error: Error) => void
  mockController.flushAndAwaitPendingSave.mockImplementationOnce(
    () => new Promise<void>((_, reject) => (rejectFlush = reject)),
  )
  const logged = jest.spyOn(console, 'error').mockImplementation(() => undefined)
  try {
    act(() => root.render(<NoteVaultPicker item={mockNote as never} />))
    await open()
    await act(() => changeLanguage('ja'))
    const failure = new Error('test-only pending save failure')
    await act(async () => rejectFlush(failure))
    expect(container.querySelector('[role=dialog]')).toBeNull()
    expect(mockController.flushAndAwaitPendingSave).toHaveBeenCalledTimes(1)
    expect(alertDialog).toHaveBeenCalledTimes(1)
    const text = jest.mocked(alertDialog).mock.calls[0]?.[0].text
    expect(typeof text === 'function' && text()).toBe('このノートを保存できませんでした。保管庫を選び直してください。')
    expect(logged).toHaveBeenCalledWith(failure)
    expect(container.querySelector<HTMLButtonElement>('[aria-label="ノートの保管庫を選択"]')?.disabled).toBe(false)
  } finally {
    logged.mockRestore()
  }
})
