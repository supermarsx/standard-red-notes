import {
  resolveSyncTrafficLimits,
  SYNC_TRAFFIC_ENV,
  type SyncTrafficLimits,
} from '@standard-red-notes/websocket-gateway'
import { AssistantProviderConfig } from '../Assistant/providers/factory'
import {
  EMAIL_DELIVERY_TLS_MODES,
  type AccessPolicy,
  EmailDeliveryConfig as LegacyEmailDeliveryConfig,
  EmailDeliveryTlsMode,
  ResolvedEmailDeliveryConfig,
  emailDeliveryConfigurationError,
  isEmailDeliveryConfigured,
  resolveEmailDeliveryConfig as resolveSharedEmailDeliveryConfig,
  RevisionPolicySettings,
  RevisionPolicyLimits,
  revisionPolicyBaseline,
  effectiveRevisionPolicy,
} from '@standardrednotes/domain-core'
import { openAiCompatibleConfigured } from '../Assistant/providers/openaiAuth'
import {
  AssistantProfileAssignments,
  effectiveBackendProfiles,
  effectiveProfiles,
  MaskedAiProfile,
  MaskedBackendProfile,
  maskBackendProfiles,
  maskProfiles,
  PersistedAiProfile,
  PersistedBackendProfile,
  resolveAssignedProfileId,
  resolveEffectiveAssistantProfile,
  selectActiveProfile,
} from '../Assistant/profiles'
import {
  isEditorPolicyUserId,
  PERSISTED_LOG_LEVELS,
  PERSISTED_REGISTRATION_ASSIGNABLE_ROLES,
  PersistedServerSettings,
  SERVER_SETTINGS_BOUNDS,
  ServerSettingsPatch,
  ServerSettingsStore,
  UserEditorPolicy,
  UserEditorPolicyPatch,
} from './ServerSettingsStore'
import { validateWorkflowsPublicUrl } from '../Workflows/WorkflowsPublicUrl'
import {
  EmailRelayConfigurationView,
  EmailRelayWrite,
  relayConfigurationView,
} from '../EmailDelivery/RelayConfiguration'
import { EmailDeliveryConfig as EmailRelayDeliveryConfig } from '../EmailDelivery/Types'
import { effectiveInstanceBranding, type BrandingSettings, type InstanceBranding } from './InstanceBranding'

/**
 * Standard Red Notes: the single read path for runtime-configurable server
 * settings. PRECEDENCE (documented contract): persisted (admin-set via
 * PUT /v1/admin/server-settings) WINS over env; env is the fallback; hardcoded
 * defaults apply last.
 *
 * Every `resolve*` method re-reads the persisted store, so consumers that call
 * through here per request/use pick up admin changes WITHOUT a restart. The
 * env baseline is captured once at boot (env vars cannot change mid-process
 * anyway).
 */

export type ServerSettingSource = 'persisted' | 'env' | 'default'

const resolveWorkflowsPublicUrlCandidate = (
  persistedValue: unknown,
  envValue: unknown,
): { publicUrl: string | null; source: ServerSettingSource } => {
  for (const [candidate, source] of [
    [persistedValue, 'persisted'],
    [envValue, 'env'],
  ] as const) {
    const result = validateWorkflowsPublicUrl(candidate)
    if (result.valid) {
      return { publicUrl: result.url, source }
    }
  }

  return { publicUrl: null, source: 'default' }
}

export interface EnvSettingsBaseline {
  revisions?: RevisionPolicyLimits
  /** The env-derived assistant provider config (ASSISTANT_* vars). */
  assistant: AssistantProviderConfig
  /** ASSISTANT_DAILY_REQUEST_LIMIT; undefined when the env var is unset. */
  assistantDailyRequestLimit?: number
  /** ASSISTANT_5H_TOKEN_LIMIT; undefined when unset. 0 = unlimited. */
  assistantFiveHourTokenLimit?: number
  /** ASSISTANT_WEEKLY_TOKEN_LIMIT; undefined when unset. 0 = unlimited. */
  assistantWeeklyTokenLimit?: number
  /** UPDATE_CHECK_URL; undefined when unset. */
  updateCheckUrl?: string
  /**
   * NEXTCLOUD_BACKUPS_ENABLED as visible to the gateway process; undefined when
   * unset. In the single-container image every service shares the container
   * environment, so the gateway sees the same operator env the auth service
   * reads. Enforcement of the gate stays auth-side (see the auth package's
   * TriggerNextcloudBackupForAllUsers, which reads the SAME persisted overlay
   * file via SERVER_SETTINGS_PATH); this value only feeds the admin view.
   */
  nextcloudBackupsEnabled?: boolean
  /**
   * Standard Red Notes: PROOF-OF-WORK anti-bot env baseline (PROOF_OF_WORK_*).
   * The gateway PERSISTS + VIEWS these; the auth server ENFORCES them by reading
   * the same overlay file. undefined = env var unset (falls through to default).
   */
  proofOfWorkRegisterEnabled?: boolean
  proofOfWorkRegisterDifficulty?: number
  proofOfWorkSignInEnabled?: boolean
  proofOfWorkSignInMode?: 'always' | 'adaptive'
  proofOfWorkSignInDifficulty?: number
  proofOfWorkSignInAdaptiveThreshold?: number
  /**
   * Standard Red Notes: RATE-LIMIT env baseline (RATE_LIMIT_*). Unlike PoW/
   * registration these are enforced BY the gateway (RateLimitMiddleware). The
   * resolver merges persisted admin values over these, over the hardcoded safe
   * defaults. undefined = env var unset (falls through to default).
   */
  rateLimitEnabled?: boolean
  rateLimitWindowSeconds?: number
  rateLimitLoginMax?: number
  rateLimitRegistrationMax?: number
  rateLimitUserWindowSeconds?: number
  rateLimitUserMax?: number
  rateLimitAdaptiveEscalation?: boolean
  /**
   * Standard Red Notes: REGISTRATION policy env baseline (REGISTRATION_DEFAULT_ROLE
   * / REGISTRATION_DOMAIN_MODE / REGISTRATION_DOMAINS). The gateway PERSISTS +
   * VIEWS these; the auth server ENFORCES them by reading the same overlay file.
   * undefined = env var unset (falls through to default).
   */
  registrationDefaultRole?: string
  registrationDomainMode?: RegistrationDomainMode
  registrationDomains?: string[]
  /**
   * Standard Red Notes: EMAIL CONFIRMATION env baseline. The gateway persists +
   * views these; the auth server reads the SAME overlay and enforces them.
   * undefined = env var unset (falls through to default).
   */
  registrationEmailConfirmationEnabled?: boolean
  registrationEmailConfirmationGating?: EmailConfirmationGatingMode
  registrationEmailConfirmationSubject?: string
  registrationEmailConfirmationBody?: string
  registrationEmailConfirmationBaseUrl?: string
  /**
   * Standard Red Notes: SIGNUP-CAP env baseline (REGISTRATION_SIGNUPS_PER_*). The
   * gateway persists + views these; the AUTH server reads the SAME overlay and
   * ENFORCES the caps. undefined = env var unset (falls through to default).
   */
  registrationSignupsPerIpMax?: number
  registrationSignupsPerIpWindowHours?: number
  registrationSignupsPerWeekMax?: number
  registrationSignupsPerDeviceMax?: number
  registrationSignupsPerDeviceWindowHours?: number
  /**
   * Standard Red Notes: INVITE-URL signup control + extended capabilities env
   * baseline (REGISTRATION_INVITE_ONLY / _APPROVAL_REQUIRED / _MAX_TOTAL_ACCOUNTS
   * / _SIGNUPS_OPEN_AT / _SIGNUPS_CLOSE_AT / _INVITES_PER_USER). The gateway
   * persists + views these; the AUTH server reads the SAME overlay and enforces
   * them. undefined = env var unset (falls through to default).
   */
  registrationInviteOnly?: boolean
  registrationApprovalRequired?: boolean
  registrationMaxTotalAccounts?: number
  registrationSignupsOpenAt?: string | null
  registrationSignupsCloseAt?: string | null
  registrationInvitesPerUser?: number
  /**
   * Standard Red Notes: RUNTIME LOG VERBOSITY env baseline (LOG_LEVEL). The
   * gateway persists + views `logging.level`; shared pollers apply the effective
   * level to every deployed logger. undefined = env var unset (falls through to
   * 'info').
   */
  logLevel?: string
  /** Shared SMTP baseline. Persisted emailDelivery fields override this per key. */
  emailDelivery?: LegacyEmailDeliveryConfig
  /**
   * Standard Red Notes: OCR env baseline. serverEnabled/defaultLanguage/maxPages/
   * maxImageBytes drive the SERVER-side /v1/ocr endpoint (gateway-enforced,
   * runtime). clientEnabled/clientDefaultLanguage mirror the BROWSER-OCR
   * OCR_ENABLED / OCR_DEFAULT_LANGUAGE (in the single-container image the gateway
   * shares the operator env, so it reads them as the baseline). undefined = unset.
   */
  ocrServerEnabled?: boolean
  ocrDefaultLanguage?: string
  ocrMaxPages?: number
  ocrMaxImageBytes?: number
  ocrClientEnabled?: boolean
  ocrClientDefaultLanguage?: string
  /** Standard Red Notes: WORKFLOWS discovery env baseline. */
  workflowsEnabled?: boolean
  workflowsPublicUrl?: string
  /** @deprecated Presence is surfaced for migration only; values are never resolved. */
  workflowsLegacyConfigurationPresent?: boolean
  /**
   * Standard Red Notes: PLUGINS repo base URL env baseline (PLUGINS_REPO_URL).
   * Enforced ENTIRELY by the gateway (PluginsController fetches the repo server-
   * side and returns it to the client SAME-ORIGIN). undefined = env var unset
   * (falls through to the hardcoded Standard Notes default).
   */
  pluginsRepoUrl?: string
  /**
   * Standard Red Notes: PLUGINS same-origin component RENDERING opt-in
   * (PLUGINS_SAME_ORIGIN_RENDERING). Default OFF. When on, the gateway serves a
   * trusted-repo plugin component SAME-ORIGIN so its iframe renders under the
   * strict CSP `frame-src 'self'`. undefined = env var unset (falls through to
   * the hardcoded default, OFF).
   */
  pluginsSameOriginRendering?: boolean
}

