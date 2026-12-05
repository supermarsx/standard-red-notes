import { achievements } from '@/Achievements'
import { ACHIEVEMENTS } from '@/Achievements/achievementDefinitions'
import type { WebApplication } from '@/Application/WebApplication'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { AssistantTools } from './tools'

jest.mock('@/Components/SuperEditor/Tools/HeadlessSuperConverter', () => ({ HeadlessSuperConverter: class {} }))

it('reports localized achievements and accepts localized names, English names and stable IDs', async () => {
  initializeI18n()
  await changeLanguage('pt-PT')
  const [unlocked, inProgress, hidden] = ACHIEVEMENTS
  jest.spyOn(achievements, 'getProgress').mockReturnValue([
    { def: unlocked, current: 2, unlocked: true },
    { def: inProgress, current: 2, unlocked: false },
    { def: hidden, current: 2, unlocked: false },
  ])
  const setEnabled = jest.spyOn(achievements, 'setAchievementEnabled').mockImplementation(() => undefined)
  const tools = new AssistantTools({} as WebApplication, {
    confirmBeforeWrite: true,
    requestConfirmation: async () => true,
    presentPane: () => undefined,
  })

  const progress = await tools.call('get_achievements', {})
  expect(progress).toMatchObject({
    unlocked: ['Escrita com Experiência'],
    topInProgress: [{ name: 'Da Velha Guarda', current: 2, threshold: 5 }],
    hiddenLockedRemaining: 1,
  })
  expect(JSON.stringify(progress)).not.toContain('Fóssil Digital')

  for (const name of ['escrita com experiência', unlocked.name, unlocked.id]) {
    await expect(
      tools.call('configure_achievements', { setting: 'achievement', achievement: name, enabled: false }),
    ).resolves.toMatchObject({ ok: true, message: expect.stringContaining('Escrita com Experiência') })
  }
  await expect(
    tools.call('configure_achievements', { setting: 'achievement', achievement: hidden.id, enabled: true }),
  ).resolves.toMatchObject({ ok: false, knownNames: ['Escrita com Experiência', 'Da Velha Guarda'] })

  expect(setEnabled.mock.calls).toEqual([
    [unlocked.id, false],
    [unlocked.id, false],
    [unlocked.id, false],
  ])
})
