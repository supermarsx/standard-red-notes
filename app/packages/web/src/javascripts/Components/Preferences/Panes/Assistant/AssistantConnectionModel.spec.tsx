/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { PrefKey } from '@standardrednotes/snjs'
import type { WebApplication } from '@/Application/WebApplication'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { loadPersonaProfiles } from '@/Assistant/personaSettings'
import Assistant from './Assistant'

jest.mock('@standardrednotes/styles', () => jest.requireActual('@standardrednotes/styles/src/Alert/Alert'))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('retranslates credentials and personas while keeping saved account and profile fields literal', async () => {
  const i18n = initializeI18n()
  await changeLanguage('en-US')
  const identity = 'assistant-localization-test'
  const prefs: Record<string, unknown> = {
    [PrefKey.AssistantSubscriptionToken]: 'bilingual-test-value',
  }
  const application = {
    identifier: identity,
    sessions: { isSignedIn: () => false, getUser: () => undefined },
    featuresController: { isAdminUser: () => true },
    getPreference: (key: string, fallback: unknown) => prefs[key] ?? fallback,
    setPreference: jest.fn().mockResolvedValue(undefined),
    hasAccount: () => false,
    addEventObserver: () => () => undefined,
  }
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  const findButton = (text: string) =>
    Array.from(container.querySelectorAll('button')).find((b) => b.textContent === text)!
  try {
    await act(async () => root.render(<Assistant application={application as unknown as WebApplication} />))
    const authentication = container.querySelector<HTMLSelectElement>('select[aria-label="Authentication"]')!
    await act(async () => {
      authentication.value = 'subscription'
      authentication.dispatchEvent(new Event('change', { bubbles: true }))
    })
    const token = container.querySelector<HTMLInputElement>('input[type=password]')!
    expect(token.value).toBe('bilingual-test-value')
    await act(() => changeLanguage('ja'))
    expect(token.value).toBe('bilingual-test-value')
    expect(token.getAttribute('aria-label')).toBe('サブスクリプションのアクセストークン')
    expect(authentication.value).toBe('subscription')
    await act(async () => container.querySelector<HTMLButtonElement>('#tab-control-model')!.click())
    await act(async () => findButton('簡潔に話す熟練エンジニア').click())
    const persona = container.querySelector('textarea')!
    const draft = persona.value
    expect(draft).toContain('熟練エンジニア')
    await act(async () => findButton(i18n.t('settings:adminProfilesAddProfile')).click())
    const profile = loadPersonaProfiles('application:' + identity)
    expect(profile.profiles[0].name).toBe('新しいプロファイル')
    await act(() => changeLanguage('pt-PT'))
    expect(persona.value).toBe(draft)
    expect(container.querySelector<HTMLInputElement>('input[aria-label="Nome do perfil"]')!.value).toBe(
      '新しいプロファイル',
    )
    expect(loadPersonaProfiles('application:' + identity)).toEqual(profile)
    expect(findButton('Especialista de engenharia conciso')).toBeDefined()

    const temperatureLabel = i18n.t('settings:adminProfilesTemperature')
    const defaultsLabel = i18n.t('editor:assistantUseProviderDefault') + ' — ' + temperatureLabel
    const toggle = Array.from(container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')).find(
      (control) => control.getAttribute('aria-label') === defaultsLabel,
    )
    expect(toggle).toBeDefined()
    await act(async () => toggle?.click())
    const temperature = Array.from(container.querySelectorAll<HTMLInputElement>('input[type="range"]')).find(
      (control) => control.getAttribute('aria-label') === temperatureLabel,
    )
    expect(temperature?.value).toBe('0.7')
    expect(temperature?.getAttribute('aria-valuetext')).toBe('0,70')
    await act(() => changeLanguage('ar'))
    const formatArabicNumber = new Intl.NumberFormat('ar').format
    expect(container.textContent).toContain(`صِف النبرة في حدود ${formatArabicNumber(persona.maxLength)} حرفًا.`)
    expect(container.textContent).toContain(
      `${formatArabicNumber(draft.length)}/${formatArabicNumber(persona.maxLength)}`,
    )
    expect(persona.value).toBe(draft)
    await act(() => changeLanguage('en-US'))
    expect(temperature?.value).toBe('0.7')
    expect(temperature?.getAttribute('aria-valuetext')).toBe('0.70')
  } finally {
    await act(async () => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})
