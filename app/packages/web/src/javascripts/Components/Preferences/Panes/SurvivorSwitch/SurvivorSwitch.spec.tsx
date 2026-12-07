/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { WebApplication } from '@/Application/WebApplication'
import i18n, { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { addToast } from '@standardnotes/toast'
import { encryptShare } from '@/Components/SharedView/shareCrypto'
import SurvivorSwitch from './SurvivorSwitch'

jest.mock('@standardnotes/toast', () => ({
  addToast: jest.fn(),
  ToastType: { Error: 'error', Success: 'success' },
}))

jest.mock('@/Components/SharedView/shareCrypto', () => ({
  encryptShare: jest.fn(),
}))

jest.mock('@/Achievements', () => ({
  achievements: { markEvent: jest.fn() },
  METRICS: { survivorSwitchEnabled: 'survivor-switch-enabled' },
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const deadline = Date.UTC(2026, 11, 6, 13)
const existingSwitch = {
  uuid: 'existing-switch',
  recipientEmail: 'contact@example.com',
  intervalDays: 1,
  deadline,
  triggered: false,
  lastCheckInAt: null,
}

function applicationFixture() {
  return {
    legacyApi: {
      listDeadManSwitches: jest.fn().mockResolvedValue({ status: 200, data: { deadManSwitches: [existingSwitch] } }),
      createShare: jest.fn().mockResolvedValue({ status: 200, data: { shareId: 'share-123' } }),
      createDeadManSwitch: jest.fn().mockResolvedValue({ status: 200, data: {} }),
      checkInDeadManSwitch: jest.fn().mockResolvedValue({ status: 200, data: {} }),
      deleteDeadManSwitch: jest.fn().mockResolvedValue({ status: 200, data: {} }),
    },
    items: { getItems: jest.fn().mockReturnValue([{ uuid: 'note-1', title: 'Private draft', text: 'Original' }]) },
    alerts: { confirm: jest.fn().mockResolvedValue(false) },
  }
}

let fixture: ReturnType<typeof applicationFixture>
let host: HTMLDivElement
let root: ReturnType<typeof createRoot>

beforeEach(async () => {
  jest.clearAllMocks()
  jest.mocked(encryptShare).mockResolvedValue({ encryptedPayload: 'encrypted-fixture', keyHex: 'aabb' })
  initializeI18n()
  await changeLanguage('en-US')
  fixture = applicationFixture()
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  await act(async () => root.render(<SurvivorSwitch application={fixture as unknown as WebApplication} />))
})

afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
})

function input(selector: string): HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement {
  const field = host.querySelector<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(selector)
  if (!field) {
    throw new Error(`Missing switch field ${selector}`)
  }
  return field
}

async function enter(selector: string, value: string) {
  const field = input(selector)
  const setValue = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value')?.set
  await act(async () => {
    setValue?.call(field, value)
    field.dispatchEvent(new Event(field instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }))
  })
}

async function click(label: string) {
  const button = Array.from(host.querySelectorAll('button')).find(
    (candidate) => candidate.textContent?.trim() === label,
  )
  if (!button) {
    throw new Error(`Missing switch action ${label}`)
  }
  await act(async () => button.click())
}

it('preserves the form and keeps the encrypted share and schedule payload stable after switching languages', async () => {
  await enter('select', 'note-1')
  await enter('input[type="email"]', 'trusted@example.com')
  await enter('input[type="number"]', '45')
  await enter('textarea', ' Keep this safe. ')

  await act(async () => changeLanguage('pt-PT'))
  expect(host.textContent).toContain('Partilha por inatividade')
  expect(host.textContent).toContain('O servidor guarda a ligação e a chave de decifragem')
  expect(host.textContent).toContain(new Date(deadline).toLocaleString('pt-PT'))
  expect(host.textContent).toContain(
    new Intl.NumberFormat('pt-PT', { style: 'unit', unit: 'day', unitDisplay: 'long' }).format(1),
  )
  expect(input('select').value).toBe('note-1')
  expect(input('input[type="email"]').value).toBe('trusted@example.com')
  expect(input('input[type="number"]').value).toBe('45')
  expect(input('textarea').value).toBe(' Keep this safe. ')
  expect(fixture.legacyApi.listDeadManSwitches).toHaveBeenCalledTimes(1)
  expect(fixture.legacyApi.createShare).not.toHaveBeenCalled()

  await click('Criar partilha por inatividade')

  expect(encryptShare).toHaveBeenCalledWith({ kind: 'note', title: 'Private draft', text: 'Original' })
  expect(fixture.legacyApi.createShare).toHaveBeenCalledWith({ type: 'note', encryptedPayload: 'encrypted-fixture' })
  expect(fixture.legacyApi.createDeadManSwitch).toHaveBeenCalledWith({
    recipientEmail: 'trusted@example.com',
    intervalDays: 45,
    message: 'Keep this safe.',
    shareUrl: `${window.location.origin}/?shared=share-123#aabb`,
  })
  expect(addToast).toHaveBeenCalledWith({ type: 'success', message: 'Partilha por inatividade criada.' })
})

it.each([
  ['en-US', 'All notes'],
  ['pt-PT', 'Todas as notas'],
  ['de', 'Alle Notizen'],
])('titles a whole-account snapshot in the sender language (%s)', async (locale, title) => {
  await act(async () => changeLanguage(locale))
  await enter('input[type="email"]', 'trusted@example.com')
  await click(i18n.t('settings:survivorSwitchCreate'))

  expect(encryptShare).toHaveBeenCalledWith({
    kind: 'tag',
    title,
    notes: [{ title: 'Private draft', text: 'Original' }],
  })
  expect(fixture.legacyApi.createShare).toHaveBeenCalledWith({ type: 'account', encryptedPayload: 'encrypted-fixture' })
})

it('localizes a rejected schedule, successful check-in and cancellable deletion', async () => {
  await act(async () => changeLanguage('pt-PT'))
  await enter('input[type="email"]', 'bad-email')
  fixture.legacyApi.createDeadManSwitch.mockResolvedValueOnce({
    status: 400,
    data: {
      error: { message: 'Could not create dead man switch: Given value is not a valid email address: bad-email' },
    },
  })
  await click('Criar partilha por inatividade')
  expect(addToast).toHaveBeenCalledWith({
    type: 'error',
    message: 'Introduza um endereço de e-mail válido para o destinatário.',
  })

  await click('Confirmar atividade')
  expect(fixture.legacyApi.checkInDeadManSwitch).toHaveBeenCalledWith('existing-switch')
  expect(addToast).toHaveBeenCalledWith({
    type: 'success',
    message: 'Atividade confirmada. O prazo foi prolongado.',
  })

  await click('Eliminar')
  expect(fixture.alerts.confirm).toHaveBeenCalledWith(
    'Eliminar esta partilha por inatividade? A ligação e a chave guardadas no servidor serão eliminadas e não haverá novos envios.',
    'Eliminar partilha por inatividade',
    'Eliminar',
  )
  expect(fixture.legacyApi.deleteDeadManSwitch).not.toHaveBeenCalled()
  fixture.alerts.confirm.mockResolvedValueOnce(true)
  await click('Eliminar')
  expect(fixture.legacyApi.deleteDeadManSwitch).toHaveBeenCalledWith('existing-switch')
})
