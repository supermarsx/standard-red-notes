import { resolve } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import {
  SYNC_TRAFFIC_BOUNDS,
  validSyncTrafficValue,
  type SyncTrafficLimits,
} from '@standard-red-notes/websocket-gateway'
import {
  hasOnlyKeys,
  isBoundedString,
  isJsonObject,
  isSafeRecordKey,
  SecureJsonFileStore,
} from '../../Infra/SecureJsonFileStore'
import {
  EMAIL_DELIVERY_LIMITS,
  EMAIL_DELIVERY_TLS_MODES,
  EmailDeliveryTlsMode,
  RUNTIME_LOG_LEVELS,
  RevisionPolicySettings,
  RevisionPolicyPatch,
  REVISION_POLICY_DEFAULTS,
  type AccessPolicy,
  validAccessPolicies,
  validRevisionPolicy,
} from '@standardrednotes/domain-core'
import {
  ASSIGNABLE_ROLE_NAMES,
  ASSISTANT_PROFILE_LIMITS,
  AssistantProfileAssignments,
  ASSISTANT_PROFILE_PROVIDER_KINDS,
  BACKEND_API_KEY_PROVIDERS,
  PersistedAiProfile,
  PersistedBackendProfile,
} from '../Assistant/profiles'
import { isLegacyCompatibleSubscriptionId } from '../Assistant/subscription/pairingValidation'
import { validateWorkflowsPublicUrl } from '../Workflows/WorkflowsPublicUrl'
import {
  EmailDeliveryCipher,
  EncryptedEmailDeliveryEnvelope,
  isEncryptedEmailDeliveryEnvelope,
} from '../EmailDelivery/EmailDeliveryEncryption'
import { EmailRelayWrite, mergeRelayConfiguration } from '../EmailDelivery/RelayConfiguration'
import { EmailDeliveryConfig as EmailRelayDeliveryConfig, orderedEnabledRelays } from '../EmailDelivery/Types'
import { parseBrandingSettings, type BrandingSettings } from './InstanceBranding'

const supportedInterfaceLanguages = new Set([
  'auto',
  'en',
  'en-US',
  'en-GB',
  'pt-PT',
  'pt-BR',
  'es',
  'fr',
  'de',
  'it',
  'nl',
  'pl',
  'ru',
  'uk',
  'tr',
  'ja',
  'ko',
  'zh-CN',
  'ar',
])

export function isInterfaceLanguagePolicy(value: unknown): value is string {
  return typeof value === 'string' && supportedInterfaceLanguages.has(value)
}

/**
 * Standard Red Notes: runtime-configurable SERVER settings (admin pane).
 *
 * A gateway-local persisted OVERLAY over env configuration. PRECEDENCE:
 * persisted (admin-set) WINS over env; env is the fallback; hardcoded defaults
 * apply last. Only the keys an admin has explicitly set are stored — anything
 * absent here falls through to env/default, so a fresh install behaves exactly
 * like an env-only deployment.
 *
 * STORAGE: a single JSON file (SERVER_SETTINGS_PATH, default
 * `<cwd>/data/server-settings.json`), mirroring the CalDAV store pattern — the
 * api-gateway has no database, and a JSON file keeps
 * the feature self-contained. The shared secure-file primitive bounds and
 * validates reads, rejects unsafe link/type targets, and serializes durable
 * atomic writes across local store instances.
 *
 * SECRETS: provider API keys are persisted here in plaintext (same trust level
 * as the env file they replace) but are NEVER returned by any endpoint — the
 * admin API only ever reports `configured` booleans for them.
 */

export interface PersistedAiSettings {
  internetAccessEnabled?: boolean
  anthropicApiKey?: string
  openaiApiKey?: string
  openaiBaseUrl?: string
  ollamaUrl?: string
  dailyRequestLimit?: number
  /**
   * Standard Red Notes: per-user AI TOKEN limits over rolling windows. 0/unset =
   * unlimited. Enforced alongside (not instead of) dailyRequestLimit.
   */
  fiveHourTokenLimit?: number
  weeklyTokenLimit?: number
  /**
   * Standard Red Notes: MULTIPLE named assistant profiles. When present and
   * non-empty these take precedence; when absent the legacy single-provider
   * fields above are mapped into synthesized default profiles (back-compat).
   * Each profile's apiKey is a secret persisted in plaintext but never returned.
   */
  profiles?: PersistedAiProfile[]
  /** Id of the profile used when the client does not select one. */
  defaultProfileId?: string
  /**
   * Standard Red Notes: DECOUPLED backend (provider/connection) profiles that
   * assistant profiles reference by id. When absent the effective set is
   * synthesized from the assistant/legacy profiles (back-compat). Each api-key
   * backend's apiKey is a secret persisted in plaintext but never returned.
   */
  backendProfiles?: PersistedBackendProfile[]
  /**
   * Standard Red Notes: assistant-profile assignments (user/role -> profile id).
   * Resolved at request time with precedence USER > ROLE > default.
   */
  assignments?: AssistantProfileAssignments
}

/**
 * Standard Red Notes: PROOF-OF-WORK anti-bot knobs for register/sign-in. The
 * api-gateway PERSISTS these (admin pane) but does NOT enforce them — the AUTH
 * server reads the SAME overlay file (SERVER_SETTINGS_PATH) and does the actual
 * PoW gating. This shape is therefore a CONTRACT shared with auth: keep the key
 * names/nesting exactly as the auth side expects. Every field is optional;
 * absence means "fall back to auth's env/default".
 */
export interface PersistedProofOfWorkSettings {
  registerEnabled?: boolean
  /** Integer 0..32. */
  registerDifficulty?: number
  signInEnabled?: boolean
  signInMode?: 'always' | 'adaptive'
  /** Integer 0..32. */
  signInDifficulty?: number
  /** Integer 0..100. */
  signInAdaptiveThreshold?: number
}

/**
 * Standard Red Notes: RATE-LIMIT tier knobs for the gateway's anti-abuse layer.
 * Unlike proofOfWork/registration these are ENFORCED by the api-gateway itself
 * (RateLimitMiddleware reads the resolved config per request), so this shape is
 * NOT a cross-service contract. Every field is optional; absence falls through
 * to env then the hardcoded safe defaults that reproduce the historical
 * hardcoded behavior (window 60s, login 10, registration 5, per-user off).
 */
export interface PersistedRateLimitSettings {
  enabled?: boolean
  /** Fixed-window length in seconds shared by the IP tiers. Integer 1..3600. */
  windowSeconds?: number
  /** login / recovery-login tier max per window per IP. Integer 0..100000. */
  loginMax?: number
  /** registration / mcp-authenticate / magic-link tier max. Integer 0..100000. */
  registrationMax?: number
  /** Per-USER tier window (authenticated expensive endpoints). Integer 1..3600. */
  userWindowSeconds?: number
  /** Per-USER tier max per window per user; 0 = disabled. Integer 0..100000. */
  userMax?: number
  /**
   * Item 5: when true, an IP that trips a tier is flagged in Redis so the auth
   * server's ADAPTIVE proof-of-work path can escalate to a challenge on that
   * IP's next attempts instead of only hard-blocking. Default false.
   */
  adaptiveEscalation?: boolean
}

export interface PersistedSecuritySettings {
  proofOfWork?: PersistedProofOfWorkSettings
  rateLimit?: PersistedRateLimitSettings
  websocketTraffic?: Partial<SyncTrafficLimits>
}

/**
 * Standard Red Notes: REGISTRATION policy (default role + email-domain policy).
 * The api-gateway PERSISTS + VIEWS these (admin pane); the AUTH server reads the
 * SAME overlay file (SERVER_SETTINGS_PATH) and ENFORCES them in its Register use
 * case. This shape is therefore a CONTRACT shared with auth — keep the key
 * names/nesting exactly as the auth side (RegistrationConfigOverlay) expects.
 * Every field is optional; absence means "fall back to auth's env/default".
 */
