/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { PrefKey } from '@standardrednotes/snjs'
import type { WebApplication } from '@/Application/WebApplication'
import { DEFAULT_SELECTION_ACTIONS } from '@/Assistant/selectionActions'
import { ASSISTANT_WEB_ACCESS_MODE_PREF_KEY } from '@/Assistant/assistantWebAccessPolicy'
import { initializeI18n, changeLanguage } from '@/Internationalization/i18n'
import Assistant from './Assistant'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('retranslates search approvals and default action prompts in place, preserving user text and saved commands', async () => {
  const i18n = initializeI18n()
  await changeLanguage('en-US')
  const prefs: Record<string, unknown> = {
    [PrefKey.AssistantSelectionActions]: JSON.stringify({
      overrides: { refine: { prompt: 'My literal editing instructions' } },
    }),
    [PrefKey.SearchMinQueryLength]: 4,
  }
  const application = {
    identifier: 'search-actions-test',
    getPreference: (key: string, fallback: unknown) => prefs[key] ?? fallback,
    setPreference: jest.fn(async (key: string, value: unknown) => {
      prefs[key] = value
    }),
    sessions: { isSignedIn: () => false, getUser: () => undefined },
    featuresController: { isAdminUser: () => false },
    hasAccount: () => false,
    addEventObserver: () => () => undefined,
    serverGetJsonRequest: jest.fn().mockResolvedValue({ ok: true, data: { configured: true, linked: false } }),
  }
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  const changeTab = async (id: string) =>
    act(async () => container.querySelector<HTMLButtonElement>('#tab-control-' + id)!.click())
  try {
    await act(async () => root.render(<Assistant application={application as unknown as WebApplication} />))
    await changeTab('search')
    const approval = container.querySelector<HTMLSelectElement>('label + select')!
    const minimum = container.querySelector<HTMLInputElement>('[aria-label="Minimum query length"]')!
    await act(async () => {
      approval.value = 'safe'
      approval.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(container.textContent).toContain('other URLs need approval')
    expect(prefs[ASSISTANT_WEB_ACCESS_MODE_PREF_KEY]).toBe('safe')
    await act(() => changeLanguage('ja'))
    expect(document.getElementById(approval.getAttribute('aria-describedby')!)!.textContent).toBe(
      i18n.t('settings:assistantWebSafeHelp'),
    )
    expect(minimum.getAttribute('aria-label')).toBe('検索語の最小文字数')
    expect(minimum.value).toBe('4')
    expect(approval.value).toBe('safe')
    expect(container.textContent).toContain('Telegram連携')
    expect(application.serverGetJsonRequest).toHaveBeenCalledTimes(1)
    await changeTab('actions')
    const areas = Array.from(container.querySelectorAll('textarea'))
    const refine = areas[0]
    const translate = areas.find((area) => area.value.includes('{language}'))!
    expect(refine.value).toBe('My literal editing instructions')
    expect(translate.value).toContain('翻訳文だけ')
    const add = Array.from(container.querySelectorAll('button')).find((b) => b.textContent === 'カスタム操作を追加')!
    await act(async () => add.click())
    const customLabel = container.querySelector<HTMLInputElement>('[aria-label="操作名"]')!
    expect(customLabel.value).toBe('新しい操作')
    const stored = JSON.parse(String(prefs[PrefKey.AssistantSelectionActions]))
    expect(stored.overrides.translate.prompt).toBe(DEFAULT_SELECTION_ACTIONS.find((a) => a.id === 'translate')!.prompt)
    expect(stored.overrides.refine.prompt).toBe('My literal editing instructions')
    const calls = application.setPreference.mock.calls.length
    await act(() => changeLanguage('pt-PT'))
    expect(translate.value).toContain('Responde apenas com a tradução')
    expect(translate.value).toContain('{language}')
    expect(refine.value).toBe('My literal editing instructions')
    expect(customLabel.value).toBe('新しい操作')
    expect(application.setPreference.mock.calls.length).toBe(calls)
  } finally {
    await act(async () => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})
