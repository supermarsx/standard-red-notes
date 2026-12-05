import i18n from 'i18next'
import type { AchievementDefinition } from './achievementDefinitions'

/** Translation keys are tied to the stored ID, independent of the display name. */
export const achievementNameKey = (id: string) => `achievementName_${id}` as const
export const achievementDescriptionKey = (id: string) => `achievementDescription_${id}` as const

export function achievementName(definition: AchievementDefinition): string {
  return i18n.isInitialized
    ? i18n.t(`settings:${achievementNameKey(definition.id)}`, { defaultValue: definition.name })
    : definition.name
}

export function achievementDescription(definition: AchievementDefinition): string {
  return i18n.isInitialized
    ? i18n.t(`settings:${achievementDescriptionKey(definition.id)}`, { defaultValue: definition.description })
    : definition.description
}