export type RegistrationDomainMode = 'off' | 'allowlist' | 'blocklist'

export type EmailConfirmationGatingMode = 'block_signin' | 'warn'

export const EMAIL_CONFIRMATION_GATING_MODES: EmailConfirmationGatingMode[] = ['block_signin', 'warn']

/**
 * Default confirmation-email templates. MUST match the auth server's
 * DEFAULT_EMAIL_CONFIRMATION_* (RegistrationConfig.ts) so the admin VIEW matches
 * what auth will actually send when no override is persisted.
 */
export const DEFAULT_EMAIL_CONFIRMATION_SUBJECT = 'Confirm your email address'
export const DEFAULT_EMAIL_CONFIRMATION_BODY =
  'Welcome! Please confirm your email address by opening the link below:\n\n' +
  '{{confirmation_url}}\n\n' +
  'This link expires in 24 hours. If you did not create this account you can ignore this email.'

/** Default-role choices a NEW signup may be given (never the admin role). */
export const REGISTRATION_ASSIGNABLE_ROLES: string[] = [...PERSISTED_REGISTRATION_ASSIGNABLE_ROLES]

export interface ResolvedRegistrationConfig {
  defaultRole: string
  domainMode: RegistrationDomainMode
  domainList: string[]
  emailConfirmationEnabled: boolean
  emailConfirmationGating: EmailConfirmationGatingMode
  emailConfirmationSubject: string
  emailConfirmationBody: string
  emailConfirmationBaseUrl: string
  /**
   * Standard Red Notes: SIGNUP CAPS (resolved + clamped). Caps of 0 = unlimited;
   * windows are in hours. The auth server enforces these; the gateway view
   * carries them so the admin pane can show the effective values.
   */
  signupsPerIpMax: number
  signupsPerIpWindowHours: number
  signupsPerWeekMax: number
  signupsPerDeviceMax: number
  signupsPerDeviceWindowHours: number
  /**
   * Standard Red Notes: INVITE-URL signup control + extended capabilities
   * (resolved). All default OFF/unlimited so a stock deploy is unchanged. The
   * auth server enforces these; the gateway view carries them for the admin pane.
   * signupsOpenAt/CloseAt are ISO-8601 instants or null (open-ended on that side).
   */
  inviteOnly: boolean
  approvalRequired: boolean
  maxTotalAccounts: number
  signupsOpenAt: string | null
  signupsCloseAt: string | null
  invitesPerUser: number
}

/** Hardcoded registration defaults (apply last, after persisted then env). */
const REGISTRATION_DEFAULTS: ResolvedRegistrationConfig = {
  defaultRole: 'CORE_USER',
  domainMode: 'off',
  domainList: [],
  emailConfirmationEnabled: false,
  emailConfirmationGating: 'block_signin',
  emailConfirmationSubject: DEFAULT_EMAIL_CONFIRMATION_SUBJECT,
  emailConfirmationBody: DEFAULT_EMAIL_CONFIRMATION_BODY,
  emailConfirmationBaseUrl: '',
  // Caps default to unlimited (0) so a stock deploy is unchanged until an admin
  // opts in; windows default to 24h.
  signupsPerIpMax: 0,
  signupsPerIpWindowHours: 24,
  signupsPerWeekMax: 0,
  signupsPerDeviceMax: 0,
  signupsPerDeviceWindowHours: 24,
  // Invite-URL signup control + extended capabilities: all OFF/unlimited so a
  // stock deploy behaves exactly as before until an admin opts in.
  inviteOnly: false,
  approvalRequired: false,
  maxTotalAccounts: 0,
  signupsOpenAt: null,
  signupsCloseAt: null,
  invitesPerUser: 0,
}

/**
 * Standard Red Notes: the winston log levels an admin may select for the runtime
 * log-verbosity control. A persisted/env value outside this set is ignored so a
 * bad value can never leave the logger in an invalid state — the resolver falls
 * through to the next candidate (env then 'info').
 */
export const LOG_LEVELS: string[] = [...PERSISTED_LOG_LEVELS]

/** Hardcoded default log level (applies last, after persisted then env). */
export const DEFAULT_LOG_LEVEL = 'info'

const validLogLevel = (value: string | undefined): string | undefined => {
  return typeof value === 'string' && LOG_LEVELS.includes(value.trim()) ? value.trim() : undefined
}

/**
 * The fully-resolved PoW config (persisted -> env -> default), every field
 * populated. Mirrors the persisted contract the auth server reads.
 */
export interface ResolvedProofOfWorkConfig {
  registerEnabled: boolean
  registerDifficulty: number
  signInEnabled: boolean
  signInMode: 'always' | 'adaptive'
  signInDifficulty: number
  signInAdaptiveThreshold: number
}

/**
 * Hardcoded PoW defaults (apply last, after persisted then env). Both scopes
 * default to DISABLED so this admin view matches the auth server's enforcement
 * default (see auth Container): a stock deploy requires no proof and can never
 * lock out a client that attaches none. An admin opts in per scope.
 */
const PROOF_OF_WORK_DEFAULTS: ResolvedProofOfWorkConfig = {
  registerEnabled: false,
  registerDifficulty: 12,
  signInEnabled: false,
  signInMode: 'adaptive',
  signInDifficulty: 16,
  signInAdaptiveThreshold: 3,
}

/**
 * The fully-resolved RATE-LIMIT config (persisted -> env -> default). Consumed by
 * the gateway RateLimitMiddleware per request.
 */
export interface ResolvedRateLimitConfig {
  enabled: boolean
  windowSeconds: number
  loginMax: number
  registrationMax: number
  userWindowSeconds: number
  userMax: number
  adaptiveEscalation: boolean
}

/**
 * Hardcoded RATE-LIMIT defaults (apply last). These EXACTLY reproduce the
 * historical hardcoded behavior (window 60s, login 10, registration 5) so a
 * stock deploy is unchanged until an admin edits. The per-user tier is OFF by
 * default (userMax 0), and adaptive escalation is off.
 */
const RATE_LIMIT_DEFAULTS: ResolvedRateLimitConfig = {
  enabled: true,
  windowSeconds: 60,
  loginMax: 10,
  registrationMax: 5,
  userWindowSeconds: 60,
  userMax: 0,
  adaptiveEscalation: false,
}

