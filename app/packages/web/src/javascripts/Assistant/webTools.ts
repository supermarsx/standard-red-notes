import { WebApplication } from '@/Application/WebApplication'
import { assistantInternetAccessEnabled } from './assistantInternetAccess'
import { englishAssistantCopy, getAssistantCopy, type AssistantCopy } from './assistantCopy'

/**
 * Standard Red Notes: the assistant's WEB tools (`web.search` / `web.fetch`).
 *
 * These are the ONLY assistant tools that leave the device: each one POSTs to a
 * server-mediated route using the app's authenticated request mechanism
 * (`WebApplication.serverJsonRequest`, which attaches the session access token as
 * a Bearer header exactly like the AI proxy / GitHub-publish integrations). The
 * server actually performs the search/fetch (so the provider key + any upstream
 * web API key stay server-side); the browser only ever sees the JSON results.
 *
 * PRIVACY: the `query` (for search) or `url` (for fetch) the model passes leaves
 * end-to-end encryption — it is sent to the server in plaintext, like every other
 * server-mediated assistant feature. The model is told this in the system prompt.
 *
 * Robustness contract: these helpers NEVER throw. A non-OK response, a
 * not-configured server (e.g. no SEARCH_API_KEY), a network error, or malformed
 * JSON all resolve to an `{ error }` object whose string the model can read and
 * react to. The server routes are built separately; we just call them and assume
 * the documented JSON shape on success.
 */

/** The route the assistant POSTs to for a web search. */
export const WEB_SEARCH_ROUTE = '/v1/web/search'
/** The route the assistant POSTs to for fetching a single URL. */
export const WEB_FETCH_ROUTE = '/v1/web/fetch'

/** Only explicit link fields from a successful search, never arbitrary body text. */
export function nativeResearchSourceUrls(result: unknown): string[] {
  const urls: string[] = []
  const visit = (value: unknown, depth: number) => {
    if (!value || typeof value !== 'object' || depth > 6 || urls.length >= 600) {
      return
    }
    for (const [key, child] of Object.entries(value)) {
      if (urls.length >= 600) {
        break
      }
      if (
        ['url', 'URL', 'html_url', 'web_url', 'browser_download_url'].includes(key) &&
        typeof child === 'string' &&
        /^https?:\/\//i.test(child)
      ) {
        urls.push(child)
      } else if (typeof child === 'object') {
        visit(child, depth + 1)
      }
    }
  }
  if (result && typeof result === 'object' && !('error' in result)) {
    visit(result, 0)
  }
  return urls
}

