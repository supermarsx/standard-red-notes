/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { englishAssistantCopy } from '@/Assistant/assistantCopy'
import {
  DEFAULT_DEEP_RESEARCH_SETTINGS,
  normalizeDeepResearchWebLimits,
  saveDeepResearchSettings,
} from '@/Assistant/deepResearchSettings'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import DeepResearchLimitsSetting from './DeepResearchLimitsSetting'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('formats the default research limits in the active language while preserving the configured limits', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const defaults = normalizeDeepResearchWebLimits(DEFAULT_DEEP_RESEARCH_SETTINGS)
  saveDeepResearchSettings({ enabled: true, maxSources: 32, timeBudgetMinutes: 12 })
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)

  try {
    await act(async () => root.render(<DeepResearchLimitsSetting />))
    const [sources, minutes] = container.querySelectorAll('input')
    expect(container.textContent).toContain(`${defaults.maxSources} sources and ${defaults.timeBudgetMinutes} minutes`)

    await act(() => changeLanguage('ar'))
    const format = new Intl.NumberFormat('ar')
    expect(container.textContent).toContain(
      `${format.format(defaults.maxSources)} مصدرًا و${format.format(defaults.timeBudgetMinutes)} دقيقة`,
    )
    expect(container.querySelector('input')).toBe(sources)
    expect(sources.value).toBe('32')
    expect(minutes.value).toBe('12')
  } finally {
    await act(async () => root.unmount())
    container.remove()
    localStorage.clear()
    await changeLanguage('en-US')
  }
})

it('formats numerical placeholders in the English fallback before i18n is available', () => {
  expect(englishAssistantCopy('assistantResearchBudgetDefaults', { sources: 600, minutes: 90 })).toContain(
    '600 sources and 90 minutes',
  )
})