export interface PersistedRegistrationSettings {
  /** A canonical, NON-admin role name (CORE_USER / PRO_USER / VAULTS_USER). */
  defaultRole?: string
  domainMode?: 'off' | 'allowlist' | 'blocklist'
  domainList?: string[]
  /**
   * Standard Red Notes: EMAIL CONFIRMATION (part 2). OFF by default. The auth
   * server reads these same keys and enforces them. Key names/nesting are a
   * CONTRACT shared with auth (RegistrationConfigOverlay) — keep them in sync.
   */
  emailConfirmationEnabled?: boolean
  emailConfirmationGating?: 'block_signin' | 'warn'
  emailConfirmationSubject?: string
  emailConfirmationBody?: string
  emailConfirmationBaseUrl?: string
  /**
   * Standard Red Notes: SIGNUP CAPS (part of the anti-abuse posture). The
   * api-gateway PERSISTS + VIEWS these; the AUTH server reads the SAME overlay
   * file and ENFORCES them in its Register use case (per-IP + global per-week
   * durable caps, plus a SOFT per-device best-effort cap). Key names/nesting are
   * a CONTRACT shared with auth (RegistrationConfigOverlay / SignupLimitsConfig)
   * — keep them in sync. Every field optional; absence = fall back to auth's
   * env/default. Caps: 0 = unlimited. Windows are in hours.
   */
  /** Per-IP signup cap over the window; 0 = unlimited. Integer 0..100000. */
  signupsPerIpMax?: number
  /** Per-IP window length in hours. Integer 1..168 (1h..7d). */
  signupsPerIpWindowHours?: number
  /** Global rolling-7-day signup cap; 0 = unlimited. Integer 0..1000000. */
  signupsPerWeekMax?: number
  /** Per-device SOFT signup cap; 0 = unlimited. Integer 0..100000. */
  signupsPerDeviceMax?: number
  /** Per-device window length in hours. Integer 1..168 (1h..7d). */
  signupsPerDeviceWindowHours?: number
  /**
   * Standard Red Notes: INVITE-URL signup control + the extended signup-control
   * capabilities (approval queue, global total cap, time window, self-serve
   * invites). The api-gateway PERSISTS + VIEWS these; the AUTH server reads the
   * SAME overlay file and ENFORCES them in Register / the admin+user endpoints.
   * Key names/nesting are a CONTRACT shared with auth (RegistrationConfigOverlay)
   * — keep them in sync. Every field optional; absence = fall back to auth's
   * env/default. All default OFF so a stock deploy is unchanged until an admin
   * opts in.
   */
  /** INVITE-ONLY mode: registration requires a valid invite URL. Default false. */
  inviteOnly?: boolean
  /** APPROVAL queue: new signups are created pending admin approval. Default false. */
  approvalRequired?: boolean
  /** Global max total accounts; 0 = unlimited. Integer 0..1000000. */
  maxTotalAccounts?: number
  /** Signup window OPEN instant (ISO-8601), or null/absent = open-ended on this side. */
  signupsOpenAt?: string | null
  /** Signup window CLOSE instant (ISO-8601), or null/absent = open-ended on this side. */
  signupsCloseAt?: string | null
  /** Self-serve referral: max ACTIVE links a user may hold; 0 = disabled. Integer 0..100000. */
  invitesPerUser?: number
}

/**
 * Standard Red Notes: RUNTIME LOG VERBOSITY. The api-gateway PERSISTS + VIEWS
 * `logging.level`; the shared runtime log-level reader/applier re-reads it on an
 * interval and mutates each deployed Winston logger + transport levels, so the
 * server's log verbosity changes WITHOUT a restart. Key name/nesting is a
 * cross-package contract. Absent/invalid = that process's env LOG_LEVEL, then
 * 'info'.
 */
export interface PersistedLoggingSettings {
  /** One of error|warn|info|http|verbose|debug|silly. */
  level?: string
}

/**
 * Shared outbound-email overlay consumed by both the gateway reminder provider
 * and auth's SMTP sender. Password is write-only at the API boundary.
 */
export interface PersistedEmailDeliverySettings {
  host?: string
  port?: number
  username?: string
  password?: string
  from?: string
  tlsMode?: EmailDeliveryTlsMode
  /** Full multi-relay configuration encrypted with the existing server key. */
  relayConfigurationEncrypted?: EncryptedEmailDeliveryEnvelope
  /** Distinguishes an explicitly disabled/migrated relay set from untouched legacy SMTP. */
  relayConfigurationManaged?: boolean
}

/**
 * Standard Red Notes: OCR knobs. Two distinct paths, both persisted here:
 *   - SERVER-side OCR (the E2E-downgrade /v1/ocr/recognize endpoint): serverEnabled
 *     (master switch), defaultLanguage, and the per-request bounds maxPages /
 *     maxImageBytes. Enforced ENTIRELY by the api-gateway (OcrController +
 *     OcrService read the resolver per request), so these are fully runtime.
 *   - BROWSER OCR (the client-side, on-device tesseract path): clientEnabled /
 *     clientDefaultLanguage. These historically bake into the SPA at web-container
 *     start (OCR_ENABLED / OCR_DEFAULT_LANGUAGE → window.ocrEnabled /
 *     window.ocrDefaultLanguage). Persisted here as the admin INTENT and surfaced
 *     at runtime through GET /v1/ocr/config so a fresh page picks them up without
 *     a web-container rebuild; the baked window.* path still works as a fallback.
 * Every field is optional; absence falls through to env then the safe defaults
 * (all OFF / eng / current bounds), so a stock deploy is unchanged until edited.
 */
export interface PersistedOcrSettings {
  serverEnabled?: boolean
  defaultLanguage?: string
  /** Integer 1..1000. */
  maxPages?: number
  /** Integer 1024..(200 MiB). */
  maxImageBytes?: number
  clientEnabled?: boolean
  clientDefaultLanguage?: string
}

/**
 * Standard Red Notes: WORKFLOWS discovery knobs. `publicUrl` is the separately
 * authenticated, browser-facing n8n URL. The legacy proxy-era fields remain in
 * the read schema only so existing settings files still load; the resolver never
 * interprets them as a public URL and new admin writes cannot create them.
 */
export interface PersistedWorkflowsSettings {
  enabled?: boolean
  publicUrl?: string
  /** @deprecated Read compatibility only; ignored by the runtime. */
  n8nUrl?: string
  /** @deprecated Read compatibility only; ignored by the runtime. */
  uiBasePath?: string
  /** @deprecated Read compatibility only; ignored by the runtime. */
  uiTokenTtlSeconds?: number
}

/**
 * Standard Red Notes: PLUGINS (extensions gallery) repo knob. The gateway
 * enforces this ENTIRELY (PluginsController + PluginsProxyService fetch the repo
 * server-side and hand it to the client SAME-ORIGIN so the strict CSP
 * `connect-src 'self'` is satisfied with no CSP change). `repoUrl` is the BASE
 * directory URL of the plugins repo — the index is fetched at
 * `<repoUrl>/packages.json` and any per-file proxy request is resolved (and
 * SSRF-guarded) against this base. Read through the resolver per request so an
 * admin change takes effect WITHOUT a restart. Absent = fall through to env
 * (PLUGINS_REPO_URL) then the hardcoded Standard Notes default, so a stock
 * deploy is unchanged until edited.
 *
 * `sameOriginRendering` is an OPT-IN admin trust decision (default OFF): when on,
 * the gateway ALSO serves a trusted-repo plugin component's files SAME-ORIGIN
 * (GET /v1/plugins/component/<relPath>) so its iframe can load under the strict
 * CSP `frame-src 'self'` and actually RENDER. Serving third-party code from the
 * SN origin is why this is opt-in; the component stays SANDBOXED (opaque origin,
 * no parent DOM/storage access) so same-origin serving grants it no extra trust.
 * Absent = fall through to env (PLUGINS_SAME_ORIGIN_RENDERING) then the hardcoded
 * default (OFF), so a stock deploy behaves exactly as before (external hosted_url,
 * blocked by CSP).
 */
export interface PersistedPluginsSettings {
  repoUrl?: string
  sameOriginRendering?: boolean
}

/**
 * Standard Red Notes: DAV BRIDGE knobs (two-way calendar and task sync with a
 * user's Nextcloud or other CalDAV account, relayed by the gateway). Enforced
 * ENTIRELY by the api-gateway and read per request, so a change here takes
 * effect without a restart; that matters most for `enabled`, which is the kill
 * switch.
 *
 *   enabled                the operator switch. Off unless set.
 *   mode                   how the server takes part. `relay` (it forwards
 *                          requests and keeps NO copy of calendar content) is
 *                          the only mode this build implements. It is persisted
 *                          as a plain bounded string, not as a closed set, so
 *                          that a settings file written by a later build with a
 *                          mode this one does not know still LOADS: the bridge
 *                          then refuses to run (see DavBridgeSettings), instead
 *                          of every other admin setting becoming unreadable.
 *   allowAllUsers          grants the per-user permission to everyone, for
 *                          single-user instances.
 *   allowedPrivateOrigins  exact origins users may connect to although they
 *                          resolve to private addresses, use plain http or a
 *                          non-standard port: the Nextcloud on the LAN.
 *   maxAccountsPerUser     1..20.
 *
 * Every field is optional; absence falls through to env (DAV_BRIDGE_*) then to
 * the safe default (off, relay, nobody, no origins, 5).
 */
