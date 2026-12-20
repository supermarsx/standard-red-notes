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
import { InviteRecord, Result, SharedVaultListingInterface, TrustedContactInterface } from '@standardrednotes/snjs'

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

jest.mock('@standardrednotes/toast', () => ({
  ...jest.requireActual('@standardrednotes/styles/src/Alert/Alert'),
  ...jest.requireActual('@standardrednotes/toast/src/index'),
}))

import ContactInviteModal from './ContactInviteModal'
import InviteItem from './InviteItem'
import ContactItem from '../Contacts/ContactItem'
import CollaborationIDSection from '../Contacts/CollaborationIDSection'
import EditContactModal from '../Contacts/EditContactModal'
import ApplicationProvider from '@/Components/ApplicationProvider'
import AndroidBackHandlerProvider from '@/NativeMobileWeb/useAndroidBackHandler'
import { changeLanguage, initializeI18n, localizeAlertActions } from '@/Internationalization/i18n'

beforeAll(() => {
  initializeI18n()
  localizeAlertActions()
  return changeLanguage('en-US')
})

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
 * imported because `@standardrednotes/snjs` resolves to its built bundle here.
 */
const NoSelfContactFailure =
  'Your own contact record could not be created, so the invitee would have no way to verify who invited them. Make sure you are signed in and that syncing has completed, then try again.'

const makeApplication = (inviteResult: Result<unknown> | Promise<Result<unknown>>) => {
  const inviteContactToSharedVault = jest.fn().mockResolvedValue(inviteResult)
  const getInvitableContactsForSharedVault = jest.fn().mockResolvedValue([alice])
  const acceptInvite = jest.fn().mockResolvedValue(inviteResult)
  const getCollaborationIDFromInvite = jest.fn().mockReturnValue('collaboration-id')
  const addTrustedContactFromCollaborationID = jest.fn()
  const deleteContact = jest.fn().mockResolvedValue(Result.fail('Cannot delete contact that belongs to an owned vault'))
  const editTrustedContactFromCollaborationID = jest.fn()

  const application = {
    addAndroidBackHandlerEventListener: () => () => undefined,
    setAndroidBackHandlerFallbackListener: () => undefined,
    addNativeMobileEventListener: () => () => undefined,
    isNativeMobileWeb: () => false,
    vaultUsers: { getFormattedMemberPermission: (permission: string) => permission },
    contacts: {
      isCollaborationEnabled: () => false,
      deleteContact,
      editTrustedContactFromCollaborationID,
      findContact: () => alice,
      getCollaborationIDForTrustedContact: () => 'collaboration-id',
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
    inviteContactToSharedVault,
    getInvitableContactsForSharedVault,
    acceptInvite,
    addTrustedContactFromCollaborationID,
    deleteContact,
    editTrustedContactFromCollaborationID,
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
    alertDialogElement()?.querySelector<HTMLButtonElement>('#button-0')?.click()
    root.unmount()
  })
  container.remove()
  HTMLElement.prototype.animate = originalAnimate
  await changeLanguage('en-US')
})

const buttons = () => Array.from(container.querySelectorAll('button')) as HTMLButtonElement[]
const alertDialogElement = () => document.querySelector('.sk-modal')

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

it('distinguishes a failed contact list from an empty one and never enables inviting on failure', async () => {
  const { application, getInvitableContactsForSharedVault, inviteContactToSharedVault } = makeApplication(Result.ok({}))
  getInvitableContactsForSharedVault.mockRejectedValueOnce(new Error('Unavailable'))
  await render(application, jest.fn())
  expect(container.querySelector('[role=alert]')?.textContent).toContain('Could not load sharing access')
  expect(findButton('Invite Selected Contacts')).toBeUndefined()
  expect(inviteContactToSharedVault).not.toHaveBeenCalled()
})