/**
 * The fully-resolved OCR config (persisted → env → default). serverEnabled +
 * defaultLanguage + bounds drive the gateway's server-side OCR endpoint;
 * clientEnabled + clientDefaultLanguage are the browser-OCR intent surfaced via
 * GET /v1/ocr/config.
 */
export interface ResolvedOcrConfig {
  serverEnabled: boolean
  defaultLanguage: string
  maxPages: number
  maxImageBytes: number
  clientEnabled: boolean
  clientDefaultLanguage: string
}

/**
 * Hardcoded OCR defaults (apply last). These EXACTLY reproduce the historical
 * hardcoded behavior (server OCR + browser OCR both OFF, language 'eng', 50 pages,
 * 12 MiB per page image) so a stock deploy is unchanged until an admin edits.
 */
const OCR_DEFAULTS: ResolvedOcrConfig = {
  serverEnabled: false,
  defaultLanguage: 'eng',
  maxPages: 50,
  maxImageBytes: 12 * 1024 * 1024,
  clientEnabled: false,
  clientDefaultLanguage: 'eng',
}

/** The fully-resolved WORKFLOWS (n8n) config (persisted → env → default). */
export interface ResolvedWorkflowsConfig {
  enabled: boolean
  publicUrl: string | null
  /** True when ignored proxy-era config remains and should be migrated. */
  legacyConfigurationPresent: boolean
}

/**
 * Safe defaults: discovery off and no browser-facing n8n URL.
 */
const WORKFLOWS_DEFAULTS: ResolvedWorkflowsConfig = {
  enabled: false,
  publicUrl: null,
  legacyConfigurationPresent: false,
}

/**
 * Standard Red Notes: the hardcoded PLUGINS repo base URL (applies last, after
 * persisted then env). This is the current Standard Notes plugins CDN directory;
 * the index is fetched at `<base>/packages.json`. Keeping this as the default
 * means a stock deploy behaves EXACTLY like upstream (the browse-plugins gallery
 * still lists the Standard Notes plugins) until an admin points it elsewhere.
 * NOTE: it is a directory URL WITHOUT a trailing slash and WITHOUT packages.json.
 */
export const DEFAULT_PLUGINS_REPO_URL = 'https://raw.githubusercontent.com/standardnotes/plugins/main/cdn/dist'

/**
 * Standard Red Notes: same-origin component RENDERING is OFF by default. Serving
 * third-party plugin code from the SN origin (so its iframe satisfies the strict
 * CSP `frame-src 'self'`) is a real trust decision, so an admin must opt in. When
 * OFF the behavior is exactly as before: the installed component keeps its
 * external `hosted_url` and its iframe is blocked by the CSP.
 */
export const DEFAULT_PLUGINS_SAME_ORIGIN_RENDERING = false

/**
 * Validate + normalize a plugins repo BASE url. Must be an http(s) absolute URL;
 * a trailing slash is stripped so `<base>/packages.json` composes cleanly. A
 * value that does not parse or is not http(s) returns undefined so the caller
 * falls through to env/default — a bad overlay can never poison the proxy.
 */
export const normalizePluginsRepoUrl = (value: string | undefined): string | undefined => {
  if (typeof value !== 'string' || value.trim().length === 0) {
    return undefined
  }
  try {
    const parsed = new URL(value.trim())
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return undefined
    }
  } catch {
    return undefined
  }

  return value.trim().replace(/\/+$/, '')
}

/**
 * The tesseract language alphabet (e.g. 'eng', 'eng+deu', 'chi_sim'). A persisted/
 * env value that does not match is ignored so a bad code can never poison the OCR
 * worker or the browser-OCR download path — the caller falls through to default.
 */
const OCR_LANGUAGE_PATTERN = /^[a-zA-Z]{2,}([_+][a-zA-Z]{2,})*$/
const validOcrLanguage = (value: string | undefined): string | undefined => {
  return typeof value === 'string' && OCR_LANGUAGE_PATTERN.test(value.trim()) ? value.trim() : undefined
}

/**
 * Standard Red Notes: normalize a signup-window datetime candidate to a canonical
 * ISO-8601 string, or null. A parseable date returns its `toISOString()` (UTC);
 * anything unparseable/empty returns null so a bad persisted/env value can never
 * wedge signups shut — the resolver falls through to the next candidate, then to
 * the default (null = open-ended on that side).
 */
const normalizeSignupWindowAt = (value: string | null | undefined): string | null => {
  if (typeof value !== 'string' || value.trim().length === 0) {
    return null
  }
  const ms = Date.parse(value.trim())
  if (Number.isNaN(ms)) {
    return null
  }

  return new Date(ms).toISOString()
}

/** Clamp an integer-ish overlay/env value into [min, max]; undefined passes through. */
const boundedInt = (value: number | undefined, min: number, max: number): number | undefined => {
  if (value === undefined || typeof value !== 'number' || !Number.isFinite(value)) {
    return undefined
  }
  const int = Math.floor(value)
  if (int < min) {
    return min
  }
  if (int > max) {
    return max
  }

  return int
}

/**
 * Normalizes a registration domain list the same way the auth server does
 * (lowercase, trim, strip a leading '@'/'.', drop empties, de-dupe) so the admin
 * VIEW matches exactly what auth will enforce.
 */
export const normalizeRegistrationDomains = (list: string[]): string[] => {
  const seen = new Set<string>()
  const result: string[] = []
  for (const raw of list) {
    if (typeof raw !== 'string') {
      continue
    }
    const normalized = raw
      .trim()
      .toLowerCase()
      .replace(/^[@.]+/, '')
    if (normalized.length === 0 || seen.has(normalized)) {
      continue
    }
    seen.add(normalized)
    result.push(normalized)
  }

  return result
}

/** The masked admin view returned by GET/PUT /v1/admin/server-settings. */
export interface ServerSettingsView {
  settings: {
    revisions: RevisionPolicyLimits & { users: NonNullable<RevisionPolicySettings['users']> }
    ai: {
      internetAccessEnabled: boolean | null
      anthropicConfigured: boolean
      openaiConfigured: boolean
      openaiBaseUrl: string | null
      ollamaUrl: string | null
      dailyRequestLimit: number | null
      /** Per-user rolling-window TOKEN limits (0/unset = unlimited). */
      fiveHourTokenLimit: number | null
      weeklyTokenLimit: number | null
      subscriptionMode: string | null
      /** Masked named profiles (secrets replaced by keyConfigured booleans). */
      profiles: MaskedAiProfile[]
      /** Id of the active/default profile, or null when none is set. */
      defaultProfileId: string | null
      /** Masked backend (provider/connection) profiles the profiles reference. */
      backendProfiles: MaskedBackendProfile[]
      /** Assistant-profile assignments (user/role -> profile id). */
      assignments: AssistantProfileAssignments
    }
    updateCheck: { url: string | null }
    nextcloudBackups: { enabled: boolean }
    security: {
      proofOfWork: ResolvedProofOfWorkConfig
      rateLimit: ResolvedRateLimitConfig
      websocketTraffic: SyncTrafficLimits
    }
    registration: ResolvedRegistrationConfig & {
      assignableRoles: string[]
      gatingModes: EmailConfirmationGatingMode[]
    }
    /**
     * Standard Red Notes: runtime log verbosity — the effective level plus the
     * selectable level set (for the admin dropdown).
     */
    logging: { level: string; levels: string[] }
    emailDelivery: {
      host: string
      port: number
      username: string | null
      passwordConfigured: boolean
      from: string
      tlsMode: EmailDeliveryTlsMode
      tlsModes: EmailDeliveryTlsMode[]
      configured: boolean
    }
    ocr: ResolvedOcrConfig
    workflows: ResolvedWorkflowsConfig
    /**
     * Standard Red Notes: the effective plugins repo base URL + the same-origin
     * component-rendering opt-in.
     */
    plugins: { repoUrl: string; sameOriginRendering: boolean }
  }
  sources: Record<string, ServerSettingSource>
}

export class ServerSettingsResolver {
  constructor(
    private readonly store: ServerSettingsStore,
    private readonly envBaseline: EnvSettingsBaseline,
  ) {}

  /** Pass-through so route handlers only need the resolver injected. */
  async applyPatch(patch: ServerSettingsPatch): Promise<void> {
    await this.store.update(patch)
  }