export interface PersistedDavBridgeSettings {
  enabled?: boolean
  mode?: string
  allowAllUsers?: boolean
  allowedPrivateOrigins?: string[]
  maxAccountsPerUser?: number
}

export const USER_EDITOR_POLICY_KEYS = [
  'hideSingleTab',
  'useSkeletonLoaders',
  'notesPanelEnabled',
  'showLegacyNoteTypes',
  'formBuilderEnabled',
  'showMissingSurvivorAlert',
] as const

type UserEditorPolicyKey = (typeof USER_EDITOR_POLICY_KEYS)[number]
export type UserEditorPolicy = Partial<Record<UserEditorPolicyKey, boolean>>
export type UserEditorPolicyPatch = Partial<Record<UserEditorPolicyKey, boolean | null>>

export const isEditorPolicyUserId = (id: string): boolean => /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u.test(id)

export interface PersistedServerSettings {
  accessPolicies?: AccessPolicy[]
  branding?: BrandingSettings
  userEditorPolicies?: Record<string, UserEditorPolicy>
  editor?: {
    hideSingleTab?: boolean
    allowRecurringSubtasks?: boolean
    localMultiCursorEnabled?: boolean
    useSkeletonLoaders?: boolean
    notesPanelEnabled?: boolean
    showLegacyNoteTypes?: boolean
    formBuilderEnabled?: boolean
    showMissingSurvivorAlert?: boolean
    allowContactDiscoveryAvatars?: boolean
    contactDiscovery?: 'off' | 'mutual' | 'approval' | 'open'
    interfaceLanguage?: string
    trashAlertItems?: number
    trashAlertMiB?: number
  }
  revisions?: RevisionPolicySettings
  ai?: PersistedAiSettings
  updateCheck?: { url?: string }
  nextcloudBackups?: { enabled?: boolean }
  security?: PersistedSecuritySettings
  registration?: PersistedRegistrationSettings
  logging?: PersistedLoggingSettings
  emailDelivery?: PersistedEmailDeliverySettings
  ocr?: PersistedOcrSettings
  workflows?: PersistedWorkflowsSettings
  plugins?: PersistedPluginsSettings
  davBridge?: PersistedDavBridgeSettings
}

type FieldValidator = (value: unknown) => boolean

const MAX_DOMAIN_COUNT = 10_000
const MAX_DOMAIN_LENGTH = 253
const MAX_PATH_LENGTH = 1_024
const ISO_DATE_PATTERN =
  /^\d{4}-\d{2}-\d{2}(?:[Tt ][0-2]\d:[0-5]\d(?::[0-5]\d(?:\.\d{1,9})?)?(?:[Zz]|[+-][0-2]\d:[0-5]\d)?)?$/

export const PERSISTED_REGISTRATION_ASSIGNABLE_ROLES = ['CORE_USER', 'PRO_USER', 'VAULTS_USER'] as const
/** Shared with every runtime logger; persisted validation must never drift. */
export const PERSISTED_LOG_LEVELS = RUNTIME_LOG_LEVELS
export const SERVER_SETTINGS_BOUNDS = {
  proofOfWorkDifficulty: { minimum: 0, maximum: 32 },
  proofOfWorkAdaptiveThreshold: { minimum: 0, maximum: 100 },
  rateLimitWindowSeconds: { minimum: 1, maximum: 3_600 },
  rateLimitMaximum: { minimum: 0, maximum: 100_000 },
  registrationMaximum: { minimum: 0, maximum: 100_000 },
  registrationWindowHours: { minimum: 1, maximum: 168 },
  registrationWeeklyOrTotalMaximum: { minimum: 0, maximum: 1_000_000 },
  ocrPages: { minimum: 1, maximum: 1_000 },
  ocrImageBytes: { minimum: 1_024, maximum: 200 * 1024 * 1024 },
  workflowsTokenTtlSeconds: { minimum: 60, maximum: 7 * 24 * 60 * 60 },
  emailSubjectLength: { minimum: 0, maximum: 1_000 },
  emailBodyLength: { minimum: 0, maximum: 20_000 },
  emailDeliveryPort: { minimum: 1, maximum: 65_535 },
  davBridgeAccountsPerUser: { minimum: 1, maximum: 20 },
  davBridgeAllowedOrigins: { minimum: 0, maximum: 64 },
} as const

/**
 * An exact origin: scheme, host and optional port, http or https, and nothing
 * after it. `http://nextcloud/` and `http://nextcloud/dav` are NOT origins and
 * are refused rather than trimmed, so that what an administrator sees in the
 * list is exactly what is compared.
 */
export function isExactHttpOrigin(value: unknown): value is string {
  if (!isBoundedString(value, 1, 300)) {
    return false
  }
  try {
    const parsed = new URL(value)
    return (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      parsed.origin === value &&
      // A plain host name or an address. The URL parser accepts `*.home.lan`
      // as a host, and an entry like that would sit in the list looking like a
      // wildcard while matching nothing: origins are compared exactly.
      (/^[a-z0-9._-]+$/.test(parsed.hostname) || /^\[[0-9a-f:.]+\]$/.test(parsed.hostname))
    )
  } catch {
    return false
  }
}

export function isDavBridgeOriginList(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.length <= SERVER_SETTINGS_BOUNDS.davBridgeAllowedOrigins.maximum &&
    value.every(isExactHttpOrigin) &&
    new Set(value).size === value.length
  )
}

/** A mode NAME. Which names are implemented is the resolver's business, not the file's. */
export function isDavBridgeModeName(value: unknown): value is string {
  return isBoundedString(value, 1, 32) && /^[a-z][a-z0-9-]*$/.test(value)
}

const isBoolean = (value: unknown): boolean => typeof value === 'boolean'
const isNonNegativeSafeInteger = (value: unknown): boolean =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
const isIntegerBetween = (value: unknown, minimum: number, maximum: number): boolean =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= minimum && value <= maximum
const isSecret = (value: unknown): boolean => isBoundedString(value, 1, ASSISTANT_PROFILE_LIMITS.secretLength)
const isProfileId = (value: unknown): value is string => isSafeRecordKey(value, ASSISTANT_PROFILE_LIMITS.idLength)
const isModel = (value: unknown): value is string => isBoundedString(value, 1, ASSISTANT_PROFILE_LIMITS.modelLength)
const isNullableDate = (value: unknown): boolean =>
  value === null || (isBoundedString(value, 1, 64) && ISO_DATE_PATTERN.test(value) && !Number.isNaN(Date.parse(value)))
const isOcrLanguage = (value: unknown): boolean =>
  isBoundedString(value, 2, 256) && /^[a-zA-Z]{2,}([_+][a-zA-Z]{2,})*$/.test(value)
const isUiBasePath = (value: unknown): boolean =>
  isBoundedString(value, 1, MAX_PATH_LENGTH) && /^\/[A-Za-z0-9/_-]*$/.test(value)
const isBoundedHeaderValue = (value: unknown, maximum: number): boolean =>
  isBoundedString(value, 1, maximum) && !/[\r\n\0]/.test(value)
