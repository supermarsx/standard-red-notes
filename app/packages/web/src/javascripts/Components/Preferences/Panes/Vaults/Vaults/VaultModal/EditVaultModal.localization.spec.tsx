/** @jest-environment jsdom */
import { act, type ComponentProps } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import {
  KeySystemPasswordType,
  KeySystemRootKeyStorageMode,
  Platform,
  type VaultListingInterface,
} from '@standardrednotes/snjs'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import AndroidBackHandlerProvider from '@/NativeMobileWeb/useAndroidBackHandler'
import type { WebApplication } from '@/Application/WebApplication'
import EditVaultModal from './EditVaultModal'

const mockCreateShared = jest.fn()
const mockCreatePrivate = jest.fn()
const mockClose = jest.fn()
const mockApplication = {
  platform: Platform.LinuxWeb,
  sharedVaults: { createSharedVault: mockCreateShared },
  vaults: { createRandomizedVault: mockCreatePrivate },
  vaultLocks: { isVaultLocked: () => true },
  addAndroidBackHandlerEventListener: () => () => undefined,
  addNativeMobileEventListener: () => () => undefined,
  setAndroidBackHandlerFallbackListener: () => undefined,
}
let mockExistingVault: VaultListingInterface | undefined

jest.mock('@/Components/ApplicationProvider', () => ({ useApplication: () => mockApplication }))
jest.mock('@/Hooks/useItem', () => ({
  __esModule: true,
  default: (id?: string) => (id ? mockExistingVault : undefined),
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let container: HTMLDivElement
let root: Root
const originalMatchMedia = window.matchMedia

const dialog = () => document.querySelector<HTMLElement>('[role=dialog]')!
const button = (label: string) =>
  Array.from(dialog().querySelectorAll<HTMLButtonElement>('button')).find((item) => item.textContent === label)!
const input = (label: string) => dialog().querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!
const fill = (field: HTMLInputElement, value: string) => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field, value)
  field.dispatchEvent(new Event('input', { bubbles: true }))
}
const mount = (props: Partial<ComponentProps<typeof EditVaultModal>>) =>
  act(async () =>
    root.render(
      <AndroidBackHandlerProvider application={mockApplication as unknown as WebApplication}>
        <EditVaultModal isVaultModalOpen closeVaultModal={mockClose} {...props} />
      </AndroidBackHandlerProvider>,
    ),
  )

beforeAll(() => {
  initializeI18n()
  window.matchMedia = (query) => ({
    ...originalMatchMedia(query),
    matches: query === '(prefers-reduced-motion: reduce)',
  })
})

afterAll(() => {
  window.matchMedia = originalMatchMedia
})

beforeEach(async () => {
  await changeLanguage('en-US')
  mockExistingVault = undefined
  mockCreateShared.mockResolvedValue(undefined)
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  document.querySelectorAll('[data-dialog-portal]').forEach((portal) => portal.remove())
})

it('preserves the draft, custom key and independent storage selection as the dialog changes languages', async () => {
  await mount({ creatingSharedVault: true })
  const vaultDialog = dialog()
  expect(vaultDialog.getAttribute('aria-label')).toBe('Create Shared Vault')
  const name = input('Vault name')
  const description = input('Vault description')
  await act(async () => {
    fill(name, 'My private draft')
    fill(description, 'Original description')
    button('Advanced options').click()
  })

  const keyType = vaultDialog.querySelectorAll<HTMLInputElement>('input[name="vault-key-type"]')[1]
  const storage = vaultDialog.querySelectorAll<HTMLInputElement>('input[name="vault-key-storage-mode"]')[2]
  await act(async () => keyType.click())
  await act(async () => storage.click())
  expect(keyType.checked).toBe(true)
  expect(storage.checked).toBe(true)

  await act(async () => button('Create Shared Vault').click())
  expect(vaultDialog.querySelector('[role=alert]')?.textContent).toBe('Enter a password for the custom vault key.')
  expect(mockCreateShared).not.toHaveBeenCalled()
  await act(() => changeLanguage('pt-PT'))
  expect(dialog()).toBe(vaultDialog)
  expect(vaultDialog.getAttribute('aria-label')).toBe('Criar cofre partilhado')
  expect(input('Nome do cofre')).toBe(name)
  expect(input('Descrição do cofre')).toBe(description)
  expect(vaultDialog.querySelector('[role=alert]')?.textContent).toBe(
    'Introduza uma palavra-passe para a chave personalizada do cofre.',
  )
  expect(keyType.checked).toBe(true)
  expect(storage.checked).toBe(true)

  const password = input('Escolha uma palavra-passe')
  await act(async () => {
    fill(password, 'test-private-key')
    password.focus()
  })
  await act(() => changeLanguage('ar'))
  expect(document.documentElement.dir).toBe('rtl')
  expect(vaultDialog.getAttribute('aria-label')).toBe('إنشاء خزانة مشتركة')
  expect(input('اختر كلمة مرور')).toBe(password)
  expect(password.value).toBe('test-private-key')
  expect(document.activeElement).toBe(password)
  expect(vaultDialog.querySelector('[role=radiogroup][aria-label="نوع مفتاح الخزنة"]')).not.toBeNull()
  expect(keyType.checked).toBe(true)
  expect(storage.checked).toBe(true)
  expect(mockCreateShared).not.toHaveBeenCalled()

  await act(async () => button(vaultDialog.getAttribute('aria-label')!).click())
  expect(mockCreateShared).toHaveBeenCalledTimes(1)
  expect(mockCreateShared).toHaveBeenCalledWith({
    name: 'My private draft',
    description: 'Original description',
    iconString: 'safe-square',
    storagePreference: KeySystemRootKeyStorageMode.Ephemeral,
    userInputtedPassword: 'test-private-key',
  })
  expect(mockCreatePrivate).not.toHaveBeenCalled()
  expect(mockClose).toHaveBeenCalledTimes(1)
})

it('keeps vault editing unavailable when the vault is locked after a live language change', async () => {
  mockExistingVault = {
    uuid: 'local-vault',
    name: 'Private vault',
    description: '',
    iconString: 'safe-square',
    rootKeyParams: { passwordType: KeySystemPasswordType.Randomized },
    keyStorageMode: KeySystemRootKeyStorageMode.Synced,
    isSharedVaultListing: () => false,
  } as unknown as VaultListingInterface
  await mount({ vault: mockExistingVault })
  const vaultDialog = dialog()
  expect(vaultDialog.querySelector('[role=status]')?.textContent).toBe('This vault is locked.')
  await act(() => changeLanguage('pt-PT'))
  expect(vaultDialog.querySelector('[role=status]')?.textContent).toBe('Este cofre está bloqueado.')
  expect(vaultDialog.querySelector('input')).toBeNull()
  expect(vaultDialog.querySelector('button')).toBeNull()
  expect(mockCreateShared).not.toHaveBeenCalled()
  expect(mockCreatePrivate).not.toHaveBeenCalled()
})
