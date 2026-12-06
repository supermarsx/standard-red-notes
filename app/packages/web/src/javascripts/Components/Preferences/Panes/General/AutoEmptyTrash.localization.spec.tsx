/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { WebApplication } from '@/Application/WebApplication'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import {
  AutoEmptyTrashInterval,
  readAutoEmptyTrashInterval,
  writeAutoEmptyTrashInterval,
} from '@/Services/AutoEmptyTrash/AutoEmptyTrashService'
import AutoEmptyTrash from './AutoEmptyTrash'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('updates an open interval chooser without writing to storage until the user picks a value', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const identifier = 'trash-localization-test'
  const application = { identifier, sessions: { getUser: () => undefined } } as WebApplication
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  writeAutoEmptyTrashInterval(identifier, AutoEmptyTrashInterval.OneWeek)
  const writes = jest.spyOn(Storage.prototype, 'setItem')
  try {
    await act(async () => root.render(<AutoEmptyTrash application={application} />))
    const dropdown = container.querySelector<HTMLButtonElement>('[aria-haspopup="listbox"]')!
    expect(dropdown.textContent).toBe('1 week')
    await act(async () => dropdown.click())
    expect(dropdown.getAttribute('aria-expanded')).toBe('true')

    await act(() => changeLanguage('de'))
    expect(container.querySelector('[aria-haspopup="listbox"]')).toBe(dropdown)
    expect(dropdown.getAttribute('aria-expanded')).toBe('true')
    expect(dropdown.textContent).toBe('1 Woche')
    expect(readAutoEmptyTrashInterval(identifier)).toBe(AutoEmptyTrashInterval.OneWeek)
    const key = `sn-auto-empty-trash-interval-ms:${identifier}`
    expect(writes.mock.calls.some(([name]) => name === key)).toBe(false)

    const threeDays = [...container.querySelectorAll<HTMLElement>('[role="option"]')].find(
      (option) => option.textContent === '3 Tage',
    )!
    await act(async () => threeDays.click())
    expect(readAutoEmptyTrashInterval(identifier)).toBe(AutoEmptyTrashInterval.ThreeDays)
  } finally {
    act(() => root.unmount())
    container.remove()
    writes.mockRestore()
    localStorage.removeItem(`sn-auto-empty-trash-interval-ms:${identifier}`)
    await changeLanguage('en-US')
  }
})
