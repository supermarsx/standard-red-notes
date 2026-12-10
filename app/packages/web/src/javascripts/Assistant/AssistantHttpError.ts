import { getAssistantCopy, type AssistantCopy } from './assistantCopy'

const MAX_PROVIDER_DETAIL_LENGTH = 240

const cleanDetail = (value: unknown): string | undefined => {
  if (typeof value !== 'string') {
    return undefined
  }
  const withoutControls = [...value]
    .map((character) => {
      const codePoint = character.codePointAt(0) ?? 0
      return codePoint <= 0x1f || codePoint === 0x7f ? ' ' : character
    })
    .join('')
  const cleaned = withoutControls.replace(/\s+/g, ' ').trim()
  return cleaned ? cleaned.slice(0, MAX_PROVIDER_DETAIL_LENGTH) : undefined
}

const jsonErrorDetail = (value: unknown): string | undefined => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return undefined
  }
  const record = value as Record<string, unknown>
  const nested = record.error
  if (nested && typeof nested === 'object' && !Array.isArray(nested)) {
    const nestedRecord = nested as Record<string, unknown>
    return cleanDetail(nestedRecord.message) ?? cleanDetail(nestedRecord.detail)
  }
  return cleanDetail(record.message) ?? cleanDetail(record.detail)
}

export const assistantProviderResponseDetail = async (response: Response): Promise<string | undefined> => {
  const contentType = response.headers.get('content-type')?.toLowerCase() ?? ''
  if (contentType.includes('application/json') || contentType.includes('+json')) {
    try {
      return jsonErrorDetail(await response.json())
    } catch {
      return undefined
    }
  }
  if (contentType.includes('text/html')) {
    return undefined
  }
  try {
    const text = await response.text()
    if (/^\s*(?:<!doctype\s+html|<html|<head|<body)/i.test(text)) {
      return undefined
    }
    return cleanDetail(text)
  } catch {
    return undefined
  }
}

export type AssistantHttpTarget = 'direct' | 'proxy'
type AssistantCopyKey = Parameters<AssistantCopy>[0]

export class AssistantConfigHttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

/** Build a bounded, plain-text and actionable HTTP error without echoing HTML. */
export async function assistantHttpError(response: Response, target: AssistantHttpTarget): Promise<string> {
  const describe = await assistantHttpErrorDescription(response, target)
  return describe()
}

export async function assistantHttpErrorDescription(
  response: Response,
  target: AssistantHttpTarget,
): Promise<() => string> {
  const { status } = response
  const detail = await assistantProviderResponseDetail(response)
  return () => formatAssistantHttpError(status, target, detail)
}

/** Same error contract for an already-decoded authenticated socket JSON response. */
export function assistantJsonHttpError(status: number, data: unknown, target: AssistantHttpTarget): string {
  return formatAssistantHttpError(status, target, jsonErrorDetail(data))
}

function formatAssistantHttpError(status: number, target: AssistantHttpTarget, detail?: string): string {
  const message = getAssistantCopy(
    target === 'direct' ? 'assistantTransportDirectHttp' : 'assistantTransportProxyHttp',
    {
      status,
    },
  )
  let guidance: Parameters<typeof getAssistantCopy>[0] | undefined

  if (target === 'direct' && (status === 404 || status === 405)) {
    guidance = 'assistantTransportDirectRoute'
  } else if (target === 'proxy' && status === 404) {
    guidance = 'assistantTransportProxyRoute'
  } else if (status === 401 || status === 403) {
    guidance = target === 'proxy' ? 'assistantTransportProxyAuth' : 'assistantTransportDirectAuth'
  } else if (status === 429) {
    guidance = 'assistantTransportRateLimit'
  }

  return [
    message,
    ...(guidance ? [getAssistantCopy(guidance)] : []),
    ...(detail ? [getAssistantCopy('assistantTransportProviderDetail', { detail })] : []),
  ].join(' ')
}

/** Map fetch failures to a stable message instead of leaking browser internals. */
export function assistantNetworkError(error: unknown, target: AssistantHttpTarget, signal?: AbortSignal): string {
  return getAssistantCopy(assistantNetworkErrorKey(error, target, signal))
}

export function assistantNetworkErrorKey(
  error: unknown,
  target: AssistantHttpTarget,
  signal?: AbortSignal,
): AssistantCopyKey {
  const code = transportErrorCode(signal?.aborted ? signal.reason : error)
  if (
    [
      'CHAT_RUN_LEASE_LOST',
      'DEADLINE_EXCEEDED',
      'BACKEND_TIMEOUT',
      'SESSION_REVOKED',
      'SESSION_NOT_AUTHORIZED',
      'SESSION_STALE',
      'CANCELLED',
    ].includes(code ?? '')
  ) {
    return assistantStreamErrorKey(error, target, signal)
  }
  if (signal?.aborted || (error instanceof Error && error.name === 'AbortError')) {
    return 'assistantTransportRequestCancelled'
  }
  return target === 'direct' ? 'assistantTransportDirectUnreachable' : 'assistantTransportProxyUnreachable'
}

/** A stream has already reached the proxy: a body interruption is not a reachability diagnosis. */
export function assistantStreamError(error: unknown, target: AssistantHttpTarget, signal?: AbortSignal): string {
  return getAssistantCopy(assistantStreamErrorKey(error, target, signal))
}

export function assistantStreamErrorKey(
  error: unknown,
  target: AssistantHttpTarget,
  signal?: AbortSignal,
): AssistantCopyKey {
  const code = transportErrorCode(signal?.aborted ? signal.reason : error)
  if (code === 'CHAT_RUN_LEASE_LOST') {
    return 'assistantTransportRunOwnership'
  }
  if (code === 'DEADLINE_EXCEEDED' || code === 'BACKEND_TIMEOUT') {
    return 'assistantTransportTimeout'
  }
  if (code === 'SESSION_REVOKED' || code === 'SESSION_NOT_AUTHORIZED' || code === 'SESSION_STALE') {
    return 'assistantTransportSession'
  }
  if (signal?.aborted || (error instanceof Error && error.name === 'AbortError') || code === 'CANCELLED') {
    return 'assistantTransportStopped'
  }
  return target === 'proxy' ? 'assistantTransportProxyInterrupted' : 'assistantTransportDirectInterrupted'
}

function transportErrorCode(error: unknown): string | undefined {
  return error && typeof error === 'object' && 'code' in error && typeof error.code === 'string'
    ? error.code
    : undefined
}
