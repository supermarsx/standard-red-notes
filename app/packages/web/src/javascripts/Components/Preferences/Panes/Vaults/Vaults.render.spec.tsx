/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { useApplication } from '@/Components/ApplicationProvider'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { MISSING_SURVIVOR_ALERT } from '@/View/editorBehavior'
import Vaults from './Vaults'

jest.mock('@/Components/ApplicationProvider', () => ({ useApplication: jest.fn() }))
jest.mock('@/Components/Modal/ModalOverlay', () => () => null)
jest.mock('./Vaults/VaultModal/EditVaultModal', () => () => null)
jest.mock('./AutoVaultRulesPanel', () => () => null)
jest.mock('./Contacts/CollaborationIDSection', () => () => null)
jest.mock('./Contacts/ContactDiscovery', () => () => null)
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it.each([undefined, false, true])('respects the successor warning policy (%s)', async (managed) => {
  await initializeI18n().changeLanguage('en-US')
  const setPreference = jest.fn().mockResolvedValue(undefined)
  const observable = { addEventObserver: () => () => undefined }
  const application = {
    hasAccount: () => true,
    getUserVersion: () => undefined,
    sessions: { getUser: () => ({ uuid: 'owner' }) },
    serverGetJsonRequest: jest.fn().mockResolvedValue({ ok: true, data: { showMissingSurvivorAlert: managed } }),
    getPreference: (key: string) => key === MISSING_SURVIVOR_ALERT,
    setPreference,
    featuresController: { isEntitledToSharedVaults: () => true },
    features: { hasMinimumRole: () => true },
    contacts: { getAllContacts: () => [] },
    vaults: { getVaults: () => [] },
    vaultUsers: observable,
    sharedVaults: observable,
    vaultInvites: { ...observable, getCachedPendingInviteRecords: () => [], downloadInboundInvites: jest.fn() },
    items: { streamItems: () => () => undefined },
  }
  jest.mocked(useApplication).mockReturnValue(application as never)
  const container = document.createElement('div')
  const root = createRoot(container)
  try {
    await act(async () => root.render(<Vaults />))
    expect(container.querySelector('h2')?.textContent).toBe('Vaults')
    expect(container.textContent).toContain('Create Shared Vault')
    expect(container.textContent).toContain('Add New Contact')
    const warning = container.querySelector<HTMLInputElement>('input[aria-label*="successor"]')!
    expect(warning.checked).toBe(managed ?? true)
    expect(warning.disabled).toBe(managed !== undefined)
    await act(() => changeLanguage('pt-PT'))
    expect(warning.getAttribute('aria-label')).toContain('sucessor')
    expect(setPreference).not.toHaveBeenCalled()
    await act(async () => warning.click())
    if (managed === undefined) {
      expect(setPreference).toHaveBeenCalledWith(MISSING_SURVIVOR_ALERT, false)
    } else {
      expect(setPreference).not.toHaveBeenCalled()
    }
  } finally {
    await act(async () => root.unmount())
    await changeLanguage('en-US')
  }
})
