/** @jest-environment jsdom */
import { initializeI18n, changeLanguage, localizeAlertActions } from '@/Internationalization/i18n'
import { act, createElement, ReactNode } from 'react'
import { createRoot } from 'react-dom/client'

const mockWrapper = ({ children }: { children?: ReactNode }) => createElement('div', null, children)
jest.mock('@standardrednotes/toast', () => ({
  ...jest.requireActual('@standardrednotes/styles/src/Alert/Alert'),
  ...jest.requireActual('@standardrednotes/toast/src/index'),
}))
jest.mock('@/Components/Preferences/PreferencesComponents/Content', () => ({
  Subtitle: mockWrapper,
  Text: mockWrapper,
  Title: mockWrapper,
}))
jest.mock('@/Components/Preferences/PreferencesComponents/PreferencesGroup', () => ({
  __esModule: true,
  default: mockWrapper,
}))
jest.mock('@/Components/Preferences/PreferencesComponents/PreferencesPane', () => ({
  __esModule: true,
  default: mockWrapper,
}))
jest.mock('@/Components/Preferences/PreferencesComponents/PreferencesSegment', () => ({
  __esModule: true,
  default: mockWrapper,
}))

import Shares from './Shares'
import { shareExpiresAt } from './shareExpiry'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('changes Active to Expired at the calculated boundary without requiring a cleanup flag or another HTTP request', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const share = {
    uuid: 'share',
    type: 'note',
    nickname: 'Shared note',
    createdAt: '2026-10-09T10:41:33Z',
    revoked: false,
    viewExpiresMinutes: 15,
    firstOpenedAt: '2026-10-09T10:41:37Z',
  }
  const expiry = shareExpiresAt(share)!
  jest.useFakeTimers().setSystemTime(expiry - 1)
  const listShares = jest.fn().mockResolvedValue({ data: { shares: [share] } })
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  try {
    await act(async () => root.render(createElement(Shares, { application: { legacyApi: { listShares } } as never })))
    expect(container.querySelector('tbody tr')?.textContent).toContain('Active')
    expect(container.textContent).toContain(new Date(expiry).toLocaleString('en-US'))
    await act(async () => jest.advanceTimersByTimeAsync(1))
    expect(container.querySelector('tbody tr')?.textContent).toContain('Expired')
    expect(container.querySelector('button[aria-label^="Revoke "]')).toBeNull()
    expect(listShares).toHaveBeenCalledTimes(1)
  } finally {
    act(() => root.unmount())
    container.remove()
    jest.useRealTimers()
  }
})

it('retranslates the open revocation confirmation before revoking the selected link', async () => {
  initializeI18n()
  localizeAlertActions()
  await changeLanguage('en-US')
  const share = { uuid: 'share-1', type: 'note', nickname: 'Shared note', createdAt: '2026-10-09', revoked: false }
  const listShares = jest.fn().mockResolvedValue({ data: { shares: [share] } })
  const revokeShare = jest.fn(async (_id: string) => ({ data: {} }))
  const application = { legacyApi: { listShares, revokeShare } } as never
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  try {
    await act(async () => root.render(createElement(Shares, { application })))
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Revoke Shared note"]')!.click())
    const dialog = document.querySelector('.sk-modal')!
    expect(dialog.textContent).toContain('Revoke share link')
    await act(() => changeLanguage('pt-PT'))
    expect(document.querySelector('.sk-modal')).toBe(dialog)
    expect(dialog.textContent).toContain('Revogar ligação de partilha')
    const confirm = dialog.querySelector<HTMLButtonElement>('#button-1')!
    expect(confirm.textContent?.trim()).toBe('Revogar')
    expect(revokeShare).not.toHaveBeenCalled()
    await act(async () => confirm.click())
    expect(revokeShare).toHaveBeenCalledTimes(1)
    expect(revokeShare).toHaveBeenCalledWith(share.uuid)
    expect(listShares).toHaveBeenCalledTimes(2)
  } finally {
    document.querySelector<HTMLButtonElement>('.sk-modal #button-0')?.click()
    act(() => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})
