import type { WebApplication } from '@/Application/WebApplication'
import { PrefKey } from '@standardrednotes/snjs'

export type PersonalModel = { model: string; effort: string }
export const efforts = ['', 'none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max']
export const defaultPersonal = { enabled: false, model: 'gpt-5.4', effort: '' }

export function validPersonalModel(value: PersonalModel): boolean {
  return (
    typeof value.model === 'string' &&
    /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,95}$/.test(value.model) &&
    efforts.includes(value.effort)
  )
}

export function personalPreferences(application: WebApplication) {
  const saved = application.getPreference(PrefKey.AssistantPersonalChatGPT, defaultPersonal)
  if (saved?.enabled !== true && saved?.enabled !== false) return defaultPersonal
  return validPersonalModel(saved) ? saved : { ...defaultPersonal, enabled: saved.enabled }
}
