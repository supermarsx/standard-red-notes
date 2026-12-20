/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { PrefKey } from '@standardrednotes/snjs'
import type { WebApplication } from '@/Application/WebApplication'
import { changeLanguage, initializeI18n, localizeAlertActions } from '@/Internationalization/i18n'
import { loadPersonaProfiles } from '@/Assistant/personaSettings'
import Assistant from './Assistant'

jest.mock('@standardrednotes/styles', () => jest.requireActual('@standardrednotes/styles/src/Alert/Alert'))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('retranslates OAuth, credentials, and personas while keeping saved account and profile fields literal', async () => {
  const i18n = initializeI18n()
  localizeAlertActions()
  await changeLanguage('en-US')
  const expiration = Date.UTC(2030, 0, 2, 14)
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
    assistantSubscriptionStatus: jest.fn().mockResolvedValue({
      subscriptionId: 'default',
      paired: true,
      accountLabel: 'A. Example',
      expiresAt: expiration / 1000,
      referencedByProfiles: [{ id: 'my-profile', name: 'Team A' }],
    }),
    assistantSubscriptionStart: jest.fn().mockResolvedValue({
      ok: true,
      data: { state: 'x'.repeat(43), subscriptionId: 'default', authorizeUrl: 'javascript:invalid' },
    }),
    assistantSubscriptionUnpair: jest.fn(),
  }
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  const findButton = (text: string) =>
    Array.from(container.querySelectorAll('button')).find((b) => b.textContent === text)!
  const openWindow = jest.spyOn(window, 'open').mockImplementation(() => null)
  try {
    await act(async () => root.render(<Assistant application={application as unknown as WebApplication} />))
    expect(container.textContent).toContain('Paired with A. Example')
    const authentication = container.querySelector<HTMLSelectElement>('select[aria-label="Authentication"]')!
    await act(async () => {
      authentication.value = 'subscription'
      authentication.dispatchEvent(new Event('change', { bubbles: true }))
    })
    const token = container.querySelector<HTMLInputElement>('input[type=password]')!
    expect(token.value).toBe('bilingual-test-value')
    await act(async () => findButton('Pair with ChatGPT again').click())
    expect(container.textContent).toContain('The server returned an unsafe authorization URL.')
    await act(() => changeLanguage('ja'))
    expect(container.textContent).toContain('A. Example と連携済み')
    expect(container.textContent).toContain(new Date(expiration).toLocaleString('ja'))
    expect(container.textContent).toContain('サーバーが安全でない認可URLを返しました。')
    expect(token.value).toBe('bilingual-test-value')
    expect(token.getAttribute('aria-label')).toBe('サブスクリプションのアクセストークン')
    expect(authentication.value).toBe('subscription')
    expect(application.assistantSubscriptionStatus).toHaveBeenCalledTimes(1)
    expect(openWindow).not.toHaveBeenCalled()
    await act(async () => findButton('連携を解除').click())
    const dialog = document.querySelector('.sk-modal')!
    const cancel = dialog.querySelector<HTMLButtonElement>('#button-0')!
    const confirm = dialog.querySelector<HTMLButtonElement>('#button-1')!
    expect(dialog.textContent).toContain(i18n.t('settings:assistantPairConfirmReferences', { total: 1 }))
    await act(() => changeLanguage('pt-PT'))
    expect(document.querySelector('.sk-modal')).toBe(dialog)
    expect(dialog.textContent).toContain('Desassociar a subscrição ChatGPT predefinida?')
    expect(dialog.textContent).toContain(i18n.t('settings:assistantPairConfirmReferences', { total: 1 }))
    expect(confirm.textContent?.trim()).toBe(i18n.t('settings:assistantPairRemove'))
    expect(document.activeElement).toBe(cancel)
    await act(() => cancel.click())
    expect(application.assistantSubscriptionUnpair).not.toHaveBeenCalled()
    await act(() => changeLanguage('ja'))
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
    await act(() => document.querySelector<HTMLButtonElement>('.sk-modal #button-0')?.click())
    await act(async () => root.unmount())
    container.remove()
    openWindow.mockRestore()
    await changeLanguage('en-US')
  }
})