const isSmtpHost = (value: unknown): boolean =>
  isBoundedHeaderValue(value, EMAIL_DELIVERY_LIMITS.host) && !/[\s/?#]/.test(value as string)
const isSmtpPassword = (value: unknown): boolean =>
  isBoundedString(value, 1, EMAIL_DELIVERY_LIMITS.password) && !(value as string).includes('\0')

function isHttpUrl(value: unknown, allowEmpty = false): boolean {
  if (allowEmpty && value === '') {
    return true
  }
  if (!isBoundedString(value, 1, ASSISTANT_PROFILE_LIMITS.urlLength)) {
    return false
  }
  try {
    const parsed = new URL(value)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

function isModels(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.length <= ASSISTANT_PROFILE_LIMITS.modelCount &&
    value.every(isModel) &&
    new Set(value).size === value.length
  )
}

function isPersistedAiProfile(value: unknown): value is PersistedAiProfile {
  return (
    hasOnlyKeys(value, [
      'id',
      'name',
      'provider',
      'baseUrl',
      'model',
      'models',
      'temperature',
      'topP',
      'maxOutputTokens',
      'enabled',
      'apiKey',
      'backendProfileId',
      'supportsImageInputs',
      'contextWindowTokens',
    ]) &&
    isProfileId(value.id) &&
    isBoundedString(value.name, 1, ASSISTANT_PROFILE_LIMITS.nameLength) &&
    (ASSISTANT_PROFILE_PROVIDER_KINDS as readonly unknown[]).includes(value.provider) &&
    (value.baseUrl === undefined || isHttpUrl(value.baseUrl)) &&
    (value.model === undefined || isModel(value.model)) &&
    (value.models === undefined || isModels(value.models)) &&
    (value.temperature === undefined ||
      (typeof value.temperature === 'number' &&
        Number.isFinite(value.temperature) &&
        value.temperature >= 0 &&
        value.temperature <= 2)) &&
    (value.topP === undefined ||
      (typeof value.topP === 'number' && Number.isFinite(value.topP) && value.topP >= 0 && value.topP <= 1)) &&
    (value.maxOutputTokens === undefined || isIntegerBetween(value.maxOutputTokens, 1, 200_000)) &&
    (value.contextWindowTokens === undefined || isIntegerBetween(value.contextWindowTokens, 1, 1_000_000_000)) &&
    typeof value.enabled === 'boolean' &&
    (value.supportsImageInputs === undefined || typeof value.supportsImageInputs === 'boolean') &&
    (value.apiKey === undefined || isSecret(value.apiKey)) &&
    (value.backendProfileId === undefined || isProfileId(value.backendProfileId))
  )
}

function isPersistedAiProfiles(value: unknown): value is PersistedAiProfile[] {
  if (!Array.isArray(value) || value.length > ASSISTANT_PROFILE_LIMITS.profiles || !value.every(isPersistedAiProfile)) {
    return false
  }
  return new Set(value.map((profile) => profile.id)).size === value.length
}

function isPersistedBackendProfile(value: unknown): value is PersistedBackendProfile {
  if (
    !hasOnlyKeys(value, [
      'id',
      'name',
      'type',
      'provider',
      'baseUrl',
      'model',
      'models',
      'apiKey',
      'subscriptionId',
      'wireProtocol',
      'timeoutMs',
      'maxRetries',
    ]) ||
    !isProfileId(value.id) ||
    !isBoundedString(value.name, 1, ASSISTANT_PROFILE_LIMITS.nameLength) ||
    (value.type !== 'api-key' && value.type !== 'subscription') ||
    (value.baseUrl !== undefined && !isHttpUrl(value.baseUrl)) ||
    (value.model !== undefined && !isModel(value.model)) ||
    (value.models !== undefined && !isModels(value.models)) ||
    (value.wireProtocol !== undefined &&
      value.wireProtocol !== 'chat-completions' &&
      value.wireProtocol !== 'responses') ||
    (value.timeoutMs !== undefined && !isIntegerBetween(value.timeoutMs, 1_000, 600_000)) ||
    (value.maxRetries !== undefined && !isIntegerBetween(value.maxRetries, 0, 10))
  ) {
    return false
  }

  if (value.type === 'api-key') {
    return (
      (BACKEND_API_KEY_PROVIDERS as readonly unknown[]).includes(value.provider) &&
      (value.wireProtocol === undefined || value.provider === 'openai-compatible') &&
      (value.apiKey === undefined || isSecret(value.apiKey)) &&
      value.subscriptionId === undefined
    )
  }

  /**
   * Read compatibility only: early builds accepted any safe record key here.
   * Keep those values readable so admins can see and correct them without
   * bricking unrelated settings writes. New/updated subscription backends pass
   * the stricter shared isValidSubscriptionId gate in validateBackendProfilesPatch;
   * resolution independently fails closed on a legacy-invalid value.
   */
  return (
    value.provider === undefined &&
    value.apiKey === undefined &&
    (value.wireProtocol === undefined || value.wireProtocol === 'responses') &&
    isLegacyCompatibleSubscriptionId(value.subscriptionId)
  )
}

function isPersistedBackendProfiles(value: unknown): value is PersistedBackendProfile[] {
  if (
    !Array.isArray(value) ||
    value.length > ASSISTANT_PROFILE_LIMITS.profiles ||
    !value.every(isPersistedBackendProfile)
  ) {
    return false
  }
  return new Set(value.map((profile) => profile.id)).size === value.length
}

function isStringMap(
  value: unknown,
  maximumEntries: number,
  keyValidator: (key: string) => boolean,
  valueValidator: (entry: string) => boolean,
): value is Record<string, string> {
  if (!isJsonObject(value)) {
    return false
  }
  const entries = Object.entries(value)
  return (
    entries.length <= maximumEntries &&
    entries.every(([key, entry]) => keyValidator(key) && typeof entry === 'string' && valueValidator(entry))
  )
}

function isAssignments(value: unknown): value is AssistantProfileAssignments {
  return (
    hasOnlyKeys(value, ['users', 'roles']) &&
    Object.prototype.hasOwnProperty.call(value, 'users') &&
    Object.prototype.hasOwnProperty.call(value, 'roles') &&
    isStringMap(
      value.users,
      ASSISTANT_PROFILE_LIMITS.assignmentCount,
      (identifier) => isSafeRecordKey(identifier, ASSISTANT_PROFILE_LIMITS.userIdentifierLength),
      (profileId) => isProfileId(profileId),
    ) &&
    isStringMap(
      value.roles,
      ASSIGNABLE_ROLE_NAMES.length,
      (roleName) => (ASSIGNABLE_ROLE_NAMES as readonly string[]).includes(roleName),
      (profileId) => isProfileId(profileId),
    )
  )
}

function isDomainList(value: unknown): boolean {
  return (
    Array.isArray(value) &&
    value.length <= MAX_DOMAIN_COUNT &&
    value.every(
      (entry) =>
        isBoundedString(entry, 1, MAX_DOMAIN_LENGTH) && entry.trim() === entry && !/[\u0000-\u0020\u007f]/.test(entry),
    )
  )
}

function matchesFields(value: unknown, validators: Record<string, FieldValidator>): boolean {
  return (
    isJsonObject(value) && Object.entries(value).every(([key, fieldValue]) => validators[key]?.(fieldValue) === true)
  )
}

const userEditorPolicyValidators = Object.fromEntries(USER_EDITOR_POLICY_KEYS.map((key) => [key, isBoolean]))

function hasValidAiReferences(ai: PersistedAiSettings | undefined): boolean {
  if (!ai) {
    return true
  }

  const profileIds = new Set((ai.profiles ?? []).map((profile) => profile.id))
  const backendIds = new Set((ai.backendProfiles ?? []).map((backend) => backend.id))

  if (ai.defaultProfileId !== undefined && !profileIds.has(ai.defaultProfileId)) {
    return false
  }
  if (
    ai.profiles?.some((profile) => profile.backendProfileId !== undefined && !backendIds.has(profile.backendProfileId))
  ) {
    return false
  }

  const assignmentTargets = ai.assignments
    ? [...Object.values(ai.assignments.users), ...Object.values(ai.assignments.roles)]
    : []
  return assignmentTargets.every((profileId) => profileIds.has(profileId))
}

function isPersistedServerSettings(value: unknown): value is PersistedServerSettings {
  const proofOfWork = (candidate: unknown) =>
    matchesFields(candidate, {
      registerEnabled: isBoolean,
      registerDifficulty: (entry) =>
        isIntegerBetween(
          entry,
          SERVER_SETTINGS_BOUNDS.proofOfWorkDifficulty.minimum,
          SERVER_SETTINGS_BOUNDS.proofOfWorkDifficulty.maximum,
        ),
      signInEnabled: isBoolean,
      signInMode: (entry) => entry === 'always' || entry === 'adaptive',
      signInDifficulty: (entry) =>
        isIntegerBetween(
          entry,
          SERVER_SETTINGS_BOUNDS.proofOfWorkDifficulty.minimum,
          SERVER_SETTINGS_BOUNDS.proofOfWorkDifficulty.maximum,
        ),
      signInAdaptiveThreshold: (entry) =>
        isIntegerBetween(
          entry,
          SERVER_SETTINGS_BOUNDS.proofOfWorkAdaptiveThreshold.minimum,
          SERVER_SETTINGS_BOUNDS.proofOfWorkAdaptiveThreshold.maximum,
        ),
    })
  const rateLimit = (candidate: unknown) =>
    matchesFields(candidate, {
      enabled: isBoolean,
      windowSeconds: (entry) =>
        isIntegerBetween(
          entry,
          SERVER_SETTINGS_BOUNDS.rateLimitWindowSeconds.minimum,
          SERVER_SETTINGS_BOUNDS.rateLimitWindowSeconds.maximum,
        ),
      loginMax: (entry) =>
        isIntegerBetween(
          entry,
          SERVER_SETTINGS_BOUNDS.rateLimitMaximum.minimum,
          SERVER_SETTINGS_BOUNDS.rateLimitMaximum.maximum,
        ),
      registrationMax: (entry) =>
        isIntegerBetween(
          entry,
          SERVER_SETTINGS_BOUNDS.rateLimitMaximum.minimum,
          SERVER_SETTINGS_BOUNDS.rateLimitMaximum.maximum,
        ),
      userWindowSeconds: (entry) =>
        isIntegerBetween(
          entry,
          SERVER_SETTINGS_BOUNDS.rateLimitWindowSeconds.minimum,
          SERVER_SETTINGS_BOUNDS.rateLimitWindowSeconds.maximum,
        ),
      userMax: (entry) =>
        isIntegerBetween(
          entry,
          SERVER_SETTINGS_BOUNDS.rateLimitMaximum.minimum,
          SERVER_SETTINGS_BOUNDS.rateLimitMaximum.maximum,
        ),
      adaptiveEscalation: isBoolean,
    })

  if (
    !matchesFields(value, {
      ai: (candidate) =>
        matchesFields(candidate, {
          anthropicApiKey: isSecret,
          openaiApiKey: isSecret,
          openaiBaseUrl: isHttpUrl,
          ollamaUrl: isHttpUrl,
          internetAccessEnabled: isBoolean,
          dailyRequestLimit: isNonNegativeSafeInteger,
          fiveHourTokenLimit: isNonNegativeSafeInteger,
          weeklyTokenLimit: isNonNegativeSafeInteger,
          profiles: isPersistedAiProfiles,
          defaultProfileId: isProfileId,
          backendProfiles: isPersistedBackendProfiles,
          assignments: isAssignments,
        }),
      updateCheck: (candidate) => matchesFields(candidate, { url: isHttpUrl }),
      nextcloudBackups: (candidate) => matchesFields(candidate, { enabled: isBoolean }),
      security: (candidate) =>
        matchesFields(candidate, {
          proofOfWork,
          rateLimit,
          websocketTraffic: (candidate) =>
            matchesFields(
              candidate,
              Object.fromEntries(
                Object.keys(SYNC_TRAFFIC_BOUNDS).map((key) => [
                  key,
                  (entry: unknown) => validSyncTrafficValue(key as keyof SyncTrafficLimits, entry),
                ]),
              ),
            ),
        }),
      registration: (candidate) =>
        matchesFields(candidate, {
          defaultRole: (entry) => (PERSISTED_REGISTRATION_ASSIGNABLE_ROLES as readonly unknown[]).includes(entry),
          domainMode: (entry) => entry === 'off' || entry === 'allowlist' || entry === 'blocklist',
          domainList: isDomainList,
          emailConfirmationEnabled: isBoolean,
          emailConfirmationGating: (entry) => entry === 'block_signin' || entry === 'warn',
          emailConfirmationSubject: (entry) =>
            isBoundedString(
              entry,
              SERVER_SETTINGS_BOUNDS.emailSubjectLength.minimum,
              SERVER_SETTINGS_BOUNDS.emailSubjectLength.maximum,
            ),
          emailConfirmationBody: (entry) =>
            isBoundedString(
              entry,
              SERVER_SETTINGS_BOUNDS.emailBodyLength.minimum,
              SERVER_SETTINGS_BOUNDS.emailBodyLength.maximum,
            ),
          emailConfirmationBaseUrl: (entry) => isHttpUrl(entry, true),
          signupsPerIpMax: (entry) =>
            isIntegerBetween(
              entry,
              SERVER_SETTINGS_BOUNDS.registrationMaximum.minimum,
              SERVER_SETTINGS_BOUNDS.registrationMaximum.maximum,
            ),
          signupsPerIpWindowHours: (entry) =>
            isIntegerBetween(
              entry,
              SERVER_SETTINGS_BOUNDS.registrationWindowHours.minimum,
              SERVER_SETTINGS_BOUNDS.registrationWindowHours.maximum,
            ),
          signupsPerWeekMax: (entry) =>
            isIntegerBetween(
              entry,
              SERVER_SETTINGS_BOUNDS.registrationWeeklyOrTotalMaximum.minimum,
              SERVER_SETTINGS_BOUNDS.registrationWeeklyOrTotalMaximum.maximum,
            ),
          signupsPerDeviceMax: (entry) =>
            isIntegerBetween(
              entry,
              SERVER_SETTINGS_BOUNDS.registrationMaximum.minimum,
              SERVER_SETTINGS_BOUNDS.registrationMaximum.maximum,
            ),
          signupsPerDeviceWindowHours: (entry) =>
            isIntegerBetween(
              entry,
              SERVER_SETTINGS_BOUNDS.registrationWindowHours.minimum,
              SERVER_SETTINGS_BOUNDS.registrationWindowHours.maximum,
            ),
          inviteOnly: isBoolean,
          approvalRequired: isBoolean,
          maxTotalAccounts: (entry) =>
            isIntegerBetween(
              entry,
              SERVER_SETTINGS_BOUNDS.registrationWeeklyOrTotalMaximum.minimum,
              SERVER_SETTINGS_BOUNDS.registrationWeeklyOrTotalMaximum.maximum,
            ),
          signupsOpenAt: isNullableDate,
          signupsCloseAt: isNullableDate,
          invitesPerUser: (entry) =>
            isIntegerBetween(
              entry,
              SERVER_SETTINGS_BOUNDS.registrationMaximum.minimum,
              SERVER_SETTINGS_BOUNDS.registrationMaximum.maximum,
            ),
        }),
      revisions: (candidate) => validRevisionPolicy(candidate),
      accessPolicies: validAccessPolicies,
      branding: (candidate) => parseBrandingSettings(candidate) !== undefined,
      userEditorPolicies: (candidate) =>
        isJsonObject(candidate) &&
        Object.entries(candidate).every(
          ([id, policy]) => isEditorPolicyUserId(id) && matchesFields(policy, userEditorPolicyValidators),
        ),
      editor: (candidate) =>
        matchesFields(candidate, {
          hideSingleTab: isBoolean,
          allowRecurringSubtasks: isBoolean,
          localMultiCursorEnabled: isBoolean,
          useSkeletonLoaders: isBoolean,
          notesPanelEnabled: isBoolean,
          showLegacyNoteTypes: isBoolean,
          formBuilderEnabled: isBoolean,
          showMissingSurvivorAlert: isBoolean,
          allowContactDiscoveryAvatars: isBoolean,
          contactDiscovery: (value) => value === 'off' || value === 'mutual' || value === 'approval' || value === 'open',
          interfaceLanguage: isInterfaceLanguagePolicy,
          trashAlertItems: (value) => isIntegerBetween(value, 0, 1_000_000),
          trashAlertMiB: (value) => isIntegerBetween(value, 0, 1_000_000),
        }),
      logging: (candidate) =>
        matchesFields(candidate, {
          level: (entry) => (PERSISTED_LOG_LEVELS as readonly unknown[]).includes(entry),
        }),
      emailDelivery: (candidate) =>
        matchesFields(candidate, {
          host: isSmtpHost,
          port: (entry) =>
            isIntegerBetween(
              entry,
              SERVER_SETTINGS_BOUNDS.emailDeliveryPort.minimum,
              SERVER_SETTINGS_BOUNDS.emailDeliveryPort.maximum,
            ),
          username: (entry) => isBoundedHeaderValue(entry, EMAIL_DELIVERY_LIMITS.username),
          password: isSmtpPassword,
          from: (entry) => isBoundedHeaderValue(entry, EMAIL_DELIVERY_LIMITS.from),
          tlsMode: (entry) => (EMAIL_DELIVERY_TLS_MODES as readonly unknown[]).includes(entry),
          relayConfigurationEncrypted: isEncryptedEmailDeliveryEnvelope,
          relayConfigurationManaged: isBoolean,
        }),
      ocr: (candidate) =>
        matchesFields(candidate, {
          serverEnabled: isBoolean,
          defaultLanguage: isOcrLanguage,
          maxPages: (entry) =>
            isIntegerBetween(entry, SERVER_SETTINGS_BOUNDS.ocrPages.minimum, SERVER_SETTINGS_BOUNDS.ocrPages.maximum),
          maxImageBytes: (entry) =>
            isIntegerBetween(
              entry,
              SERVER_SETTINGS_BOUNDS.ocrImageBytes.minimum,
              SERVER_SETTINGS_BOUNDS.ocrImageBytes.maximum,
            ),
          clientEnabled: isBoolean,
          clientDefaultLanguage: isOcrLanguage,
        }),
      workflows: (candidate) =>
        matchesFields(candidate, {
          enabled: isBoolean,
          publicUrl: (entry) => validateWorkflowsPublicUrl(entry).valid,
          // Legacy fields are accepted only to avoid bricking an existing
          // settings file. They are not surfaced or resolved.
          n8nUrl: isHttpUrl,
          uiBasePath: isUiBasePath,
          uiTokenTtlSeconds: (entry) =>
            isIntegerBetween(
              entry,
              SERVER_SETTINGS_BOUNDS.workflowsTokenTtlSeconds.minimum,
              SERVER_SETTINGS_BOUNDS.workflowsTokenTtlSeconds.maximum,
            ),
        }),
      plugins: (candidate) =>
        matchesFields(candidate, {
          repoUrl: isHttpUrl,
          sameOriginRendering: isBoolean,
        }),
      davBridge: (candidate) =>
        matchesFields(candidate, {
          enabled: isBoolean,
          mode: isDavBridgeModeName,
          allowAllUsers: isBoolean,
          allowedPrivateOrigins: isDavBridgeOriginList,
          maxAccountsPerUser: (entry) =>
            isIntegerBetween(
              entry,
              SERVER_SETTINGS_BOUNDS.davBridgeAccountsPerUser.minimum,
              SERVER_SETTINGS_BOUNDS.davBridgeAccountsPerUser.maximum,
            ),
        }),
    })
  ) {
    return false
  }

  return hasValidAiReferences((value as PersistedServerSettings).ai)
}

/**
 * A validated PUT payload: `undefined` = leave untouched, `null` = CLEAR the
 * persisted value (fall back to env), anything else = persist the new value.
 */
export interface ServerSettingsPatch {
  branding?: BrandingSettings
  editor?: {
    hideSingleTab?: boolean | null
    allowRecurringSubtasks?: boolean | null
    localMultiCursorEnabled?: boolean | null
    useSkeletonLoaders?: boolean | null
    notesPanelEnabled?: boolean | null
    showLegacyNoteTypes?: boolean | null
    formBuilderEnabled?: boolean | null
    showMissingSurvivorAlert?: boolean | null
    allowContactDiscoveryAvatars?: boolean | null
    contactDiscovery?: 'off' | 'mutual' | 'approval' | 'open' | null
    interfaceLanguage?: string | null
    trashAlertItems?: number | null
    trashAlertMiB?: number | null
  }
  revisions?: RevisionPolicyPatch
  ai?: {
    anthropicApiKey?: string | null
    openaiApiKey?: string | null
    openaiBaseUrl?: string | null
    ollamaUrl?: string | null
    internetAccessEnabled?: boolean | null
    dailyRequestLimit?: number | null
    fiveHourTokenLimit?: number | null
    weeklyTokenLimit?: number | null
    profiles?: PersistedAiProfile[] | null
    defaultProfileId?: string | null
    backendProfiles?: PersistedBackendProfile[] | null
    assignments?: AssistantProfileAssignments | null
  }
  updateCheck?: { url?: string | null }
  nextcloudBackups?: { enabled?: boolean | null }
  security?: {
    websocketTraffic?: { [K in keyof SyncTrafficLimits]?: number | null }
    proofOfWork?: {
      registerEnabled?: boolean | null
      registerDifficulty?: number | null
      signInEnabled?: boolean | null
      signInMode?: 'always' | 'adaptive' | null
      signInDifficulty?: number | null
      signInAdaptiveThreshold?: number | null
    }
    rateLimit?: {
      enabled?: boolean | null
      windowSeconds?: number | null
      loginMax?: number | null
      registrationMax?: number | null
      userWindowSeconds?: number | null
      userMax?: number | null
      adaptiveEscalation?: boolean | null
    }
  }
  registration?: {
    defaultRole?: string | null
    domainMode?: 'off' | 'allowlist' | 'blocklist' | null
    domainList?: string[] | null
    emailConfirmationEnabled?: boolean | null
    emailConfirmationGating?: 'block_signin' | 'warn' | null
    emailConfirmationSubject?: string | null
    emailConfirmationBody?: string | null
    emailConfirmationBaseUrl?: string | null
    signupsPerIpMax?: number | null
    signupsPerIpWindowHours?: number | null
    signupsPerWeekMax?: number | null
    signupsPerDeviceMax?: number | null
    signupsPerDeviceWindowHours?: number | null
    // Standard Red Notes: invite-URL signup control + extended capabilities.
    inviteOnly?: boolean | null
    approvalRequired?: boolean | null
    maxTotalAccounts?: number | null
    signupsOpenAt?: string | null
    signupsCloseAt?: string | null
    invitesPerUser?: number | null
  }
  logging?: {
    level?: string | null
  }
  emailDelivery?: {
    host?: string | null
    port?: number | null
    username?: string | null
    password?: string | null
    from?: string | null
    tlsMode?: EmailDeliveryTlsMode | null
  }
  ocr?: {
    serverEnabled?: boolean | null
    defaultLanguage?: string | null
    maxPages?: number | null
    maxImageBytes?: number | null
    clientEnabled?: boolean | null
    clientDefaultLanguage?: string | null
  }
  workflows?: {
    enabled?: boolean | null
    publicUrl?: string | null
  }
  plugins?: {
    repoUrl?: string | null
    sameOriginRendering?: boolean | null
  }
  davBridge?: {
    enabled?: boolean | null
    mode?: string | null
    allowAllUsers?: boolean | null
    allowedPrivateOrigins?: string[] | null
    maxAccountsPerUser?: number | null
  }
}

const MAX_SETTINGS_BYTES = 1024 * 1024

export class ServerSettingsStore {
  private readonly store: SecureJsonFileStore<PersistedServerSettings>
  private readonly emailDeliveryCipher: EmailDeliveryCipher
  readonly accessPoliciesConfigured: boolean

  constructor(filePath: string, emailDeliveryEncryptionKey?: string) {
    // The local fallback is not necessarily visible to the enforcing services.
    const sharedPath = process.env.SERVER_SETTINGS_PATH
    this.accessPoliciesConfigured = Boolean(sharedPath?.trim() && resolve(sharedPath) === resolve(filePath))
    this.store = new SecureJsonFileStore({
      filePath,
      maxBytes: MAX_SETTINGS_BYTES,
      validate: isPersistedServerSettings,
    })
    this.emailDeliveryCipher = new EmailDeliveryCipher(emailDeliveryEncryptionKey)
  }

  async read(): Promise<PersistedServerSettings> {
    return (await this.store.read()) ?? {}
  }

  async replaceAccessPolicies(
    policies: AccessPolicy[],
    previous: AccessPolicy[],
  ): Promise<'updated' | 'conflict' | 'unconfigured' | 'too-large'> {
    if (!this.accessPoliciesConfigured) {
      return 'unconfigured'
    }
    // Read under the same file lock as every other settings patch. Compare
    // only policies so unrelated changes are carried forward without a conflict.
    return this.store.runExclusive(async (transaction) => {
      const current = (await transaction.read()) ?? {}
      if (!isDeepStrictEqual(current.accessPolicies ?? [], previous)) {
        return 'conflict'
      }
      const next = { ...current, accessPolicies: policies }
      if (Buffer.byteLength(JSON.stringify(next, null, 2), 'utf8') > MAX_SETTINGS_BYTES) {
        return 'too-large'
      }
      await transaction.write(next)
      return 'updated'
    })
  }

  /**
   * Reads and authenticates the full relay configuration. An absent encrypted
   * configuration is a normal legacy state; a missing/wrong key or tampering
   * fails closed and is never treated as an empty configuration.
   */
  async readEmailRelayConfiguration(): Promise<EmailRelayDeliveryConfig | undefined> {
    const envelope = (await this.read()).emailDelivery?.relayConfigurationEncrypted
    if (!envelope) {
      return undefined
    }

    return this.decryptAndValidateRelayConfiguration(envelope)
  }

  async isEmailRelayConfigurationManaged(): Promise<boolean> {
    return (await this.read()).emailDelivery?.relayConfigurationManaged === true
  }

  /**
   * Atomically applies the write-only relay contract. Omitted secrets preserve
   * the same id/kind credential and null clears it. The first successful write
   * migrates any legacy SMTP seed and removes every plaintext legacy field.
   */
  async updateEmailRelayConfiguration(
    input: { relays: EmailRelayWrite[]; fallbackPolicy: EmailRelayDeliveryConfig['fallbackPolicy'] },
    legacySeed?: EmailRelayDeliveryConfig,
  ): Promise<EmailRelayDeliveryConfig> {
    let result: EmailRelayDeliveryConfig | undefined
    await this.mutate((data) => {
      const currentEnvelope = data.emailDelivery?.relayConfigurationEncrypted
      const current = currentEnvelope ? this.decryptAndValidateRelayConfiguration(currentEnvelope) : legacySeed
      result = mergeRelayConfiguration(input, current)
      // Force full validation before changing durable state.
      orderedEnabledRelays(result)
      if (result.relays.length === 0) {
        // Keep a non-secret tombstone so legacy SMTP from env cannot silently
        // reappear after an admin explicitly disables every relay. Avoiding an
        // encrypted empty envelope also preserves the documented key-rotation
        // procedure: the old key is no longer needed once profiles are clear.
        data.emailDelivery = { relayConfigurationManaged: true }
        return
      }
      data.emailDelivery = {
        relayConfigurationManaged: true,
        relayConfigurationEncrypted: this.emailDeliveryCipher.encrypt(result),
      }
    })

    if (!result) {
      throw new Error('Email relay configuration update did not complete.')
    }
    return result
  }

  /**
   * Applies a validated patch: null clears a persisted key, undefined leaves it
   * untouched, a concrete value persists it. Empty sections are pruned so the
   * stored document only ever contains admin-set values.
   */
  async update(patch: ServerSettingsPatch): Promise<PersistedServerSettings> {
    let result: PersistedServerSettings = {}
    await this.mutate((data) => {
      if (patch.branding !== undefined) {
        if (Object.keys(patch.branding).length) {
          data.branding = patch.branding
        } else {
          delete data.branding
        }
      }
      if (patch.editor) {
        data.editor ??= {}
        this.applyKey(data.editor, 'hideSingleTab', patch.editor.hideSingleTab)
        this.applyKey(data.editor, 'allowRecurringSubtasks', patch.editor.allowRecurringSubtasks)
        this.applyKey(data.editor, 'localMultiCursorEnabled', patch.editor.localMultiCursorEnabled)
        this.applyKey(data.editor, 'useSkeletonLoaders', patch.editor.useSkeletonLoaders)
        this.applyKey(data.editor, 'notesPanelEnabled', patch.editor.notesPanelEnabled)
        this.applyKey(data.editor, 'showLegacyNoteTypes', patch.editor.showLegacyNoteTypes)
        this.applyKey(data.editor, 'formBuilderEnabled', patch.editor.formBuilderEnabled)
        this.applyKey(data.editor, 'showMissingSurvivorAlert', patch.editor.showMissingSurvivorAlert)
        this.applyKey(data.editor, 'allowContactDiscoveryAvatars', patch.editor.allowContactDiscoveryAvatars)
        this.applyKey(data.editor, 'contactDiscovery', patch.editor.contactDiscovery)
        this.applyKey(data.editor, 'interfaceLanguage', patch.editor.interfaceLanguage)
        this.applyKey(data.editor, 'trashAlertItems', patch.editor.trashAlertItems)
        this.applyKey(data.editor, 'trashAlertMiB', patch.editor.trashAlertMiB)
      }
      if (patch.ai) {
        data.ai = data.ai ?? {}
        this.applyKey(data.ai, 'anthropicApiKey', patch.ai.anthropicApiKey)
        this.applyKey(data.ai, 'openaiApiKey', patch.ai.openaiApiKey)
        this.applyKey(data.ai, 'openaiBaseUrl', patch.ai.openaiBaseUrl)
        this.applyKey(data.ai, 'ollamaUrl', patch.ai.ollamaUrl)
        this.applyKey(data.ai, 'internetAccessEnabled', patch.ai.internetAccessEnabled)
        this.applyKey(data.ai, 'dailyRequestLimit', patch.ai.dailyRequestLimit)
        this.applyKey(data.ai, 'fiveHourTokenLimit', patch.ai.fiveHourTokenLimit)
        this.applyKey(data.ai, 'weeklyTokenLimit', patch.ai.weeklyTokenLimit)
        this.applyKey(data.ai, 'profiles', patch.ai.profiles)
        this.applyKey(data.ai, 'defaultProfileId', patch.ai.defaultProfileId)
        this.applyKey(data.ai, 'backendProfiles', patch.ai.backendProfiles)
        this.applyKey(data.ai, 'assignments', patch.ai.assignments)
        if (Object.keys(data.ai).length === 0) {
          delete data.ai
        }
      }
      if (patch.updateCheck) {
        data.updateCheck = data.updateCheck ?? {}
        this.applyKey(data.updateCheck, 'url', patch.updateCheck.url)
        if (Object.keys(data.updateCheck).length === 0) {
          delete data.updateCheck
        }
      }
      if (patch.nextcloudBackups) {
        data.nextcloudBackups = data.nextcloudBackups ?? {}
        this.applyKey(data.nextcloudBackups, 'enabled', patch.nextcloudBackups.enabled)
        if (Object.keys(data.nextcloudBackups).length === 0) {
          delete data.nextcloudBackups
        }
      }
      if (patch.security?.proofOfWork) {
        data.security = data.security ?? {}
        data.security.proofOfWork = data.security.proofOfWork ?? {}
        const pow = patch.security.proofOfWork
        this.applyKey(data.security.proofOfWork, 'registerEnabled', pow.registerEnabled)
        this.applyKey(data.security.proofOfWork, 'registerDifficulty', pow.registerDifficulty)
        this.applyKey(data.security.proofOfWork, 'signInEnabled', pow.signInEnabled)
        this.applyKey(data.security.proofOfWork, 'signInMode', pow.signInMode)
        this.applyKey(data.security.proofOfWork, 'signInDifficulty', pow.signInDifficulty)
        this.applyKey(data.security.proofOfWork, 'signInAdaptiveThreshold', pow.signInAdaptiveThreshold)
        if (Object.keys(data.security.proofOfWork).length === 0) {
          delete data.security.proofOfWork
        }
        if (Object.keys(data.security).length === 0) {
          delete data.security
        }
      }
      if (patch.security?.websocketTraffic) {
        data.security = data.security ?? {}
        data.security.websocketTraffic = data.security.websocketTraffic ?? {}
        for (const key of Object.keys(SYNC_TRAFFIC_BOUNDS) as Array<keyof SyncTrafficLimits>) {
          this.applyKey(data.security.websocketTraffic, key, patch.security.websocketTraffic[key])
        }
        if (Object.keys(data.security.websocketTraffic).length === 0) {
          delete data.security.websocketTraffic
        }
        if (Object.keys(data.security).length === 0) {
          delete data.security
        }
      }
      if (patch.security?.rateLimit) {
        data.security = data.security ?? {}
        data.security.rateLimit = data.security.rateLimit ?? {}
        const rl = patch.security.rateLimit
        this.applyKey(data.security.rateLimit, 'enabled', rl.enabled)
        this.applyKey(data.security.rateLimit, 'windowSeconds', rl.windowSeconds)
        this.applyKey(data.security.rateLimit, 'loginMax', rl.loginMax)
        this.applyKey(data.security.rateLimit, 'registrationMax', rl.registrationMax)
        this.applyKey(data.security.rateLimit, 'userWindowSeconds', rl.userWindowSeconds)
        this.applyKey(data.security.rateLimit, 'userMax', rl.userMax)
        this.applyKey(data.security.rateLimit, 'adaptiveEscalation', rl.adaptiveEscalation)
        if (Object.keys(data.security.rateLimit).length === 0) {
          delete data.security.rateLimit
        }
        if (Object.keys(data.security).length === 0) {
          delete data.security
        }
      }
      if (patch.registration) {
        data.registration = data.registration ?? {}
        this.applyKey(data.registration, 'defaultRole', patch.registration.defaultRole)
        this.applyKey(data.registration, 'domainMode', patch.registration.domainMode)
        this.applyKey(data.registration, 'domainList', patch.registration.domainList)
        this.applyKey(data.registration, 'emailConfirmationEnabled', patch.registration.emailConfirmationEnabled)
        this.applyKey(data.registration, 'emailConfirmationGating', patch.registration.emailConfirmationGating)
        this.applyKey(data.registration, 'emailConfirmationSubject', patch.registration.emailConfirmationSubject)
        this.applyKey(data.registration, 'emailConfirmationBody', patch.registration.emailConfirmationBody)
        this.applyKey(data.registration, 'emailConfirmationBaseUrl', patch.registration.emailConfirmationBaseUrl)
        this.applyKey(data.registration, 'signupsPerIpMax', patch.registration.signupsPerIpMax)
        this.applyKey(data.registration, 'signupsPerIpWindowHours', patch.registration.signupsPerIpWindowHours)
        this.applyKey(data.registration, 'signupsPerWeekMax', patch.registration.signupsPerWeekMax)
        this.applyKey(data.registration, 'signupsPerDeviceMax', patch.registration.signupsPerDeviceMax)
        this.applyKey(data.registration, 'signupsPerDeviceWindowHours', patch.registration.signupsPerDeviceWindowHours)
        this.applyKey(data.registration, 'inviteOnly', patch.registration.inviteOnly)
        this.applyKey(data.registration, 'approvalRequired', patch.registration.approvalRequired)
        this.applyKey(data.registration, 'maxTotalAccounts', patch.registration.maxTotalAccounts)
        this.applyKey(data.registration, 'signupsOpenAt', patch.registration.signupsOpenAt)
        this.applyKey(data.registration, 'signupsCloseAt', patch.registration.signupsCloseAt)
        this.applyKey(data.registration, 'invitesPerUser', patch.registration.invitesPerUser)
        if (Object.keys(data.registration).length === 0) {
          delete data.registration
        }
      }
      if (patch.revisions) {
        data.revisions ??= {}
        for (const key of Object.keys(REVISION_POLICY_DEFAULTS) as Array<keyof typeof REVISION_POLICY_DEFAULTS>) {
          this.applyKey(data.revisions, key, patch.revisions[key])
        }
        for (const [id, limits] of Object.entries(patch.revisions.users ?? {})) {
          data.revisions.users ??= {}
          if (limits === null) {
            delete data.revisions.users[id]
          } else {
            const target = data.revisions.users[id] ?? {}
            for (const key of ['retentionDays', 'maxCountPerItem', 'maxCount', 'maxBytes'] as const) {
              this.applyKey(target, key, limits[key])
            }
            if (Object.keys(target).length) {
              data.revisions.users[id] = target
            } else {
              delete data.revisions.users[id]
            }
          }
        }
        if (data.revisions.users && !Object.keys(data.revisions.users).length) {
          delete data.revisions.users
        }
        if (!Object.keys(data.revisions).length) {
          delete data.revisions
        }
      }
      if (patch.logging) {
        data.logging = data.logging ?? {}
        this.applyKey(data.logging, 'level', patch.logging.level)
        if (Object.keys(data.logging).length === 0) {
          delete data.logging
        }
      }
      if (patch.emailDelivery) {
        if (data.emailDelivery?.relayConfigurationEncrypted || data.emailDelivery?.relayConfigurationManaged) {
          throw new Error(
            'Legacy SMTP settings cannot be changed after migration; update the encrypted relay profiles instead.',
          )
        }
        data.emailDelivery = data.emailDelivery ?? {}
        this.applyKey(data.emailDelivery, 'host', patch.emailDelivery.host)
        this.applyKey(data.emailDelivery, 'port', patch.emailDelivery.port)
        this.applyKey(data.emailDelivery, 'username', patch.emailDelivery.username)
        this.applyKey(data.emailDelivery, 'password', patch.emailDelivery.password)
        this.applyKey(data.emailDelivery, 'from', patch.emailDelivery.from)
        this.applyKey(data.emailDelivery, 'tlsMode', patch.emailDelivery.tlsMode)
        if (Object.keys(data.emailDelivery).length === 0) {
          delete data.emailDelivery
        }
      }
      if (patch.ocr) {
        data.ocr = data.ocr ?? {}
        this.applyKey(data.ocr, 'serverEnabled', patch.ocr.serverEnabled)
        this.applyKey(data.ocr, 'defaultLanguage', patch.ocr.defaultLanguage)
        this.applyKey(data.ocr, 'maxPages', patch.ocr.maxPages)
        this.applyKey(data.ocr, 'maxImageBytes', patch.ocr.maxImageBytes)
        this.applyKey(data.ocr, 'clientEnabled', patch.ocr.clientEnabled)
        this.applyKey(data.ocr, 'clientDefaultLanguage', patch.ocr.clientDefaultLanguage)
        if (Object.keys(data.ocr).length === 0) {
          delete data.ocr
        }
      }
      if (patch.workflows) {
        data.workflows = data.workflows ?? {}
        this.applyKey(data.workflows, 'enabled', patch.workflows.enabled)
        if (patch.workflows.publicUrl !== undefined) {
          this.applyKey(data.workflows, 'publicUrl', patch.workflows.publicUrl)
          // A deliberate write of the new field also cleans up the obsolete
          // proxy-era fields. Clearing removes the persisted override and
          // resumes the environment/default resolution chain.
          delete data.workflows.n8nUrl
          delete data.workflows.uiBasePath
          delete data.workflows.uiTokenTtlSeconds
        }
        if (Object.keys(data.workflows).length === 0) {
          delete data.workflows
        }
      }
      if (patch.plugins) {
        data.plugins = data.plugins ?? {}
        this.applyKey(data.plugins, 'repoUrl', patch.plugins.repoUrl)
        this.applyKey(data.plugins, 'sameOriginRendering', patch.plugins.sameOriginRendering)
        if (Object.keys(data.plugins).length === 0) {
          delete data.plugins
        }
      }
      if (patch.davBridge) {
        data.davBridge = data.davBridge ?? {}
        this.applyKey(data.davBridge, 'enabled', patch.davBridge.enabled)
        this.applyKey(data.davBridge, 'mode', patch.davBridge.mode)
        this.applyKey(data.davBridge, 'allowAllUsers', patch.davBridge.allowAllUsers)
        this.applyKey(data.davBridge, 'allowedPrivateOrigins', patch.davBridge.allowedPrivateOrigins)
        this.applyKey(data.davBridge, 'maxAccountsPerUser', patch.davBridge.maxAccountsPerUser)
        if (Object.keys(data.davBridge).length === 0) {
          delete data.davBridge
        }
      }
      result = data
    })

    return result
  }

  async updateUserEditorPolicy(userId: string, patch: UserEditorPolicyPatch): Promise<UserEditorPolicy> {
    if (!isEditorPolicyUserId(userId)) {
      throw new Error('Invalid editor policy user ID.')
    }
    let policy: UserEditorPolicy = {}
    await this.mutate((data) => {
      const users = (data.userEditorPolicies ??= {})
      policy = { ...users[userId] }
      for (const key of USER_EDITOR_POLICY_KEYS) {
        this.applyKey(policy, key, patch[key])
      }
      if (Object.keys(policy).length) {
        users[userId] = policy
      } else {
        delete users[userId]
      }
      if (!Object.keys(users).length) {
        delete data.userEditorPolicies
      }
    })
    return policy
  }

  private applyKey<T extends object, K extends keyof T>(section: T, key: K, value: T[K] | null | undefined): void {
    if (value === undefined) {
      return
    }
    if (value === null) {
      delete section[key]

      return
    }
    section[key] = value
  }

  private decryptAndValidateRelayConfiguration(envelope: EncryptedEmailDeliveryEnvelope): EmailRelayDeliveryConfig {
    const config = this.emailDeliveryCipher.decrypt<EmailRelayDeliveryConfig>(envelope)
    if (
      !config ||
      !Array.isArray(config.relays) ||
      !config.fallbackPolicy ||
      (config.fallbackPolicy.mode !== 'none' && config.fallbackPolicy.mode !== 'next-enabled')
    ) {
      throw new Error('Stored email relay configuration is invalid.')
    }
    orderedEnabledRelays(config)
    return config
  }

  private async mutate(mutator: (data: PersistedServerSettings) => void): Promise<void> {
    await this.store.update((current) => {
      const data = current ?? {}
      mutator(data)
      return data
    })
  }
}
