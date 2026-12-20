import { isSafeRecordKey } from '../../../Infra/SecureJsonFileStore'
import { DEFAULT_CODEX_SUBSCRIPTION_BASE_URL, resolveOpenAiUpstream } from '../providers/openaiAuth'
import { CodexReasoningEffort, isCodexReasoningEffort } from '../providers/openaiResponses'
import type { SubscriptionCredential } from './SubscriptionCredentialProvider'
import { readBoundedJson } from './tokenExchange'

// Pin the catalog protocol version. No provider settings, request URLs or extra headers.
const MODELS_URL = DEFAULT_CODEX_SUBSCRIPTION_BASE_URL + '/models?client_version=0.179.0'
// The remote catalog includes instructions and templates, which are never projected.
const MAX_CATALOG_BYTES = 8 * 1024 * 1024
const TIMEOUT_MS = 15_000

type PickerModel = {
  model: string
  label: string
  efforts: CodexReasoningEffort[]
  defaultEffort: CodexReasoningEffort | ''
  isDefault: boolean
}

export function isCodexModelId(value: unknown): value is string {
  return isSafeRecordKey(value, 96) && /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,95}$/.test(value)
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function normalizeCatalog(body: unknown, credential: SubscriptionCredential): PickerModel[] {
  if (!record(body) || !Array.isArray(body.models) || body.models.length > 512) {
    throw new Error('Invalid model catalog')
  }
  const containsSecret = (text: string) =>
    text.includes(credential.token) || (!!credential.accountId && text.includes(credential.accountId))
  const models = new Map<string, PickerModel & { priority: number }>()
  for (const entry of body.models) {
    if (
      !record(entry) ||
      (entry.visibility !== undefined && entry.visibility !== 'list') ||
      entry.disabled === true ||
      entry.show_in_picker === false
    ) {
      continue
    }
    const model = entry.slug
    if (!isCodexModelId(model) || containsSecret(model) || models.has(model)) {
      continue
    }
    const levels = entry.supported_reasoning_levels
    if (!Array.isArray(levels) || levels.length > 64) {
      continue
    }
    const efforts: CodexReasoningEffort[] = []
    for (const level of levels) {
      const effort = record(level) ? level.effort : level
      if (isCodexReasoningEffort(effort) && !efforts.includes(effort)) {
        efforts.push(effort)
      }
    }
    if (levels.length && !efforts.length) {
      continue
    }
    const preferred = entry.default_reasoning_level
    // An empty string omits reasoning. "none" is itself an explicit effort on some models.
    const defaultEffort =
      isCodexReasoningEffort(preferred) && efforts.includes(preferred)
        ? preferred
        : (efforts.find((level) => level === 'medium') ?? efforts.at(0) ?? '')
    const name = typeof entry.display_name === 'string' ? entry.display_name.trim() : ''
    const label = name && name.length <= 120 && !containsSecret(name) && !/[\p{Cc}\p{Cf}<>]/u.test(name) ? name : model
    models.set(model, {
      model,
      label,
      efforts,
      defaultEffort,
      priority:
        typeof entry.priority === 'number' && Number.isSafeInteger(entry.priority)
          ? entry.priority
          : Number.MAX_SAFE_INTEGER,
      isDefault: entry.is_default === true,
    })
  }
  const ordered = [...models.values()].sort((a, b) => a.priority - b.priority)
  if (!ordered.length) {
    throw new Error('No usable models')
  }
  const selected = ordered.find((item) => item.isDefault) ?? ordered[0]
  return ordered.map(({ model, label, efforts, defaultEffort }) => ({
    model,
    label,
    efforts,
    defaultEffort,
    isDefault: model === selected.model,
  }))
}

/** A single deadline covers credential refresh, response headers and streamed JSON. */
export async function discoverCodexModels(fresh: () => Promise<SubscriptionCredential | null>): Promise<PickerModel[]> {
  const controller = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort()
      reject(new Error('Model discovery timed out'))
    }, TIMEOUT_MS)
  })
  const load = async () => {
    const credential = await fresh()
    if (
      !credential ||
      controller.signal.aborted ||
      /\s/.test(credential.token) ||
      (credential.accountId !== undefined && !/^[a-zA-Z0-9._:-]{1,1024}$/.test(credential.accountId))
    ) {
      throw new Error('Subscription unavailable')
    }
    const { apiKey, defaultHeaders } = resolveOpenAiUpstream({
      openaiAuthMode: 'subscription',
      openaiSubscriptionToken: credential.token,
      openaiAccountId: credential.accountId,
    })
    const response = await fetch(MODELS_URL, {
      method: 'GET',
      redirect: 'error',
      signal: controller.signal,
      cache: 'no-store',
      headers: { ...defaultHeaders, Authorization: 'Bearer ' + apiKey, Accept: 'application/json' },
    })
    if (!response.ok || response.redirected) {
      await response.body?.cancel()
      throw new Error('Catalog unavailable')
    }
    return normalizeCatalog(await readBoundedJson(response, MAX_CATALOG_BYTES), credential)
  }
  try {
    return await Promise.race([load(), deadline])
  } catch {
    // Network and credential-provider errors can contain request headers or provider bodies.
    throw new Error('ChatGPT model discovery unavailable')
  } finally {
    clearTimeout(timer)
  }
}