it('adds an open email match from the invite dialog without assigning permissions or sending an invite', async () => {
  const {
    application,
    getInvitableContactsForSharedVault,
    inviteContactToSharedVault,
    addTrustedContactFromCollaborationID,
  } = makeApplication(Result.ok({}))
  const uuid = '11111111-2222-4333-8444-555555555555'
  const match = { uuid, email: 'friend@example.org', collaborationId: btoa(`1:${uuid}:public:signing`) }
  const friend = { uuid: 'b', name: match.email, contactUuid: uuid }
  const request = jest
    .fn()
    .mockResolvedValueOnce({ ok: true, data: { policy: 'open', mode: 'approval', incoming: [], matches: [] } })
    .mockResolvedValueOnce({ ok: true, data: { received: true, match } })
  Object.assign(application, { httpOnlyJsonRequest: request })
  Object.assign(application.contacts, { findContact: () => undefined })
  addTrustedContactFromCollaborationID.mockResolvedValue(friend)
  getInvitableContactsForSharedVault.mockResolvedValueOnce([alice]).mockResolvedValueOnce([alice, friend])
  const close = jest.fn()
  await render(application, close)
  await click(container.querySelector('input[type=checkbox]')!)
  await click(findButton('Add New Contact'))
  expect(container.querySelector('#invite-email-input')).not.toBeNull()
  await click(findButton('Add by email'))
  expect(container.querySelector('#invite-email-input')).toBeNull()
  const email = container.querySelector<HTMLInputElement>('input[type=email]')!
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(email, match.email)
    email.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await act(async () => email.form!.requestSubmit())
  await click(findButton('Add to contacts'))
  expect(addTrustedContactFromCollaborationID).not.toHaveBeenCalled()
  await click(findButton('Add Contact'))
  expect(addTrustedContactFromCollaborationID).toHaveBeenCalledWith(match.collaborationId, match.email)
  expect(getInvitableContactsForSharedVault).toHaveBeenCalledTimes(2)
  expect(container.querySelector<HTMLInputElement>('#a')?.checked).toBe(true)
  expect(container.querySelector<HTMLInputElement>('#b')?.checked).toBe(false)
  expect(inviteContactToSharedVault).not.toHaveBeenCalled()
  expect(close).not.toHaveBeenCalled()
})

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
    const { application, inviteContactToSharedVault } = makeApplication(Result.fail(NoSelfContactFailure))

    await render(application, onCloseDialog)

    await click(container.querySelector('input[type="checkbox"]') ?? undefined)
    await click(findButton('Invite Selected Contacts'))

    expect(inviteContactToSharedVault).toHaveBeenCalledWith(vault, alice, 'read')
    const message = alertDialogElement()
    expect(message?.textContent).toContain(`Alice: ${NoSelfContactFailure}`)
    await act(() => changeLanguage('pt-PT'))
    expect(alertDialogElement()).toBe(message)
    expect(message?.textContent).toContain('Alice: Não foi possível criar o seu próprio contacto')
    expect(onCloseDialog).not.toHaveBeenCalled()
    // Still open and still actionable, not stuck behind the in-flight spinner.
    expect(container.querySelector<HTMLInputElement>('input[type="checkbox"]')?.checked).toBe(true)
  })

  it('(c) closes without alerting when the invite succeeds', async () => {
    const onCloseDialog = jest.fn()
    const { application } = makeApplication(Result.ok({}))

    await render(application, onCloseDialog)

    await click(container.querySelector('input[type="checkbox"]') ?? undefined)
    await click(findButton('Invite Selected Contacts'))

    expect(alertDialogElement()).toBeNull()
    expect(onCloseDialog).toHaveBeenCalledTimes(1)
  })

  it('keeps the selected contact and permission during a pending send and reports the failure in the active language', async () => {
    let settle!: (result: Result<unknown>) => void
    const pending = new Promise<Result<unknown>>((resolve) => (settle = resolve))
    const onCloseDialog = jest.fn()
    const { application, inviteContactToSharedVault, getInvitableContactsForSharedVault } = makeApplication(pending)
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
    expect(alertDialogElement()?.textContent).toContain('Alice: Não foi possível criar o seu próprio contacto')
    expect(alertDialogElement()?.textContent).toContain('Não foi possível enviar os convites')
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
    const { application, acceptInvite } = makeApplication(pending)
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
    expect(alertDialogElement()?.textContent).toContain('Não foi possível aceitar este convite para o cofre.')
    expect(alertDialogElement()?.textContent).not.toContain('upstream detail')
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
    expect(id.closest('label')?.textContent).toContain('CollaborationID do contacto')
    await act(async () => changeLanguage('ja'))
    expect(name.closest('label')?.textContent).toContain('連絡先の名前')
    expect(id.closest('label')?.textContent).toContain('連絡先の CollaborationID')
    expect(document.body.textContent).toContain('ここに入力すると、その相手を連絡先に追加できます。')
    expect(document.querySelector('#invite-name-input')).toBe(name)
    expect(name.value).toBe('Draft contact name')
    expect(id.value).toBe('collaboration-id')
    expect(acceptInvite).not.toHaveBeenCalled()
    expect(addTrustedContactFromCollaborationID).not.toHaveBeenCalled()
  })
})

