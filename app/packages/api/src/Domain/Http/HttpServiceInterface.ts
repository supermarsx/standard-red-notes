import { LegacySession, Result, Session } from '@standardnotes/domain-core'
import { HttpRequest, HttpRequestParams, HttpResponse, HttpResponseMeta } from '@standardrednotes/responses'

import { HttpRequestOptions } from './HttpRequestOptions'
import { AuthenticatedJsonTransport } from './AuthenticatedJsonTransport'
import { SessionRefreshResponseBody } from '../Response'

export const SYNC_TRACE_ROUTES = [
  '/v1/items',
  '/v1/items/check-integrity',
  '/v1/items/sync-command/:commandId',
  '/v1/sockets/tokens',
  '/v1/sockets/sync/capabilities',
  '/v1/sockets/sync/ticket',
  '/v1/collaboration/authorize',
  '/v1/collaboration/save-fence',
] as const

export type SyncRequestObservation = {
  route: (typeof SYNC_TRACE_ROUTES)[number]
  method: 'GET' | 'POST'
  carrier: 'http' | 'websocket'
  durationMs: number
  status?: number
  error?: unknown
  timedOut?: boolean
  retryAfter?: string | null
}

export interface HttpServiceInterface {
  setHost(host: string): void
  getHost(): string
  setAuthenticatedJsonTransport?(transport?: AuthenticatedJsonTransport): void
  setServerResponseStatusObserver?(observer?: (status: number) => void): void
  setSyncRequestObserver?(observer?: (request: SyncRequestObservation) => void): void

  get<T>(path: string, params?: HttpRequestParams, options?: HttpRequestOptions): Promise<HttpResponse<T>>
  getExternal<T>(url: string, params?: HttpRequestParams): Promise<HttpResponse<T>>
  post<T>(path: string, params?: HttpRequestParams, options?: HttpRequestOptions): Promise<HttpResponse<T>>
  put<T>(path: string, params?: HttpRequestParams, options?: HttpRequestOptions): Promise<HttpResponse<T>>
  patch<T>(path: string, params: HttpRequestParams, options?: HttpRequestOptions): Promise<HttpResponse<T>>
  delete<T>(path: string, params?: HttpRequestParams, options?: HttpRequestOptions): Promise<HttpResponse<T>>
  runHttp<T>(httpRequest: HttpRequest): Promise<HttpResponse<T>>

  setSession(session: Session | LegacySession): void
  refreshSession(): Promise<Result<HttpResponse<SessionRefreshResponseBody>>>
  setCallbacks(
    updateMetaCallback: (meta: HttpResponseMeta) => void,
    refreshSessionCallback: (session: Session) => void,
  ): void

  deinit(): void
}
