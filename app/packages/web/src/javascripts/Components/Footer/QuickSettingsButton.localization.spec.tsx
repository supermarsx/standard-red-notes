/** @jest-environment jsdom */

import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { WebApplication } from '@/Application/WebApplication'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import QuickSettingsButton from './QuickSettingsButton'

jest.mock('../Icon/Icon', () => () => null)
jest.mock('../QuickSettingsMenu/QuickSettingsMenu', () => () => null)
jest.mock('../KeyboardServiceProvider', () => ({ useKeyboardService: () => undefined }))
jest.mock(
  '../StyledTooltip/StyledTooltip',
  () =>
    ({ children }: { children: React.ReactNode }) =>
      children,
)
jest.mock(
  '../Popover/Popover',
  () =>
    ({ title, open }: { title: string; open: boolean }) => {
      return open ? <div role="dialog" aria-label={title} /> : null
    },
)

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('updates the accessible trigger and command labels while Quick Settings is open', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const host = document.body.appendChild(document.createElement('div'))
  const root = createRoot(host)
  const dispose = jest.fn()
  const commands = { add: jest.fn().mockReturnValue(dispose), addWithShortcut: jest.fn().mockReturnValue(dispose) }
  const application = { commands } as unknown as WebApplication

  try {
    act(() => root.render(<QuickSettingsButton application={application} />))
    const trigger = host.querySelector<HTMLButtonElement>('button[aria-label="Open quick settings menu"]')!
    act(() => trigger.click())
    const dialog = host.querySelector('[role="dialog"][aria-label="Quick settings"]')
    expect(dialog).not.toBeNull()
    expect(trigger.getAttribute('aria-expanded')).toBe('true')

    await act(() => changeLanguage('ar'))
    expect(host.querySelector('button[aria-label="فتح قائمة الإعدادات السريعة"]')).toBe(trigger)
    expect(host.querySelector('[role="dialog"][aria-label="إعدادات سريعة"]')).toBe(dialog)
    expect(commands.add).toHaveBeenLastCalledWith(
      'open-quick-settings-menu',
      'فتح قائمة الإعدادات السريعة',
      expect.any(Function),
      'themes',
    )
    expect(commands.addWithShortcut).toHaveBeenLastCalledWith(
      expect.anything(),
      'General',
      'تبديل الوضع الداكن',
      expect.any(Function),
    )
    expect(dispose).toHaveBeenCalledTimes(2)

    act(() => trigger.click())
    expect(host.querySelector('[role="dialog"]')).toBeNull()
    expect(trigger.getAttribute('aria-expanded')).toBe('false')
  } finally {
    act(() => root.unmount())
    host.remove()
    await changeLanguage('en-US')
  }
})