  async readAccessPolicies(): Promise<{ policies: AccessPolicy[]; configured: boolean }> {
    // Never present a broken overlay to an administrator as an empty list.
    const { accessPolicies } = await this.store.read()
    return { policies: accessPolicies ?? [], configured: this.store.accessPoliciesConfigured }
  }

  async replaceAccessPolicies(policies: AccessPolicy[], previous: AccessPolicy[]) {
    return this.store.replaceAccessPolicies(policies, previous)
  }

  async resolveBranding(): Promise<InstanceBranding> {
    return effectiveInstanceBranding((await this.safeRead()).branding)
  }

  async replaceBranding(branding: BrandingSettings): Promise<InstanceBranding> {
    return effectiveInstanceBranding((await this.store.update({ branding })).branding)
  }

  async resolveEditorPolicy(): Promise<NonNullable<PersistedServerSettings['editor']>> {
    return (await this.safeRead()).editor ?? {}
  }

  async readUserEditorPolicy(userId?: string, strict = false) {
    const data = strict ? await this.store.read() : await this.safeRead()
    const override = userId && isEditorPolicyUserId(userId) ? data.userEditorPolicies?.[userId] : undefined
    return { server: data.editor ?? {}, override: override ?? {} }
  }

  async setUserEditorPolicy(userId: string, patch: UserEditorPolicyPatch): Promise<UserEditorPolicy> {
    return this.store.updateUserEditorPolicy(userId, patch)
  }

  /**
   * The effective assistant provider config: env baseline with the persisted
   * overlay applied on top. Re-read per call so key/URL/limit changes take
   * effect on the next request without a restart.
   */
  async resolveAssistantConfig(): Promise<AssistantProviderConfig> {
    const persisted = await this.safeRead()
    const ai = persisted.ai ?? {}

    return {
      ...this.envBaseline.assistant,
      ...(ai.anthropicApiKey !== undefined ? { anthropicApiKey: ai.anthropicApiKey } : {}),
      ...(ai.openaiApiKey !== undefined ? { openaiApiKey: ai.openaiApiKey } : {}),
      ...(ai.openaiBaseUrl !== undefined ? { openaiBaseURL: ai.openaiBaseUrl } : {}),
      ...(ai.ollamaUrl !== undefined ? { ollamaUrl: ai.ollamaUrl } : {}),
    }
  }

  /**
   * Effective outbound-email config, re-read on every call so gateway sends and
   * auth (through the shared file) observe admin changes without a restart.
   * An optional patch is applied in memory for controller-side validation.
   */
  async resolveEmailDeliveryConfig(patch?: ServerSettingsPatch['emailDelivery']): Promise<ResolvedEmailDeliveryConfig> {
    const persisted = await this.safeRead()
    const emailDelivery = { ...(persisted.emailDelivery ?? {}) }
    if (patch) {
      for (const key of ['host', 'port', 'username', 'password', 'from', 'tlsMode'] as const) {
        const value = patch[key]
        if (value === null) {
          delete emailDelivery[key]
        } else if (value !== undefined) {
          emailDelivery[key] = value as never
        }
      }
    }

    return resolveSharedEmailDeliveryConfig(emailDelivery, this.envBaseline.emailDelivery)
  }

  async validateEmailDeliveryPatch(patch: ServerSettingsPatch['emailDelivery']): Promise<string | undefined> {
    const config = await this.resolveEmailDeliveryConfig(patch)
    const entirelyUnconfigured =
      config.host === '' && config.from === '' && config.username === undefined && config.password === undefined

    return entirelyUnconfigured ? undefined : emailDeliveryConfigurationError(config)
  }

  /**
   * Full internal relay configuration. Explicit encrypted profiles win; a
   * valid legacy SMTP singleton is synthesized until the first profile write
   * migrates it into the encrypted envelope.
   */
  async resolveEmailRelayConfiguration(): Promise<EmailRelayDeliveryConfig> {
    const persisted = await this.store.readEmailRelayConfiguration()
    if (persisted) {
      return persisted
    }
    if (await this.store.isEmailRelayConfigurationManaged()) {
      return { relays: [], fallbackPolicy: { mode: 'none' } }
    }

    const legacy = await this.resolveEmailDeliveryConfig()
    if (!isEmailDeliveryConfigured(legacy)) {
      return { relays: [], fallbackPolicy: { mode: 'next-enabled' } }
    }

    return {
      relays: [
        {
          id: 'legacy-smtp',
          name: 'SMTP',
          kind: 'smtp',
          enabled: true,
          priority: 0,
          from: legacy.from,
          rateLimit: { max: 0, windowSeconds: 60 },
          host: legacy.host,
          port: legacy.port,
          ...(legacy.username ? { username: legacy.username } : {}),
          ...(legacy.password ? { password: legacy.password } : {}),
          tlsMode: legacy.tlsMode,
        },
      ],
      fallbackPolicy: { mode: 'none' },
    }
  }

  /** Redacted admin projection; relay credentials never cross this boundary. */
  async viewEmailRelayConfiguration(): Promise<EmailRelayConfigurationView> {
    return relayConfigurationView(await this.resolveEmailRelayConfiguration())
  }

  /**
   * Applies the exact control-plane write contract. Missing credential fields
   * preserve values, explicit null clears, and legacy SMTP is migrated on the
   * first successful write.
   */
  async applyEmailRelayConfiguration(input: {
    relays: EmailRelayWrite[]
    fallbackPolicy: EmailRelayDeliveryConfig['fallbackPolicy']
  }): Promise<EmailRelayConfigurationView> {
    const current = await this.resolveEmailRelayConfiguration()
    const updated = await this.store.updateEmailRelayConfiguration(input, current)
    return relayConfigurationView(updated)
  }

  /**
   * The effective named-profile set + default id: explicit persisted profiles
   * win; otherwise the effective legacy single-provider config is mapped into
   * synthesized default profiles (back-compat). Re-read per call.
   */
  async resolveAssistantProfiles(): Promise<{ profiles: PersistedAiProfile[]; defaultProfileId: string | undefined }> {
    const persisted = await this.safeRead()
    const legacyConfig = await this.resolveAssistantConfig()

    return effectiveProfiles(persisted.ai?.profiles, persisted.ai?.defaultProfileId, legacyConfig)
  }

  /**
   * The RAW persisted profiles (not legacy-mapped). Used by the settings PUT
   * validator to preserve a profile's write-only key when the UI resubmits the
   * profile without resending its secret.
   */
  async getPersistedAiProfiles(): Promise<PersistedAiProfile[] | undefined> {
    return (await this.safeRead()).ai?.profiles
  }

  /**
   * The effective backend-profile set: explicit persisted backend profiles win;
   * otherwise they are synthesized from the effective assistant profiles so an
   * embedded-only (legacy) deployment resolves unchanged. Re-read per call.
   */
  async resolveBackendProfiles(): Promise<PersistedBackendProfile[]> {
    const persisted = await this.safeRead()
    const { profiles } = await this.resolveAssistantProfiles()

    return effectiveBackendProfiles(persisted.ai?.backendProfiles, profiles)
  }

  /**
   * The RAW persisted backend profiles (not synthesized). Used by the settings
   * PUT validator to preserve a backend's write-only key on resubmit.
   */
  async getPersistedBackendProfiles(): Promise<PersistedBackendProfile[] | undefined> {
    return (await this.safeRead()).ai?.backendProfiles
  }

  /** The persisted assistant-profile assignments (user/role -> profile id). */
  async resolveAssignments(): Promise<AssistantProfileAssignments | undefined> {
    return (await this.safeRead()).ai?.assignments
  }

  /**
   * Selects the active profile for a request and merges its referenced backend
   * profile (provider/connection/credential) on top. When `principal` is given,
   * the effective DEFAULT is resolved from the assignments with precedence
   * USER > ROLE > server default (an explicit `requestedId` from the client still
   * wins over that default, mirroring the pre-existing selection behavior).
   */
  async resolveActiveProfile(
    requestedId?: string,
    principal?: { userIdentifiers?: string[]; roleNames?: string[] },
  ): Promise<PersistedAiProfile | undefined> {
    const { profiles, defaultProfileId } = await this.resolveAssistantProfiles()
    const backendProfiles = effectiveBackendProfiles((await this.safeRead()).ai?.backendProfiles, profiles)

    const effectiveDefaultId = principal
      ? resolveAssignedProfileId(
          await this.resolveAssignments(),
          defaultProfileId,
          principal.userIdentifiers ?? [],
          principal.roleNames ?? [],
          profiles,
        )
      : defaultProfileId

    const selected = selectActiveProfile(profiles, effectiveDefaultId, requestedId)

    return selected ? resolveEffectiveAssistantProfile(selected, backendProfiles) : undefined
  }

