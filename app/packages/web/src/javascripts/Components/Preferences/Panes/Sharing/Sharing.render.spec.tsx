/**
 * @jest-environment jsdom
 *
 * Sharing pane — RENDER guard for the unification into subtabs (t52).
 *
 * The standalone "Share Links" pane was folded into Sharing as a second subtab,
 * so Sharing is now a two-subtab shell (Shared vaults / Share links) built with
 * PreferencesSubtabs. tsc staying green does NOT prove the shell renders both
 * tabs and mounts a panel. This spec drives the REAL <Sharing> in jsdom and
 * pins:
 *   (a) both subtab titles appear in the tab bar;
 *   (b) the default (Shared vaults) panel mounts non-empty — here the signed-out
 *       gate message, proving the Shared-vaults content renders;
 *   (c) clicking "Share links" swaps to the reused Shares panel.
 *
 * Signed-out fixtures exercise the tab navigation. The signed-in fixture
 * exercises the collaboration overview and its action dialogs. The Shares
 * child is stubbed here and covered separately.
 */
import { initializeI18n, changeLanguage, localizeAlertActions } from '@/Internationalization/i18n'
import { ClientDisplayableError, Result } from '@standardrednotes/snjs'
import { act, createElement } from 'react'
import { createRoot, Root } from 'react-dom/client'

jest.mock('@standardrednotes/toast', () => ({
  ...jest.requireActual('@standardrednotes/styles/src/Alert/Alert'),
  ...jest.requireActual('@standardrednotes/toast/src/index'),
}))

// The Share links subtab reuses the standalone Shares pane as-is; stub it with a
// sentinel so we can assert the tab swap without its legacyApi surface.
jest.mock('../Shares/Shares', () => ({
  __esModule: true,
  default: () => createElement('div', null, 'SHARE_LINKS_PANEL_SENTINEL'),
}))

import Sharing from './Sharing'
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

// hasAccount:false → the Shared-vaults subtab renders its signed-out gate and
// needs no live vault data. The remaining stubs only keep the (still-mounted)
// effects from throwing; they resolve to empty.
const makeApplication = () =>
  ({
    hasAccount: () => false,
    getUserVersion: () => undefined,
    featuresController: { isEntitledToSharedVaults: () => false },
    sessions: { getUser: () => ({ uuid: 'self' }) },
    contacts: { getAllContacts: () => [] },
    vaultInvites: {
      getCachedPendingInviteRecords: () => [],
      downloadInboundInvites: async () => undefined,
      addEventObserver: () => () => undefined,
    },
    vaultUsers: { addEventObserver: () => () => undefined },
    vaults: { getVaults: () => [] },
    items: { items: [], streamItems: () => () => undefined },
    preferencesController: { openPreferences: () => undefined },
  }) as unknown as import('@/Application/WebApplication').WebApplication

let container: HTMLElement
let root: Root

beforeEach(async () => {
  initializeI18n()
  localizeAlertActions()
  await changeLanguage('en-US')
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => {
    document.querySelector<HTMLButtonElement>('.sk-modal #button-0')?.click()
    root.unmount()
  })
  container.remove()
})

const render = async () => {
  await act(async () => {
    root.render(createElement(Sharing, { application: makeApplication() }))
  })
}

const tabButtons = () => Array.from(container.querySelectorAll('[role="tab"]')) as HTMLButtonElement[]
const vaultToggle = (name: string) =>
  Array.from(container.querySelectorAll<HTMLButtonElement>('button[aria-expanded][aria-controls]')).find((button) =>
    button.textContent?.includes(name),
  )!

const clickTab = async (title: string) => {
  const tab = tabButtons().find((b) => (b.textContent ?? '').includes(title))
  expect(tab).toBeDefined()
  await act(async () => {
    tab?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  })
}

