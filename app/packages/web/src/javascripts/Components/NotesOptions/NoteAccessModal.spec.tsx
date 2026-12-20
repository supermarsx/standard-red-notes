/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { WebApplication } from '@/Application/WebApplication'
import type { SNNote } from '@standardrednotes/snjs'
import NoteAccessModal from './NoteAccessModal'

import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'

beforeAll(() => initializeI18n().changeLanguage('en'))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

jest.mock('../Modal/Modal', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => children,
}))
jest.mock('../Modal/ModalOverlay', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => children,
}))
jest.mock('../Button/Button', () => ({
  __esModule: true,
  default: ({ label, onClick, disabled }: { label: string; onClick: () => void; disabled?: boolean }) => (
    <button onClick={onClick} disabled={disabled}>
      {label}
    </button>
  ),
}))
jest.mock('../Preferences/Panes/Vaults/Invites/ContactInviteModal', () => ({
  __esModule: true,
  default: ({ defaultPermission, allowAdminInvites }: { defaultPermission: string; allowAdminInvites: boolean }) => (
    <div data-invite-role={defaultPermission} data-allow-admin={allowAdminInvites} />
  ),
}))
jest.mock('../Preferences/Panes/Vaults/Vaults/VaultModal/VaultModalMembers', () => ({
  VaultModalMembers: () => <div data-members />,
}))
jest.mock('../Preferences/Panes/Vaults/Vaults/VaultModal/VaultModalInvites', () => ({
  VaultModalInvites: () => <div data-pending-invites />,
}))

const getButton = (container: HTMLElement, label: string) =>
  [...container.querySelectorAll('button')].find((button) => button.textContent === label)

it('moves only the selected note before offering write invitations and reuses the existing vault', async () => {
  const note = { uuid: 'note-1', title: 'Draft' } as SNNote
  const vault = { name: 'Draft', isSharedVaultListing: () => true }
  const getItemVault = jest.fn().mockReturnValue(undefined)
  const createSharedVault = jest.fn().mockResolvedValue(vault)
  const moveItemToVault = jest.fn().mockImplementation(() => {
    getItemVault.mockReturnValue(vault)
    return Promise.resolve({ isFailed: () => false })
  })
  const application = {
    items: {
      findItem: () => note,
      getItemLinkedFiles: () => [],
      getItemLinkedNotes: () => [],
      getUnsortedTagsForItem: () => [],
    },
    sessions: { getUser: () => ({ uuid: 'owner' }) },
    sharedVaults: { createSharedVault },
    vaults: { moveItemToVault, getItemVault },
    protections: { requiresPasscode: () => false },
    vaultUsers: { getSharedVaultUsersFromServer: async () => [], isCurrentUserSharedVaultAdmin: () => true },
    vaultInvites: { getOutboundInvites: async () => [{ uuid: 'pending' }] },
  } as unknown as WebApplication
  const element = document.createElement('div')
  const root = createRoot(element)
  try {
    await act(async () => root.render(<NoteAccessModal application={application} note={note} close={jest.fn()} />))
    expect(getButton(element, 'Invite people')).toBeUndefined()
    const enable = getButton(element, 'Enable sharing')
    await act(async () => {
      await initializeI18n().changeLanguage('pt-PT')
    })
    expect(getButton(element, 'Ativar partilha')).toBe(enable)
    await act(async () => enable?.click())
    expect(createSharedVault).toHaveBeenCalledTimes(1)
    expect(moveItemToVault).toHaveBeenCalledWith(vault, note)
    expect(element.querySelector('[data-members]')).not.toBeNull()
    expect(element.querySelector('[data-pending-invites]')).not.toBeNull()
    expect(element.textContent).toContain('O acesso é definido pelo cofre partilhado Draft')
    await act(async () => changeLanguage('de'))
    expect(element.textContent).toContain(
      'Der freigegebene Tresor Draft legt die Zugriffsrechte für seinen Inhalt fest.',
    )
    expect(element.querySelector('strong')?.textContent).toBe('Draft')
    expect(getButton(element, 'Personen einladen')).toBeDefined()
    await act(async () => {
      await initializeI18n().changeLanguage('en')
    })
    await act(async () => getButton(element, 'Invite people')?.click())
    expect(element.querySelector('[data-invite-role="Write"][data-allow-admin="false"]')).not.toBeNull()
    await act(async () =>
      root.render(<NoteAccessModal key="reopened" application={application} note={note} close={jest.fn()} />),
    )
    expect(getButton(element, 'Enable sharing')).toBeUndefined()
    expect(createSharedVault).toHaveBeenCalledTimes(1)
  } finally {
    await act(async () => root.unmount())
  }
})