  /** Effective global daily AI request ceiling. 0 = unlimited (the default). */
  async resolveAssistantInternetAccessEnabled(): Promise<boolean> {
    // A corrupt/unreadable policy must never silently lift an operator lockdown.
    const persisted = await this.store.read()
    return persisted.ai?.internetAccessEnabled ?? true
  }

  async resolveAssistantDailyRequestLimit(): Promise<number> {
    const persisted = await this.safeRead()

    return persisted.ai?.dailyRequestLimit ?? this.envBaseline.assistantDailyRequestLimit ?? 0
  }

  /**
   * Effective per-user rolling-window TOKEN limits. Persisted admin values win
   * over the ASSISTANT_5H_TOKEN_LIMIT / ASSISTANT_WEEKLY_TOKEN_LIMIT env vars;
   * 0 (the default) means the window is unlimited. Re-read per request.
   */
  async resolveAssistantTokenLimits(): Promise<{ fiveHour: number; weekly: number }> {
    const persisted = (await this.safeRead()).ai ?? {}

    return {
      fiveHour: persisted.fiveHourTokenLimit ?? this.envBaseline.assistantFiveHourTokenLimit ?? 0,
      weekly: persisted.weeklyTokenLimit ?? this.envBaseline.assistantWeeklyTokenLimit ?? 0,
    }
  }

  /** Effective UPDATE_CHECK_URL; undefined = feature not configured. */
  async resolveUpdateCheckUrl(): Promise<string | undefined> {
    const persisted = await this.safeRead()

    return persisted.updateCheck?.url ?? this.envBaseline.updateCheckUrl
  }

  /**
   * The effective PLUGINS repo BASE url: persisted admin value wins over the
   * PLUGINS_REPO_URL env baseline, which falls back to the hardcoded Standard
   * Notes default. Re-read per call so an admin change takes effect on the next
   * fetch without a restart. Every candidate is validated/normalized (http(s),
   * trailing slash stripped) so a bad value can never poison the proxy — it
   * simply falls through to the next candidate, and ALWAYS resolves to a valid
   * base (never undefined), so the browse-plugins gallery keeps working.
   */
  async resolvePluginsRepoUrl(): Promise<string> {
    const persisted = await this.safeRead()

    return (
      normalizePluginsRepoUrl(persisted.plugins?.repoUrl) ??
      normalizePluginsRepoUrl(this.envBaseline.pluginsRepoUrl) ??
      DEFAULT_PLUGINS_REPO_URL
    )
  }

  /**
   * The effective PLUGINS same-origin RENDERING opt-in: persisted admin value wins
   * over the PLUGINS_SAME_ORIGIN_RENDERING env baseline, which falls back to the
   * hardcoded default (OFF). Re-read per call so an admin toggle takes effect on
   * the next request without a restart. Default OFF keeps a stock deploy behaving
   * exactly as before (external hosted_url, blocked by CSP).
   */
  async resolvePluginsSameOriginRendering(): Promise<boolean> {
    const persisted = await this.safeRead()
    const value = persisted.plugins?.sameOriginRendering

    return typeof value === 'boolean'
      ? value
      : (this.envBaseline.pluginsSameOriginRendering ?? DEFAULT_PLUGINS_SAME_ORIGIN_RENDERING)
  }

  /** Effective Nextcloud-backups master gate (gateway-side VIEW; default OFF). */
  async resolveNextcloudBackupsEnabled(): Promise<boolean> {
    const persisted = await this.safeRead()

    return persisted.nextcloudBackups?.enabled ?? this.envBaseline.nextcloudBackupsEnabled ?? false
  }

  /**
   * The effective PROOF-OF-WORK anti-bot config: persisted admin values win over
   * the PROOF_OF_WORK_* env baseline, which falls back to hardcoded defaults.
   * Re-read per call so admin changes take effect without a restart. NOTE: the
   * gateway does not enforce PoW — the auth server reads the same persisted
   * overlay and gates register/sign-in; this method feeds the admin view.
   */
  async resolveProofOfWorkConfig(): Promise<ResolvedProofOfWorkConfig> {
    const pow = (await this.safeRead()).security?.proofOfWork ?? {}
    const env = this.envBaseline

    return {
      registerEnabled: pow.registerEnabled ?? env.proofOfWorkRegisterEnabled ?? PROOF_OF_WORK_DEFAULTS.registerEnabled,
      registerDifficulty:
        pow.registerDifficulty ?? env.proofOfWorkRegisterDifficulty ?? PROOF_OF_WORK_DEFAULTS.registerDifficulty,
      signInEnabled: pow.signInEnabled ?? env.proofOfWorkSignInEnabled ?? PROOF_OF_WORK_DEFAULTS.signInEnabled,
      signInMode: pow.signInMode ?? env.proofOfWorkSignInMode ?? PROOF_OF_WORK_DEFAULTS.signInMode,
      signInDifficulty:
        pow.signInDifficulty ?? env.proofOfWorkSignInDifficulty ?? PROOF_OF_WORK_DEFAULTS.signInDifficulty,
      signInAdaptiveThreshold:
        pow.signInAdaptiveThreshold ??
        env.proofOfWorkSignInAdaptiveThreshold ??
        PROOF_OF_WORK_DEFAULTS.signInAdaptiveThreshold,
    }
  }

  /**
   * The effective RATE-LIMIT config: persisted admin values win over the
   * RATE_LIMIT_* env baseline, which falls back to the hardcoded safe defaults
   * (which reproduce the historical hardcoded behavior). Re-read per request so
   * admin changes take effect without a restart. Integer knobs are clamped to
   * sane bounds so a bad value can never disable protection unexpectedly.
   */
  async resolveWebSocketTrafficConfig(): Promise<SyncTrafficLimits> {
    const overlay = (await this.safeRead()).security?.websocketTraffic ?? {}
    return resolveSyncTrafficLimits(process.env, overlay)
  }

  async resolveRateLimitConfig(): Promise<ResolvedRateLimitConfig> {
    const rl = (await this.safeRead()).security?.rateLimit ?? {}
    const env = this.envBaseline
    const d = RATE_LIMIT_DEFAULTS

    const pick = (
      persisted: number | undefined,
      envValue: number | undefined,
      fallback: number,
      min: number,
      max: number,
    ): number => boundedInt(persisted, min, max) ?? boundedInt(envValue, min, max) ?? fallback

    return {
      enabled: typeof rl.enabled === 'boolean' ? rl.enabled : (env.rateLimitEnabled ?? d.enabled),
      windowSeconds: pick(
        rl.windowSeconds,
        env.rateLimitWindowSeconds,
        d.windowSeconds,
        SERVER_SETTINGS_BOUNDS.rateLimitWindowSeconds.minimum,
        SERVER_SETTINGS_BOUNDS.rateLimitWindowSeconds.maximum,
      ),
      loginMax: pick(
        rl.loginMax,
        env.rateLimitLoginMax,
        d.loginMax,
        SERVER_SETTINGS_BOUNDS.rateLimitMaximum.minimum,
        SERVER_SETTINGS_BOUNDS.rateLimitMaximum.maximum,
      ),
      registrationMax: pick(
        rl.registrationMax,
        env.rateLimitRegistrationMax,
        d.registrationMax,
        SERVER_SETTINGS_BOUNDS.rateLimitMaximum.minimum,
        SERVER_SETTINGS_BOUNDS.rateLimitMaximum.maximum,
      ),
      userWindowSeconds: pick(
        rl.userWindowSeconds,
        env.rateLimitUserWindowSeconds,
        d.userWindowSeconds,
        SERVER_SETTINGS_BOUNDS.rateLimitWindowSeconds.minimum,
        SERVER_SETTINGS_BOUNDS.rateLimitWindowSeconds.maximum,
      ),
      userMax: pick(
        rl.userMax,
        env.rateLimitUserMax,
        d.userMax,
        SERVER_SETTINGS_BOUNDS.rateLimitMaximum.minimum,
        SERVER_SETTINGS_BOUNDS.rateLimitMaximum.maximum,
      ),
      adaptiveEscalation:
        typeof rl.adaptiveEscalation === 'boolean'
          ? rl.adaptiveEscalation
          : (env.rateLimitAdaptiveEscalation ?? d.adaptiveEscalation),
    }
  }

