import { act } from 'react'
import { createRoot } from 'react-dom/client'
import {
  KeySystemPasswordType,
  KeySystemRootKeyStorageMode,
  Result,
  type VaultListingInterface,
} from '@standardrednotes/snjs'
import ApplicationProvider from '@/Components/ApplicationProvider'
import { changeLanguage, initializeI18n, localizeAlertActions } from '@/Internationalization/i18n'
import { formatBytes } from '@/Utils/StorageQuota'
import VaultItem from './VaultItem'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

// Keep the card and the real unlock hook mounted while replacing the child editors.
jest.mock('./VaultModal/EditVaultModal', () => ({
  __esModule: true,
  default: ({ isVaultModalOpen }: { isVaultModalOpen: boolean }) => (isVaultModalOpen ? <div data-edit-vault /> : null),
}))
jest.mock('../Invites/ContactInviteModal', () => ({ __esModule: true, default: () => null }))
jest.mock('@/Components/Modal/ModalOverlay', () => ({ __esModule: true, default: () => null }))
jest.mock('@standardrednotes/styles', () => jest.requireActual('@standardrednotes/styles/src/Alert/Alert'))

const dialog = () => document.querySelector('.sk-modal')
const clickDialog = (index: number) =>
  act(async () => dialog()?.querySelector<HTMLButtonElement>(`#button-${index}`)?.click())

const name = 'Original vault name'
const description = 'Original vault description'
const vaultId = 'c0d0e005-ff76-4519-b140-c76582799b28'
const bytes = Math.round(1024 ** 2 * 1.25)

function deferred<Value>() {
  let resolve!: (value: Value) => void
  const promise = new Promise<Value>((done) => (resolve = done))
  return { promise, resolve }
}

function fixture({ shared = false, owner = true } = {}) {
  const vault = {
    name,
    description,
    systemIdentifier: vaultId,
    iconString: 'archive',
    keyPasswordType: KeySystemPasswordType.UserInputted,
    keyStorageMode: KeySystemRootKeyStorageMode.Ephemeral,
    sharing: shared ? { fileBytesUsed: bytes } : undefined,
    isSharedVaultListing: () => shared,
  } as unknown as VaultListingInterface
  const unlockVault = jest.fn().mockResolvedValue(false)
  const lockNonPersistentVault = jest.fn().mockResolvedValue(undefined)
  const deleteVault = jest.fn().mockResolvedValue(false)
  const authorizeVaultDeletion = jest.fn().mockResolvedValue(Result.ok(false))
  const leaveSharedVault = jest.fn().mockResolvedValue(undefined)
  const deleteSharedVault = jest.fn().mockResolvedValue(undefined)
  const application = {
    hasAccount: () => true,
    featuresController: { isEntitledToSharedVaults: () => true },
    vaults: { deleteVault, authorizeVaultDeletion },
    vaultUsers: {
      leaveSharedVault,
      isCurrentUserSharedVaultAdmin: () => owner,
      isCurrentUserSharedVaultOwner: () => owner,
    },
    vaultLocks: { isVaultLocked: () => true, addEventObserver: () => () => undefined, lockNonPersistentVault },
    vaultDisplayService: { unlockVault },
    sharedVaults: { deleteSharedVault },
  } as never
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  const mount = () =>
    act(async () =>
      root.render(
        <ApplicationProvider application={application}>
          <VaultItem vault={vault} />
        </ApplicationProvider>,
      ),
    )
  const button = (label: string) => [...container.querySelectorAll('button')].find((item) => item.textContent === label)
  const dispose = async () => {
    await clickDialog(0)
    await act(async () => root.unmount())
    container.remove()
  }
  return {
    vault,
    mount,
    dispose,
    container,
    button,
    unlockVault,
    authorizeVaultDeletion,
    deleteVault,
    deleteSharedVault,
    leaveSharedVault,
  }
}

beforeEach(async () => {
  initializeI18n()
  localizeAlertActions()
  await changeLanguage('en-US')
})

afterEach(async () => {
  await changeLanguage('en-US')
})

