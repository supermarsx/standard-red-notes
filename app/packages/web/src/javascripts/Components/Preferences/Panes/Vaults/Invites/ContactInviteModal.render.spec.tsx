/**
 * @jest-environment jsdom
 *
 * ContactInviteModal — RENDER guard for the silent-invite-failure fix (t101).
 *
 * Nearly every way `inviteContactToSharedVault` fails aborts inside the use case
 * BEFORE any request is issued (no account keypair, no key system root key, no
 * `isMe` contact for the vault, an unencryptable recipient key) and is reported
 * only as a `Result` failure. The modal used to discard that Result and close
 * unconditionally, so a send that never left the client looked identical to a
 * successful one. tsc and the SendContactInvites unit spec do NOT prove the real
 * modal wires the outcome to the alert, so this drives <ContactInviteModal> in
 * jsdom and pins:
 *   (a) loaded contacts render with a visible "Invite Selected Contacts" action;
 *   (b) a failing invite alerts with the reason and keeps the modal OPEN;
 *   (c) a succeeding invite closes the modal and raises no alert.
 */
import { act, createElement, ReactNode } from 'react'
import { createRoot, Root } from 'react-dom/client'
import { InviteRecord, Result, SharedVaultListingInterface, TrustedContactInterface } from '@standardnotes/snjs'

// Modal's responsive layout reads matchMedia, which jsdom does not implement.
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  }),
})

jest.mock('@standardnotes/toast', () => ({
  addToast: () => undefined,
  ToastType: { Error: 'error', Success: 'success', Regular: 'regular' },
}))

import ContactInviteModal from './ContactInviteModal'
import InviteItem from './InviteItem'
import ApplicationProvider from '@/Components/ApplicationProvider'
import AndroidBackHandlerProvider from '@/NativeMobileWeb/useAndroidBackHandler'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'

beforeAll(() => initializeI18n().changeLanguage('en'))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const vault = {
  name: 'Team vault',
  systemIdentifier: 'vault-1',
  sharing: { sharedVaultUuid: 'shared-1' },
} as unknown as SharedVaultListingInterface

const alice = { uuid: 'a', name: 'Alice', contactUuid: 'user-a' } as unknown as TrustedContactInterface

/**
 * Mirrors `InviteFailure.NoSelfContact` in
 * services/.../VaultInvite/UseCase/InviteToVault.ts, the single source of truth. Copied rather than
 * imported because `@standardnotes/snjs` resolves to its built bundle here.
 */
const NoSelfContactFailure =
  'Your own contact record could not be created, so the invitee would have no way to verify who invited them. Make sure you are signed in and that syncing has completed, then try again.'

const makeApplication = (inviteResult: Result<unknown> | Promise<Result<unknown>>) => {
  const alert = jest.fn().mockResolvedValue(undefined)
  const inviteContactToSharedVault = jest.fn().mockResolvedValue(inviteResult)
  const getInvitableContactsForSharedVault = jest.fn().mockResolvedValue([alice])
  const acceptInvite = jest.fn().mockResolvedValue(inviteResult)
  const getCollaborationIDFromInvite = jest.fn().mockReturnValue('collaboration-id')
  const addTrustedContactFromCollaborationID = jest.fn()

  const application = {
    alerts: { alert },
    addAndroidBackHandlerEventListener: () => () => undefined,
    setAndroidBackHandlerFallbackListener: () => undefined,
    addNativeMobileEventListener: () => () => undefined,
    isNativeMobileWeb: () => false,
    vaultUsers: { getFormattedMemberPermission: (permission: string) => permission },
    contacts: {
      getCollaborationIDFromInvite,
      findSenderContactForInvite: () => undefined,
      addTrustedContactFromCollaborationID,
    },
    vaultInvites: {
      getInvitableContactsForSharedVault,
      inviteContactToSharedVault,
      acceptInvite,
    },
  } as unknown as import('@/Application/WebApplication').WebApplication

  return {
    application,
    alert,
    inviteContactToSharedVault,
    getInvitableContactsForSharedVault,
    acceptInvite,
    addTrustedContactFromCollaborationID,
  }
}

let container: HTMLElement
let root: Root
const originalAnimate = HTMLElement.prototype.animate

beforeEach(() => {
  HTMLElement.prototype.animate = () =>
    ({ currentTime: 0, finished: Promise.resolve(), cancel: () => undefined }) as unknown as Animation
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  act(() => {
    root.unmount()
  })
  container.remove()
  HTMLElement.prototype.animate = originalAnimate
  await changeLanguage('en-US')
})

const buttons = () => Array.from(container.querySelectorAll('button')) as HTMLButtonElement[]

const findButton = (label: string) => buttons().find((button) => (button.textContent ?? '').includes(label))

const click = async (element: Element | undefined) => {
  expect(element).toBeDefined()
  await act(async () => {
    element?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  })
}

const renderInProviders = async (
  application: import('@/Application/WebApplication').WebApplication,
  children: ReactNode,
) => {
  await act(async () => {
    root.render(
      createElement(ApplicationProvider, {
        application,
        children: createElement(AndroidBackHandlerProvider, {
          application,
          children,
        }),
      }),
    )
  })
  // The contact list is loaded by an async effect.
  await act(async () => {
    await Promise.resolve()
  })
}

const render = (application: import('@/Application/WebApplication').WebApplication, onCloseDialog: () => void) =>
  renderInProviders(application, createElement(ContactInviteModal, { vault, onCloseDialog }))