  /**
   * The effective REGISTRATION policy: persisted admin values win over the
   * REGISTRATION_* env baseline, which falls back to hardcoded defaults. The
   * default role is coerced to an assignable (canonical non-admin) role; the mode
   * to a known mode; the list normalized (lowercased/trimmed/de-duped). Re-read
   * per call. NOTE: the gateway does not enforce this — the auth server reads the
   * same overlay and gates registration; this method feeds the admin view.
   */
  async resolveRegistrationConfig(): Promise<ResolvedRegistrationConfig> {
    const registration = (await this.safeRead()).registration ?? {}
    const env = this.envBaseline

    const rawRole = registration.defaultRole ?? env.registrationDefaultRole ?? REGISTRATION_DEFAULTS.defaultRole
    const rawMode = registration.domainMode ?? env.registrationDomainMode ?? REGISTRATION_DEFAULTS.domainMode
    const rawList = registration.domainList ?? env.registrationDomains ?? REGISTRATION_DEFAULTS.domainList

    const rawEnabled =
      registration.emailConfirmationEnabled ??
      env.registrationEmailConfirmationEnabled ??
      REGISTRATION_DEFAULTS.emailConfirmationEnabled
    const rawGating =
      registration.emailConfirmationGating ??
      env.registrationEmailConfirmationGating ??
      REGISTRATION_DEFAULTS.emailConfirmationGating
    const rawSubject =
      registration.emailConfirmationSubject ??
      env.registrationEmailConfirmationSubject ??
      REGISTRATION_DEFAULTS.emailConfirmationSubject
    const rawBody =
      registration.emailConfirmationBody ??
      env.registrationEmailConfirmationBody ??
      REGISTRATION_DEFAULTS.emailConfirmationBody
    const rawBaseUrl =
      registration.emailConfirmationBaseUrl ??
      env.registrationEmailConfirmationBaseUrl ??
      REGISTRATION_DEFAULTS.emailConfirmationBaseUrl

    // Signup caps: persisted admin value (clamped) wins over env (clamped), over
    // the hardcoded default. A bad value clamps rather than disabling the cap.
    const cap = (
      persisted: number | undefined,
      envValue: number | undefined,
      fallback: number,
      min: number,
      max: number,
    ): number => boundedInt(persisted, min, max) ?? boundedInt(envValue, min, max) ?? fallback

    return {
      defaultRole: REGISTRATION_ASSIGNABLE_ROLES.includes(rawRole) ? rawRole : REGISTRATION_DEFAULTS.defaultRole,
      domainMode: (['off', 'allowlist', 'blocklist'] as string[]).includes(rawMode)
        ? (rawMode as RegistrationDomainMode)
        : REGISTRATION_DEFAULTS.domainMode,
      domainList: normalizeRegistrationDomains(rawList),
      emailConfirmationEnabled:
        typeof rawEnabled === 'boolean' ? rawEnabled : REGISTRATION_DEFAULTS.emailConfirmationEnabled,
      emailConfirmationGating: EMAIL_CONFIRMATION_GATING_MODES.includes(rawGating as EmailConfirmationGatingMode)
        ? (rawGating as EmailConfirmationGatingMode)
        : REGISTRATION_DEFAULTS.emailConfirmationGating,
      emailConfirmationSubject:
        typeof rawSubject === 'string' && rawSubject.trim().length > 0
          ? rawSubject
          : REGISTRATION_DEFAULTS.emailConfirmationSubject,
      emailConfirmationBody:
        typeof rawBody === 'string' && rawBody.trim().length > 0
          ? rawBody
          : REGISTRATION_DEFAULTS.emailConfirmationBody,
      emailConfirmationBaseUrl: typeof rawBaseUrl === 'string' ? rawBaseUrl.trim() : '',
      signupsPerIpMax: cap(
        registration.signupsPerIpMax,
        env.registrationSignupsPerIpMax,
        REGISTRATION_DEFAULTS.signupsPerIpMax,
        SERVER_SETTINGS_BOUNDS.registrationMaximum.minimum,
        SERVER_SETTINGS_BOUNDS.registrationMaximum.maximum,
      ),
      signupsPerIpWindowHours: cap(
        registration.signupsPerIpWindowHours,
        env.registrationSignupsPerIpWindowHours,
        REGISTRATION_DEFAULTS.signupsPerIpWindowHours,
        SERVER_SETTINGS_BOUNDS.registrationWindowHours.minimum,
        SERVER_SETTINGS_BOUNDS.registrationWindowHours.maximum,
      ),
      signupsPerWeekMax: cap(
        registration.signupsPerWeekMax,
        env.registrationSignupsPerWeekMax,
        REGISTRATION_DEFAULTS.signupsPerWeekMax,
        SERVER_SETTINGS_BOUNDS.registrationWeeklyOrTotalMaximum.minimum,
        SERVER_SETTINGS_BOUNDS.registrationWeeklyOrTotalMaximum.maximum,
      ),
      signupsPerDeviceMax: cap(
        registration.signupsPerDeviceMax,
        env.registrationSignupsPerDeviceMax,
        REGISTRATION_DEFAULTS.signupsPerDeviceMax,
        SERVER_SETTINGS_BOUNDS.registrationMaximum.minimum,
        SERVER_SETTINGS_BOUNDS.registrationMaximum.maximum,
      ),
      signupsPerDeviceWindowHours: cap(
        registration.signupsPerDeviceWindowHours,
        env.registrationSignupsPerDeviceWindowHours,
        REGISTRATION_DEFAULTS.signupsPerDeviceWindowHours,
        SERVER_SETTINGS_BOUNDS.registrationWindowHours.minimum,
        SERVER_SETTINGS_BOUNDS.registrationWindowHours.maximum,
      ),
      // Invite-URL signup control + extended capabilities. Booleans: persisted
      // admin value wins over env, over the default (false). Ints: clamped like
      // the caps. Datetimes: normalized to canonical ISO or null (a bad value
      // can never wedge signups shut).
      inviteOnly:
        typeof registration.inviteOnly === 'boolean'
          ? registration.inviteOnly
          : (env.registrationInviteOnly ?? REGISTRATION_DEFAULTS.inviteOnly),
      approvalRequired:
        typeof registration.approvalRequired === 'boolean'
          ? registration.approvalRequired
          : (env.registrationApprovalRequired ?? REGISTRATION_DEFAULTS.approvalRequired),
      maxTotalAccounts: cap(
        registration.maxTotalAccounts,
        env.registrationMaxTotalAccounts,
        REGISTRATION_DEFAULTS.maxTotalAccounts,
        SERVER_SETTINGS_BOUNDS.registrationWeeklyOrTotalMaximum.minimum,
        SERVER_SETTINGS_BOUNDS.registrationWeeklyOrTotalMaximum.maximum,
      ),
      signupsOpenAt:
        registration.signupsOpenAt !== undefined
          ? normalizeSignupWindowAt(registration.signupsOpenAt)
          : env.registrationSignupsOpenAt !== undefined
            ? normalizeSignupWindowAt(env.registrationSignupsOpenAt)
            : REGISTRATION_DEFAULTS.signupsOpenAt,
      signupsCloseAt:
        registration.signupsCloseAt !== undefined
          ? normalizeSignupWindowAt(registration.signupsCloseAt)
          : env.registrationSignupsCloseAt !== undefined
            ? normalizeSignupWindowAt(env.registrationSignupsCloseAt)
            : REGISTRATION_DEFAULTS.signupsCloseAt,
      invitesPerUser: cap(
        registration.invitesPerUser,
        env.registrationInvitesPerUser,
        REGISTRATION_DEFAULTS.invitesPerUser,
        SERVER_SETTINGS_BOUNDS.registrationMaximum.minimum,
        SERVER_SETTINGS_BOUNDS.registrationMaximum.maximum,
      ),
    }
  }

