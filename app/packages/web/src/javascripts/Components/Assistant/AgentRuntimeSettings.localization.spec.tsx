/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { DEFAULT_SAMPLING_SETTINGS, loadSamplingSettings, saveSamplingSettings } from '@/Assistant/samplingSettings'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import AgentRuntimeSettings from './AgentRuntimeSettings'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('relabels the same runtime controls, formats their readouts and preserves the account-scoped settings', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const accountScope = 'runtime-localization-fixture'
  const initial = { ...DEFAULT_SAMPLING_SETTINGS, maxRunTime: 60, useServerTemperature: false }
  saveSamplingSettings(accountScope, initial)
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)

  try {
    await act(async () => root.render(<AgentRuntimeSettings accountScope={accountScope} serverProxy={false} />))
    const time = container.querySelector<HTMLInputElement>('input[aria-label="Maximum run time"]')!
    const unit = container.querySelector<HTMLSelectElement>('select')!
    const slider = container.querySelector<HTMLInputElement>('input[type="range"]')!
    expect(container.textContent).toContain('Temperature: 0.70')
    expect(time.value).toBe('60')
    expect(slider.disabled).toBe(false)

    await act(async () => {
      time.focus()
      await changeLanguage('pt-PT')
    })
    expect(document.activeElement).toBe(time)
    expect(time.getAttribute('aria-label')).toBe('Tempo máximo de execução')
    expect(unit.getAttribute('aria-label')).toBe('Unidade de tempo de execução')
    expect(container.textContent).toContain('Temperatura: 0,70')
    expect(container.textContent).toContain('10 minutos')
    expect(loadSamplingSettings(accountScope)).toEqual(initial)

    await act(async () => {
      unit.value = 'hours'
      unit.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(time.value).toBe('1')
    expect(loadSamplingSettings(accountScope)).toEqual({ ...initial, maxRunTime: 1, maxRunTimeUnit: 'hours' })

    await act(async () => root.render(<AgentRuntimeSettings accountScope={accountScope} serverProxy />))
    expect(slider.disabled).toBe(true)
    expect(unit.disabled).toBe(false)
    expect(container.textContent).toContain('O proxy do servidor usa o perfil atribuído pelo administrador.')
  } finally {
    await act(async () => root.unmount())
    container.remove()
    localStorage.clear()
    await changeLanguage('en-US')
  }
})
