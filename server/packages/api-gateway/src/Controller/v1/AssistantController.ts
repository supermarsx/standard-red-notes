import { profileSupportsImageInputs, validateAssistantImages } from '../../Service/Assistant/attachments'
import type { ResponseLocals } from '../ResponseLocals'
import type { UserSubscriptionCredentialProviderInterface } from '../../Service/Assistant/subscription/UserSubscriptionCredentialProvider'
import { Request, Response } from 'express'
import { createHash } from 'node:crypto'
import { inject, optional } from 'inversify'
import { BaseHttpController, controller, httpGet, httpPost } from 'inversify-express-utils'
import * as IORedis from 'ioredis'
import {
  AssistantChatRunProof,
  CHAT_RUN_LEASE_RENEW_MS,
  CHAT_RUN_STREAM_MAX_MS,
  isAssistantChatRunIdentity,
  isAssistantChatRunProof,
  RedisAssistantChatRunLease,
} from '../../Service/Assistant/RedisAssistantChatRunLease'
import { RoleName, SettingName } from '@standardrednotes/domain-core'
import { Role } from '@standardrednotes/security'

import { TYPES } from '../../Bootstrap/Types'
import { PAIRING_PAGE_COPY, PAIRING_PAGE_LOCALES, PairingPageLocale } from './AssistantPairingPageCopy'
import {
  AssistantProviderConfig,
  isCodexReasoningEffort,
  configuredProviders,
  listProviderModels,
  resolveProvider,
} from '../../Service/Assistant/providers/factory'
import {
  DEFAULT_CODEX_SUBSCRIPTION_BASE_URL,
  openAiCompatibleConfigured,
  safeSubscriptionBaseUrl,
} from '../../Service/Assistant/providers/openaiAuth'
import { ChatMessage, Provider, ProviderEvent, ToolDescriptor } from '../../Service/Assistant/providers/types'
import { fetchProviderCredits } from '../../Service/Assistant/providers/credits'
import {
  ASSISTANT_PROFILE_LIMITS,
  effectiveBackendProfiles,
  resolveProfileProvider,
} from '../../Service/Assistant/profiles'
import { SubscriptionCredentialProviderInterface } from '../../Service/Assistant/subscription/SubscriptionCredentialProvider'
import { discoverCodexModels, isCodexModelId } from '../../Service/Assistant/subscription/CodexModels'
import {
  isLegacyCompatibleSubscriptionId,
  isValidAdminUuid,
  isValidAuthorizationCode,
  isValidPairingState,
  isValidSubscriptionId,
} from '../../Service/Assistant/subscription/pairingValidation'
import { DEFAULT_SUBSCRIPTION_ID } from '../../Service/Assistant/subscription/SubscriptionTokenStore'
import { ServerSettingsResolver } from '../../Service/ServerSettings/ServerSettingsResolver'
import { isBoundedString, isSafeRecordKey } from '../../Infra/SecureJsonFileStore'
import {
  AssistantTokenQuotaReservation,
  RedisTokenUsageStore,
  SUBSCRIPTION_USAGE_SUBJECT,
  subscriptionUsageSubject,
} from '../../Service/Assistant/RedisTokenUsageStore'
import {
  buildWindowUsage,
  estimateTokensFromChars,
  estimateTokensFromText,
  FIVE_HOUR_WINDOW_MS,
  unavailableWindowUsage,
  WEEKLY_WINDOW_MS,
  windowLabel,
} from '../../Service/Assistant/tokenMetering'
import {
  AssistantRequestOutcome,
  AssistantRequestQuotaReservation,
  RedisAssistantRequestQuota,
} from '../../Service/Assistant/AssistantRequestQuota'

/** A misbehaving upstream iterator must not retain any stream past cancellation. */
async function nextProviderEventWithAbort(
  iterator: AsyncIterator<ProviderEvent>,
  signal: AbortSignal,
): Promise<IteratorResult<ProviderEvent>> {
  if (signal.aborted) {
    throw new Error('Assistant stream cancelled.')
  }
  let onAbort: (() => void) | undefined
  const cancelled = new Promise<never>((_resolve, reject) => {
    onAbort = () => reject(new Error('Assistant stream cancelled.'))
    signal.addEventListener('abort', onAbort, { once: true })
  })
  try {
    return await Promise.race([iterator.next(), cancelled])
  } finally {
    if (onAbort) {
      signal.removeEventListener('abort', onAbort)
    }
  }
}

interface StreamRequestBody {
  effort?: unknown
  chatRunLease?: unknown
  provider?: string
  model?: string
  /** Standard Red Notes: select a named profile by id (overrides `provider`). */
  profileId?: string
  system?: string
  messages?: ChatMessage[]
  tools?: ToolDescriptor[]
  /** A narrow server-owned execution class; never selects a profile or model. */
  purpose?: unknown
}

function cappedLimit(limit: number, cap?: number): number {
  return cap && Number.isSafeInteger(cap) && cap > 0 ? (limit > 0 ? Math.min(limit, cap) : cap) : limit
}

interface ResolvedUserLimits {
  policy?: { aiRequests?: number; aiFiveHourTokens?: number; aiWeeklyTokens?: number }
  // Whether AI is enabled for this user. `undefined` means "not resolvable from
  // the cross-service token / locals" and the caller should fall back to allow.
  aiEnabled?: boolean
  // Per-user daily request limit (>0) if resolvable, else undefined.
  perUserLimit?: number
  // Optional per-user rolling token overrides. Each window is independently
  // resolved; absent/0 inherits the matching server-wide token ceiling.
  perUserFiveHourTokenLimit?: number
  perUserWeeklyTokenLimit?: number
}

const ASSISTANT_QUOTA_SETTLEMENT_MAX_ATTEMPTS = 2
const ASSISTANT_SAFETY_REVIEW_MAX_OUTPUT_TOKENS = 8
const ASSISTANT_DEFAULT_MAX_OUTPUT_TOKENS = 4_096
const ASSISTANT_SSE_KEEPALIVE_MS = 15_000
const ASSISTANT_ATTEMPT_RETENTION_MS = 7 * 24 * 60 * 60 * 1_000
const ASSISTANT_ATTEMPT_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/u
type PairingPageResult = 'notConfigured' | 'providerDeclined' | 'missingParameters' | 'completed' | 'pairingInvalid'

/**
 * Stateless LLM streaming proxy. Standard Red Notes notes are end-to-end encrypted,
 * so the agent loop and ALL tools run in the browser. This controller only holds
 * the provider API key and forwards ONE model turn at a time as Server-Sent
 * Events. Tool execution never happens here.
 */
// `/config`, `/stream`, and `/usage` are authenticated. Config is resolved for
// the requesting principal because USER > ROLE > default profile assignments
// can select different providers/models for different users.
@controller('/v1/assistant')
export class AssistantController extends BaseHttpController {
  constructor(
    @inject(TYPES.ApiGateway_ASSISTANT_PROVIDER_CONFIG) private providerConfig: AssistantProviderConfig,
    @inject(TYPES.ApiGateway_ASSISTANT_DEFAULT_PROVIDER) private defaultProvider: string,
    @inject(TYPES.ApiGateway_ASSISTANT_DEFAULT_MODEL) private defaultModel: string,
    @inject(TYPES.ApiGateway_ASSISTANT_DAILY_REQUEST_LIMIT) private globalDailyLimit: number,
    @inject(TYPES.ApiGateway_ASSISTANT_TRANSCRIPTION_MODELS) private transcriptionModels: string[],
    @inject(TYPES.ApiGateway_Redis) @optional() private redis?: IORedis.Redis,
    // Standard Red Notes: runtime server settings (persisted overlay over env,
    // persisted wins). Consulted PER REQUEST so admin-set keys/URLs/limits take
    // effect immediately; the boot-time env values above are the fallback when
    // the resolver is absent (unit tests) or its store is unreadable.
    @inject(TYPES.ApiGateway_ServerSettingsResolver)
    @optional()
    private serverSettingsResolver?: ServerSettingsResolver,
    // Standard Red Notes: ChatGPT/Codex subscription pairing lifecycle. Optional
    // — only bound when ASSISTANT_SUBSCRIPTION_ENCRYPTION_KEY is set; the pairing
    // routes degrade to 503 when it is absent.
    @inject(TYPES.ApiGateway_AssistantSubscriptionCredentialProvider)
    @optional()
    private subscriptionCredentialProvider?: SubscriptionCredentialProviderInterface,
    // Standard Red Notes: env fallback for the per-user rolling-window TOKEN
    // limits. Persisted admin overrides (ServerSettingsResolver) win over these;
    // 0 = unlimited. Optional so unit tests that build the controller directly
    // (no DI) default to unlimited and skip token enforcement.
    @inject(TYPES.ApiGateway_ASSISTANT_5H_TOKEN_LIMIT)
    @optional()
    private fiveHourTokenLimitEnv: number = 0,
    @inject(TYPES.ApiGateway_ASSISTANT_WEEKLY_TOKEN_LIMIT)
    @optional()
    private weeklyTokenLimitEnv: number = 0,
    @inject(TYPES.ApiGateway_UserSubscriptionCredentialProvider)
    @optional()
    private personalSubscriptions?: UserSubscriptionCredentialProviderInterface,
  ) {
    super()
  }

  /**
   * Effective per-user rolling-window token limits: persisted admin values win
   * (via the resolver), else the env fallback, else 0 (unlimited). Never throws.
   */
  private async effectiveTokenLimits(limits: ResolvedUserLimits = {}): Promise<{ fiveHour: number; weekly: number }> {
    let global = { fiveHour: this.fiveHourTokenLimitEnv || 0, weekly: this.weeklyTokenLimitEnv || 0 }
    if (this.serverSettingsResolver) {
      try {
        global = await this.serverSettingsResolver.resolveAssistantTokenLimits()
      } catch {
        // Fall through to the env fallback.
      }
    }

    return {
      fiveHour: cappedLimit(
        limits.perUserFiveHourTokenLimit !== undefined && limits.perUserFiveHourTokenLimit > 0
          ? limits.perUserFiveHourTokenLimit
          : global.fiveHour,
        limits.policy?.aiFiveHourTokens,
      ),
      weekly: cappedLimit(
        limits.perUserWeeklyTokenLimit !== undefined && limits.perUserWeeklyTokenLimit > 0
          ? limits.perUserWeeklyTokenLimit
          : global.weekly,
        limits.policy?.aiWeeklyTokens,
      ),
    }
  }

