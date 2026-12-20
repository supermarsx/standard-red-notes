/** @jest-environment jsdom */
import { act, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { PrefKey } from '@standardrednotes/snjs'
import type { WebApplication } from '@/Application/WebApplication'
import type { AssistantToolPermissionMode } from '@/Assistant/assistantActionReview'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import AssistantBehaviorSettings from './AssistantBehaviorSettings'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('updates permission descriptions, provider errors, and data disclosures in place while preserving choices', async () => {
  const i18n = initializeI18n()
  await changeLanguage('en-US')
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  const preferences: Record<string, string> = {}
  const application = {
    getPreference: (key: string, fallback: string) => preferences[key] ?? fallback,
    hasAccount: () => false,
  } as unknown as WebApplication
  const changedPermission = jest.fn()
  function Fixture() {
    const [mode, setMode] = useState<AssistantToolPermissionMode>('allow-read')
    const [aiSearch, setAiSearch] = useState(false)
    const [contextual, setContextual] = useState(false)
    return (
      <AssistantBehaviorSettings
        application={application}
        permissionMode={mode}
        changePermission={(value) => {
          setMode(value)
          changedPermission(value)
        }}
        aiSearch={aiSearch}
        changeAiSearch={setAiSearch}
        contextualSearch={contextual}
        changeContextualSearch={setContextual}
      />
    )
  }
  try {
    await act(async () => root.render(<Fixture />))
    const select = container.querySelector('select')!
    const description = document.getElementById(select.getAttribute('aria-describedby')!)!
    const [local, contextual] = Array.from(container.querySelectorAll('input[type=checkbox]')) as HTMLInputElement[]
    const values = Array.from(select.options, (option) => option.value)
    expect(values).toEqual(['ask', 'allow-read', 'allow-safe', 'allow-all', 'bypass'])
    expect(description.textContent).toContain('Reading and searching')
    expect(select.selectedOptions[0].textContent).toBe('Allow read actions')
    await act(async () => local.click())
    await act(() => changeLanguage('ja'))
    expect(select.value).toBe('allow-read')
    expect(local.checked).toBe(true)
    expect(local.getAttribute('aria-label')).toBe('AI検索')
    expect(select.getAttribute('aria-label')).toBe('アシスタントの操作権限モード')
    expect(select.selectedOptions[0].textContent).toBe('読み取り操作を許可')
    expect(description.textContent).toBe(i18n.t('settings:assistantPermissionReadHelp'))
    expect(changedPermission).not.toHaveBeenCalled()
    await act(async () => {
      select.value = 'bypass'
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(changedPermission).toHaveBeenLastCalledWith('bypass')
    expect(description.textContent).toContain('読み取り専用の保管庫')
    await act(async () => contextual.click())
    expect(contextual.checked).toBe(true)
    expect(container.textContent).toContain('上位約20件')
    expect(container.textContent).toContain(i18n.t('search:aiSearchWithAi'))
    expect(container.textContent).toContain(i18n.t('settings:assistantProviderConfigure'))
    preferences[PrefKey.AssistantConnectionMode] = 'proxy'
    await act(async () => root.render(<Fixture />))
    expect(container.textContent).toContain(i18n.t('settings:assistantProviderSignIn'))
    preferences[PrefKey.AssistantConnectionMode] = 'direct'
    preferences[PrefKey.AssistantBaseUrl] = 'https://api.example.test/v1?test=true'
    preferences[PrefKey.AssistantModel] = 'model-a'
    await act(async () => root.render(<Fixture />))
    expect(container.textContent).toContain(i18n.t('settings:assistantProviderQueryFragment'))
    preferences[PrefKey.AssistantBaseUrl] = 'https://api.example.test/v1'
    await act(async () => root.render(<Fixture />))
    expect(container.textContent).not.toContain(i18n.t('settings:assistantBehaviorContextDisabled'))
    expect(select.value).toBe('bypass')
    expect(contextual.checked).toBe(true)
  } finally {
    await act(async () => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})