/** Structured public research stays on the authenticated socket-compatible proxy. */
export async function webResearchRequest(
  application: WebApplication,
  capability: 'repository' | 'academic' | 'pdf',
  input: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<Record<string, unknown> | WebToolError> {
  if (!assistantInternetAccessEnabled(application)) {
    return webToolFailure('assistantDenyInternetDisabled', undefined, { cancelled: true })
  }
  try {
    const route = capability === 'pdf' ? '/v1/web/pdf' : '/v1/web/research'
    const { ok, status, data } = await application.serverJsonRequest<Record<string, unknown>>(
      route,
      { ...input, capability },
      signal,
    )
    if (!ok) {
      return httpFailure(status, data ?? {}, {
        ...(status === 429 ? { rateLimited: true as const } : {}),
        ...(status === 401 || status === 403 ? { cancelled: true as const } : {}),
      })
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return webToolFailure('assistantResearchInvalidResponse')
    }
    if (asSafeErrorMessage(data.error)) {
      return withWebServerFailureDescription(
        data,
        data.error,
        'assistantResearchErrorWebRequest',
        data.rateLimited === true,
      )
    }
    return data
  } catch {
    return webToolFailure('assistantResearchServiceUnreachable')
  }
}

export interface WebSearchResult {
  title: string
  url: string
  snippet: string
}

export interface WebSearchResponse {
  results: WebSearchResult[]
}

export interface WebFetchResponse {
  title: string
  text: string
  matches?: number
  truncated?: boolean
}

export const WEB_SEARCH_SITES = {
  github: 'github.com',
  gitlab: 'gitlab.com',
  codeberg: 'codeberg.org',
  bitbucket: 'bitbucket.org',
  sourcehut: 'sr.ht',
  npm: 'npmjs.com',
  pypi: 'pypi.org',
} as const

export const WEB_SEARCH_KINDS = ['general', 'repositories', 'code', 'issues', 'releases', 'documentation'] as const

/** Shape of an error the model can read instead of a thrown exception. */
export interface WebToolError {
  error: string
  rateLimited?: true
  /** Permission refusals are terminal for an active run, not retryable evidence failures. */
  cancelled?: true
  message?: string
}

type WebToolFailureFlags = Pick<WebToolError, 'cancelled' | 'rateLimited'>
type WebToolFailureKey = Parameters<AssistantCopy>[0]
const webToolFailureLabels = new WeakMap<object, () => string>()

const serverFailureKeys: Readonly<Partial<Record<string, WebToolFailureKey>>> = {
  'internet-access-disabled': 'assistantWebInternetDisabledOnServer',
  'internet-access-policy-unavailable': 'assistantDenyInternetUnavailable',
  'blocked-host': 'assistantWebHostBlocked',
  'invalid-input': 'assistantWebRequestRejected',
  'invalid-url': 'assistantWebAbsoluteUrlRequired',
  'invalid-scheme': 'assistantWebAbsoluteUrlRequired',
  'missing-url': 'assistantWebUrlRequired',
  'unresolvable-host': 'assistantWebHostUnreachable',
  'invalid-redirect': 'assistantWebRedirectFailed',
  'too-many-redirects': 'assistantWebRedirectFailed',
  'response-too-large': 'assistantWebResponseTooLarge',
  'fetch-timeout': 'assistantWebRequestTimedOut',
  'fetch-failed': 'assistantWebPageUnavailable',
  'search response too large': 'assistantWebResponseTooLarge',
  'web search not configured': 'assistantWebNotConfigured',
  'empty query': 'assistantWebQueryRequired',
  'search query too long': 'assistantWebQueryTooLong',
  'search upstream returned an invalid response': 'assistantWebSearchInvalidResponse',
  'search upstream returned no usable results': 'assistantWebSearchNoUsableUrls',
  'Research service is unavailable.': 'assistantResearchServiceUnreachable',
  'A public PDF URL is required.': 'assistantWebUrlRequired',
  'PDF extraction is unavailable.': 'assistantWebPdfUnavailable',
  'PDF extraction failed.': 'assistantWebPdfUnavailable',
  INVALID_PDF_REQUEST: 'assistantWebRequestRejected',
  INVALID_PDF_DOCUMENT: 'assistantWebPdfInvalid',
  PDF_RATE_LIMITED: 'assistantWebRateLimited',
  PDF_EXTRACTOR_BUSY: 'assistantWebPdfUnavailable',
  PDF_EXTRACTION_NOT_CONFIGURED: 'assistantWebPdfUnavailable',
}

/** Model history keeps the tool result protocol, while the activity UI reads localized copy. */
export function getWebToolFailureDescription(result: unknown): (() => string) | undefined {
  return result && typeof result === 'object' ? webToolFailureLabels.get(result) : undefined
}

function webToolFailure(
  key: WebToolFailureKey,
  values?: Parameters<AssistantCopy>[1],
  flags?: WebToolFailureFlags,
  includeReason = false,
): WebToolError {
  const error = englishAssistantCopy(key, values)
  const result = { error, ...flags, ...(includeReason ? { message: error } : {}) }
  webToolFailureLabels.set(result, () => getAssistantCopy(key, values))
  return result
}

function withWebServerFailureDescription<Result extends object>(
  result: Result,
  failure: unknown,
  fallback: WebToolFailureKey,
  rateLimited = false,
  status?: number,
): Result {
  const tag = failure && typeof failure === 'object' && 'tag' in failure ? failure.tag : undefined
  const identifier = typeof tag === 'string' ? tag : asSafeErrorMessage(failure)
  const knownKey = Object.hasOwn(serverFailureKeys, identifier) ? serverFailureKeys[identifier] : undefined
  const upstreamStatus = /^(?:search upstream error \(status (\d{3})\)|Public API returned HTTP (\d{3})\.)$/.exec(
    identifier,
  )
  const httpStatus = upstreamStatus ? Number(upstreamStatus[1] ?? upstreamStatus[2]) : status
  let key: WebToolFailureKey = upstreamStatus ? 'assistantWebHttpFailure' : fallback
  if (knownKey) {
    key = knownKey
  } else if (rateLimited || httpStatus === 429) {
    key = 'assistantWebRateLimited'
  } else if (httpStatus === 504) {
    key = 'assistantWebRequestTimedOut'
  }
  const values: Parameters<AssistantCopy>[1] =
    key === 'assistantWebQueryTooLong'
      ? { limit: MAX_SEARCH_QUERY_CHARS }
      : httpStatus === undefined
        ? undefined
        : { status: httpStatus }
  webToolFailureLabels.set(result, () => getAssistantCopy(key, values))
  return result
}

interface RawSearchData {
  rateLimited?: unknown
  results?: unknown
  error?: unknown
  message?: unknown
}

interface RawFetchData {
  status?: unknown
  rateLimited?: unknown
  title?: unknown
  text?: unknown
  error?: unknown
  message?: unknown
}

const MAX_RESULT_TITLE_CHARS = 500
const MAX_RESULT_URL_CHARS = 2_048
const MAX_RESULT_SNIPPET_CHARS = 4_000
const MAX_SEARCH_QUERY_CHARS = 1_000
const DEFAULT_SEARCH_RESULT_LIMIT = 10
const MAX_SEARCH_RESULT_LIMIT = 20

function asString(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function containsControlCharacter(value: string): boolean {
  for (const character of value) {
    const code = character.charCodeAt(0)
    if (code < 0x20 || code === 0x7f) {
      return true
    }
  }
  return false
}

/** Keep an upstream error useful to the model without letting untrusted text flood its context. */
function asSafeErrorMessage(value: unknown): string {
  const message =
    typeof value === 'string'
      ? value
      : value && typeof value === 'object' && typeof (value as { message?: unknown }).message === 'string'
        ? (value as { message: string }).message
        : ''
  return collapseUntrustedText(message, 500)
}

function normalizeResultUrl(value: unknown): string | undefined {
  const raw = asString(value).trim()
  if (!raw || raw.length > MAX_RESULT_URL_CHARS) {
    return undefined
  }
  if (containsControlCharacter(raw)) {
    return undefined
  }

  try {
    const url = new URL(raw)
    if ((url.protocol !== 'http:' && url.protocol !== 'https:') || url.username || url.password) {
      return undefined
    }
    return raw
  } catch {
    return undefined
  }
}

function normalizeResultText(value: unknown, maxLength: number): string {
  return collapseUntrustedText(asString(value), maxLength)
}

function collapseUntrustedText(value: string, maxLength: number): string {
  let sanitized = ''
  for (const character of value) {
    const code = character.charCodeAt(0)
    sanitized += code < 0x20 || code === 0x7f ? ' ' : character
  }
  return sanitized.replace(/\s+/g, ' ').trim().slice(0, maxLength)
}

/**
 * Map a non-OK HTTP status to a human/model-readable error string. 404/501 are
 * treated as "the operator hasn't configured web tools" so the model can tell the
 * user rather than retrying forever.
 */
function httpFailure(
  status: number,
  data: { error?: unknown; message?: unknown },
  flags?: WebToolFailureFlags,
  includeReason = false,
): WebToolError {
  const serverMessage = asSafeErrorMessage(data.error) || asSafeErrorMessage(data.message)
  const fallback =
    status === 404 || status === 501
      ? 'assistantWebNotConfigured'
      : status === 401 || status === 403
        ? 'assistantWebUnauthorized'
        : 'assistantWebHttpFailure'
  const error = serverMessage || englishAssistantCopy(fallback, { status })
  const result = { error, ...flags, ...(includeReason ? { message: error } : {}) }
  return withWebServerFailureDescription(result, data.error ?? data.message, fallback, flags?.rateLimited, status)
}

function isPermissionRefusal(status: number, data: { error?: unknown }): boolean {
  if (status === 401 || status === 403) {
    return true
  }
  const error = data.error
  return status === 400 && typeof error === 'object' && error !== null && 'tag' in error && error.tag === 'blocked-host'
}

/**
 * `web.search({ query })` -> `{ results: [{ title, url, snippet }] }`.
 * On any failure resolves to `{ error }` (never throws).
 */
export async function webSearch(
  application: WebApplication,
  query: string,
  options: { limit?: number; signal?: AbortSignal; site?: string; kind?: string } = {},
): Promise<WebSearchResponse | WebToolError> {
  if (!assistantInternetAccessEnabled(application)) {
    return webToolFailure('assistantDenyInternetDisabled', undefined, { cancelled: true }, true)
  }
  const trimmed = typeof query === 'string' ? query.trim() : ''
  if (!trimmed) {
    return webToolFailure('assistantWebQueryRequired')
  }
  if (trimmed.length > MAX_SEARCH_QUERY_CHARS) {
    return webToolFailure('assistantWebQueryTooLong', { limit: MAX_SEARCH_QUERY_CHARS })
  }
  const site = options.site ?? 'web'
  if (site !== 'web' && !Object.prototype.hasOwnProperty.call(WEB_SEARCH_SITES, site)) {
    return webToolFailure('assistantWebSearchSiteUnsupported', {
      sites: ['web', ...Object.keys(WEB_SEARCH_SITES)].join(', '),
    })
  }
  const kind = options.kind ?? 'general'
  if (!(WEB_SEARCH_KINDS as readonly string[]).includes(kind)) {
    return webToolFailure('assistantWebSearchKindUnsupported')
  }
  const domain = site === 'web' ? undefined : WEB_SEARCH_SITES[site as keyof typeof WEB_SEARCH_SITES]
  // This is public indexed discovery, not a host's authenticated code-search API.
  const scopedQuery = [trimmed, kind === 'general' ? '' : kind, domain ? `site:${domain}` : '']
    .filter(Boolean)
    .join(' ')
  if (scopedQuery.length > MAX_SEARCH_QUERY_CHARS) {
    return webToolFailure('assistantWebFilteredQueryTooLong', { limit: MAX_SEARCH_QUERY_CHARS })
  }
  const limit =
    typeof options.limit === 'number' && Number.isFinite(options.limit) && options.limit > 0
      ? Math.max(1, Math.min(MAX_SEARCH_RESULT_LIMIT, Math.floor(options.limit)))
      : DEFAULT_SEARCH_RESULT_LIMIT

  try {
    const { ok, status, data } = await application.serverJsonRequest<RawSearchData>(
      WEB_SEARCH_ROUTE,
      { query: scopedQuery, limit },
      options.signal,
    )

    if (!ok) {
      if (isPermissionRefusal(status, data)) {
        return httpFailure(status, data, { cancelled: true }, true)
      }
      return httpFailure(status, data, status === 429 ? { rateLimited: true } : undefined)
    }

    const serverError = asSafeErrorMessage(data.error) || asSafeErrorMessage(data.message)
    if (serverError) {
      const rateLimited = data.rateLimited === true
      const result = {
        error: englishAssistantCopy('assistantWebSearchUnavailable', { detail: serverError }),
        ...(rateLimited ? { rateLimited: true as const } : {}),
      }
      return withWebServerFailureDescription(
        result,
        data.error ?? data.message,
        'assistantWebSearchServiceUnavailable',
        rateLimited,
      )
    }
    if (!Array.isArray(data.results)) {
      return webToolFailure('assistantWebSearchInvalidResponse')
    }

    const results: WebSearchResult[] = []
    for (const entry of data.results) {
      if (!entry || typeof entry !== 'object') {
        continue
      }
      const item = entry as Record<string, unknown>
      const url = normalizeResultUrl(item.url)
      if (!url) {
        continue
      }
      const hostname = new URL(url).hostname.toLowerCase()
      if (domain && hostname !== domain && !hostname.endsWith(`.${domain}`)) {
        continue
      }
      results.push({
        title: normalizeResultText(item.title, MAX_RESULT_TITLE_CHARS),
        url,
        snippet: normalizeResultText(item.snippet, MAX_RESULT_SNIPPET_CHARS),
      })
      if (results.length >= limit) {
        break
      }
    }

    if (data.results.length > 0 && results.length === 0) {
      return webToolFailure('assistantWebSearchNoUsableUrls')
    }

    return { results }
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    const result = { error: englishAssistantCopy('assistantWebSearchFailed', { detail }) }
    return withWebServerFailureDescription(result, undefined, 'assistantWebSearchServiceUnavailable')
  }
}

/**
 * `web.fetch({ url })` -> `{ title, text }`.
 * On any failure resolves to `{ error }` (never throws).
 */
export async function webFetch(
  application: WebApplication,
  url: string,
  options: { signal?: AbortSignal; find?: string } = {},
): Promise<WebFetchResponse | WebToolError> {
  if (!assistantInternetAccessEnabled(application)) {
    return webToolFailure('assistantDenyInternetDisabled', undefined, { cancelled: true }, true)
  }
  const trimmed = typeof url === 'string' ? url.trim() : ''
  if (options.find !== undefined && (!options.find.trim() || options.find.length > 200)) {
    return webToolFailure('assistantWebFindLength')
  }
  if (!trimmed) {
    return webToolFailure('assistantWebUrlRequired')
  }
  let parsedUrl: URL
  try {
    parsedUrl = new URL(trimmed)
  } catch {
    return webToolFailure('assistantWebAbsoluteUrlRequired')
  }
  if ((parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') || parsedUrl.username || parsedUrl.password) {
    return webToolFailure('assistantWebUrlWithoutCredentials')
  }

  try {
    const { ok, status, data } = await application.serverJsonRequest<RawFetchData>(
      WEB_FETCH_ROUTE,
      { url: trimmed },
      options.signal,
    )

    if (!ok) {
      if (isPermissionRefusal(status, data)) {
        return httpFailure(status, data, { cancelled: true }, true)
      }
      return httpFailure(status, data, status === 429 ? { rateLimited: true } : undefined)
    }

    const serverError = asSafeErrorMessage(data.error) || asSafeErrorMessage(data.message)
    if (serverError) {
      const rateLimited = data.rateLimited === true
      const result = {
        error: englishAssistantCopy('assistantWebFetchUnavailable', { detail: serverError }),
        ...(rateLimited ? { rateLimited: true as const } : {}),
      }
      return withWebServerFailureDescription(
        result,
        data.error ?? data.message,
        'assistantWebPageUnavailable',
        rateLimited,
      )
    }

    if (typeof data.status === 'number' && data.status >= 400) {
      const result = {
        error: englishAssistantCopy('assistantWebPageHttpError', { status: data.status }),
        ...(data.status === 429 ? { rateLimited: true as const } : {}),
      }
      return withWebServerFailureDescription(
        result,
        undefined,
        'assistantWebPageHttpError',
        result.rateLimited,
        data.status,
      )
    }
    if (options.find !== undefined) {
      const text = asString(data.text)
      const needle = options.find.trim().toLowerCase()
      const haystack = text.toLowerCase()
      const excerpts: string[] = []
      let cursor = 0
      let matches = 0
      let lastEnd = 0
      let truncated = false
      while (cursor < haystack.length) {
        const index = haystack.indexOf(needle, cursor)
        if (index < 0) {
          break
        }
        matches++
        if (excerpts.length < 10 && (index >= lastEnd || excerpts.length === 0)) {
          const start = Math.max(0, index - 300)
          lastEnd = Math.min(text.length, index + needle.length + 500)
          excerpts.push(text.slice(start, lastEnd))
        } else if (index >= lastEnd) {
          truncated = true
        }
        cursor = index + needle.length
      }
      return { title: asString(data.title), text: excerpts.join('\n\n…\n\n'), matches, truncated }
    }
    return {
      title: asString(data.title),
      text: asString(data.text),
    }
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    const result = { error: englishAssistantCopy('assistantWebFetchFailed', { detail }) }
    return withWebServerFailureDescription(result, undefined, 'assistantWebPageUnavailable')
  }
}