  /** The Redis-backed token counter, or undefined when Redis is not configured. */
  private tokenStore(): RedisTokenUsageStore | undefined {
    return this.redis ? new RedisTokenUsageStore(this.redis) : undefined
  }

  /**
   * Standard Red Notes: same admin gate the auth server enforces (AdminUser
   * role from the verified cross-service token), applied to the gateway-local
   * subscription pairing routes since they manage a server-held credential.
   */
  private requestorIsAdmin(response: Response): boolean {
    const roles = ((response.locals as { roles?: Role[] }).roles ?? []) as Role[]

    return roles.some((role) => role.name === RoleName.NAMES.AdminUser)
  }

  private authenticatedAdminUuid(response: Response): string | undefined {
    const uuid = (response.locals as { user?: { uuid?: unknown } }).user?.uuid
    return isValidAdminUuid(uuid) ? uuid : undefined
  }

  /**
   * Authenticated assistant metadata can contain a user's effective profile,
   * account labels, or pairing state. Keep both successful responses and error
   * details out of browser/shared intermediary caches.
   */
  private setPrivateAuthenticatedResponseHeaders(response: Response): void {
    response.setHeader('Cache-Control', 'private, no-store, max-age=0')
    response.setHeader('Pragma', 'no-cache')
    response.vary('Authorization')
  }

  private async subscriptionProfileReferences(
    subscriptionId: string,
  ): Promise<{ known: boolean; profiles: { id: string; name: string }[] }> {
    if (!this.serverSettingsResolver) {
      return { known: false, profiles: [] }
    }
    try {
      const [persistedBackends, assistantProfileSet] = await Promise.all([
        this.serverSettingsResolver.getPersistedBackendProfiles(),
        this.serverSettingsResolver.resolveAssistantProfiles(),
      ])
      const explicitBackends = persistedBackends ?? []
      const effectiveBackends = effectiveBackendProfiles(explicitBackends, assistantProfileSet.profiles)
      const references: { id: string; name: string }[] = []

      for (const backend of explicitBackends) {
        if (backend.type === 'subscription' && (backend.subscriptionId ?? DEFAULT_SUBSCRIPTION_ID) === subscriptionId) {
          references.push(this.safeSubscriptionProfileReference(backend.id, backend.name))
        }
      }

      for (const profile of assistantProfileSet.profiles) {
        const backend = profile.backendProfileId
          ? effectiveBackends.find((candidate) => candidate.id === profile.backendProfileId)
          : undefined
        if (profile.backendProfileId && !backend) {
          throw new Error('Referenced assistant backend profile is unavailable.')
        }
        const referencesSubscription =
          backend?.type === 'subscription'
            ? (backend.subscriptionId ?? DEFAULT_SUBSCRIPTION_ID) === subscriptionId
            : !profile.backendProfileId &&
              profile.provider === 'codex-subscription' &&
              (profile.subscriptionId ?? DEFAULT_SUBSCRIPTION_ID) === subscriptionId
        if (referencesSubscription) {
          references.push(this.safeSubscriptionProfileReference(profile.id, profile.name))
        }
      }

      references.sort((left, right) => left.id.localeCompare(right.id) || left.name.localeCompare(right.name))
      const uniqueReferences = references.filter(
        (reference, index) => index === 0 || reference.id !== references[index - 1].id,
      )

      return {
        known: true,
        profiles: uniqueReferences,
      }
    } catch {
      return { known: false, profiles: [] }
    }
  }

  private safeSubscriptionProfileReference(id: unknown, name: unknown): { id: string; name: string } {
    if (
      !isSafeRecordKey(id, ASSISTANT_PROFILE_LIMITS.idLength) ||
      !isBoundedString(name, 1, ASSISTANT_PROFILE_LIMITS.nameLength) ||
      name.trim() !== name ||
      /[\u0000-\u001f\u007f]/.test(name)
    ) {
      throw new Error('Assistant profile reference metadata is invalid.')
    }
    return { id, name }
  }

  /**
   * Standard Red Notes: the requesting principal (uuid + optional email + role
   * names) used to resolve the EFFECTIVE assistant profile via the assignment
   * map (USER > ROLE > default). Read entirely from response.locals — the same
   * verified-cross-service-token channel per-user AI flags already ride on — so
   * no extra round trip and no auth-side change is needed.
   */
  private resolvePrincipal(response: Response): { userIdentifiers: string[]; roleNames: string[] } {
    const user = (response.locals as { user?: { uuid?: string; email?: string } }).user ?? {}
    const roles = ((response.locals as { roles?: Role[] }).roles ?? []) as Role[]
    const userIdentifiers: string[] = []
    if (user.uuid) {
      userIdentifiers.push(user.uuid)
    }
    if (typeof user.email === 'string' && user.email.trim() !== '') {
      userIdentifiers.push(user.email.trim())
    }

    return {
      userIdentifiers,
      roleNames: roles.map((role) => role.name).filter((name): name is string => Boolean(name)),
    }
  }

  /** Effective provider config: persisted admin overrides win over env. */
  private async effectiveProviderConfig(): Promise<AssistantProviderConfig> {
    if (this.serverSettingsResolver) {
      try {
        return await this.serverSettingsResolver.resolveAssistantConfig()
      } catch {
        // Fall through to the env-bound config.
      }
    }

    return this.providerConfig
  }

  /** Effective global daily ceiling: persisted admin override wins over env. */
  private async effectiveGlobalDailyLimit(): Promise<number> {
    if (this.serverSettingsResolver) {
      try {
        return await this.serverSettingsResolver.resolveAssistantDailyRequestLimit()
      } catch {
        // Fall through to the env-bound limit.
      }
    }

    return this.globalDailyLimit
  }

  // `/transcription/models` intentionally remains public: unlike the user-specific
  // `/config`, it returns only deployment-wide speech-to-text model ids (from the
  // TRANSCRIPTION_MODELS env, empty by default). The web client queries it to populate
  // the audio-recorder model picker; an empty list (or a missing endpoint on older
  // servers) makes the client fall back to a free-text model field.
  @httpGet('/transcription/models')
  async transcriptionModelList(_request: Request, response: Response): Promise<void> {
    response.json({ models: this.transcriptionModels })
  }