  /**
   * The effective RUNTIME LOG LEVEL: persisted `logging.level` (admin-set) wins
   * over the LOG_LEVEL env baseline, which falls back to 'info'. Every candidate
   * is validated against the winston level set so a bad value can never leave the
   * logger in an invalid state — it simply falls through to the next candidate,
   * and this ALWAYS resolves to a valid level (never undefined). Re-read per call
   * so the log-level poller picks up an admin change on its next tick.
   */
  async resolveLoggingLevel(): Promise<string> {
    const persisted = await this.safeRead()

    return validLogLevel(persisted.logging?.level) ?? validLogLevel(this.envBaseline.logLevel) ?? DEFAULT_LOG_LEVEL
  }

  /**
   * The effective OCR config: persisted admin values win over the OCR_* env
   * baseline, which falls back to the hardcoded safe defaults. Re-read per call so
   * admin changes take effect without a restart. The language codes are validated
   * (a bad code falls through to the default) and the bounds are clamped so a bad
   * value can never disable the per-request page/size guard.
   */
  async resolveOcrConfig(): Promise<ResolvedOcrConfig> {
    const ocr = (await this.safeRead()).ocr ?? {}
    const env = this.envBaseline
    const d = OCR_DEFAULTS

    const language = (persisted: string | undefined, envValue: string | undefined, fallback: string): string =>
      validOcrLanguage(persisted) ?? validOcrLanguage(envValue) ?? fallback

    return {
      serverEnabled:
        typeof ocr.serverEnabled === 'boolean' ? ocr.serverEnabled : (env.ocrServerEnabled ?? d.serverEnabled),
      defaultLanguage: language(ocr.defaultLanguage, env.ocrDefaultLanguage, d.defaultLanguage),
      maxPages:
        boundedInt(ocr.maxPages, SERVER_SETTINGS_BOUNDS.ocrPages.minimum, SERVER_SETTINGS_BOUNDS.ocrPages.maximum) ??
        boundedInt(env.ocrMaxPages, SERVER_SETTINGS_BOUNDS.ocrPages.minimum, SERVER_SETTINGS_BOUNDS.ocrPages.maximum) ??
        d.maxPages,
      maxImageBytes:
        boundedInt(
          ocr.maxImageBytes,
          SERVER_SETTINGS_BOUNDS.ocrImageBytes.minimum,
          SERVER_SETTINGS_BOUNDS.ocrImageBytes.maximum,
        ) ??
        boundedInt(
          env.ocrMaxImageBytes,
          SERVER_SETTINGS_BOUNDS.ocrImageBytes.minimum,
          SERVER_SETTINGS_BOUNDS.ocrImageBytes.maximum,
        ) ??
        d.maxImageBytes,
      clientEnabled:
        typeof ocr.clientEnabled === 'boolean' ? ocr.clientEnabled : (env.ocrClientEnabled ?? d.clientEnabled),
      clientDefaultLanguage: language(ocr.clientDefaultLanguage, env.ocrClientDefaultLanguage, d.clientDefaultLanguage),
    }
  }

  /**
   * Effective workflows discovery configuration. Proxy-era fields remain
   * readable but are deliberately ignored: an internal upstream address must
   * never become browser navigation metadata by accident.
   */
  async resolveWorkflowsConfig(): Promise<ResolvedWorkflowsConfig> {
    const wf = (await this.safeRead()).workflows ?? {}
    const env = this.envBaseline
    const d = WORKFLOWS_DEFAULTS

    const { publicUrl } = resolveWorkflowsPublicUrlCandidate(wf.publicUrl, env.workflowsPublicUrl)

    return {
      enabled: typeof wf.enabled === 'boolean' ? wf.enabled : (env.workflowsEnabled ?? d.enabled),
      publicUrl,
      legacyConfigurationPresent: Boolean(
        wf.n8nUrl || wf.uiBasePath || wf.uiTokenTtlSeconds !== undefined || env.workflowsLegacyConfigurationPresent,
      ),
    }
  }

