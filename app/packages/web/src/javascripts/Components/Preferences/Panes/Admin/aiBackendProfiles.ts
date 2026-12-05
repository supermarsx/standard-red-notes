/**
 * Standard Red Notes: pure helpers backing the Admin AI tab's DECOUPLED BACKEND
 * PROFILES editor. A backend profile is a reusable provider/connection config
 * (an api-key provider connection OR a paired subscription) that assistant
 * profiles reference by id. Secrets are WRITE-ONLY: the server never returns a
 * backend's apiKey (only `keyConfigured`); an unchanged key is OMITTED on
 * resubmit (the server preserves it by id) and an explicit clear sends
 * `apiKey: null`.
 */

import { AdminBackendProfileView } from './adminHelpers'
import { defaultAdminProfileCopy, type AdminProfileCopy } from '@/Internationalization/adminProfileCopy'
import { providerLabel } from './aiProfiles'

export type BackendProfileType = 'api-key' | 'subscription'
export type BackendApiKeyProvider = 'anthropic' | 'openai-compatible' | 'ollama'
export type OpenAiWireProtocol = 'chat-completions' | 'responses'

/** A backend profile as sent in a PUT server-settings body. */
export type BackendProfilePayload = {
  id: string
  name: string
  type: BackendProfileType
  provider?: BackendApiKeyProvider
  baseUrl?: string | null
  model?: string | null
  models?: string[]
  subscriptionId?: string
  wireProtocol?: OpenAiWireProtocol
  timeoutMs?: number
  maxRetries?: number
  /** string = set new key; null = clear; omitted = preserve existing. */
  apiKey?: string | null
}

/** Editable row state: masked fields + transient key edits. */
export type BackendProfileRow = {
  id: string
  name: string
  type: BackendProfileType
  provider: BackendApiKeyProvider
  baseUrl: string
  model: string
  subscriptionId: string
  wireProtocol: OpenAiWireProtocol
  /** Blank means use the server default. */
  timeoutMs: string
  /** Blank means use the server default. */
  maxRetries: string
  keyConfigured: boolean
  /** Newly-typed key (write-only); empty means "unchanged". */
  newKey: string
  /** When true, send apiKey:null to clear the stored key. */
  clearKey: boolean
}

export const BACKEND_PROVIDER_OPTIONS: { value: BackendApiKeyProvider; supportsBaseUrl: boolean }[] = [
  { value: 'anthropic', supportsBaseUrl: false },
  { value: 'openai-compatible', supportsBaseUrl: true },
  { value: 'ollama', supportsBaseUrl: true },
]

export const backendProviderSupportsBaseUrl = (provider: BackendApiKeyProvider): boolean =>
  BACKEND_PROVIDER_OPTIONS.find((option) => option.value === provider)?.supportsBaseUrl ?? true

export const backendUsesOpenAiWireProtocol = (row: Pick<BackendProfileRow, 'type' | 'provider'>): boolean =>
  row.type === 'subscription' || row.provider === 'openai-compatible'

const defaultWireProtocol = (type: BackendProfileType): OpenAiWireProtocol => {
  return type === 'subscription' ? 'responses' : 'chat-completions'
}

const optionalNumberInput = (value: number | null | undefined): string => {
  return value === null || value === undefined ? '' : `${value}`
}

const parsedOptionalInteger = (value: string): number | undefined => {
  const trimmed = value.trim()
  return trimmed === '' ? undefined : Number(trimmed)
}