describe('ContactInviteModal surfaces invites that never leave the client', () => {
  it('(a) renders the loaded contact and a visible invite action', async () => {
    const { application } = makeApplication(Result.ok({}))

    await render(application, jest.fn())

    expect(container.textContent).toContain('Alice')
    expect(container.textContent).not.toContain('No contacts available to invite.')
    expect(findButton('Invite Selected Contacts')).toBeDefined()
  })

  it('(b) alerts the reason and keeps the modal open when the invite fails before any request', async () => {
    const onCloseDialog = jest.fn()
    const { application, alert, inviteContactToSharedVault } = makeApplication(Result.fail(NoSelfContactFailure))

    await render(application, onCloseDialog)

    await click(container.querySelector('input[type="checkbox"]') ?? undefined)
    await click(findButton('Invite Selected Contacts'))

    expect(inviteContactToSharedVault).toHaveBeenCalledWith(vault, alice, 'read')
    expect(alert).toHaveBeenCalledTimes(1)
    expect(alert.mock.calls[0][0]).toContain(`Alice: ${NoSelfContactFailure}`)
    expect(onCloseDialog).not.toHaveBeenCalled()
    // Still open and still actionable, not stuck behind the in-flight spinner.
    expect(findButton('Invite Selected Contacts')?.disabled).toBe(false)
  })

  it('(c) closes without alerting when the invite succeeds', async () => {
    const onCloseDialog = jest.fn()
    const { application, alert } = makeApplication(Result.ok({}))

    await render(application, onCloseDialog)

    await click(container.querySelector('input[type="checkbox"]') ?? undefined)
    await click(findButton('Invite Selected Contacts'))

    expect(alert).not.toHaveBeenCalled()
    expect(onCloseDialog).toHaveBeenCalledTimes(1)
  })

  it('keeps the selected contact and permission during a pending send and reports the failure in the active language', async () => {
    let settle!: (result: Result<unknown>) => void
    const pending = new Promise<Result<unknown>>((resolve) => (settle = resolve))
    const onCloseDialog = jest.fn()
    const { application, alert, inviteContactToSharedVault, getInvitableContactsForSharedVault } =
      makeApplication(pending)
    await render(application, onCloseDialog)

    const checkbox = container.querySelector<HTMLInputElement>('input[type="checkbox"]')!
    await click(checkbox)
    const permission = container.querySelector('[role="combobox"]')!
    expect(permission.textContent).toContain('Read-only')
    await click(findButton('Invite Selected Contacts'))
    expect(findButton('Sending invites…')?.disabled).toBe(true)

    await act(async () => changeLanguage('pt-PT'))
    expect(container.querySelector('input[type="checkbox"]')).toBe(checkbox)
    expect(checkbox.checked).toBe(true)
    expect(permission.textContent).toContain('Apenas leitura')
    expect(findButton('A enviar convites…')?.disabled).toBe(true)
    expect(getInvitableContactsForSharedVault).toHaveBeenCalledTimes(1)
    expect(inviteContactToSharedVault).toHaveBeenCalledTimes(1)

    await act(async () => settle(Result.fail(NoSelfContactFailure)))
    expect(alert).toHaveBeenCalledWith(
      expect.stringContaining('Alice: Não foi possível criar o seu próprio contacto'),
      'Não foi possível enviar os convites',
    )
    expect(checkbox.checked).toBe(true)
    expect(onCloseDialog).not.toHaveBeenCalled()
    expect(inviteContactToSharedVault).toHaveBeenCalledWith(vault, alice, 'read')
  })
})

describe('Incoming vault invitations', () => {
  const invitation = {
    trusted: true,
    invite: { permission: 'write' },
    message: { data: { metadata: { name: 'Team vault', description: 'Project notes' } } },
  } as unknown as InviteRecord

  it('changes the invite action and permission without repeating an acceptance in progress', async () => {
    let settle!: (result: Result<unknown>) => void
    const pending = new Promise<Result<unknown>>((resolve) => (settle = resolve))
    const { application, acceptInvite, alert } = makeApplication(pending)
    await renderInProviders(application, createElement(InviteItem, { inviteRecord: invitation }))
    const accept = findButton('Accept invite')
    await click(accept)

    await act(async () => changeLanguage('pt-PT'))
    expect(container.textContent).toContain('Permissão: Leitura e escrita')
    expect(findButton('Aceitar convite')).toBe(accept)
    expect(container.textContent).toContain('Team vault')
    expect(container.textContent).toContain('Project notes')
    expect(acceptInvite).toHaveBeenCalledTimes(1)
    expect(acceptInvite).toHaveBeenCalledWith(invitation)

    await act(async () => settle(Result.fail('Could not accept vault invitation: upstream detail')))
    expect(alert).toHaveBeenCalledWith('Não foi possível aceitar o convite para o cofre: upstream detail')
  })

  it('keeps the trusted contact draft and CollaborationID while translating the open modal', async () => {
    const { application, acceptInvite, addTrustedContactFromCollaborationID } = makeApplication(Result.ok({}))
    await renderInProviders(application, createElement(InviteItem, { inviteRecord: { ...invitation, trusted: false } }))
    await click(findButton('Add trusted contact'))
    const name = document.querySelector<HTMLInputElement>('#invite-name-input')!
    const id = document.querySelector<HTMLInputElement>('#invite-email-input')!
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    await act(async () => {
      setValue.call(name, 'Draft contact name')
      name.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => changeLanguage('pt-PT'))
    expect(document.querySelector('#invite-name-input')).toBe(name)
    expect(name.value).toBe('Draft contact name')
    expect(id.value).toBe('collaboration-id')
    expect(name.closest('label')?.textContent).toContain('Nome')
    expect(acceptInvite).not.toHaveBeenCalled()
    expect(addTrustedContactFromCollaborationID).not.toHaveBeenCalled()
  })
})