  /**
   * The masked admin view: configured booleans for secrets (API keys are NEVER
   * returned), plain values for non-secrets, plus a per-setting source map
   * ('persisted' | 'env' | 'default') so the admin pane can show where each
   * effective value comes from.
   */
  async view(): Promise<ServerSettingsView> {
    const persisted = await this.safeRead()
    const config = await this.resolveAssistantConfig()
    const env = this.envBaseline
    const { profiles, defaultProfileId } = await this.resolveAssistantProfiles()
    const backendProfiles = effectiveBackendProfiles(persisted.ai?.backendProfiles, profiles)
    const assignments = persisted.ai?.assignments ?? { users: {}, roles: {} }
    const tokenLimits = await this.resolveAssistantTokenLimits()

    const ai = persisted.ai ?? {}
    const pow = persisted.security?.proofOfWork ?? {}
    const proofOfWork = await this.resolveProofOfWorkConfig()
    const rl = persisted.security?.rateLimit ?? {}
    const rateLimit = await this.resolveRateLimitConfig()
    const websocketTraffic = await this.resolveWebSocketTrafficConfig()
    const registration = persisted.registration ?? {}
    const registrationConfig = await this.resolveRegistrationConfig()
    const logging = persisted.logging ?? {}
    const loggingLevel = await this.resolveLoggingLevel()
    const emailDelivery = persisted.emailDelivery ?? {}
    const emailDeliveryConfig = await this.resolveEmailDeliveryConfig()
    const ocr = persisted.ocr ?? {}
    const ocrConfig = await this.resolveOcrConfig()
    const workflows = persisted.workflows ?? {}
    const workflowsConfig = await this.resolveWorkflowsConfig()
    const workflowsPublicUrlSource = resolveWorkflowsPublicUrlCandidate(
      workflows.publicUrl,
      env.workflowsPublicUrl,
    ).source
    const plugins = persisted.plugins ?? {}
    const pluginsRepoUrl = await this.resolvePluginsRepoUrl()
    const pluginsSameOriginRendering = await this.resolvePluginsSameOriginRendering()
    const websocketSources = Object.fromEntries(
      (Object.keys(SYNC_TRAFFIC_ENV) as Array<keyof SyncTrafficLimits>).map((key) => [
        `security.websocketTraffic.${key}`,
        this.source(persisted.security?.websocketTraffic?.[key], process.env[SYNC_TRAFFIC_ENV[key]]),
      ]),
    )
    const sources: Record<string, ServerSettingSource> = {
      ...websocketSources,
      'ai.anthropicApiKey': this.source(ai.anthropicApiKey, env.assistant.anthropicApiKey),
      'ai.openaiApiKey': this.source(ai.openaiApiKey, env.assistant.openaiApiKey),
      'ai.openaiBaseUrl': this.source(ai.openaiBaseUrl, env.assistant.openaiBaseURL),
      'ai.ollamaUrl': this.source(ai.ollamaUrl, env.assistant.ollamaUrl),
      'ai.internetAccessEnabled': this.source(ai.internetAccessEnabled, undefined),
      'ai.dailyRequestLimit': this.source(ai.dailyRequestLimit, env.assistantDailyRequestLimit),
      'ai.fiveHourTokenLimit': this.source(ai.fiveHourTokenLimit, env.assistantFiveHourTokenLimit),
      'ai.weeklyTokenLimit': this.source(ai.weeklyTokenLimit, env.assistantWeeklyTokenLimit),
      // Profiles are gateway-persisted only (no env source); 'persisted' when the
      // admin has defined an explicit set, else 'default' (legacy-mapped).
      'ai.profiles': this.source(ai.profiles, undefined),
      'ai.defaultProfileId': this.source(ai.defaultProfileId, undefined),
      'ai.backendProfiles': this.source(ai.backendProfiles, undefined),
      'ai.assignments': this.source(ai.assignments, undefined),
      'updateCheck.url': this.source(persisted.updateCheck?.url, env.updateCheckUrl),
      'nextcloudBackups.enabled': this.source(persisted.nextcloudBackups?.enabled, env.nextcloudBackupsEnabled),
      'security.proofOfWork.registerEnabled': this.source(pow.registerEnabled, env.proofOfWorkRegisterEnabled),
      'security.proofOfWork.registerDifficulty': this.source(pow.registerDifficulty, env.proofOfWorkRegisterDifficulty),
      'security.proofOfWork.signInEnabled': this.source(pow.signInEnabled, env.proofOfWorkSignInEnabled),
      'security.proofOfWork.signInMode': this.source(pow.signInMode, env.proofOfWorkSignInMode),
      'security.proofOfWork.signInDifficulty': this.source(pow.signInDifficulty, env.proofOfWorkSignInDifficulty),
      'security.proofOfWork.signInAdaptiveThreshold': this.source(
        pow.signInAdaptiveThreshold,
        env.proofOfWorkSignInAdaptiveThreshold,
      ),
      'security.rateLimit.enabled': this.source(rl.enabled, env.rateLimitEnabled),
      'security.rateLimit.windowSeconds': this.source(rl.windowSeconds, env.rateLimitWindowSeconds),
      'security.rateLimit.loginMax': this.source(rl.loginMax, env.rateLimitLoginMax),
      'security.rateLimit.registrationMax': this.source(rl.registrationMax, env.rateLimitRegistrationMax),
      'security.rateLimit.userWindowSeconds': this.source(rl.userWindowSeconds, env.rateLimitUserWindowSeconds),
      'security.rateLimit.userMax': this.source(rl.userMax, env.rateLimitUserMax),
      'security.rateLimit.adaptiveEscalation': this.source(rl.adaptiveEscalation, env.rateLimitAdaptiveEscalation),
      'registration.defaultRole': this.source(registration.defaultRole, env.registrationDefaultRole),
      'registration.domainMode': this.source(registration.domainMode, env.registrationDomainMode),
      'registration.domainList': this.source(registration.domainList, env.registrationDomains),
      'registration.emailConfirmationEnabled': this.source(
        registration.emailConfirmationEnabled,
        env.registrationEmailConfirmationEnabled,
      ),
      'registration.emailConfirmationGating': this.source(
        registration.emailConfirmationGating,
        env.registrationEmailConfirmationGating,
      ),
      'registration.emailConfirmationSubject': this.source(
        registration.emailConfirmationSubject,
        env.registrationEmailConfirmationSubject,
      ),
      'registration.emailConfirmationBody': this.source(
        registration.emailConfirmationBody,
        env.registrationEmailConfirmationBody,
      ),
      'registration.emailConfirmationBaseUrl': this.source(
        registration.emailConfirmationBaseUrl,
        env.registrationEmailConfirmationBaseUrl,
      ),
      'registration.signupsPerIpMax': this.source(registration.signupsPerIpMax, env.registrationSignupsPerIpMax),
      'registration.signupsPerIpWindowHours': this.source(
        registration.signupsPerIpWindowHours,
        env.registrationSignupsPerIpWindowHours,
      ),
      'registration.signupsPerWeekMax': this.source(registration.signupsPerWeekMax, env.registrationSignupsPerWeekMax),
      'registration.signupsPerDeviceMax': this.source(
        registration.signupsPerDeviceMax,
        env.registrationSignupsPerDeviceMax,
      ),
      'registration.signupsPerDeviceWindowHours': this.source(
        registration.signupsPerDeviceWindowHours,
        env.registrationSignupsPerDeviceWindowHours,
      ),
      'registration.inviteOnly': this.source(registration.inviteOnly, env.registrationInviteOnly),
      'registration.approvalRequired': this.source(registration.approvalRequired, env.registrationApprovalRequired),
      'registration.maxTotalAccounts': this.source(registration.maxTotalAccounts, env.registrationMaxTotalAccounts),
      'registration.signupsOpenAt': this.source(registration.signupsOpenAt, env.registrationSignupsOpenAt),
      'registration.signupsCloseAt': this.source(registration.signupsCloseAt, env.registrationSignupsCloseAt),
      'registration.invitesPerUser': this.source(registration.invitesPerUser, env.registrationInvitesPerUser),
      'logging.level': this.source(logging.level, env.logLevel),
      'emailDelivery.host': this.source(emailDelivery.host, env.emailDelivery?.host),
      'emailDelivery.port': this.source(emailDelivery.port, env.emailDelivery?.port),
      'emailDelivery.username': this.source(emailDelivery.username, env.emailDelivery?.username),
      'emailDelivery.password': this.source(emailDelivery.password, env.emailDelivery?.password),
      'emailDelivery.from': this.source(emailDelivery.from, env.emailDelivery?.from),
      'emailDelivery.tlsMode': this.source(emailDelivery.tlsMode, env.emailDelivery?.tlsMode),
      'ocr.serverEnabled': this.source(ocr.serverEnabled, env.ocrServerEnabled),
      'ocr.defaultLanguage': this.source(ocr.defaultLanguage, env.ocrDefaultLanguage),
      'ocr.maxPages': this.source(ocr.maxPages, env.ocrMaxPages),
      'ocr.maxImageBytes': this.source(ocr.maxImageBytes, env.ocrMaxImageBytes),
      'ocr.clientEnabled': this.source(ocr.clientEnabled, env.ocrClientEnabled),
      'ocr.clientDefaultLanguage': this.source(ocr.clientDefaultLanguage, env.ocrClientDefaultLanguage),
      'workflows.enabled': this.source(workflows.enabled, env.workflowsEnabled),
      'workflows.publicUrl': workflowsPublicUrlSource,
      'plugins.repoUrl': this.source(plugins.repoUrl, env.pluginsRepoUrl),
      'plugins.sameOriginRendering': this.source(plugins.sameOriginRendering, env.pluginsSameOriginRendering),
    }

    return {
      settings: {
        ai: {
          internetAccessEnabled: await this.resolveAssistantInternetAccessEnabled().catch(() => null),
          anthropicConfigured: Boolean(config.anthropicApiKey),
          openaiConfigured: openAiCompatibleConfigured(config),
          openaiBaseUrl: config.openaiBaseURL ?? null,
          ollamaUrl: config.ollamaUrl ?? null,
          dailyRequestLimit: await this.resolveAssistantDailyRequestLimit(),
          fiveHourTokenLimit: tokenLimits.fiveHour > 0 ? tokenLimits.fiveHour : 0,
          weeklyTokenLimit: tokenLimits.weekly > 0 ? tokenLimits.weekly : 0,
          // env-only for now (ASSISTANT_OPENAI_AUTH_MODE); reported so the admin
          // pane can render the subscription-mode state truthfully.
          subscriptionMode: config.openaiAuthMode ?? null,
          // Masked named profiles — secrets replaced by keyConfigured booleans.
          profiles: maskProfiles(profiles),
          defaultProfileId: defaultProfileId ?? null,
          // Masked backend (provider/connection) profiles — secrets masked too.
          backendProfiles: maskBackendProfiles(backendProfiles),
          assignments: { users: assignments.users ?? {}, roles: assignments.roles ?? {} },
        },
        updateCheck: { url: (await this.resolveUpdateCheckUrl()) ?? null },
        nextcloudBackups: { enabled: await this.resolveNextcloudBackupsEnabled() },
        security: { proofOfWork, rateLimit, websocketTraffic },
        registration: {
          ...registrationConfig,
          assignableRoles: REGISTRATION_ASSIGNABLE_ROLES,
          gatingModes: EMAIL_CONFIRMATION_GATING_MODES,
        },
        revisions: {
          ...effectiveRevisionPolicy(
            persisted.revisions ?? {},
            this.envBaseline.revisions ?? revisionPolicyBaseline((name) => process.env[name]),
          ),
          users: persisted.revisions?.users ?? {},
        },
        logging: { level: loggingLevel, levels: LOG_LEVELS },
        emailDelivery: {
          host: emailDeliveryConfig.host,
          port: emailDeliveryConfig.port,
          username: emailDeliveryConfig.username ?? null,
          passwordConfigured: Boolean(emailDeliveryConfig.password),
          from: emailDeliveryConfig.from,
          tlsMode: emailDeliveryConfig.tlsMode,
          tlsModes: [...EMAIL_DELIVERY_TLS_MODES],
          configured: isEmailDeliveryConfigured(emailDeliveryConfig),
        },
        ocr: ocrConfig,
        workflows: workflowsConfig,
        plugins: { repoUrl: pluginsRepoUrl, sameOriginRendering: pluginsSameOriginRendering },
      },
      sources,
    }
  }

  private source(persistedValue: unknown, envValue: unknown): ServerSettingSource {
    if (persistedValue !== undefined) {
      return 'persisted'
    }
    if (envValue !== undefined) {
      return 'env'
    }

    return 'default'
  }

  /**
   * A corrupt/unreadable settings file must never take a consumer down: fall
   * back to the env baseline (as if nothing were persisted).
   */
  private async safeRead(): Promise<PersistedServerSettings> {
    try {
      return await this.store.read()
    } catch {
      return {}
    }
  }
}
