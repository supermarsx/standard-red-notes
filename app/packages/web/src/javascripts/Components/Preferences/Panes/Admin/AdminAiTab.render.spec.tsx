/** @jest-environment jsdom */
import { WebApplication } from '@/Application/WebApplication'
import { changeLanguage, initializeI18n, localizeAlertActions } from '@/Internationalization/i18n'
import { toastStore, ToastType } from '@standardrednotes/toast'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import AdminAiTab from './AdminAiTab'

jest.mock('./AiProfilesSection', () => ({ __esModule: true, default: () => null }))
jest.mock('./BackendProfilesSection', () => ({ __esModule: true, default: () => null }))
jest.mock('./ProfileAssignmentsSection', () => ({ __esModule: true, default: () => null }))
jest.mock('./CodexPairingWizard', () => ({ __esModule: true, default: () => null }))
jest.mock('./AdminSubscriptionUsageCard', () => ({ __esModule: true, default: () => null }))
jest.mock('@standardrednotes/toast', () => ({
  ...jest.requireActual('@standardrednotes/toast/src/index'),
  ...jest.requireActual('@standardrednotes/styles/src/Alert/Alert'),
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('keeps unsaved credentials, provider URLs and limits through a language switch', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const view = { settings: { ai: { dailyRequestLimit: 20, anthropicConfigured: true, internetAccessEnabled: false } } }
  const adminGetServerSettings = jest.fn().mockResolvedValue({ status: 200, data: view })
  const adminSetServerSettings = jest.fn().mockResolvedValue({
    status: 200,
    data: { settings: { ai: { ...view.settings.ai, dailyRequestLimit: 37 } } },
  })
  const application = { legacyApi: { adminGetServerSettings, adminSetServerSettings } } as unknown as WebApplication
  const noteIfForbidden = jest.fn()
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  const input = (label: string) => host.querySelector<HTMLInputElement>(`[aria-label="${label}"]`)!
  const enter = async (label: string, value: string) => {
    const target = input(label)
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    await act(async () => {
      setValue.call(target, value)
      target.dispatchEvent(new Event('input', { bubbles: true }))
    })
  }

  try {
    await act(async () => root.render(<AdminAiTab application={application} noteIfForbidden={noteIfForbidden} />))
    expect(host.querySelector('h2')?.textContent).toBe('AI configuration')
    await enter('API key for Anthropic', 'unsaved-fixture-key')
    await enter('Base URL', 'https://provider.example/v1')
    await enter('Daily request limit per user', '37')

    await act(async () => changeLanguage('pt-PT'))
    expect(host.querySelector('h2')?.textContent).toBe('Configuração de IA')
    expect(input('Chave de API para Anthropic').value).toBe('unsaved-fixture-key')
    expect(input('URL base').value).toBe('https://provider.example/v1')
    expect(input('Limite diário de pedidos por utilizador').value).toBe('37')
    expect(host.textContent).toContain('Permitir acesso à Internet')
    expect(adminGetServerSettings).toHaveBeenCalledTimes(1)
    expect(adminSetServerSettings).not.toHaveBeenCalled()

    const saveLimit = Array.from(host.querySelectorAll('button')).find(
      (button) => button.textContent === 'Guardar limite',
    )!
    await act(async () => saveLimit.click())
    expect(adminSetServerSettings).toHaveBeenCalledWith({ ai: { dailyRequestLimit: 37 } })
    expect(toastStore.get().at(-1)).toMatchObject({ type: ToastType.Success, message: 'Limite guardado.' })
  } finally {
    await act(async () => root.unmount())
    host.remove()
    toastStore.set([])
  }
})

it.each([
  [0, 'Anthropic', 'Anthropic', 'anthropicApiKey'],
  [1, 'OpenAI-compatible', 'Compatível com OpenAI', 'openaiApiKey'],
] as const)(
  'updates the provider %i key-removal confirmation and clears the intended setting',
  async (index, englishProvider, portugueseProvider, key) => {
    initializeI18n()
    localizeAlertActions()
    await changeLanguage('en-US')
    const view = { settings: { ai: { anthropicConfigured: true, openaiConfigured: true } } }
    const adminSetServerSettings = jest.fn().mockResolvedValue({ status: 200, data: view })
    const application = {
      legacyApi: {
        adminGetServerSettings: jest.fn().mockResolvedValue({ status: 200, data: view }),
        adminSetServerSettings,
      },
    } as unknown as WebApplication
    const host = document.body.appendChild(document.createElement('div'))
    const root = createRoot(host)

    try {
      await act(async () => root.render(<AdminAiTab application={application} noteIfForbidden={jest.fn()} />))
      const clearButtons = [...host.querySelectorAll('button')].filter((button) => button.textContent === 'Clear')
      await act(() => clearButtons[index].click())
      const dialog = document.querySelector('.sk-modal')!
      const approve = dialog.querySelector<HTMLButtonElement>('#button-1')!
      expect(dialog.textContent).toContain(`Clear the saved API key for ${englishProvider}?`)
      await act(() => changeLanguage('pt-PT'))
      expect(document.querySelector('.sk-modal')).toBe(dialog)
      expect(dialog.textContent).toContain(`Remover a chave de API guardada para ${portugueseProvider}?`)
      expect(approve.textContent?.trim()).toBe('Remover chave')
      expect(adminSetServerSettings).not.toHaveBeenCalled()
      await act(async () => approve.click())
      expect(adminSetServerSettings).toHaveBeenCalledTimes(1)
      expect(adminSetServerSettings).toHaveBeenCalledWith({ ai: { [key]: null } })
    } finally {
      await act(() => document.querySelector<HTMLButtonElement>('.sk-modal #button-0')?.click())
      await act(() => root.unmount())
      host.remove()
      toastStore.set([])
      await changeLanguage('en-US')
    }
  },
)