/** Cryptographically-random, URL-safe backend-profile id. */
export const generateBackendProfileId = (): string => {
  const cryptoObj = (globalThis as { crypto?: Crypto }).crypto
  if (cryptoObj?.randomUUID) {
    return `be-${cryptoObj.randomUUID()}`
  }
  return `be-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

export const maskedBackendToRow = (backend: AdminBackendProfileView): BackendProfileRow => ({
  id: backend.id,
  name: backend.name,
  type: backend.type,
  provider: (backend.provider ?? 'openai-compatible') as BackendApiKeyProvider,
  baseUrl: backend.baseUrl ?? '',
  model: backend.model ?? '',
  subscriptionId: backend.subscriptionId ?? '',
  wireProtocol: backend.wireProtocol ?? defaultWireProtocol(backend.type),
  timeoutMs: optionalNumberInput(backend.timeoutMs),
  maxRetries: optionalNumberInput(backend.maxRetries),
  keyConfigured: backend.keyConfigured,
  newKey: '',
  clearKey: false,
})

export const emptyBackendRow = (type: BackendProfileType = 'api-key'): BackendProfileRow => ({
  id: generateBackendProfileId(),
  name: '',
  type,
  provider: 'openai-compatible',
  baseUrl: '',
  model: '',
  subscriptionId: type === 'subscription' ? 'default' : '',
  wireProtocol: defaultWireProtocol(type),
  timeoutMs: '',
  maxRetries: '',
  keyConfigured: false,
  newKey: '',
  clearKey: false,
})

export type BackendValidation = { ok: true } | { ok: false; error: string }

const isHttpUrl = (value: string): boolean => /^https?:\/\/.+/i.test(value.trim())
const unsafeRecordKeys = new Set([...Object.getOwnPropertyNames(Object.prototype), 'prototype'])
const isValidSubscriptionId = (value: string): boolean =>
  value.length >= 1 &&
  value.length <= 128 &&
  !unsafeRecordKeys.has(value) &&
  /^[A-Za-z0-9](?:[A-Za-z0-9._-]*[A-Za-z0-9])?$/.test(value)

export const validateBackendRow = (
  row: BackendProfileRow,
  copy: AdminProfileCopy = defaultAdminProfileCopy,
): BackendValidation => {
  if (row.name.trim() === '') {
    return { ok: false, error: copy('adminProfilesBackendNameRequired') }
  }
  const { name } = row
  if (row.baseUrl.trim() !== '' && !isHttpUrl(row.baseUrl)) {
    return { ok: false, error: copy('adminProfilesInvalidUrl', { name }) }
  }
  if (row.type === 'subscription' && !isValidSubscriptionId(row.subscriptionId)) {
    return {
      ok: false,
      error: copy('adminProfilesInvalidSubscription', { name }),
    }
  }
  if (row.wireProtocol !== 'chat-completions' && row.wireProtocol !== 'responses') {
    return { ok: false, error: copy('adminProfilesInvalidWireProtocol', { name }) }
  }
  const timeoutMs = parsedOptionalInteger(row.timeoutMs)
  if (timeoutMs !== undefined && (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1_000 || timeoutMs > 600_000)) {
    return { ok: false, error: copy('adminProfilesInvalidTimeout', { name }) }
  }
  const maxRetries = parsedOptionalInteger(row.maxRetries)
  if (maxRetries !== undefined && (!Number.isSafeInteger(maxRetries) || maxRetries < 0 || maxRetries > 10)) {
    return { ok: false, error: copy('adminProfilesInvalidRetries', { name }) }
  }
  return { ok: true }
}

export const validateBackendRows = (
  rows: BackendProfileRow[],
  copy: AdminProfileCopy = defaultAdminProfileCopy,
): BackendValidation => {
  for (const row of rows) {
    const result = validateBackendRow(row, copy)
    if (!result.ok) {
      return result
    }
  }
  return { ok: true }
}

export const backendRowToPayload = (row: BackendProfileRow): BackendProfilePayload => {
  const payload: BackendProfilePayload = { id: row.id, name: row.name.trim(), type: row.type }
  if (row.type === 'api-key') {
    payload.provider = row.provider
    if (backendProviderSupportsBaseUrl(row.provider) && row.baseUrl.trim() !== '') {
      payload.baseUrl = row.baseUrl.trim()
    }
    if (row.model.trim() !== '') {
      payload.model = row.model.trim()
    }
    if (row.newKey.trim() !== '') {
      payload.apiKey = row.newKey.trim()
    } else if (row.clearKey) {
      payload.apiKey = null
    }
  } else {
    payload.subscriptionId = row.subscriptionId
    if (row.baseUrl.trim() !== '') {
      payload.baseUrl = row.baseUrl.trim()
    }
    if (row.model.trim() !== '') {
      payload.model = row.model.trim()
    }
  }
  if (backendUsesOpenAiWireProtocol(row)) {
    payload.wireProtocol = row.wireProtocol
  }
  const timeoutMs = parsedOptionalInteger(row.timeoutMs)
  if (timeoutMs !== undefined) {
    payload.timeoutMs = timeoutMs
  }
  const maxRetries = parsedOptionalInteger(row.maxRetries)
  if (maxRetries !== undefined) {
    payload.maxRetries = maxRetries
  }
  return payload
}

export const buildBackendProfilesUpdate = (
  rows: BackendProfileRow[],
): { backendProfiles: BackendProfilePayload[] } => ({
  backendProfiles: rows.map(backendRowToPayload),
})

/** Short label for a backend option in a reference dropdown. */
export const backendOptionLabel = (backend: AdminBackendProfileView, copy: AdminProfileCopy): string => {
  if (backend.type === 'subscription') {
    return `${backend.name} (${copy('adminProfilesSubscription')}${backend.subscriptionId ? ` · ${backend.subscriptionId}` : ''})`
  }
  return `${backend.name} (${backend.provider ? providerLabel(backend.provider, copy) : copy('adminProfilesApiKey')})`
}