describe('Sharing pane renders its two subtabs', () => {
  it('mounts only the open vault and pages and searches across its item types', async () => {
    const app = makeApplication()
    const vaults = ['Team', 'Personal', 'Empty'].map((name) => ({
      name,
      uuid: name,
      systemIdentifier: name,
      isSharedVaultListing: () => true,
    }))
    const items = Array.from({ length: 2001 }, (_, index) => ({
      uuid: String(index),
      title: 'Report ' + String(index).padStart(4, '0'),
      key_system_identifier: 'Team',
      content_type: index < 19 ? 'Note' : 'Tag',
    }))
    items.push({ uuid: 'private', title: 'Personal entry', key_system_identifier: 'Personal', content_type: 'Note' })
    const getMembers = jest.fn(async () => [])
    Object.assign(app, {
      hasAccount: () => true,
      featuresController: { isEntitledToSharedVaults: () => true },
      vaults: { getVaults: () => vaults },
      vaultUsers: {
        ...app.vaultUsers,
        getSharedVaultUsersFromServer: getMembers,
        isCurrentUserSharedVaultOwner: () => false,
        isCurrentUserSharedVaultAdmin: () => false,
        isCurrentUserReadonlyVaultMember: () => false,
      },
      items: { ...app.items, items },
    })
    await act(async () => root.render(createElement(Sharing, { application: app })))
    const fetches = getMembers.mock.calls.length
    const team = vaultToggle('Team')
    const panel = document.getElementById(team.getAttribute('aria-controls')!)!
    const rows = () => panel.querySelectorAll('li')
    expect(panel.getAttribute('aria-labelledby')).toBe(team.id)
    expect(team.getAttribute('aria-expanded')).toBe('false')
    expect(team.textContent).toContain('2,001')
    expect(panel.hidden).toBe(true)
    expect(rows()).toHaveLength(0)
    await act(async () => team.click())
    expect(team.getAttribute('aria-expanded')).toBe('true')
    expect(panel.hidden).toBe(false)
    expect(rows()).toHaveLength(20)
    expect(rows()[19].textContent).toBe('Report 0019')
    expect(panel.textContent).toContain('Notes (19)')
    expect(panel.textContent).toContain('Topics (1,982)')
    const [previous, next] = panel.querySelectorAll('button')
    expect(previous.disabled).toBe(true)
    await act(async () => next.click())
    expect(rows()[0].textContent).toBe('Report 0020')
    await act(async () => previous.click())
    expect(rows()[0].textContent).toBe('Report 0000')
    await act(async () => next.click())
    const search = panel.querySelector('input')!
    const filter = (value: string) =>
      act(() => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(search, value)
        search.dispatchEvent(new Event('input', { bubbles: true }))
      })
    await filter('REPORT 2000')
    expect(rows()).toHaveLength(1)
    expect(rows()[0].textContent).toBe('Report 2000')
    await filter('Personal entry')
    expect(panel.textContent).toContain('No results')
    await filter('')
    expect(rows()[0].textContent).toBe('Report 0000')
    await act(async () => vaultToggle('Personal').click())
    expect(team.getAttribute('aria-expanded')).toBe('false')
    expect(panel.childElementCount).toBe(0)
    expect(container.textContent).toContain('Personal entry')
    await act(async () => vaultToggle('Empty').click())
    expect(container.textContent).not.toContain('Personal entry')
    expect(container.textContent).toContain('No items shared in this vault yet.')
    await act(async () => vaultToggle('Empty').click())
    expect(vaultToggle('Empty').getAttribute('aria-expanded')).toBe('false')
    expect(getMembers).toHaveBeenCalledTimes(fetches)
  })

  it('relabels fetched vaults and invitations without refetching or changing member identities', async () => {
    const vault = { uuid: 'v1', name: 'Team Atlas', systemIdentifier: 'vault-system', isSharedVaultListing: () => true }
    const member = { uuid: 'membership', user_uuid: 'colleague', permission: 'write' }
    const invite = { uuid: 'invite-1', permission: 'read' }
    const record = { trusted: true, invite, message: { data: { metadata: { name: 'Incoming Atlas' } } } }
    const getMembers = jest.fn(async () => [member])
    const acceptInvite = jest.fn(async () => Result.fail('Could not accept vault invitation: Invite not found'))
    const deleteInvite = jest.fn(async () =>
      ClientDisplayableError.FromString('Failed to delete invite {"id":"local-id"}'),
    )
    const removeUser = jest.fn(async () => {
      throw new Error('Cannot remove user from locked vault')
    })
    const contactName = 'Ada <img> & Santos'
    const app = makeApplication()
    Object.assign(app, {
      hasAccount: () => true,
      featuresController: { isEntitledToSharedVaults: () => true },
      contacts: { getAllContacts: () => [{ contactUuid: 'colleague', name: contactName }] },
      vaults: { getVaults: () => [vault] },
      vaultUsers: {
        ...app.vaultUsers,
        getSharedVaultUsersFromServer: getMembers,
        isCurrentUserSharedVaultOwner: () => true,
        isCurrentUserSharedVaultAdmin: () => true,
        isCurrentUserReadonlyVaultMember: () => false,
        isVaultUserOwner: () => false,
        removeUserFromSharedVault: removeUser,
      },
      vaultInvites: {
        ...app.vaultInvites,
        getCachedPendingInviteRecords: () => [record],
        getOutboundInvites: async () => [],
        acceptInvite,
        deleteInvite,
      },
      items: {
        ...app.items,
        items: [
          { uuid: 'note1', title: 'Untitled', content_type: 'Note', key_system_identifier: 'vault-system' },
          { uuid: 'note2', title: '', content_type: 'Note', key_system_identifier: 'vault-system' },
          { uuid: 'note3', title: 'Ład', content_type: 'Note', key_system_identifier: 'vault-system' },
          { uuid: 'note4', title: 'Luz', content_type: 'Note', key_system_identifier: 'vault-system' },
        ],
      },
    })
    await act(async () => root.render(createElement(Sharing, { application: app })))
    expect(container.textContent).toContain('Sharing and collaboration')
    const fetches = getMembers.mock.calls.length
    const noteTitles = () =>
      [...container.querySelectorAll('li')]
        .map((item) => item.textContent)
        .filter((title) => title === 'Ład' || title === 'Luz')
    expect(noteTitles()).toEqual([])
    await act(async () => vaultToggle('Team Atlas').click())
    expect(noteTitles()).toEqual(['Ład', 'Luz'])
    await act(() => changeLanguage('pl'))
    expect(noteTitles()).toEqual(['Luz', 'Ład'])
    expect(getMembers).toHaveBeenCalledTimes(fetches)
    await act(() => changeLanguage('pt-PT'))
    expect(tabButtons()[0].textContent).toBe('Cofres partilhados')
    expect(container.textContent).toContain('Proprietário')
    expect(container.textContent).toContain('Leitura e escrita')
    expect(container.textContent).toContain(contactName)
    expect(container.textContent).toContain('Incoming Atlas')
    expect(container.textContent).toContain('Team Atlas')
    expect(container.textContent).toContain('Untitled')
    expect(container.textContent).toContain('Sem título')
    expect(container.textContent).toContain('Itens partilhados: 4')
    const button = (label: string) =>
      Array.from(container.querySelectorAll('button')).find((b) => b.textContent === label)!
    const dialog = () => document.querySelector('.sk-modal')!
    const clickDialogButton = (index: number) =>
      act(async () => dialog().querySelector<HTMLButtonElement>(`#button-${index}`)!.click())

    await act(async () => button('Recusar').click())
    const decline = dialog()
    expect(decline.textContent).toContain('Recusar este convite para o cofre?')
    await act(() => changeLanguage('en-US'))
    expect(dialog()).toBe(decline)
    expect(decline.textContent).toContain('Decline this vault invite?')
    expect(deleteInvite).not.toHaveBeenCalled()
    await clickDialogButton(1)
    const failure = dialog()
    expect(failure.textContent).toContain('Could not decline this vault invitation.')
    expect(failure.textContent).not.toContain('local-id')
    await act(() => changeLanguage('pt-PT'))
    expect(dialog()).toBe(failure)
    expect(failure.textContent).toContain('Não foi possível recusar este convite para o cofre.')
    expect(deleteInvite).toHaveBeenCalledWith(invite)
    await clickDialogButton(0)

    await act(async () => button('Aceitar').click())
    expect(acceptInvite).toHaveBeenCalledWith(record)
    expect(dialog().textContent).toContain('este convite já não está disponível.')
    await clickDialogButton(0)
    acceptInvite.mockResolvedValueOnce(
      Result.fail('Could not accept vault invitation: User is already a member of this shared vault'),
    )
    await act(async () => button('Aceitar').click())
    expect(dialog().textContent).toContain('Já é membro deste cofre partilhado.')
    await clickDialogButton(0)
    acceptInvite.mockResolvedValueOnce(Result.fail('Server response for local-id'))
    await act(async () => button('Aceitar').click())
    expect(dialog().textContent).toContain('Não foi possível aceitar este convite para o cofre.')
    expect(dialog().textContent).not.toContain('local-id')
    await clickDialogButton(0)

    await act(async () => button('Remover').click())
    expect(dialog().textContent).toContain(`Remover ${contactName} deste cofre?`)
    expect(dialog().querySelector('img')).toBeNull()
    await clickDialogButton(1)
    expect(removeUser).toHaveBeenCalledWith(vault, member.user_uuid)
    expect(dialog().textContent).toContain('Não é possível remover')
    expect(getMembers).toHaveBeenCalledTimes(fetches)
  })

  it('(a) shows both subtab titles in the tab bar', async () => {
    await render()
    const titles = tabButtons().map((b) => (b.textContent ?? '').trim())
    expect(titles).toEqual(expect.arrayContaining(['Shared vaults', 'Share links']))
    expect(tabButtons()).toHaveLength(2)
  })

  it('(b) mounts the default Shared-vaults panel non-empty', async () => {
    await render()
    const panel = container.querySelector('[role="tabpanel"]')
    expect(panel).not.toBeNull()
    // The signed-out gate content proves the Shared-vaults subtab body rendered.
    expect(panel?.textContent).toContain('Sign in to an account')
  })

  it('(c) clicking Share links swaps to the reused Shares panel', async () => {
    await render()
    expect(container.textContent).not.toContain('SHARE_LINKS_PANEL_SENTINEL')

    await clickTab('Share links')

    expect(container.textContent).toContain('SHARE_LINKS_PANEL_SENTINEL')
  })
})
