import type { WebApplication } from '@/Application/WebApplication'
import { PrefKey } from '@standardrednotes/snjs'
import { useCallback, useEffect, useState } from 'react'
import { getAssistantAccountScope } from './personaSettings'

export type PersonalModel = { model: string; effort: string }
export const efforts = ['', 'none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max']
export const defaultPersonal = { enabled: false, model: '', effort: '' }

export type PersonalModelOption = {
  model: string
  label: string
  efforts: string[]
  defaultEffort: string
  isDefault: boolean
}

export type PersonalModelDiscovery = {
  models: PersonalModelOption[]
  loading: boolean
  error: boolean
  retry: () => void
}

export function validPersonalModel(value: PersonalModel): boolean {
  return (
    typeof value.model === 'string' &&
    /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,95}$/.test(value.model) &&
    efforts.includes(value.effort)
  )
}

export function personalPreferences(application: WebApplication) {
  const saved = application.getPreference(PrefKey.AssistantPersonalChatGPT, defaultPersonal)
  if (saved?.enabled !== true && saved?.enabled !== false) {
    return defaultPersonal
  }
  const effort = efforts.includes(saved.effort) ? saved.effort : ''
  return validPersonalModel({ model: saved.model, effort })
    ? { enabled: saved.enabled, model: saved.model, effort }
    : { ...defaultPersonal, enabled: saved.enabled }
}

export function parsePersonalModels(data: unknown): PersonalModelOption[] {
  if (!data || typeof data !== 'object' || !('models' in data) || !Array.isArray(data.models)) {
    return []
  }
  const result: PersonalModelOption[] = []
  const seen = new Set<string>()
  for (const entry of data.models) {
    if (!entry || typeof entry !== 'object') {
      continue
    }
    const { model, label, defaultEffort, isDefault } = entry
    if (
      !validPersonalModel({ model, effort: defaultEffort }) ||
      seen.has(model) ||
      typeof label !== 'string' ||
      !label.trim() ||
      typeof isDefault !== 'boolean' ||
      !Array.isArray(entry.efforts)
    ) {
      continue
    }
    const supported = [
      ...new Set<string>(
        entry.efforts.filter((level: unknown) => typeof level === 'string' && level !== '' && efforts.includes(level)),
      ),
    ]
    if (entry.efforts.length ? !supported.includes(defaultEffort) : defaultEffort !== '') {
      continue
    }
    result.push({ model, label: label.trim(), efforts: supported, defaultEffort, isDefault })
    seen.add(model)
  }
  return result
}

// The server owns both defaults. Never transfer an effort from a missing or
// newly replaced model, even when the new one supports the same level.
export function resolvePersonalModel(
  value: PersonalModel | undefined,
  models: readonly PersonalModelOption[],
): PersonalModel | undefined {
  const selected = models.find((option) => option.model === value?.model)
  const option = selected ?? models.find((candidate) => candidate.isDefault) ?? models[0]
  if (!option) {
    return undefined
  }
  return {
    model: option.model,
    effort: selected && value && selected.efforts.includes(value.effort) ? value.effort : option.defaultEffort,
  }
}

type ModelResult = {
  application: WebApplication
  account: string | undefined
  subscriptionId?: string
  attempt: number
  models: PersonalModelOption[]
}

async function requestModels(application: WebApplication, signal: AbortSignal | undefined, subscriptionId?: string) {
  const personal = subscriptionId === undefined
  const { ok, data } = await application.httpOnlyJsonRequest<unknown>(
    'POST',
    personal ? '/v1/assistant/personal' : '/v1/assistant/subscription/models',
    personal ? { action: 'models' } : { subscriptionId },
    signal,
  )
  return ok ? parsePersonalModels(data) : []
}

export async function resolvePersonalDefaults(
  application: WebApplication,
  signal?: AbortSignal,
): Promise<PersonalModel> {
  const account = getAssistantAccountScope(application)
  const models = await requestModels(application, signal)
  const preferences = personalPreferences(application)
  const selection = resolvePersonalModel(preferences, models)
  if (!selection || !preferences.enabled || signal?.aborted || account !== getAssistantAccountScope(application)) {
    throw new Error('ChatGPT models unavailable')
  }
  return selection
}

export function usePersonalModels(
  application: WebApplication,
  enabled: boolean,
  subscriptionId?: string,
): PersonalModelDiscovery {
  const account = getAssistantAccountScope(application)
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<ModelResult>()
  const retry = useCallback(() => setAttempt((previous) => previous + 1), [])
  useEffect(() => {
    if (!enabled) {
      setResult(undefined)
      return
    }
    const controller = new AbortController()
    const finish = (models: PersonalModelOption[]) => {
      if (controller.signal.aborted || getAssistantAccountScope(application) !== account) {
        return
      }
      setResult({ application, account, subscriptionId, attempt, models })
    }
    const timer = setTimeout(() => {
      finish([])
      controller.abort()
    }, 30_000)
    async function discover() {
      try {
        finish(await requestModels(application, controller.signal, subscriptionId))
      } catch {
        finish([])
      } finally {
        clearTimeout(timer)
      }
    }
    void discover()
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [application, account, enabled, subscriptionId, attempt])
  // Hide old data synchronously during an identity change, before effect cleanup.
  const current =
    enabled &&
    result?.application === application &&
    result.account === account &&
    result.subscriptionId === subscriptionId &&
    result.attempt === attempt
  return {
    models: current ? result.models : [],
    loading: enabled && !current,
    error: current && result.models.length === 0,
    retry,
  }
}
