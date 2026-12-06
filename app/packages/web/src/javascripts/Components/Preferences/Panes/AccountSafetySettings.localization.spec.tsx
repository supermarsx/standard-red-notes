/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot, Root } from 'react-dom/client'
import { EmailBackupFrequency, LogSessionUserAgentOption, SettingName } from '@standardnotes/snjs'
import type { WebApplication } from '@/Application/WebApplication'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import EmailBackups from './Backups/EmailBackups'
import Privacy from './Security/Privacy'
import Protections from './Security/Protections'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let container: HTMLDivElement
let root: Root

beforeEach(async () => {
  initializeI18n()
  await changeLanguage('en-US')
  container = document.body.appendChild(document.createElement('div'))
  root = createRoot(container)
})

afterEach(async () => {
  act(() => root.unmount())
  container.remove()
  await changeLanguage('en-US')
})

it('relabels the backup schedule while retaining the selected server value and open dropdown', async () => {
  const listSettings = jest.fn().mockResolvedValue({ getSettingValue: () => EmailBackupFrequency.Weekly })
  const updateSetting = jest.fn().mockResolvedValue(undefined)
  const application = {
    hasAccount: () => true,
    sessions: { getUser: () => ({ uuid: 'account' }) },
    settings: { listSettings, updateSetting },
  } as unknown as WebApplication

  await act(async () => root.render(<EmailBackups application={application} />))
  const select = container.querySelector<HTMLButtonElement>('[aria-haspopup="listbox"]')!
  expect(select.textContent).toBe('Weekly')
  await act(async () => select.click())
  await act(() => changeLanguage('pt-PT'))
  expect(container.querySelector('[aria-haspopup="listbox"]')).toBe(select)
  expect(select.getAttribute('aria-expanded')).toBe('true')
  expect(select.textContent).toBe('Semanalmente')
  expect(listSettings).toHaveBeenCalledTimes(1)
  expect(updateSetting).not.toHaveBeenCalled()

  const daily = [...container.querySelectorAll<HTMLElement>('[role="option"]')].find(
    (option) => option.textContent === 'Diariamente',
  )!
  await act(async () => daily.click())
  expect(updateSetting).toHaveBeenCalledWith(
    SettingName.create(SettingName.NAMES.EmailBackupFrequency).getValue(),
    EmailBackupFrequency.Daily,
    false,
  )
})

it('reports a rejected logging change in the active language and restores the previous setting', async () => {
  const listSettings = jest.fn().mockResolvedValue({ getSettingValue: () => LogSessionUserAgentOption.Enabled })
  let reject!: () => void
  const updateSetting = jest.fn(() => new Promise<void>((_resolve, fail) => (reject = fail)))
  const alert = jest.fn().mockResolvedValue(undefined)
  const application = {
    sessions: { getUser: () => ({ uuid: 'account' }) },
    settings: { listSettings, updateSetting },
    alerts: { alert },
  } as unknown as WebApplication

  await act(async () => root.render(<Privacy application={application} />))
  const toggle = container.querySelector<HTMLInputElement>('input[type="checkbox"]')!
  expect(toggle.checked).toBe(true)
  await act(async () => toggle.click())
  expect(toggle.checked).toBe(false)
  await act(() => changeLanguage('pt-PT'))
  expect(toggle.getAttribute('aria-label')).toBe('Registar agentes de utilizador das sessões')
  await act(async () => reject())
  expect(alert).toHaveBeenCalledWith('Não foi possível guardar a definição da conta. Tente novamente.')
  expect(toggle.checked).toBe(true)
  expect(updateSetting).toHaveBeenCalledTimes(1)
  expect(listSettings).toHaveBeenCalledTimes(1)
})

it('formats the same temporary protection expiry in the selected language without restarting the session', async () => {
  const expiry = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000)
  const getProtectionSessionExpiryDate = jest.fn(() => expiry)
  const application = {
    hasProtectionSources: () => true,
    getProtectionSessionExpiryDate,
    addEventObserver: jest.fn(() => () => undefined),
    clearProtectionSession: jest.fn().mockResolvedValue(undefined),
  } as unknown as WebApplication

  act(() => root.render(<Protections application={application} />))
  const button = container.querySelector('button')!
  button.focus()
  await act(() => changeLanguage('pt-PT'))
  const date = expiry.toLocaleString('pt-PT', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: 'numeric',
  })
  expect(container.textContent).toContain(`O acesso sem proteção termina às ${date}.`)
  expect(container.querySelector('button')).toBe(button)
  expect(document.activeElement).toBe(button)
  expect(getProtectionSessionExpiryDate).toHaveBeenCalledTimes(1)
  expect(application.clearProtectionSession).not.toHaveBeenCalled()
})