it('relabels storage, the ID field and actions without restarting a pending unlock or changing the vault name', async () => {
  const pending = deferred<boolean>()
  const view = fixture({ shared: true })
  view.unlockVault.mockReturnValueOnce(pending.promise)
  try {
    await view.mount()
    const edit = view.button('Edit')!
    const id = view.container.querySelector('bdi[dir="ltr"]')
    expect(id?.textContent).toBe(vaultId)
    expect(view.container.textContent).toContain(`File storage used: ${formatBytes(bytes, 'en-US')}`)
    await act(async () => edit.click())
    await act(async () => changeLanguage('ar'))
    expect(view.container.querySelector('bdi[dir="ltr"]')).toBe(id)
    expect(view.container.textContent).toContain('معرّف الخزنة')
    expect(view.container.textContent).toContain(formatBytes(bytes, 'ar'))
    expect(view.container.textContent).toContain(name)
    expect(view.container.textContent).toContain(description)
    expect(view.button('تحرير')).toBe(edit)
    expect(view.unlockVault).toHaveBeenCalledTimes(1)
    expect(view.unlockVault).toHaveBeenCalledWith(view.vault)
    expect(view.container.querySelector('[data-edit-vault]')).toBeNull()
    await act(async () => pending.resolve(true))
    expect(view.container.querySelector('[data-edit-vault]')).not.toBeNull()
  } finally {
    await view.dispose()
  }
})

it('requires confirmation and authorization before deletion and presents a late failure in the active language', async () => {
  const view = fixture()
  const deleting = deferred<boolean>()
  view.authorizeVaultDeletion.mockResolvedValueOnce(Result.ok(false)).mockResolvedValueOnce(Result.ok(true))
  view.deleteVault.mockReturnValueOnce(deleting.promise)
  try {
    await view.mount()
    await act(async () => view.button('Delete')!.click())
    await clickDialog(0)
    expect(view.authorizeVaultDeletion).not.toHaveBeenCalled()
    await act(async () => view.button('Delete')!.click())
    const confirmation = dialog()
    await act(async () => changeLanguage('pt-PT'))
    expect(dialog()).toBe(confirmation)
    expect(confirmation?.textContent).toContain(
      'Eliminar um cofre elimina permanentemente todos os seus itens e ficheiros.',
    )
    expect(confirmation?.textContent).toContain('Eliminar este cofre?')
    await clickDialog(1)
    expect(view.authorizeVaultDeletion).toHaveBeenCalledWith(view.vault)
    expect(view.deleteVault).not.toHaveBeenCalled()
    await act(async () => view.button('Eliminar')!.click())
    await clickDialog(1)
    await act(async () => changeLanguage('en-US'))
    await act(async () => deleting.resolve(false))
    expect(view.deleteVault).toHaveBeenCalledTimes(1)
    expect(view.deleteVault).toHaveBeenCalledWith(view.vault)
    expect(view.deleteSharedVault).not.toHaveBeenCalled()
    expect(dialog()?.textContent).toContain('Unable to delete the vault. Please try again.')
  } finally {
    await view.dispose()
  }
})

it('localizes a shared member’s leave confirmation and keeps owner actions unavailable', async () => {
  const view = fixture({ shared: true, owner: false })
  try {
    await view.mount()
    expect(view.button('Delete')).toBeUndefined()
    expect(view.button('Invite contacts')).toBeUndefined()
    await act(async () => view.button('Leave vault')!.click())
    await clickDialog(0)
    expect(view.leaveSharedVault).not.toHaveBeenCalled()
    await act(async () => view.button('Leave vault')!.click())
    const confirmation = dialog()
    await act(async () => changeLanguage('pt-PT'))
    expect(view.button('Eliminar')).toBeUndefined()
    expect(view.button('Convidar contactos')).toBeUndefined()
    expect(dialog()).toBe(confirmation)
    expect(confirmation?.textContent).toContain('Todos os itens e ficheiros deste cofre serão removidos da sua conta.')
    expect(confirmation?.textContent).toContain('Sair deste cofre?')
    await clickDialog(1)
    expect(view.leaveSharedVault).toHaveBeenCalledTimes(1)
    expect(view.leaveSharedVault).toHaveBeenCalledWith(view.vault)
    expect(view.authorizeVaultDeletion).not.toHaveBeenCalled()
  } finally {
    await view.dispose()
  }
})
