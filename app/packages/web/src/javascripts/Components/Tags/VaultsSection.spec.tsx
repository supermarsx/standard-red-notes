/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import VaultsSection from './VaultsSection'

const mockDisplay = {
  showOnlyVault: jest.fn(),
  changeToMultipleVaultDisplayMode: jest.fn(),
  isVaultExclusivelyShown: jest.fn(),
}
const mockVault = { uuid: 'one', name: 'Research' }
const mockDispose = jest.fn()
const mockApp = {
  vaults: { getVaults: () => [mockVault] },
  vaultLocks: { isVaultLocked: () => false },
  items: { streamItems: () => mockDispose },
  vaultDisplayService: mockDisplay,
  preferencesController: { openPreferences: jest.fn() },
}
jest.mock('../ApplicationProvider', () => ({ useApplication: () => mockApp }))
jest.mock('../Icon/Icon', () => () => null)
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('collapses the list, switches vaults and restores the multiple selection', async () => {
  mockDisplay.isVaultExclusivelyShown.mockReturnValue(false)
  const host = document.createElement('div')
  const root = createRoot(host)
  try {
    await act(async () => root.render(<VaultsSection />))
    const toggle = host.querySelector<HTMLButtonElement>('[aria-expanded]')!
    const row = host.querySelector<HTMLButtonElement>('[aria-pressed]')!
    expect(row.textContent).toBe('Research')
    await act(async () => row.click())
    expect(mockDisplay.showOnlyVault).toHaveBeenCalledWith(mockVault)
    mockDisplay.isVaultExclusivelyShown.mockReturnValue(true)
    await act(async () => toggle.click())
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    expect(row.closest('[hidden]')).not.toBeNull()
    await act(async () => toggle.click())
    expect(row.getAttribute('aria-pressed')).toBe('true')
    await act(async () => row.click())
    expect(mockDisplay.changeToMultipleVaultDisplayMode).toHaveBeenCalledTimes(1)
    await act(async () => host.querySelector<HTMLButtonElement>('[aria-label]')!.click())
    expect(mockApp.preferencesController.openPreferences).toHaveBeenCalledWith('vaults')
  } finally {
    await act(async () => root.unmount())
  }
  expect(mockDispose).toHaveBeenCalledTimes(1)
})