  @httpGet('/config', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async config(_request: Request, response: Response): Promise<void> {
    this.setPrivateAuthenticatedResponseHeaders(response)

    let internetAccessEnabled: boolean
    try {
      internetAccessEnabled = (await this.serverSettingsResolver?.resolveAssistantInternetAccessEnabled?.()) ?? true
    } catch {
      response.status(503).json({
        error: { tag: 'internet-access-policy-unavailable', message: 'The internet access policy is unavailable.' },
      })
      return
    }
    const providers = configuredProviders(await this.effectiveProviderConfig())
    let effectiveProfile:
      | {
          id: string
          name: string
          provider: string
          model: string
          contextWindowTokens?: number
          supportsImageInputs: boolean
        }
      | undefined
    let effectiveProviderId: string | undefined

    if (this.serverSettingsResolver) {
      try {
        const profile = await this.serverSettingsResolver.resolveActiveProfile(
          undefined,
          this.resolvePrincipal(response),
        )
        if (profile) {
          const resolution = resolveProfileProvider(profile)
          effectiveProviderId = resolution.providerId
          effectiveProfile = {
            id: profile.id,
            name: profile.name,
            provider: profile.provider,
            model: resolution.model,
            contextWindowTokens: profile.contextWindowTokens,
            supportsImageInputs: profileSupportsImageInputs(profile, resolution.providerId),
          }
        }
      } catch {
        response.status(503).json({ error: { message: 'Assistant profile configuration is unavailable.' } })
        return
      }
    }

    const legacyDefaultProvider = providers.includes(this.defaultProvider) ? this.defaultProvider : (providers[0] ?? '')
    const legacyDefaultModel =
      legacyDefaultProvider === 'openai' || legacyDefaultProvider === 'openai-compatible'
        ? (await this.effectiveProviderConfig()).openaiModel ||
          (this.defaultProvider === legacyDefaultProvider ? this.defaultModel : '')
        : this.defaultProvider === legacyDefaultProvider
          ? this.defaultModel
          : ''

    response.json({
      internetAccessEnabled,
      providers,
      defaultProvider: effectiveProviderId ?? legacyDefaultProvider,
      defaultModel: effectiveProfile?.model ?? legacyDefaultModel,
      profileConfigured: effectiveProfile !== undefined,
      supportsImageInputs: effectiveProfile?.supportsImageInputs ?? false,
      effectiveProfile: effectiveProfile ?? null,
    })
  }

  // Authenticated: it queries the provider's model list using the server-held
  // API key, so it must not be reachable without a session.
  @httpGet('/models', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async models(request: Request, response: Response): Promise<void> {
    // Standard Red Notes: when a saved profile id is supplied, discover models
    // against THAT profile's provider config (its own base URL + key), not the
    // default provider. Lets the admin AI tab populate a per-profile model list.
    const requestedProfileId = typeof request.query.profileId === 'string' ? request.query.profileId.trim() : ''
    if (requestedProfileId && this.serverSettingsResolver) {
      let profile
      try {
        profile = await this.serverSettingsResolver.resolveActiveProfile(requestedProfileId)
      } catch {
        profile = undefined
      }
      if (!profile) {
        response.status(400).json({ error: { message: 'Requested profile is not configured on this server.' } })
        return
      }
      const resolution = resolveProfileProvider(profile)
      const models = await listProviderModels(resolution.providerId, resolution.config)
      response.json({ provider: resolution.providerId, profileId: profile.id, models })
      return
    }

    // Empty provider means "Automatic", matching /stream: resolve the
    // authenticated user's assignment first, then the server default profile.
    // This keeps model discovery and the actual completion on the same backend.
    const requestedProvider = typeof request.query.provider === 'string' ? request.query.provider.trim() : ''
    if (!requestedProvider && this.serverSettingsResolver) {
      let profile
      try {
        profile = await this.serverSettingsResolver.resolveActiveProfile(undefined, this.resolvePrincipal(response))
      } catch {
        response.status(503).json({ error: { message: 'Assistant profile configuration is unavailable.' } })
        return
      }
      if (profile) {
        const resolution = resolveProfileProvider(profile)
        const models = await listProviderModels(resolution.providerId, resolution.config)
        response.json({ provider: resolution.providerId, profileId: profile.id, models })
        return
      }
    }

    const providerConfig = await this.effectiveProviderConfig()
    const requested = requestedProvider
    const providers = configuredProviders(providerConfig)
    const provider = requested || (providers.includes(this.defaultProvider) ? this.defaultProvider : providers[0] || '')

    if (!provider || !providers.includes(provider)) {
      response.status(400).json({
        error: { message: 'Requested provider is not configured on this server.' },
      })
      return
    }

    const models = await listProviderModels(provider, providerConfig)
    response.json({ provider, models })
  }

  /**
   * Standard Red Notes: remaining CREDIT / BALANCE for one profile's provider.
   *
   * ADMIN-GATED. The key is server-held, so an unprivileged caller must not be
   * able to use this to confirm that a configured key is valid — the same reason
   * the subscription routes are admin-only.
   *
   * The reply is the normalized CreditsResult and nothing else: no key, no raw
   * upstream body. Only two providers publish a balance an inference key can
   * read, so `unsupported` is the ordinary answer rather than an error, and the
   * lookup never throws or blocks (bounded timeout, typed failure reasons).
   */
  @httpGet('/credits', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async credits(request: Request, response: Response): Promise<void> {
    this.setPrivateAuthenticatedResponseHeaders(response)
    if (!this.requestorIsAdmin(response)) {
      response.status(403).json({ error: { message: 'Admin role required.' } })
      return
    }
    if (!this.serverSettingsResolver) {
      response.status(503).json({ error: { message: 'Assistant profile configuration is unavailable.' } })
      return
    }

    const requestedProfileId = typeof request.query.profileId === 'string' ? request.query.profileId.trim() : ''
    if (!requestedProfileId) {
      response.status(400).json({ error: { message: 'A profileId is required.' } })
      return
    }

    let profile
    try {
      profile = await this.serverSettingsResolver.resolveActiveProfile(requestedProfileId)
    } catch {
      profile = undefined
    }
    if (!profile || profile.id !== requestedProfileId) {
      response.status(400).json({ error: { message: 'Requested profile is not configured on this server.' } })
      return
    }

    // resolveActiveProfile has already merged any referenced backend profile, so
    // `apiKey` is the effective credential wherever the admin actually stored it.
    response.json(
      await fetchProviderCredits({
        kind: profile.provider,
        baseUrl: profile.baseUrl,
        apiKey: profile.apiKey,
      }),
    )
  }

  private async chatRunLeaseOperation(
    action: 'acquire' | 'renew' | 'release',
    request: Request,
    response: Response,
  ): Promise<void> {
    response.setHeader('Cache-Control', 'no-store')
    const userUuid = (response.locals.user as { uuid?: unknown } | undefined)?.uuid
    if (typeof userUuid !== 'string' || !userUuid) {
      response.status(401).json({ error: { tag: 'unauthorized', message: 'Sign in to coordinate this chat.' } })
      return
    }
    const body: unknown = request.body
    if (!(action === 'acquire' ? isAssistantChatRunIdentity(body) : isAssistantChatRunProof(body))) {
      response
        .status(400)
        .json({ error: { tag: 'invalid-chat-run-lease', message: 'Invalid assistant chat run lease.' } })
      return
    }
    try {
      if (!this.redis) {
        throw new Error('unavailable')
      }
      const store = new RedisAssistantChatRunLease(this.redis)
      const result =
        action === 'acquire'
          ? await store.acquire(userUuid, body as AssistantChatRunProof)
          : action === 'renew'
            ? await store.renew(userUuid, body as AssistantChatRunProof)
            : await store.release(userUuid, body as AssistantChatRunProof)
      response.json(result)
    } catch {
      response.status(503).json({
        error: { tag: 'chat-run-lease-unavailable', message: 'Chat run coordination is temporarily unavailable.' },
      })
    }
  }

  @httpPost(
    '/chats/run-lease/acquire',
    TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware,
    TYPES.ApiGateway_UserRateLimitMiddleware,
  )
  async acquireChatRunLease(request: Request, response: Response): Promise<void> {
    await this.chatRunLeaseOperation('acquire', request, response)
  }

  @httpPost(
    '/chats/run-lease/renew',
    TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware,
    TYPES.ApiGateway_UserRateLimitMiddleware,
  )
  async renewChatRunLease(request: Request, response: Response): Promise<void> {
    await this.chatRunLeaseOperation('renew', request, response)
  }

  @httpPost(
    '/chats/run-lease/release',
    TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware,
    TYPES.ApiGateway_UserRateLimitMiddleware,
  )
  async releaseChatRunLease(request: Request, response: Response): Promise<void> {
    await this.chatRunLeaseOperation('release', request, response)
  }

  @httpGet('/usage', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async usage(_request: Request, response: Response): Promise<void> {
    const userUuid = (response.locals.user as { uuid: string }).uuid
    const limits = this.resolveUserLimits(response)
    const limit = this.effectiveLimit(limits, await this.effectiveGlobalDailyLimit())
    const dayKey = this.currentDayKey()

    // Existing daily REQUEST meter (kept working alongside the new token windows).
    let used = 0
    if (this.redis) {
      try {
        used = await new RedisAssistantRequestQuota(this.redis).committedUsage(userUuid, dayKey)
      } catch {
        // Fail-open: report 0 rather than error out the whole usage payload.
      }
    }

    // New per-user rolling-window TOKEN meters (5h + weekly). Fail-open on Redis
    // error: report the windows as `unavailable` (0 used) so the client never
    // blocks on a metering read.
    const tokenLimits = await this.effectiveTokenLimits(limits)
    const now = Date.now()
    const store = this.tokenStore()
    let fiveHour = unavailableWindowUsage(now, FIVE_HOUR_WINDOW_MS, tokenLimits.fiveHour)
    let weekly = unavailableWindowUsage(now, WEEKLY_WINDOW_MS, tokenLimits.weekly)
    if (store) {
      try {
        const entries = await store.entriesWithinWeek(userUuid, now)
        fiveHour = buildWindowUsage(entries, now, FIVE_HOUR_WINDOW_MS, tokenLimits.fiveHour)
        weekly = buildWindowUsage(entries, now, WEEKLY_WINDOW_MS, tokenLimits.weekly)
      } catch {
        // Keep the fail-open placeholders.
      }
    }

    response.json({
      // Back-compat top-level daily-request fields (older clients read these).
      used,
      limit,
      resetsAt: this.nextResetIso(),
      // Structured breakdown: daily requests + the two token windows.
      daily: { usedRequests: used, limitRequests: limit, resetsAt: this.nextResetIso() },
      tokens: { fiveHour, weekly },
    })
  }

  // ---------------------------------------------------------------------------
  // Standard Red Notes: ChatGPT / Codex SUBSCRIPTION PAIRING routes.
  //
  // These wire the pre-existing subscription service (PKCE OAuth lifecycle +
  // encrypted token store) into HTTP. The guided pairing wizard drives:
  //   status -> start (get authorize URL) -> user authorizes ->
  //   callback (redirect) OR complete (pasted code) -> status = paired.
  //
  // status/start/complete/unpair are admin-gated (they manage a server-held
  // credential) and require a session; /callback is the PUBLIC OAuth redirect
  // landing (the browser arrives without a session — its `state` is the CSRF
  // protection, single-use and consumed server-side). NO token is ever returned.
  // ---------------------------------------------------------------------------

  private personalOwner(response: Response): string | undefined {
    const { user, session, mcpScope, readOnlyAccess } = response.locals as ResponseLocals
    if (!isValidAdminUuid(user?.uuid) || !session?.uuid || session.readonly_access || readOnlyAccess || mcpScope) {
      return undefined
    }
    return user.uuid
  }

  @httpPost('/personal', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware, TYPES.ApiGateway_UserRateLimitMiddleware)
  async personalPairing(request: Request, response: Response): Promise<void> {
    this.setPrivateAuthenticatedResponseHeaders(response)
    const owner = this.personalOwner(response)
    const { action, state } = request.body ?? {}
    if (!owner || (action !== 'unpair' && this.resolveUserLimits(response).aiEnabled === false)) {
      response.status(403).json({ error: { message: 'A full account with Assistant access is required.' } })
      return
    }
    const personal = this.personalSubscriptions
    if (!personal) {
      response.status(503).json({ error: { message: 'Personal pairing storage is unavailable.' } })
      return
    }
    if (action === 'models') {
      return this.sendSubscriptionModels(response, personal, owner)
    }
    try {
      if (action === 'status') {
        const status = await personal.getStatus(owner)
        if (status.storeUnreadable) {
          throw new Error('Unavailable')
        }
        response.json({ paired: status.paired, needsRepair: status.needsRepair, expiresAt: status.expiresAt })
        return
      }
      if (action === 'device' && (state === undefined || isValidPairingState(state))) {
        const result = await personal.devicePairing(owner, state)
        response.json({ ...result, subscriptionId: 'personal' })
        return
      }
      if (action === 'unpair') {
        await personal.unpair(owner)
        response.json({ paired: false })
        return
      }
      response.status(400).json({ error: { message: 'Invalid personal pairing request.' } })
    } catch {
      response.status(503).json({ error: { message: 'Personal pairing failed. Try signing in again.' } })
    }
  }

  @httpPost(
    '/subscription/models',
    TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware,
    TYPES.ApiGateway_UserRateLimitMiddleware,
  )
  async subscriptionModels(request: Request, response: Response): Promise<void> {
    this.setPrivateAuthenticatedResponseHeaders(response)
    if (
      !this.requestorIsAdmin(response) ||
      !this.personalOwner(response) ||
      this.resolveUserLimits(response).aiEnabled === false
    ) {
      response.status(403).json({ error: { message: 'An administrator session with Assistant access is required.' } })
      return
    }
    const subscriptionId = request.body?.subscriptionId
    if (!isValidSubscriptionId(subscriptionId)) {
      response.status(400).json({ error: { message: 'A valid subscriptionId is required.' } })
      return
    }
    if (!this.subscriptionCredentialProvider) {
      response.status(503).json({ error: { message: 'Subscription pairing storage is unavailable.' } })
      return
    }
    return this.sendSubscriptionModels(response, this.subscriptionCredentialProvider, subscriptionId)
  }

  private async sendSubscriptionModels(
    response: Response,
    provider: Pick<UserSubscriptionCredentialProviderInterface, 'getFreshCredential'>,
    id: string,
  ): Promise<void> {
    try {
      const models = await discoverCodexModels(() => provider.getFreshCredential(id))
      response.json({ models })
    } catch {
      response.status(503).json({ error: { message: 'ChatGPT models are unavailable. Check your pairing and retry.' } })
    }
  }

  @httpGet('/subscription/status', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async subscriptionStatus(request: Request, response: Response): Promise<void> {
    this.setPrivateAuthenticatedResponseHeaders(response)
    if (!this.requestorIsAdmin(response)) {
      response.status(403).json({ error: { message: 'Admin role required.' } })
      return
    }

    const rawSubscriptionId = request.query.subscriptionId
    const subscriptionId =
      rawSubscriptionId === undefined || rawSubscriptionId === ''
        ? DEFAULT_SUBSCRIPTION_ID
        : typeof rawSubscriptionId === 'string' && isValidSubscriptionId(rawSubscriptionId)
          ? rawSubscriptionId
          : undefined
    if (!subscriptionId) {
      response.status(400).json({ error: { message: 'A valid subscriptionId query parameter is required.' } })
      return
    }

    const config = await this.effectiveProviderConfig()
    const usingEnvFallback = config.openaiAuthMode === 'subscription' && openAiCompatibleConfigured(config)

    if (!this.subscriptionCredentialProvider) {
      // Not wired (no encryption key). Report the non-secret truth so the wizard
      // can explain that server-managed pairing is unavailable on this deployment.
      response.json({
        paired: false,
        subscriptionId,
        mode: config.openaiAuthMode ?? undefined,
        usingEnvFallback: subscriptionId === DEFAULT_SUBSCRIPTION_ID && usingEnvFallback,
        reason:
          'Pairing storage is unavailable on this deployment. Rerun or update the supported installer; restore the original installation secrets when pairing data already exists.',
      })
      return
    }

    try {
      const status = await this.subscriptionCredentialProvider.getStatus(subscriptionId)
      const references = await this.subscriptionProfileReferences(subscriptionId)
      const payload = {
        subscriptionId,
        paired: status.paired,
        deviceOnly: this.subscriptionCredentialProvider.deviceOnly,
        storeUnreadable: status.storeUnreadable,
        mode: config.openaiAuthMode ?? undefined,
        accountId: status.accountId,
        accountLabel: status.accountLabel,
        expiresAt: status.expiresAt,
        needsRepair: status.needsRepair,
        needsRepairReason: status.needsRepairReason,
        refreshRetryAt: status.refreshRetryAt,
        refreshFailureCode: status.refreshFailureCode,
        referencedByProfiles: references.profiles,
        profileReferencesKnown: references.known,
        // Once durable pairing is configured, an absent/repair/unreadable slot
        // fails closed. The legacy env bearer is a boot-time fallback only when
        // the pairing subsystem itself is not configured.
        usingEnvFallback: false,
      }
      if (status.storeUnreadable) {
        response.status(503).json({
          ...payload,
          reason: 'The encrypted pairing store could not be authenticated. No pairing status can be inferred.',
        })
        return
      }
      response.json(payload)
    } catch {
      response.status(503).json({
        paired: false,
        subscriptionId,
        reason: 'The encrypted pairing store could not be read. Check its key and integrity.',
      })
    }
  }

  @httpPost('/subscription/start', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async subscriptionStart(request: Request, response: Response): Promise<void> {
    this.setPrivateAuthenticatedResponseHeaders(response)
    if (!this.requestorIsAdmin(response)) {
      response.status(403).json({ error: { message: 'Admin role required.' } })
      return
    }
    if (!this.subscriptionCredentialProvider) {
      response.status(503).json({ error: { message: 'Subscription pairing is not configured on this server.' } })
      return
    }

    // Standard Red Notes: MULTIPLE pairings — an optional subscriptionId names the
    // slot this pairing lands in, so adding another never drops the existing ones.
    const body = (request.body ?? {}) as { subscriptionId?: unknown }
    const subscriptionId =
      body.subscriptionId === undefined || body.subscriptionId === ''
        ? DEFAULT_SUBSCRIPTION_ID
        : typeof body.subscriptionId === 'string' && isValidSubscriptionId(body.subscriptionId)
          ? body.subscriptionId
          : undefined
    if (!subscriptionId) {
      response.status(400).json({ error: { message: 'A valid subscriptionId is required.' } })
      return
    }
    const adminUuid = this.authenticatedAdminUuid(response)
    if (!adminUuid) {
      response.status(401).json({ error: { message: 'A valid authenticated administrator identity is required.' } })
      return
    }
    try {
      if (request.body?.flow === 'device') {
        const state: unknown = request.body.state
        if (state !== undefined && !isValidPairingState(state)) {
          response.status(400).json({ error: { message: 'Invalid device pairing state.' } })
          return
        }
        const result = await this.subscriptionCredentialProvider.devicePairing?.(adminUuid, subscriptionId, state)
        if (!result) {
          response.status(503).json({ error: { message: 'Device pairing unavailable.' } })
          return
        }
        response.json({ ...result, subscriptionId })
        return
      }
      if (this.subscriptionCredentialProvider.deviceOnly) {
        response.status(400).json({ error: { message: 'Use device-code sign-in for the built-in ChatGPT client.' } })
        return
      }
      const { authorizeUrl, state } = await this.subscriptionCredentialProvider.beginPairing(adminUuid, subscriptionId)
      response.json({ authorizeUrl, state, subscriptionId })
    } catch {
      response.status(503).json({
        error: { message: 'Pairing could not be started. Check the encrypted store and OAuth endpoint configuration.' },
      })
    }
  }

  /**
   * Standard Red Notes: list EVERY paired subscription (non-secret status only —
   * never a token). Admin-gated. Backs the multi-pairing wizard + per-subscription
   * usage cards.
   */
  @httpGet('/subscription/list', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async subscriptionList(_request: Request, response: Response): Promise<void> {
    this.setPrivateAuthenticatedResponseHeaders(response)
    if (!this.requestorIsAdmin(response)) {
      response.status(403).json({ error: { message: 'Admin role required.' } })
      return
    }
    if (!this.subscriptionCredentialProvider) {
      response.json({ subscriptions: [] })
      return
    }
    try {
      const statuses = await this.subscriptionCredentialProvider.listStatuses()
      const subscriptions = await Promise.all(
        statuses.map(async (status) => {
          const references = await this.subscriptionProfileReferences(status.id)
          return {
            ...status,
            referencedByProfiles: references.profiles,
            profileReferencesKnown: references.known,
          }
        }),
      )
      response.json({ subscriptions })
    } catch {
      response.status(503).json({ error: { message: 'The encrypted pairing store could not be read.' } })
    }
  }

  // Manual completion for the guided wizard's paste-the-code step (used when the
  // OAuth provider only permits a localhost/out-of-band redirect that cannot reach
  // this server). Exchanges the code for tokens and persists the credential.
  @httpPost('/subscription/complete', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async subscriptionComplete(request: Request, response: Response): Promise<void> {
    this.setPrivateAuthenticatedResponseHeaders(response)
    if (!this.requestorIsAdmin(response)) {
      response.status(403).json({ error: { message: 'Admin role required.' } })
      return
    }
    if (!this.subscriptionCredentialProvider) {
      response.status(503).json({ error: { message: 'Subscription pairing is not configured on this server.' } })
      return
    }

    const body = (request.body ?? {}) as { state?: unknown; code?: unknown }
    const state = typeof body.state === 'string' ? body.state : ''
    const code = typeof body.code === 'string' ? body.code : ''
    const adminUuid = this.authenticatedAdminUuid(response)
    if (!adminUuid) {
      response.status(401).json({ error: { message: 'A valid authenticated administrator identity is required.' } })
      return
    }
    if (!isValidPairingState(state) || !isValidAuthorizationCode(code)) {
      response.status(400).json({ error: { message: 'The pairing state or authorization code is invalid.' } })
      return
    }

    try {
      const record = await this.subscriptionCredentialProvider.completePairing(state, code, adminUuid)
      response.json({ ok: true, paired: true, accountLabel: record.accountLabel, accountId: record.accountId })
    } catch {
      response.status(400).json({
        ok: false,
        error: { message: 'Pairing could not be completed. Generate a new authorization link and try again.' },
      })
    }
  }

  // PUBLIC OAuth redirect landing. The browser arrives here (no session) after
  // the user authorizes; `state` is the single-use CSRF token. Returns a tiny
  // inert HTML page with no script/opener communication — never JSON or a token.
  @httpGet('/subscription/callback')
  async subscriptionCallback(request: Request, response: Response): Promise<void> {
    const query = request.query as Record<string, string | undefined>
    const state = query.state ?? ''
    const code = query.code ?? ''
    const acceptedLanguage = request.acceptsLanguages(...PAIRING_PAGE_LOCALES)
    const locale =
      acceptedLanguage && Object.hasOwn(PAIRING_PAGE_COPY, acceptedLanguage)
        ? (acceptedLanguage as PairingPageLocale)
        : 'en-US'

    if (!this.subscriptionCredentialProvider) {
      this.sendPairingResult(response, 503, locale, 'notConfigured')
      return
    }
    if (query.error) {
      this.sendPairingResult(response, 400, locale, 'providerDeclined')
      return
    }
    if (!isValidPairingState(state) || !isValidAuthorizationCode(code)) {
      this.sendPairingResult(response, 400, locale, 'missingParameters')
      return
    }

    try {
      await this.subscriptionCredentialProvider.completePairing(state, code)
      this.sendPairingResult(response, 200, locale, 'completed')
    } catch {
      this.sendPairingResult(response, 400, locale, 'pairingInvalid')
    }
  }

  @httpPost('/subscription/unpair', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async subscriptionUnpair(request: Request, response: Response): Promise<void> {
    this.setPrivateAuthenticatedResponseHeaders(response)
    if (!this.requestorIsAdmin(response)) {
      response.status(403).json({ error: { message: 'Admin role required.' } })
      return
    }
    if (!this.subscriptionCredentialProvider) {
      response.status(503).json({ error: { message: 'Subscription pairing is not configured on this server.' } })
      return
    }

    const body = (request.body ?? {}) as {
      subscriptionId?: unknown
      confirmReferencedProfiles?: unknown
      legacySubscriptionIdConfirmation?: unknown
    }
    const rawSubscriptionId = body.subscriptionId
    const currentId = isValidSubscriptionId(rawSubscriptionId)
    const legacyInvalidId =
      !currentId &&
      isLegacyCompatibleSubscriptionId(rawSubscriptionId) &&
      body.legacySubscriptionIdConfirmation === rawSubscriptionId
    const subscriptionId =
      typeof rawSubscriptionId === 'string' && (currentId || legacyInvalidId) ? rawSubscriptionId : undefined
    if (!subscriptionId) {
      response.status(400).json({
        ok: false,
        error: {
          message:
            'An explicit valid subscriptionId is required. A listed legacy-invalid id additionally requires an exact legacySubscriptionIdConfirmation. This endpoint never clears every pairing.',
        },
      })
      return
    }
    const references = await this.subscriptionProfileReferences(subscriptionId)
    if (!references.known) {
      response.status(503).json({
        ok: false,
        error: {
          tag: 'profile-references-unavailable',
          message: 'Pairing was not removed because assistant profile references could not be checked safely.',
        },
      })
      return
    }
    if (references.profiles.length > 0 && body.confirmReferencedProfiles !== true) {
      response.status(409).json({
        ok: false,
        error: {
          tag: 'subscription-in-use',
          message: 'Assistant backend profiles still reference this pairing.',
          referencedByProfiles: references.profiles,
        },
      })
      return
    }
    try {
      if (legacyInvalidId) {
        await this.subscriptionCredentialProvider.unpairLegacy(subscriptionId)
      } else {
        await this.subscriptionCredentialProvider.unpair(subscriptionId)
      }
      response.json({ ok: true, subscriptionId, legacyInvalidId, referencedByProfiles: references.profiles })
    } catch {
      response.status(503).json({
        ok: false,
        error: { message: 'The encrypted pairing store could not be updated. Check its key and integrity.' },
      })
    }
  }

  @httpPost('/subscription/unpair-all', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async subscriptionUnpairAll(request: Request, response: Response): Promise<void> {
    this.setPrivateAuthenticatedResponseHeaders(response)
    if (!this.requestorIsAdmin(response)) {
      response.status(403).json({ error: { message: 'Admin role required.' } })
      return
    }
    if (!this.subscriptionCredentialProvider) {
      response.status(503).json({ error: { message: 'Subscription pairing is not configured on this server.' } })
      return
    }
    const confirmation = (request.body as { confirmation?: unknown } | undefined)?.confirmation
    if (confirmation !== 'UNPAIR ALL SUBSCRIPTIONS') {
      response.status(400).json({
        ok: false,
        error: {
          message: 'Set confirmation to `UNPAIR ALL SUBSCRIPTIONS` to clear every pairing and pending attempt.',
        },
      })
      return
    }
    try {
      await this.subscriptionCredentialProvider.unpairAll()
      response.json({ ok: true })
    } catch {
      response.status(503).json({
        ok: false,
        error: { message: 'The encrypted pairing store could not be cleared.' },
      })
    }
  }

  /**
   * Standard Red Notes: SUBSCRIPTION USAGE (admin, read-only).
   *
   * HONESTY: ChatGPT/Codex subscriptions do NOT expose a documented, queryable
   * usage/quota endpoint — the Codex backend only returns rate-limit state in
   * per-response headers, not a pollable API. So this reports the tokens SRN has
   * METERED LOCALLY for subscription-backed (`codex-subscription`) proxy calls,
   * aggregated across all users over the same 5h + weekly rolling windows. It is
   * clearly labelled `source: 'srn-local-metering'` and is NOT OpenAI's official
   * quota. Fail-open: reports `unavailable` windows on a Redis error.
   */
  @httpGet('/subscription/usage', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async subscriptionUsage(request: Request, response: Response): Promise<void> {
    this.setPrivateAuthenticatedResponseHeaders(response)
    if (!this.requestorIsAdmin(response)) {
      response.status(403).json({ error: { message: 'Admin role required.' } })
      return
    }

    // Standard Red Notes: an optional subscriptionId scopes usage to ONE paired
    // subscription; omitting it reports the cross-subscription aggregate (as
    // before). Each paired subscription is metered under its own subject too.
    const rawRequestedId = request.query.subscriptionId
    const requestedId =
      rawRequestedId === undefined || rawRequestedId === ''
        ? undefined
        : typeof rawRequestedId === 'string' && isValidSubscriptionId(rawRequestedId)
          ? rawRequestedId
          : null
    if (requestedId === null) {
      response.status(400).json({ error: { message: 'A valid subscriptionId query parameter is required.' } })
      return
    }
    const subject = requestedId ? subscriptionUsageSubject(requestedId) : SUBSCRIPTION_USAGE_SUBJECT

    const now = Date.now()
    const store = this.tokenStore()
    // No configured limit on the aggregate — it reports consumption, not a cap.
    let fiveHour = unavailableWindowUsage(now, FIVE_HOUR_WINDOW_MS, 0)
    let weekly = unavailableWindowUsage(now, WEEKLY_WINDOW_MS, 0)
    if (store) {
      try {
        const entries = await store.entriesWithinWeek(subject, now)
        fiveHour = buildWindowUsage(entries, now, FIVE_HOUR_WINDOW_MS, 0)
        weekly = buildWindowUsage(entries, now, WEEKLY_WINDOW_MS, 0)
      } catch {
        // Keep the fail-open placeholders.
      }
    }

    const config = await this.effectiveProviderConfig()
    response.json({
      source: 'srn-local-metering',
      subscriptionMode: config.openaiAuthMode === 'subscription',
      subscriptionId: requestedId ?? null,
      tokens: { fiveHour, weekly },
    })
  }

  /**
   * Minimal inert HTML for the OAuth callback tab. The admin UI polls status;
   * this page never receives an opener reference, sends a cross-window message,
   * embeds upstream text, or returns any credential material.
   */
  private pairingResultHtml(locale: PairingPageLocale, result: PairingPageResult): string {
    const copy = PAIRING_PAGE_COPY[locale]
    const escapeText = (text: string) =>
      text.replace(/[<>&]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' })[c] as string)
    const direction = locale === 'ar' ? 'rtl' : 'ltr'
    return `<!doctype html><html lang="${locale}" dir="${direction}"><head><meta charset="utf-8"><title>${escapeText(copy.title)}</title></head>
<body>
<h2>${escapeText(result === 'completed' ? copy.success : copy.failure)}</h2>
<p>${escapeText(copy[result])}</p>
<p>${escapeText(copy.returnToApp)}</p>
</body></html>`
  }

  private sendPairingResult(
    response: Response,
    status: number,
    locale: PairingPageLocale,
    result: PairingPageResult,
  ): void {
    response.setHeader('Cache-Control', 'no-store, max-age=0')
    response.setHeader('Pragma', 'no-cache')
    response.setHeader('Referrer-Policy', 'no-referrer')
    response.setHeader('X-Content-Type-Options', 'nosniff')
    response.setHeader('X-Frame-Options', 'DENY')
    response.setHeader('Cross-Origin-Opener-Policy', 'same-origin')
    response.setHeader('Content-Language', locale)
    response.vary('Accept-Language')
    response.setHeader(
      'Content-Security-Policy',
      "default-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
    )
    response.status(status).type('html').send(this.pairingResultHtml(locale, result))
  }

  // Standard Red Notes: the assistant streaming proxy is the canonical expensive
  // per-user POST, so it carries the PER-USER rate tier (item 4) AFTER the auth
  // middleware (which sets response.locals.user the tier keys on). Off by default
  // (userMax 0 => pass-through), so this is behavior-preserving until an admin
  // opts in via the Anti-abuse panel.
  @httpPost('/stream', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware, TYPES.ApiGateway_UserRateLimitMiddleware)
  async streamCompletion(request: Request, response: Response): Promise<void> {
    return this.runStream(request, response)
  }

  // A distinct path prevents older gateways from silently routing personal
  // conversations to an unrelated deployment profile.
  @httpPost(
    '/personal/stream',
    TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware,
    TYPES.ApiGateway_UserRateLimitMiddleware,
  )
  async personalStream(request: Request, response: Response): Promise<void> {
    const owner = this.personalOwner(response)
    if (!owner) {
      response.status(403).json({ error: { message: 'A full account session is required.' } })
      return
    }
    return this.runStream(request, response, owner)
  }

  private async runStream(request: Request, response: Response, personalOwner?: string): Promise<void> {
    const body = (request.body ?? {}) as StreamRequestBody

    const userUuid = (response.locals.user as { uuid: string }).uuid
    const limits = this.resolveUserLimits(response)

    const chatProof = body.chatRunLease
    if (chatProof !== undefined && !isAssistantChatRunProof(chatProof)) {
      response
        .status(400)
        .json({ error: { tag: 'invalid-chat-run-lease', message: 'Invalid assistant chat run lease.' } })
      return
    }
    const chatLeaseStore = chatProof && this.redis ? new RedisAssistantChatRunLease(this.redis) : undefined
    if (chatProof && !chatLeaseStore) {
      response.status(503).json({
        error: { tag: 'chat-run-lease-unavailable', message: 'Chat run coordination is temporarily unavailable.' },
      })
      return
    }

    // 1) Hard disable: if AI is explicitly disabled for this user, refuse.
    if (limits.aiEnabled === false) {
      response.status(403).json({
        error: {
          tag: 'ai-disabled',
          message: 'AI assistant access is disabled for your account.',
        },
      })
      return
    }

    const limit = this.effectiveLimit(limits, await this.effectiveGlobalDailyLimit())
    const dayKey = this.currentDayKey()

    // 2) Reserve a daily slot atomically so concurrent streams cannot race past
    // the limit. A slot becomes charged only after a successful provider finish;
    // every failure/abort/timeout releases it.
    let quotaReservation: AssistantRequestQuotaReservation | undefined
    if (limit > 0 && !this.redis) {
      response.status(503).json({
        error: {
          tag: 'ai-request-quota-unavailable',
          message: 'AI request limits are enabled, but their durable quota store is unavailable.',
        },
      })
      return
    }
    if (this.redis && limit > 0) {
      const decision = await new RedisAssistantRequestQuota(this.redis).reserve(userUuid, dayKey, limit)
      if (!decision.allowed) {
        response.status(429).json({
          error: {
            tag: 'ai-rate-limited',
            message: `Daily AI request limit reached (${limit}). Try again after the limit resets.`,
            limit,
            resetsAt: this.nextResetIso(),
          },
        })
        return
      }
      quotaReservation = decision.reservation
    }

    // 3) A configured token ceiling is a hard cap. Redis is therefore required
    // and failures fail closed; otherwise concurrent requests could all pass an
    // advisory pre-check and overshoot together.
    const tokenLimits = await this.effectiveTokenLimits(limits)
    const tokenStore = this.tokenStore()
    const tokenQuotaEnabled = tokenLimits.fiveHour > 0 || tokenLimits.weekly > 0
    if (tokenQuotaEnabled && !tokenStore) {
      await this.releaseQuotaReservation(quotaReservation)
      response.status(503).json({
        error: {
          tag: 'ai-token-quota-unavailable',
          message: 'AI token limits are enabled, but their durable quota store is unavailable.',
        },
      })
      return
    }

    let provider: Provider
    let contextWindowTokens: number | undefined
    let isSubscription = false
    let subscriptionId: string | undefined
    let generation: { temperature?: number; topP?: number; maxOutputTokens?: number } = {}
    try {
      const resolved = await this.resolveStreamProvider(body, request, response, personalOwner)
      validateAssistantImages(body.messages ?? [], resolved.supportsImageInputs === true, body)
      provider = resolved.provider
      contextWindowTokens = resolved.contextWindowTokens
      isSubscription = resolved.isSubscription
      subscriptionId = resolved.subscriptionId
      generation = resolved.generation
      if (body.purpose === 'safety-review') {
        generation = {
          ...generation,
          maxOutputTokens: Math.min(
            generation.maxOutputTokens ?? ASSISTANT_SAFETY_REVIEW_MAX_OUTPUT_TOKENS,
            ASSISTANT_SAFETY_REVIEW_MAX_OUTPUT_TOKENS,
          ),
        }
      }
    } catch (error) {
      // The proxy never started, so refund the metered request.
      await this.releaseQuotaReservation(quotaReservation)

      response.setHeader('Content-Type', 'text/event-stream')
      response.setHeader('Cache-Control', 'no-cache, no-transform')
      response.setHeader('Connection', 'keep-alive')
      response.setHeader('X-Accel-Buffering', 'no')
      response.flushHeaders?.()
      const writeErr = (event: ProviderEvent): void => {
        response.write(`data: ${JSON.stringify(event)}\n\n`)
      }
      writeErr({ kind: 'error', message: (error as Error).message })
      writeErr({ kind: 'finish', stopReason: 'error' })
      response.end()
      return
    }

    // Reserve a conservative prompt upper bound plus the server-owned maximum
    // output before contacting the provider. Redis counts committed rolling
    // usage and every live pending reservation in one atomic decision.
    let tokenQuotaReservation: AssistantTokenQuotaReservation | undefined
    if (tokenQuotaEnabled && tokenStore) {
      const maxOutputTokens = generation.maxOutputTokens ?? ASSISTANT_DEFAULT_MAX_OUTPUT_TOKENS
      generation = {
        ...generation,
        maxOutputTokens,
      }
      try {
        const promptTokens = this.promptTokenUpperBound(body)
        const decision = await tokenStore.reserve(userUuid, promptTokens, maxOutputTokens, tokenLimits)
        if (!decision.allowed) {
          await this.releaseQuotaReservation(quotaReservation)
          response.status(429).json({
            error: {
              tag: 'ai-token-limit-reached',
              message: `This request would exceed your ${windowLabel(decision.window)} AI token limit (${decision.limitTokens.toLocaleString()} tokens). It resets at ${decision.resetsAt}.`,
              window: decision.window,
              usedTokens: decision.usedTokens,
              limitTokens: decision.limitTokens,
              resetsAt: decision.resetsAt,
            },
          })
          return
        }
        tokenQuotaReservation = decision.reservation
        generation = { ...generation, maxOutputTokens: decision.maxOutputTokens }
      } catch {
        await this.releaseQuotaReservation(quotaReservation)
        response.status(503).json({
          error: {
            tag: 'ai-token-quota-unavailable',
            message: 'AI token limits could not be reserved safely. Please try again.',
          },
        })
        return
      }
    }

    // Reserve the browser/worker attempt across every API replica immediately
    // before provider contact. HTTP compatibility fallback carries the same
    // Idempotency-Key, while websocket reconnects never auto-replay after send.
    const attempt = await this.reserveAssistantAttempt(request, userUuid)
    if (attempt !== 'not-requested' && attempt !== 'reserved') {
      await Promise.all([
        this.releaseQuotaReservation(quotaReservation),
        this.releaseTokenQuotaReservation(tokenQuotaReservation),
      ])
      if (attempt === 'invalid') {
        response.status(400).json({ error: { tag: 'invalid-idempotency-key', message: 'Invalid assistant attempt.' } })
      } else if (attempt === 'duplicate') {
        response.status(409).json({
          error: { tag: 'assistant-attempt-already-used', message: 'This assistant attempt was already processed.' },
        })
      } else {
        response.status(503).json({
          error: {
            tag: 'assistant-attempt-store-unavailable',
            message: 'Assistant request deduplication is temporarily unavailable.',
          },
        })
      }
      return
    }

    let chatStreamId: string | undefined
    if (chatProof && chatLeaseStore) {
      try {
        chatStreamId = await chatLeaseStore.beginStream(userUuid, chatProof as AssistantChatRunProof)
      } catch {
        await Promise.all([
          this.releaseQuotaReservation(quotaReservation),
          this.releaseTokenQuotaReservation(tokenQuotaReservation),
        ])
        response.status(503).json({
          error: { tag: 'chat-run-lease-unavailable', message: 'Chat run coordination is temporarily unavailable.' },
        })
        return
      }
      if (!chatStreamId) {
        await Promise.all([
          this.releaseQuotaReservation(quotaReservation),
          this.releaseTokenQuotaReservation(tokenQuotaReservation),
        ])
        response.status(409).json({
          error: {
            tag: 'chat-run-lease-lost',
            message: 'Another device is running this chat, or its run lease expired.',
          },
        })
        return
      }
    }

    response.setHeader('Content-Type', 'text/event-stream')
    response.setHeader('Cache-Control', 'no-cache, no-transform')
    response.setHeader('Connection', 'keep-alive')
    response.setHeader('X-Accel-Buffering', 'no')
    response.flushHeaders?.()

    let terminalEventWritten = false
    const writeEvent = (event: ProviderEvent): void => {
      response.write(`data: ${JSON.stringify(event)}\n\n`)
      if (event.kind === 'finish') {
        terminalEventWritten = true
      }
    }

    const outcome = new AssistantRequestOutcome()
    const upstreamAbortController = new AbortController()
    let providerIterator: AsyncIterator<ProviderEvent> | undefined
    let iteratorCancellationRequested = false
    let clientClosed = request.aborted === true
    let quotaLeaseLost = false
    let chatLeaseLost = false
    let streamTimedOut = false
    let streamCancelled = false
    let sseKeepalive: ReturnType<typeof setInterval> | undefined
    const cancelProvider = (reason: 'client' | 'quota' | 'chat' | 'timeout'): void => {
      if (streamCancelled) {
        return
      }
      streamCancelled = true
      clearInterval(sseKeepalive)
      if (reason === 'client') {
        clientClosed = true
      } else if (reason === 'quota') {
        quotaLeaseLost = true
      } else if (reason === 'chat') {
        chatLeaseLost = true
      } else {
        streamTimedOut = true
      }
      outcome.markFailed()
      upstreamAbortController.abort()
      if (!iteratorCancellationRequested && providerIterator?.return) {
        iteratorCancellationRequested = true
        const iterator = providerIterator
        void Promise.resolve()
          .then(() => iterator.return?.())
          .catch(() => {
            // The request-scoped AbortSignal is authoritative; iterator cleanup is
            // best effort, including custom providers whose return() throws.
          })
      }
    }

    // IncomingMessage `close` means the request body has finished on modern
    // Node; it is not evidence that the browser abandoned the SSE response.
    // Only an aborted request or a response socket that closes before end() is
    // a real disconnect. Treating normal request close as abort made every
    // sufficiently asynchronous provider stream end empty.
    request.on('aborted', () => cancelProvider('client'))
    response.on('close', () => {
      if (!response.writableEnded) {
        cancelProvider('client')
      }
    })
    if (clientClosed) {
      cancelProvider('client')
    } else {
      quotaReservation?.startHeartbeat(() => cancelProvider('quota'))
      tokenQuotaReservation?.startHeartbeat(() => cancelProvider('quota'))
    }

    if (!clientClosed) {
      // SSE comments keep an idle reverse proxy awake during provider reasoning.
      // They carry no model event, lease renewal, or extension of the total deadline.
      sseKeepalive = setInterval(() => {
        if (streamCancelled || terminalEventWritten || response.writableEnded || response.destroyed) {
          clearInterval(sseKeepalive)
          return
        }
        // A slow reader already has bytes queued. Skip this optional comment
        // until the transport drains, without pausing or replaying the provider.
        if (response.writableNeedDrain) {
          return
        }
        try {
          response.write(': keepalive\n\n')
        } catch {
          cancelProvider('client')
        }
      }, ASSISTANT_SSE_KEEPALIVE_MS)
      sseKeepalive.unref?.()
    }

    let chatHeartbeat: ReturnType<typeof setInterval> | undefined
    // A total budget applies to HTTP and socket streams, including legacy callers
    // without a chat proof. Keepalive comments never extend this deadline.
    const streamWatchdog = !clientClosed
      ? setTimeout(() => cancelProvider('timeout'), CHAT_RUN_STREAM_MAX_MS)
      : undefined
    streamWatchdog?.unref?.()
    let chatRenewal: Promise<void> | undefined
    if (chatStreamId && chatProof && chatLeaseStore && !clientClosed) {
      const ownedStream = chatStreamId
      chatHeartbeat = setInterval(() => {
        if (chatRenewal || streamCancelled) {
          return
        }
        chatRenewal = chatLeaseStore
          .renewStream(userUuid, chatProof as AssistantChatRunProof, ownedStream)
          .then((renewed) => {
            if (!renewed) {
              cancelProvider('chat')
            }
          })
          .catch(() => cancelProvider('chat'))
          .finally(() => {
            chatRenewal = undefined
          })
      }, CHAT_RUN_LEASE_RENEW_MS)
    }

    // Token accounting for this request: prefer the provider's REAL usage tokens
    // (OpenAI include_usage / Gemini / Cohere emit a `usage` event); otherwise
    // fall back to an ESTIMATE from prompt + streamed-completion text length,
    // flagged so the meter can be honest about the approximation.
    let reportedTokens = 0
    let sawUsageEvent = false
    let completionChars = 0

    try {
      if (contextWindowTokens !== undefined) {
        // Configuration metadata only: never invent input/output token counts.
        writeEvent({ kind: 'usage', contextWindowTokens })
      }
      const stream = provider.send({
        system: body.system ?? '',
        messages: body.messages ?? [],
        tools: body.tools ?? [],
        temperature: generation.temperature,
        topP: generation.topP,
        maxOutputTokens: generation.maxOutputTokens,
        signal: upstreamAbortController.signal,
      })
      providerIterator = stream[Symbol.asyncIterator]()
      const cancellableStream: AsyncIterable<ProviderEvent> = {
        [Symbol.asyncIterator]: () => ({
          next: () =>
            nextProviderEventWithAbort(
              providerIterator as AsyncIterator<ProviderEvent>,
              upstreamAbortController.signal,
            ),
        }),
      }

      for await (const event of cancellableStream) {
        if (streamCancelled) {
          outcome.markFailed()
          break
        }
        outcome.observe(event)
        if (event.kind === 'usage') {
          const total =
            event.totalTokens && event.totalTokens > 0
              ? event.totalTokens
              : (event.promptTokens ?? 0) + (event.completionTokens ?? 0)
          if (total > 0) {
            reportedTokens += total
            sawUsageEvent = true
          }
        } else if (event.kind === 'text-delta') {
          completionChars += event.delta.length
        }
        writeEvent(
          event.kind === 'usage' && contextWindowTokens !== undefined ? { ...event, contextWindowTokens } : event,
        )
      }
    } catch (error) {
      outcome.markFailed()
      if (!streamCancelled && !terminalEventWritten) {
        writeEvent({ kind: 'error', message: (error as Error).message })
        writeEvent({ kind: 'finish', stopReason: 'error' })
      }
    } finally {
      providerIterator = undefined
      clearInterval(sseKeepalive)
      clearInterval(chatHeartbeat)
      clearTimeout(streamWatchdog)
      await chatRenewal
      if (chatStreamId && chatProof && chatLeaseStore) {
        await chatLeaseStore
          .endStream(userUuid, chatProof as AssistantChatRunProof, chatStreamId)
          .catch(() => undefined)
      }
      await Promise.all([quotaReservation?.stopHeartbeat(), tokenQuotaReservation?.stopHeartbeat()])
      if (quotaLeaseLost && !clientClosed && !terminalEventWritten) {
        writeEvent({ kind: 'error', message: 'AI request quota could not be renewed. Please try again.' })
        writeEvent({ kind: 'finish', stopReason: 'error' })
      }
      if ((chatLeaseLost || streamTimedOut) && !clientClosed && !terminalEventWritten) {
        writeEvent({
          kind: 'error',
          message: streamTimedOut
            ? 'This generation exceeded the five-minute server limit. Resume from its saved history.'
            : 'This chat run lost its server lease. Stop here and resume from its synced history.',
        })
        writeEvent({ kind: 'finish', stopReason: 'error' })
      }
      response.end()
      if (outcome.shouldConsumeAllowance) {
        // Record only successful calls. Provider errors, aborts and truncated
        // streams consume neither the request allowance nor rolling token limits.
        const spentTokens = sawUsageEvent ? reportedTokens : this.estimateRequestTokens(body, completionChars)
        await Promise.all([
          this.commitQuotaReservation(quotaReservation),
          this.commitTokenQuotaReservation(tokenQuotaReservation, spentTokens),
        ])
        await this.recordTokenUsage(
          userUuid,
          spentTokens,
          isSubscription,
          subscriptionId,
          tokenQuotaReservation === undefined,
        )
      } else {
        await Promise.all([
          this.releaseQuotaReservation(quotaReservation),
          this.releaseTokenQuotaReservation(tokenQuotaReservation),
        ])
      }
    }
  }

  private async reserveAssistantAttempt(
    request: Request,
    userUuid: string,
  ): Promise<'not-requested' | 'reserved' | 'duplicate' | 'invalid' | 'unavailable'> {
    const raw = request.headers['idempotency-key']
    if (raw === undefined) {
      return 'not-requested'
    }
    if (typeof raw !== 'string' || !ASSISTANT_ATTEMPT_ID_PATTERN.test(raw)) {
      return 'invalid'
    }
    if (!this.redis) {
      return 'unavailable'
    }
    const keyDigest = createHash('sha256').update(`${userUuid}\u0000${raw}`, 'utf8').digest('hex')
    try {
      const reserved = await this.redis.set(
        `assistant:attempt:v1:${keyDigest}`,
        'reserved',
        'PX',
        ASSISTANT_ATTEMPT_RETENTION_MS,
        'NX',
      )
      return reserved === 'OK' ? 'reserved' : 'duplicate'
    } catch {
      return 'unavailable'
    }
  }

  /**
   * Release a failed request reservation, retrying once when Redis has a
   * transient failure. The reservation remains retryable until its decrement
   * succeeds, so a recovered Redis connection does not charge a failed call.
   */
  private async releaseQuotaReservation(reservation?: AssistantRequestQuotaReservation): Promise<boolean> {
    if (!reservation) {
      return true
    }

    let lastError: unknown
    for (let attempt = 0; attempt < ASSISTANT_QUOTA_SETTLEMENT_MAX_ATTEMPTS; attempt += 1) {
      try {
        await reservation.release()
        return true
      } catch (error) {
        lastError = error
      }
    }

    // A pending lease is not committed usage and expires automatically. Do not
    // replace the intended provider/429 response when Redis is unavailable.
    return lastError === undefined
  }

  /** Commit a successful request idempotently so a lost Redis reply cannot double-charge it. */
  private async commitQuotaReservation(reservation?: AssistantRequestQuotaReservation): Promise<boolean> {
    if (!reservation) {
      return true
    }

    let lastError: unknown
    for (let attempt = 0; attempt < ASSISTANT_QUOTA_SETTLEMENT_MAX_ATTEMPTS; attempt += 1) {
      try {
        await reservation.commit()
        return true
      } catch (error) {
        lastError = error
      }
    }

    return lastError === undefined
  }

  private async releaseTokenQuotaReservation(reservation?: AssistantTokenQuotaReservation): Promise<boolean> {
    if (!reservation) {
      return true
    }
    for (let attempt = 0; attempt < ASSISTANT_QUOTA_SETTLEMENT_MAX_ATTEMPTS; attempt += 1) {
      try {
        await reservation.release()
        return true
      } catch {
        // Retry the idempotent transition once; the pending lease is self-healing.
      }
    }
    return false
  }

  private async commitTokenQuotaReservation(
    reservation: AssistantTokenQuotaReservation | undefined,
    tokens: number,
  ): Promise<boolean> {
    if (!reservation) {
      return true
    }
    for (let attempt = 0; attempt < ASSISTANT_QUOTA_SETTLEMENT_MAX_ATTEMPTS; attempt += 1) {
      try {
        await reservation.commit(tokens)
        return true
      } catch {
        // Retry lost replies idempotently. A sustained outage leaves only a
        // bounded pending lease, never a fabricated committed charge.
      }
    }
    return false
  }

  /** Estimate a successful request's total tokens from its full provider input and streamed completion length. */
  private estimateRequestTokens(body: StreamRequestBody, completionChars: number): number {
    const providerInput = {
      system: body.system ?? '',
      messages: (body.messages ?? []).map((message) => ({
        role: message.role,
        content: message.content ?? '',
        ...(message.toolCallId ? { toolCallId: message.toolCallId } : {}),
        ...(message.name ? { name: message.name } : {}),
        ...(message.toolCalls ? { toolCalls: message.toolCalls } : {}),
        ...(message.providerReplay ? { providerReplay: message.providerReplay } : {}),
      })),
      tools: body.tools ?? [],
    }

    return estimateTokensFromText(JSON.stringify(providerInput)) + estimateTokensFromChars(completionChars)
  }

  /** Conservative provider-input upper bound used for hard quota admission. */
  private promptTokenUpperBound(body: StreamRequestBody): number {
    const providerInput = {
      system: body.system ?? '',
      messages: body.messages ?? [],
      tools: body.tools ?? [],
    }
    const promptBytes = Buffer.byteLength(JSON.stringify(providerInput), 'utf8')
    const framingAllowance = 64 + (body.messages?.length ?? 0) * 16 + (body.tools?.length ?? 0) * 32
    const bound = promptBytes + framingAllowance
    if (!Number.isSafeInteger(bound) || bound <= 0) {
      throw new Error('Assistant request is too large to reserve a safe token bound.')
    }
    return bound
  }

  /**
   * Persist a completed request's token spend to the rolling-window meter for the
   * user and, when the call was subscription-backed, to the shared subscription
   * aggregate the admin card reads. Best-effort: swallow Redis errors.
   */
  private async recordTokenUsage(
    userUuid: string,
    tokens: number,
    isSubscription: boolean,
    subscriptionId?: string,
    recordUserUsage = true,
  ): Promise<void> {
    const store = this.tokenStore()
    if (!store || tokens <= 0) {
      return
    }
    const now = Date.now()
    try {
      if (recordUserUsage) {
        await store.record(userUuid, tokens, now)
      }
      if (isSubscription) {
        // The cross-subscription aggregate (existing) …
        await store.record(SUBSCRIPTION_USAGE_SUBJECT, tokens, now)
        // … plus a PER-SUBSCRIPTION meter so each paired subscription's usage can
        // be polled individually (see the ?subscriptionId= usage query).
        if (subscriptionId) {
          await store.record(subscriptionUsageSubject(subscriptionId), tokens, now)
        }
      }
    } catch {
      // Metering is best-effort and must never surface to the client.
    }
  }

  /**
   * Standard Red Notes: resolves the concrete provider for an authenticated
   * /stream request. The server assignment is authoritative: USER > ROLE >
   * server default. Caller provider/model/profile hints are deliberately ignored
   * so knowing another profile id cannot bypass an entitlement or cost boundary.
   */
  private async resolveStreamProvider(
    _body: StreamRequestBody,
    _request: Request,
    response: Response,
    personalOwner?: string,
  ): Promise<{
    provider: Provider
    isSubscription: boolean
    supportsImageInputs?: boolean
    contextWindowTokens?: number
    subscriptionId?: string
    generation: { temperature?: number; topP?: number; maxOutputTokens?: number }
  }> {
    if (personalOwner) {
      const { model } = _body
      const effort = _body.effort === '' ? undefined : _body.effort
      if (!isCodexModelId(model) || (effort !== undefined && !isCodexReasoningEffort(effort))) {
        throw new Error('Invalid personal ChatGPT model or reasoning effort.')
      }
      const credential = await this.personalSubscriptions?.getFreshCredential(personalOwner).catch(() => null)
      if (!credential) {
        throw new Error('Sign in to your personal ChatGPT subscription in Assistant settings.')
      }
      // Never pass a personal grant to a configurable backend or inherit its headers.
      const provider = resolveProvider('openai', model, {
        openaiAuthMode: 'subscription',
        openaiSubscriptionBaseURL: DEFAULT_CODEX_SUBSCRIPTION_BASE_URL,
        openaiSubscriptionToken: credential.token,
        openaiAccountId: credential.accountId,
        ...(effort !== undefined && { openaiReasoningEffort: effort }),
      })
      // Only charge the authenticated account, never the shared subscription meter.
      return { provider, isSubscription: false, supportsImageInputs: true, generation: {} }
    }
    if (this.serverSettingsResolver) {
      let profile
      try {
        profile = await this.serverSettingsResolver.resolveActiveProfile(undefined, this.resolvePrincipal(response))
      } catch {
        throw new Error('The assistant profile configuration could not be resolved safely.')
      }

      if (profile) {
        const resolution = resolveProfileProvider(profile)
        if (
          profile.provider === 'codex-subscription' &&
          !safeSubscriptionBaseUrl(
            resolution.config.openaiSubscriptionBaseURL ||
              resolution.config.openaiBaseURL ||
              DEFAULT_CODEX_SUBSCRIPTION_BASE_URL,
          )
        ) {
          throw new Error('OpenAI-compatible provider is not configured on this server')
        }
        if (profile.provider === 'codex-subscription') {
          if (this.subscriptionCredentialProvider) {
            // Draw a fresh token for the SPECIFIC paired subscription the backend
            // profile names (falls back to the default/first pairing). Durable
            // pairing is authoritative whenever it is configured.
            let credential
            try {
              credential = await this.subscriptionCredentialProvider.getFreshCredential(profile.subscriptionId)
            } catch {
              throw new Error(
                'The paired subscription credential is unavailable or requires repair. Ask an administrator to re-pair it.',
              )
            }
            if (!credential) {
              throw new Error(
                'The paired subscription credential is unavailable or requires repair. Ask an administrator to re-pair it.',
              )
            }
            resolution.config.openaiSubscriptionToken = credential.token
            if (credential.accountId) {
              resolution.config.openaiAccountId = credential.accountId
            }
          } else {
            // Back-compat is limited to the boot-time ENV bearer. A plaintext
            // apiKey persisted on the profile is ignored by resolveProfileProvider
            // and cannot bypass an unpair. The single env bearer represents only
            // the legacy DEFAULT slot; never alias a named subscription id to it.
            const legacySubscriptionId = profile.subscriptionId ?? DEFAULT_SUBSCRIPTION_ID
            if (legacySubscriptionId !== DEFAULT_SUBSCRIPTION_ID) {
              throw new Error(
                'The named subscription credential is unavailable. Configure encrypted pairing for this id.',
              )
            }
            const legacyConfig = await this.effectiveProviderConfig()
            if (legacyConfig.openaiAuthMode !== 'subscription' || !legacyConfig.openaiSubscriptionToken) {
              throw new Error('The paired subscription credential is unavailable. Ask an administrator to pair it.')
            }
            resolution.config.openaiSubscriptionToken = legacyConfig.openaiSubscriptionToken
            resolution.config.openaiAccountId = legacyConfig.openaiAccountId
            resolution.config.openaiBeta = legacyConfig.openaiBeta
            resolution.config.openaiExtraHeaders = legacyConfig.openaiExtraHeaders
          }
        }
        const effectiveModel = resolution.model.trim()
        if (!effectiveModel) {
          throw new Error(
            `Assistant profile "${profile.name}" has no model. Set a model on the assistant profile or its backend under Admin → AI.`,
          )
        }
        return {
          provider: resolveProvider(resolution.providerId, effectiveModel, resolution.config),
          isSubscription: profile.provider === 'codex-subscription',
          supportsImageInputs: profileSupportsImageInputs(profile, resolution.providerId),
          contextWindowTokens: profile.contextWindowTokens,
          subscriptionId: profile.provider === 'codex-subscription' ? profile.subscriptionId : undefined,
          generation: {
            temperature: profile.temperature,
            topP: profile.topP,
            maxOutputTokens: profile.maxOutputTokens,
          },
        }
      }
    }

    // Legacy server configuration remains supported when no profile is assigned,
    // but it is still server-owned. Never consume provider/model request fields.
    const config = { ...(await this.effectiveProviderConfig()) }
    const availableProviders = configuredProviders(config)
    const configuredDefaultProvider = availableProviders.includes(this.defaultProvider)
      ? this.defaultProvider
      : (availableProviders[0] ?? '')
    const providerId = configuredDefaultProvider
    const model =
      providerId === 'openai' || providerId === 'openai-compatible'
        ? config.openaiModel?.trim() || (this.defaultProvider === providerId ? this.defaultModel.trim() : '')
        : this.defaultProvider === providerId
          ? this.defaultModel.trim()
          : ''
    if (!providerId) {
      throw new Error(
        'No assistant provider or assigned/default profile is configured on this server. Ask an administrator to configure one under Admin → AI.',
      )
    }
    if (!model) {
      throw new Error(
        'The selected assistant provider has no model. Configure a model under Admin → AI before sending requests.',
      )
    }
    const openAiProvider = providerId === 'openai' || providerId === 'openai-compatible'
    const isSubscription = openAiProvider && config.openaiAuthMode === 'subscription'
    if (
      isSubscription &&
      !safeSubscriptionBaseUrl(
        config.openaiSubscriptionBaseURL || config.openaiBaseURL || DEFAULT_CODEX_SUBSCRIPTION_BASE_URL,
      )
    ) {
      throw new Error('OpenAI-compatible provider is not configured on this server')
    }
    if (isSubscription && this.subscriptionCredentialProvider) {
      let credential
      try {
        credential = await this.subscriptionCredentialProvider.getFreshCredential(DEFAULT_SUBSCRIPTION_ID)
      } catch {
        throw new Error(
          'The paired subscription credential is unavailable or requires repair. Ask an administrator to re-pair it.',
        )
      }
      if (!credential) {
        throw new Error(
          'The paired subscription credential is unavailable or requires repair. Ask an administrator to re-pair it.',
        )
      }
      config.openaiSubscriptionToken = credential.token
      if (credential.accountId) {
        config.openaiAccountId = credential.accountId
      }
    } else if (isSubscription && !config.openaiSubscriptionToken) {
      throw new Error('The paired subscription credential is unavailable. Ask an administrator to pair it.')
    }
    return {
      provider: resolveProvider(providerId, model, config),
      // The legacy single-provider path is subscription-backed when the OpenAI
      // provider is configured in subscription (Codex/ChatGPT) auth mode.
      isSubscription,
      subscriptionId: isSubscription ? DEFAULT_SUBSCRIPTION_ID : undefined,
      generation: {},
    }
  }

  private currentDayKey(): string {
    // YYYY-MM-DD in UTC.
    return new Date().toISOString().slice(0, 10)
  }

  private nextResetIso(): string {
    const now = new Date()
    const reset = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 0, 0, 0))
    return reset.toISOString()
  }

  private effectiveLimit(limits: ResolvedUserLimits, globalDailyLimit: number = this.globalDailyLimit): number {
    if (limits.perUserLimit !== undefined && limits.perUserLimit > 0) {
      return cappedLimit(limits.perUserLimit, limits.policy?.aiRequests)
    }
    // IMPORTANT: a return value of 0 means UNLIMITED (no daily cap is enforced).
    // The global ceiling comes from the ASSISTANT_DAILY_REQUEST_LIMIT env var —
    // or a runtime admin override persisted via /v1/admin/server-settings, which
    // WINS over the env value (see ServerSettingsResolver) — and defaults to 0
    // when unset/empty (see Bootstrap/Container.ts). So out of the box, AI usage
    // is UNLIMITED. Operators who want to cap usage MUST set a POSITIVE value
    // (a per-user override via the AI_REQUEST_LIMIT setting takes precedence
    // above). Any value <= 0 is intentionally treated as unlimited — do not
    // "fix" this to a default cap.
    return cappedLimit(globalDailyLimit > 0 ? globalDailyLimit : 0, limits.policy?.aiRequests)
  }

  /**
   * Resolves per-user AI settings (AI_ENABLED / AI_REQUEST_LIMIT).
   *
   * These ride along inside the cross-service token: CreateCrossServiceToken (auth
   * service) reads AI_ENABLED / AI_REQUEST_LIMIT from the auth settings store at
   * token-mint time and embeds them as `ai_enabled` / `ai_request_limit`, and
   * RequiredCrossServiceTokenMiddleware projects them onto `response.locals.settings`
   * (the same channel the OCR gate uses). So no extra cross-service round trip is
   * needed here.
   *
   * Resolution rules:
   *  - `aiEnabled` is set to `false` ONLY when an admin has explicitly disabled AI
   *    for the user (the token carries AI_ENABLED='false'). `streamCompletion`
   *    then FAILS CLOSED with 403 before proxying. An absent flag (older token /
   *    never-set setting) leaves `aiEnabled` undefined => default-on.
   *  - `perUserLimit` is the positive per-user daily override; when absent the
   *    GLOBAL env ceiling (ASSISTANT_DAILY_REQUEST_LIMIT) applies.
   */
  private resolveUserLimits(response: Response): ResolvedUserLimits {
    const settings = (response.locals as { settings?: Record<string, unknown> }).settings
    if (!settings) {
      return {}
    }

    const result: ResolvedUserLimits = { policy: settings.aiPolicyLimits as ResolvedUserLimits['policy'] }

    const enabledRaw = settings[SettingName.NAMES.AiEnabled]
    if (enabledRaw !== undefined && enabledRaw !== null) {
      result.aiEnabled = `${enabledRaw}`.toLowerCase() !== 'false' && `${enabledRaw}` !== '0'
    }

    const limitRaw = settings[SettingName.NAMES.AiRequestLimit]
    if (limitRaw !== undefined && limitRaw !== null) {
      const parsed = parseInt(`${limitRaw}`, 10)
      if (!Number.isNaN(parsed)) {
        result.perUserLimit = parsed
      }
    }

    const fiveHourTokenLimitRaw = settings[SettingName.NAMES.AiFiveHourTokenLimit]
    if (fiveHourTokenLimitRaw !== undefined && fiveHourTokenLimitRaw !== null) {
      const parsed = parseInt(`${fiveHourTokenLimitRaw}`, 10)
      if (!Number.isNaN(parsed) && parsed > 0) {
        result.perUserFiveHourTokenLimit = parsed
      }
    }

    const weeklyTokenLimitRaw = settings[SettingName.NAMES.AiWeeklyTokenLimit]
    if (weeklyTokenLimitRaw !== undefined && weeklyTokenLimitRaw !== null) {
      const parsed = parseInt(`${weeklyTokenLimitRaw}`, 10)
      if (!Number.isNaN(parsed) && parsed > 0) {
        result.perUserWeeklyTokenLimit = parsed
      }
    }

    return result
  }
}