it('retranslates the heading for your CollaborationID in place', async () => {
  const { application } = makeApplication(Result.ok({}))
  await renderInProviders(application, createElement(CollaborationIDSection))
  expect(container.textContent).toContain('Your CollaborationID')
  await act(() => changeLanguage('pt-PT'))
  expect(container.textContent).toContain('O seu CollaborationID')
  await act(() => changeLanguage('ja'))
  expect(container.textContent).toContain('自分の CollaborationID')
})

it('retranslates the contact deletion confirmation and explains why an owned vault prevents it', async () => {
  const { application, deleteContact } = makeApplication(Result.ok({}))
  await renderInProviders(application, createElement(ContactItem, { contact: alice }))
  await click(findButton('Delete'))
  const confirmation = alertDialogElement()
  expect(confirmation?.textContent).toContain('Are you sure you want to delete this contact?')
  await act(() => changeLanguage('pt-PT'))
  expect(alertDialogElement()).toBe(confirmation)
  expect(confirmation?.textContent).toContain('Quer mesmo eliminar este contacto?')
  expect(deleteContact).not.toHaveBeenCalled()
  await click(confirmation?.querySelector('#button-1') ?? undefined)
  expect(deleteContact).toHaveBeenCalledWith(alice)
  expect(alertDialogElement()?.textContent).toContain('Remova este contacto dos cofres de que é proprietário')
})

it('keeps the contact form open and retranslates a rejected CollaborationID edit', async () => {
  const { application, editTrustedContactFromCollaborationID } = makeApplication(Result.ok({}))
  const onCloseDialog = jest.fn()
  editTrustedContactFromCollaborationID.mockRejectedValue(
    new Error("Collaboration ID's user uuid does not match contact UUID"),
  )
  const diagnostic = jest.spyOn(console, 'error').mockImplementation(() => undefined)
  try {
    await renderInProviders(
      application,
      createElement(EditContactModal, { editContactUuid: alice.contactUuid, onCloseDialog }),
    )
    await click(findButton('Save Contact'))
    expect(editTrustedContactFromCollaborationID).toHaveBeenCalledWith(alice, {
      name: 'Alice',
      collaborationID: 'collaboration-id',
    })
    const failed = alertDialogElement()
    expect(failed?.textContent).toContain('This CollaborationID belongs to a different contact.')
    await act(() => changeLanguage('pt-PT'))
    expect(alertDialogElement()).toBe(failed)
    expect(failed?.textContent).toContain('Este CollaborationID pertence a outro contacto.')
    expect(onCloseDialog).not.toHaveBeenCalled()
  } finally {
    diagnostic.mockRestore()
  }
})
