/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { WebApplication } from '@/Application/WebApplication'
import { loadDictationSettings } from '@/Assistant/dictationSettings'
import { loadNarrationSettings, saveNarrationSettings } from '@/Assistant/narrationSettings'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import Assistant from './Assistant'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const setText = (input: HTMLInputElement, value: string) => {
  const nativeSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  nativeSetter?.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
}

it('relabels the mounted Voice panel while preserving custom model, language, and narration settings', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  saveNarrationSettings({ ...loadNarrationSettings(), language: 'British English', rate: 1.2 })

  const configRequest = jest.fn().mockResolvedValue({ models: ['transcription.test'] })
  const application = {
    identifier: 'voice-settings-test',
    sessions: { isSignedIn: () => false, getUser: () => undefined },
    featuresController: { isAdminUser: () => true },
    getPreference: (_key: unknown, fallback: unknown) => fallback,
    setPreference: jest.fn().mockResolvedValue(undefined),
    hasAccount: () => false,
    addEventObserver: () => () => undefined,
    assistantConfigRequest: configRequest,
    assistantSubscriptionStatus: jest.fn().mockResolvedValue(undefined),
  } as unknown as WebApplication
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)

  try {
    await act(async () => root.render(<Assistant application={application} />))
    await act(async () => container.querySelector<HTMLButtonElement>('#tab-control-voice')?.click())
    const panel = container.querySelector<HTMLElement>('#tab-panel-voice')!
    const model = panel.querySelector<HTMLSelectElement>('select[aria-label="Speech-to-text model"]')!
    expect(model.options[0].textContent).toBe('Automatic')
    expect([...model.options].some((option) => option.value === 'transcription.test')).toBe(true)
    const customOption = [...model.options].find((option) => option.textContent === 'Custom…')!
    await act(async () => {
      model.value = customOption.value
      model.dispatchEvent(new Event('change', { bubbles: true }))
    })
    const custom = panel.querySelector<HTMLInputElement>('input[aria-label="Custom model ID"]')!
    expect(custom.value).toBe('')
    expect(loadDictationSettings().sttModel).toBe('')
    await act(async () => setText(custom, 'private/local-stt'))

    await act(() => changeLanguage('pt-PT'))
    expect(custom.value).toBe('private/local-stt')
    expect(custom.getAttribute('aria-label')).toBe('ID do modelo personalizado')
    expect(panel.textContent).toContain('Velocidade da fala: 1,2×')
    expect(panel.querySelector<HTMLInputElement>('input[aria-label="Idioma ou dialeto predefinido"]')?.value).toBe(
      'British English',
    )
    expect(panel.querySelector('option[value="es"]')?.getAttribute('label')).toBe(
      new Intl.DisplayNames('pt-PT', { type: 'language' }).of('es'),
    )
    const spoken = panel.querySelector<HTMLInputElement>('input[aria-label="Idioma falado"]')!
    await act(async () => setText(spoken, 'pt-PT'))
    const dictation = panel.querySelector<HTMLInputElement>('input[aria-label="Ativar ditado"]')!
    await act(async () => dictation.click())

    expect(loadDictationSettings()).toEqual({
      dictationEnabled: true,
      sttModel: 'private/local-stt',
      language: 'pt-PT',
    })
    expect(configRequest.mock.calls.filter(([route]) => route === '/v1/assistant/transcription/models')).toHaveLength(1)
  } finally {
    await act(async () => root.unmount())
    container.remove()
    localStorage.clear()
    await changeLanguage('en-US')
  }
})
