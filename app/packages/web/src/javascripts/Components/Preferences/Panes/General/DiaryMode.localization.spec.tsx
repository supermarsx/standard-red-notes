/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { WebApplication } from '@/Application/WebApplication'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import DiaryMode from './DiaryMode'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('updates the switch and help to match the language of the command palette', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const setValue = jest.fn()
  const application = {
    getValue: () => ({ enabled: true, hour: 21, minute: 5 }),
    setValue,
  } as unknown as WebApplication
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)

  try {
    await act(async () => root.render(<DiaryMode application={application} />))
    const toggle = container.querySelector<HTMLInputElement>('input[aria-label="Diary mode"]')!
    const time = container.querySelector<HTMLInputElement>('input[type="time"]')!
    expect(container.textContent).toContain("Open today's diary entry")
    expect(toggle.checked).toBe(true)
    expect(time.value).toBe('21:05')

    await act(async () => changeLanguage('de'))
    expect(toggle.getAttribute('aria-label')).toBe('Tagebuchmodus')
    expect(container.textContent).toContain('Heutigen Tagebucheintrag öffnen')
    expect(container.textContent).toContain('Tag „Diary“')
    expect(container.querySelector('label[for="diary-prompt-time"]')?.textContent).toBe('Erinnere mich um')
    expect(toggle.checked).toBe(true)
    expect(time.value).toBe('21:05')
    expect(setValue).not.toHaveBeenCalled()
  } finally {
    await act(async () => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})
