/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import Achievements from './Achievements'

jest.mock('@/Components/Icon/Icon', () => () => null)
jest.mock('@/Achievements', () => {
  const { ACHIEVEMENTS, ACHIEVEMENT_CATEGORIES, METRICS } = jest.requireActual(
    '@/Achievements/achievementDefinitions',
  ) as typeof import('@/Achievements/achievementDefinitions')
  const [unlocked, inProgress, hidden] = ACHIEVEMENTS
  const progress = [
    { def: unlocked, current: 2, unlocked: true, unlockedAt: '2026-01-03T12:00:00.000Z' },
    { def: inProgress, current: 2, unlocked: false },
    { def: hidden, current: 2, unlocked: false },
  ]
  return {
    ACHIEVEMENT_CATEGORIES,
    METRICS,
    achievements: { increment: () => undefined },
    useAchievements: () => ({
      progress,
      config: { enabled: true, recordTimestamps: true, showUnlockToasts: true, perAchievement: {} },
      unlockedCount: 1,
      total: progress.length,
    }),
  }
})

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('relabels the pane, counts and dates while keeping the filter and category disclosure state', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  const findButton = (prefix: string) =>
    [...container.querySelectorAll('button')].find((button) => button.textContent?.startsWith(prefix))!

  try {
    await act(() => root.render(<Achievements application={{} as never} />))
    expect(container.textContent).toContain('1 of 3 unlocked')
    expect(container.textContent).toContain('Keep using the app to discover this achievement.')
    expect(container.textContent).not.toContain('Digital Fossil')
    await act(() => findButton('Unlocked (').click())
    await act(() => findButton('Time in the app').click())
    expect(findButton('Time in the app').getAttribute('aria-expanded')).toBe('false')
    await act(() => changeLanguage('pt-PT'))
    expect(findButton('Desbloqueadas (').getAttribute('aria-pressed')).toBe('true')
    expect(findButton('Tempo na aplicação').getAttribute('aria-expanded')).toBe('false')
    expect(container.textContent).toContain('1 de 3 desbloqueadas')
    await act(() => findButton('Tempo na aplicação').click())
    expect(container.textContent).toContain('Escrita com Experiência')
    expect(container.textContent).toContain('Um ano com a sua conta.')
    await act(() => findButton('Todas (').click())
    expect(container.textContent).not.toContain('Fóssil Digital')
    expect(
      [...container.querySelectorAll('[title]')].some((element) =>
        element.getAttribute('title')?.includes('Fóssil Digital'),
      ),
    ).toBe(false)
    const formattedDate = new Date('2026-01-03T12:00:00.000Z').toLocaleDateString('pt-PT')
    expect(container.textContent).toContain(`Desbloqueada em ${formattedDate}`)
  } finally {
    await act(() => root.unmount())
    container.remove()
  }
})
