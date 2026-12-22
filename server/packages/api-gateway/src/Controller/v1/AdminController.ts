import {
  SYNC_PROTOCOL_VERSION,
  SYNC_TRAFFIC_BOUNDS,
  validSyncTrafficValue,
  type SyncTrafficLimits,
} from '@standard-red-notes/websocket-gateway'
import { Request, Response } from 'express'
import { inject, optional } from 'inversify'
import { BaseHttpController, controller, httpDelete, httpGet, httpPost, httpPut } from 'inversify-express-utils'
import {
  EMAIL_DELIVERY_LIMITS,
  RoleName,
  Uuid,
  validateEmailRecipient,
  validAccessPolicies,
  validRevisionPolicy,
} from '@standardrednotes/domain-core'
import { Role } from '@standardrednotes/security'
import { TYPES } from '../../Bootstrap/Types'
import { hasOnlyKeys } from '../../Infra/SecureJsonFileStore'
import { ServiceProxyInterface } from '../../Service/Proxy/ServiceProxyInterface'
import { EndpointResolverInterface } from '../../Service/Resolver/EndpointResolverInterface'
import { AssistantProviderConfig, configuredProviders } from '../../Service/Assistant/providers/factory'
import { UpdateCheckService } from '../../Service/Updates/UpdateCheckService'
import { AdminLogsService, normalizeLogTimestamp } from '../../Service/AdminLogs/AdminLogsService'
import {
  effectiveInstanceBranding,
  instanceBrandingManifest,
  parseBrandingSettings,
} from '../../Service/ServerSettings/InstanceBranding'
import {
  LOG_LEVELS,
  REGISTRATION_ASSIGNABLE_ROLES,
  ServerSettingsResolver,
} from '../../Service/ServerSettings/ServerSettingsResolver'
import {
  isEditorPolicyUserId,
  isInterfaceLanguagePolicy,
  SERVER_SETTINGS_BOUNDS,
  ServerSettingsPatch,
  USER_EDITOR_POLICY_KEYS,
  UserEditorPolicyPatch,
} from '../../Service/ServerSettings/ServerSettingsStore'
import {
  PersistedAiProfile,
  PersistedBackendProfile,
  validateAssignmentsPatch,
  validateBackendProfilesPatch,
  validateProfilesPatch,
} from '../../Service/Assistant/profiles'
import {
  API_GATEWAY_PROGRAM,
  ServiceAction,
  ServiceControlService,
} from '../../Service/ServiceControl/ServiceControlService'
import { DockerServiceControlService } from '../../Service/ServiceControl/DockerServiceControlService'
import { IpAccessListStore, IpAclList } from '../IpAccessList'
import { RateLimitMetricsStore } from '../RateLimitMetrics'
import { WorkflowsService } from '../../Service/Workflows/WorkflowsService'
import { EmailProvider } from '../../Service/ReminderDelivery/Providers/EmailProvider'
import { isTestEmailLocale } from '../../Service/EmailDelivery/TestEmailCopy'
import { RedisTokenUsageStore } from '../../Service/Assistant/RedisTokenUsageStore'
import {
  AdminEmailDeliveryService,
  AdminEmailDeliveryServiceError,
} from '../../Service/EmailDelivery/AdminEmailDeliveryService'
import {
  buildWindowUsage,
  FIVE_HOUR_WINDOW_MS,
  TokenWindowUsage,
  WEEKLY_WINDOW_MS,
} from '../../Service/Assistant/tokenMetering'
import { syncWebSocketAccessService } from '../../Service/Sync/SyncWebSocketAccessService'
import { webSocketGatewayAccessService } from '../../Service/Sync/SyncWebSocketRuntime'
import { SYNC_SERVER_OPERATIONS, syncGateDiagnostics } from '../../Service/Sync/SyncGateDiagnostics'
import { deploymentDiagnostics } from '../../Service/Diagnostics/DeploymentDiagnostics'
import { grpcTransportFallbackDiagnostics } from '../../Service/gRPC/GrpcTransportFallbackDiagnostics'
import {
  AuthRuntimeProbeOutcome,
  AuthRuntimeReading,
  MAX_UPTIME_SECONDS,
  deriveQueueConsumerCount,
  deriveQueueSeparation,
  readAuthRuntimeBody,
} from '../../Service/Diagnostics/RuntimeDiagnostics'
import { admissionProbeFromHeaders, readGatewayAdmission } from '../../Service/Diagnostics/AdmissionDiagnostics'
import { withCanonicalAdminUuids } from '../AdminUuidCanonicalizer'
import { GatewayUserDataPurger, purgeGatewayUserDataAfterDeletion } from '../../Service/UserData/GatewayUserDataPurger'

const ADMIN_USER_USAGE_HISTORY_LIMIT = 100

type AdminUserUsageWindow = Omit<TokenWindowUsage, 'usedTokens' | 'resetsAt'> & {
  usedTokens: number | null
  resetsAt: string | null
}

/**
 * Gateway-local, admin-only view of one user's assistant token meter. The event
 * history is deliberately described as retained rolling data: Redis keeps at
 * most seven days, and the stored token count may be provider-reported or the
 * assistant's text-length estimate. It is never presented as provider billing.
 */
export type AdminUserUsageResponse = {
  userUuid: string
  source: 'srn-local-metering'
  capturedAt: string
  meteringAvailable: boolean
  tokenMeasurement: 'provider-reported-or-estimated'
  tokens: {
    fiveHour: AdminUserUsageWindow
    weekly: AdminUserUsageWindow
  }
  history: {
    retentionDays: 7
    completeLifetimeHistory: false
    totalEvents: number | null
    truncated: boolean
    events: Array<{ occurredAt: string; tokens: number }>
  }
}

/**
 * Standard Red Notes: one entry of the server-status `services` array — a
 * per-service readiness summary. `status` degrades per field so the endpoint
 * itself never 5xxs: 'ok' (readiness 200), 'degraded' (readiness 503 / partial),
 * 'down' (unreachable / unexpected), 'unknown' (service URL not configured).
 */
/**
 * Standard Red Notes: WHICH ROUTE established a service entry's status, as a
 * closed union.
 *
 * `status: 'ok'` carries two very different claims and used to be impossible to
 * tell apart: a service whose READINESS route answered 200 has reported that its
 * own dependencies are up, while a service that only answered the plain
 * LIVENESS route has reported that a process is listening and nothing more. The
 * distinction existed already — but only inside the free-form `detail` string
 * (`'liveness only'`), which the admin pane deliberately refuses to read,
 * because free-form server text is exactly where a probe failure puts a host and
 * a port. A reader with no depth therefore counted every service that ANSWERED
 * as a service that ANSWERED SOMETHING MEANINGFUL.
 *
 *   - `readiness`: the service's `/healthcheck/readiness` route answered with its
 *     own verdict (200 ready, or 503 unavailable — both are that route
 *     reporting). The status below is as deep as this endpoint can see.
 *   - `liveness`: readiness 404'd (a build predating the route) and only the
 *     plain `/healthcheck` liveness route confirmed the service. An `ok` beside
 *     this is "a process is answering", NOT "its dependencies are up".
 *   - `unknown`: no route confirmed anything — nothing was probed (the gateway's
 *     own entry, a service with no URL configured), the dial did not complete, or
 *     the answer was a status neither route is supposed to give.
 *
 * It is derived from WHICH ROUTE WAS CALLED and what it returned, never from
 * `detail`.
 */
export type ServiceProbeDepth = 'readiness' | 'liveness' | 'unknown'

export type ServiceStatusEntry = {
  name: string
  reachable: boolean
  status: 'ok' | 'degraded' | 'down' | 'unknown'
  detail?: string
  // Standard Red Notes: how long this service's readiness probe took, in ms.
  // Present whenever a probe actually ran (omitted for the gateway itself, which
  // is not probed, and for 'not configured' services with no URL to probe).
  responseTimeMs?: number
  // Standard Red Notes: which route backed `status`. Present on EVERY entry,
  // including the ones nothing was probed for — an absent value has to keep
  // meaning "a server too old to say", and `'unknown'` is this build saying it.
  probeDepth?: ServiceProbeDepth
}

type AuthReadiness = { reachable: boolean; status?: string; checks?: Record<string, boolean>; responseTimeMs?: number }

/**
 * Standard Red Notes: minimal fetch shape used by the server-status endpoint to
 * probe the auth server's readiness. Injected-free — the controller uses the
 * runtime's global fetch; the type keeps the handler unit-testable.
 */
export type ReadinessFetchLike = (
  url: string,
  init: { method: string; headers: Record<string, string>; signal?: AbortSignal },
) => Promise<{ status: number; json: () => Promise<unknown> }>

/**
 * Standard Red Notes: gateway routes for the in-app admin panel. These proxy to
 * the auth server's `/admin` controller. They are protected by the required
 * cross-service token middleware so the auth server receives the decoded roles
 * on `response.locals.roles`, where the controller enforces the
 * ADMIN_USER role. The proxied endpoints themselves only expose the
 * per-user feature-flag setters/getters (never the broader unprotected admin
 * routes).
 */
// Standard Red Notes: `withCanonicalAdminUuids` lower-cases every uuid a request
// carries before any handler below (or the service behind it) looks an account
// up by it. It wraps every route of this class, including ones added later.
@withCanonicalAdminUuids
@controller('/v1/admin')
export class AdminController extends BaseHttpController {
  constructor(
    @inject(TYPES.ApiGateway_ServiceProxy) private serviceProxy: ServiceProxyInterface,
    @inject(TYPES.ApiGateway_EndpointResolver) private endpointResolver: EndpointResolverInterface,
    // Standard Red Notes: read-only server-status dependencies (all pre-existing
    // bindings). Optional so tests can construct the controller without them and
    // the endpoint degrades field-by-field when one is absent.
    @inject(TYPES.ApiGateway_OCR_SERVER_ENABLED) @optional() private ocrServerEnabled?: boolean,
    @inject(TYPES.ApiGateway_WORKFLOWS_ENABLED) @optional() private workflowsEnabled?: boolean,
    @inject(TYPES.ApiGateway_UpdateCheckService) @optional() private updateCheckService?: UpdateCheckService,
    @inject(TYPES.ApiGateway_ASSISTANT_PROVIDER_CONFIG)
    @optional()
    private assistantProviderConfig?: AssistantProviderConfig,
    @inject(TYPES.ApiGateway_AUTH_SERVER_URL) @optional() private authServerUrl?: string,
    // Redis is only bound when a Redis cache is configured; its absence is
    // reported as "not configured" (null) rather than unhealthy.
    @inject(TYPES.ApiGateway_Redis)
    @optional()
    private redis?: {
      ping(): Promise<string>
      zrangebyscore?(key: string, min: number | string, max: number | string): Promise<string[]>
    },
    // Standard Red Notes: internal URLs of the other backend services, probed by
    // the extended server-status endpoint for their /healthcheck/readiness.
    // Optional so the controller constructs in tests and degrades to 'unknown'
    // (not configured) when a URL is absent.
    @inject(TYPES.ApiGateway_SYNCING_SERVER_JS_URL) @optional() private syncingServerUrl?: string,
    @inject(TYPES.ApiGateway_FILES_SERVER_URL) @optional() private filesServerUrl?: string,
    @inject(TYPES.ApiGateway_REVISIONS_SERVER_URL) @optional() private revisionsServerUrl?: string,
    @inject(TYPES.ApiGateway_WEB_SOCKET_SERVER_URL) @optional() private webSocketServerUrl?: string,
    // Standard Red Notes: server-log tailing for the admin Logs tab. Optional so
    // the endpoint degrades to an empty result when logs are not file-based.
    @inject(TYPES.ApiGateway_AdminLogsService) @optional() private adminLogsService?: AdminLogsService,
    // Standard Red Notes: internal probe base URLs for server-status (name ->
    // http://host:port). Bound in the container with single-container defaults
    // (supervisord sibling ports) + env overrides; when absent (unit tests) the
    // per-service URL fields above act as the fallback.
    @inject(TYPES.ApiGateway_SERVICE_PROBE_URLS) @optional() private serviceProbeUrls?: Record<string, string>,
    // Standard Red Notes: runtime server settings (persisted overlay over env,
    // persisted wins). Optional so the settings routes degrade to 503 when the
    // resolver is not bound (never on a production container).
    @inject(TYPES.ApiGateway_ServerSettingsResolver)
    @optional()
    private serverSettingsResolver?: ServerSettingsResolver,
    // Structured audit line for settings changes (setting NAMES only, never
    // values) — the gateway has no reachable audit-log store of its own.
    @inject(TYPES.ApiGateway_Logger) @optional() private logger?: { info(message: string, meta?: unknown): void },
    // Standard Red Notes: service lifecycle control (restart/stop/start of the
    // supervisord-managed sibling processes). Optional so the routes degrade to a
    // clear 503 when the service is not bound, and so the controller still
    // constructs in unit tests without it.
    @inject(TYPES.ApiGateway_ServiceControlService)
    @optional()
    private serviceControlService?: ServiceControlService,
    // Standard Red Notes: anti-abuse admin surface. Both are Redis-backed and only
    // bound when a Redis cache is configured, so they are @optional — the routes
    // degrade to 503 (mutations) / empty (view) when absent.
    @inject(TYPES.ApiGateway_IpAccessListStore) @optional() private ipAccessListStore?: IpAccessListStore,
    @inject(TYPES.ApiGateway_RateLimitMetricsStore) @optional() private rateLimitMetricsStore?: RateLimitMetricsStore,
    // Standard Red Notes: OPT-IN container restart via the docker-socket-proxy
    // sidecar (Redis cache + MariaDB, which run OUTSIDE supervisord). Optional
    // and OFF BY DEFAULT — when unbound / not enabled the container-restart route
    // degrades to a clear 503 and the /services `docker` block reports
    // enabled:false, so the UI simply hides the controls.
    @inject(TYPES.ApiGateway_DockerServiceControlService)
    @optional()
    private dockerServiceControlService?: DockerServiceControlService,
    // Standard Red Notes: forwarded-client-IP config surfaced READ-ONLY on the admin
    // Server tab (both are boot settings — changing them needs a redeploy). trustProxy
    // is the raw Express `trust proxy` spec; clientIpHeader is the optional trusted
    // client-IP header name (empty = off). Keep these existing positional slots
    // stable; new optional dependencies append after them. See ClientIp.ts /
    // docs/DEPLOYMENT.md.
    @inject(TYPES.ApiGateway_TRUST_PROXY) @optional() private trustProxy?: string,
    @inject(TYPES.ApiGateway_CLIENT_IP_HEADER) @optional() private clientIpHeader?: string,
    // Canonical Workflows URL policy. Optional only for legacy/unit-test
    // construction; a save fails closed when the production binding is absent.
    @inject(TYPES.ApiGateway_WorkflowsService) @optional() private workflowsService?: WorkflowsService,
    // Redis-backed deployments dispatch the existing stable /test route through
    // the advanced relay facade. Memory/home deployments leave this unbound and
    // retain the compatible direct-SMTP behavior below.
    @inject(TYPES.ApiGateway_AdminEmailDeliveryService)
    @optional()
    private adminEmailDeliveryService?: AdminEmailDeliveryService,
    // Standard Red Notes: removes what the gateway itself stores about a user
    // once an administrator has deleted their account. Appended last, optional.
    @inject(TYPES.ApiGateway_GatewayUserDataPurger)
    @optional()
    private userDataPurger?: GatewayUserDataPurger,
  ) {
    super()
  }

  /**
   * Standard Red Notes: same admin gate the auth server enforces, applied at the
   * gateway for the gateway-LOCAL server-status endpoint (which never reaches
   * the auth admin controller). The roles come from the verified cross-service
   * token that the required auth middleware placed on response.locals.
   */
  private requestorIsAdmin(response: Response): boolean {
    const roles = ((response.locals as { roles?: Role[] }).roles ?? []) as Role[]

    return roles.some((role) => role.name === RoleName.NAMES.AdminUser)
  }

  @httpGet('/lookup-user/:email', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async lookupUser(request: Request, response: Response): Promise<void> {
    await this.serviceProxy.callAuthServer(
      request,
      response,
      this.endpointResolver.resolveEndpointOrMethodIdentifier(
        'GET',
        'admin/lookup-user/:email',
        request.params.email as string,
      ),
      request.body,
    )
  }

  @httpGet('/users/:userUuid/feature-flags', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async getUserFeatureFlags(request: Request, response: Response): Promise<void> {
    await this.serviceProxy.callAuthServer(
      request,
      response,
      this.endpointResolver.resolveEndpointOrMethodIdentifier(
        'GET',
        'admin/users/:userUuid/feature-flags',
        request.params.userUuid as string,
      ),
      request.body,
    )
  }

  /**
   * Authoritative SRN-side assistant usage for one user. This is gateway-local
   * because the assistant meter is written here, while file storage usage/quota
   * remains authoritative in the existing auth feature-flags response consumed
   * alongside this endpoint by the Users panel.
   */
  @httpGet('/users/:userUuid/usage', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async getUserUsage(request: Request, response: Response): Promise<void> {
    if (!this.requestorIsAdmin(response)) {
      response.status(403).json({ error: { message: 'Admin role required.' } })
      return
    }

    const rawUserUuid = request.params.userUuid as string
    const userUuidOrError = Uuid.create(rawUserUuid)
    if (userUuidOrError.isFailed()) {
      response.status(400).json({ error: { message: 'Invalid user uuid.' } })
      return
    }
    const userUuid = userUuidOrError.getValue().value
    const now = Date.now()
    response.setHeader('Cache-Control', 'private, no-store')

    let limits = { fiveHour: 0, weekly: 0 }
    if (this.serverSettingsResolver) {
      try {
        limits = await this.serverSettingsResolver.resolveAssistantTokenLimits()
      } catch {
        // Meter reads remain useful when the settings overlay is temporarily
        // unreadable; zero is the enforcement fallback and means unlimited.
      }
    }

    const unavailableWindow = (limitTokens: number): AdminUserUsageWindow => ({
      usedTokens: null,
      limitTokens: limitTokens > 0 ? limitTokens : 0,
      resetsAt: null,
      unavailable: true,
    })

    let fiveHour = unavailableWindow(limits.fiveHour)
    let weekly = unavailableWindow(limits.weekly)
    let meteringAvailable = false
    let totalEvents: number | null = null
    let events: AdminUserUsageResponse['history']['events'] = []
    let truncated = false

    if (this.redis?.zrangebyscore) {
      try {
        const store = new RedisTokenUsageStore(this.redis as never)
        const retainedEntries = await store.entriesWithinWeek(userUuid, now)
        fiveHour = buildWindowUsage(retainedEntries, now, FIVE_HOUR_WINDOW_MS, limits.fiveHour)
        weekly = buildWindowUsage(retainedEntries, now, WEEKLY_WINDOW_MS, limits.weekly)
        meteringAvailable = true
        totalEvents = retainedEntries.length
        const recentEntries = [...retainedEntries]
          .sort((left, right) => right.ts - left.ts)
          .slice(0, ADMIN_USER_USAGE_HISTORY_LIMIT)
        truncated = retainedEntries.length > recentEntries.length
        events = recentEntries.map((entry) => ({
          occurredAt: new Date(entry.ts).toISOString(),
          tokens: entry.tokens,
        }))
      } catch {
        // Keep explicit unavailable/null values. An empty array would otherwise
        // falsely claim that the user has no usage rather than an unreadable meter.
      }
    }

    const payload: AdminUserUsageResponse = {
      userUuid,
      source: 'srn-local-metering',
      capturedAt: new Date(now).toISOString(),
      meteringAvailable,
      tokenMeasurement: 'provider-reported-or-estimated',
      tokens: { fiveHour, weekly },
      history: {
        retentionDays: 7,
        completeLifetimeHistory: false,
        totalEvents,
        truncated,
        events,
      },
    }

    response.json(payload)
  }

  @httpPut('/users/:userUuid/feature-flags', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async setUserFeatureFlag(request: Request, response: Response): Promise<void> {
    await this.serviceProxy.callAuthServer(
      request,
      response,
      this.endpointResolver.resolveEndpointOrMethodIdentifier(
        'PUT',
        'admin/users/:userUuid/feature-flags',
        request.params.userUuid as string,
      ),
      request.body,
    )
  }

  @httpGet('/users/:email/ban-status', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async getUserBanStatus(request: Request, response: Response): Promise<void> {
    await this.serviceProxy.callAuthServer(
      request,
      response,
      this.endpointResolver.resolveEndpointOrMethodIdentifier(
        'GET',
        'admin/users/:email/ban-status',
        request.params.email as string,
      ),
      request.body,
    )
  }

  @httpPut('/users/:userUuid/ban-status', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async setUserBanStatus(request: Request, response: Response): Promise<void> {
    await this.serviceProxy.callAuthServer(
      request,
      response,
      this.endpointResolver.resolveEndpointOrMethodIdentifier(
        'PUT',
        'admin/users/:userUuid/ban-status',
        request.params.userUuid as string,
      ),
      request.body,
    )
  }

  // Standard Red Notes: reversible administrative SUSPENSION (a neutral hold,
  // distinct from a punitive ban). Status is looked up by email (like ban-status)
  // and set by uuid; both proxy to the auth admin controller, which re-gates on
  // the ADMIN_USER role and enforces the self / last-admin guards.
  @httpGet('/users/:email/suspension-status', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async getUserSuspensionStatus(request: Request, response: Response): Promise<void> {
    await this.serviceProxy.callAuthServer(
      request,
      response,
      this.endpointResolver.resolveEndpointOrMethodIdentifier(
        'GET',
        'admin/users/:email/suspension-status',
        request.params.email as string,
      ),
      request.body,
    )
  }

  @httpPut('/users/:userUuid/suspension', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async setUserSuspension(request: Request, response: Response): Promise<void> {
    await this.serviceProxy.callAuthServer(
      request,
      response,
      this.endpointResolver.resolveEndpointOrMethodIdentifier(
        'PUT',
        'admin/users/:userUuid/suspension',
        request.params.userUuid as string,
      ),
      request.body,
    )
  }

  @httpGet('/registration', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async getRegistrationFlag(request: Request, response: Response): Promise<void> {
    await this.serviceProxy.callAuthServer(
      request,
      response,
      this.endpointResolver.resolveEndpointOrMethodIdentifier('GET', 'admin/registration'),
      request.body,
    )
  }

  @httpPut('/registration', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async setRegistrationFlag(request: Request, response: Response): Promise<void> {
    await this.serviceProxy.callAuthServer(
      request,
      response,
      this.endpointResolver.resolveEndpointOrMethodIdentifier('PUT', 'admin/registration'),
      request.body,
    )
  }

  // Standard Red Notes: INVITE-URL signup control — admin invite-link CRUD. These
  // proxy to the auth admin controller (re-gated on ADMIN_USER via the cross-service
  // token). Create returns the raw invite token EXACTLY ONCE; list never returns it;
  // delete soft-revokes. The ':uuid' DELETE is declared after the collection routes
  // so it cannot shadow them.
  @httpPost('/invite-links', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async createInviteLink(request: Request, response: Response): Promise<void> {
    await this.serviceProxy.callAuthServer(
      request,
      response,
      this.endpointResolver.resolveEndpointOrMethodIdentifier('POST', 'admin/invite-links'),
      request.body,
    )
  }

  @httpGet('/invite-links', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async listInviteLinks(request: Request, response: Response): Promise<void> {
    await this.serviceProxy.callAuthServer(
      request,
      response,
      this.endpointResolver.resolveEndpointOrMethodIdentifier('GET', 'admin/invite-links'),
      request.body,
    )
  }

  @httpDelete('/invite-links/:uuid', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async revokeInviteLink(request: Request, response: Response): Promise<void> {
    await this.serviceProxy.callAuthServer(
      request,
      response,
      this.endpointResolver.resolveEndpointOrMethodIdentifier(
        'DELETE',
        'admin/invite-links/:uuid',
        request.params.uuid as string,
      ),
      request.body,
    )
  }

  // Standard Red Notes: APPROVAL / waitlist queue — admin review. List the pending
  // (approved=0) users and approve/reject one by uuid. Proxied to the auth admin
  // controller (re-gated on ADMIN_USER). Reject hard-deletes the pending row via the
  // existing DeleteAccount pipeline; approve flips the access gate + notifies.
  @httpGet('/pending-users', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async listPendingUsers(request: Request, response: Response): Promise<void> {
    await this.serviceProxy.callAuthServer(
      request,
      response,
      this.endpointResolver.resolveEndpointOrMethodIdentifier('GET', 'admin/pending-users'),
      request.body,
    )
  }

  @httpPost('/pending-users/:userUuid/approve', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async approveUser(request: Request, response: Response): Promise<void> {
    await this.serviceProxy.callAuthServer(
      request,
      response,
      this.endpointResolver.resolveEndpointOrMethodIdentifier(
        'POST',
        'admin/pending-users/:userUuid/approve',
        request.params.userUuid as string,
      ),
      request.body,
    )
  }

  @httpPost('/pending-users/:userUuid/reject', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async rejectUser(request: Request, response: Response): Promise<void> {
    await this.serviceProxy.callAuthServer(
      request,
      response,
      this.endpointResolver.resolveEndpointOrMethodIdentifier(
        'POST',
        'admin/pending-users/:userUuid/reject',
        request.params.userUuid as string,
      ),
      request.body,
    )
  }

  @httpGet('/audit-log', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async getAuditLog(request: Request, response: Response): Promise<void> {
    await this.serviceProxy.callAuthServer(
      request,
      response,
      this.endpointResolver.resolveEndpointOrMethodIdentifier('GET', 'admin/audit-log'),
      request.body,
    )
  }

  // Standard Red Notes: paginated + filtered admin user list. Pure pass-through
  // to the auth admin controller (which enforces the admin role); query params
  // (limit/offset/sort/filters) ride along via the proxy's `params: query`.
  @httpGet('/users', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async listUsers(request: Request, response: Response): Promise<void> {
    await this.serviceProxy.callAuthServer(
      request,
      response,
      this.endpointResolver.resolveEndpointOrMethodIdentifier('GET', 'admin/users'),
      request.body,
    )
  }

  /**
   * Standard Red Notes: the SYNCED ITEM (note) bytes of the accounts named in the
   * body — the half of a per-account space report that no endpoint published for
   * anybody but the caller.
   *
   * *** WHY THIS ROUTE IS HERE AND NOT UNDER `/users/:userUuid`. *** Its caller is
   * a report over a PAGE of the admin users list, and one request per row would be
   * an N+1 over up to 1500 accounts. It also deliberately carries no `:userUuid`
   * path parameter that a sibling `/users/:userUuid/...` route could claim.
   *
   * The admin role is checked here AND again in the syncing server's handler. This
   * gate is the cheap one that keeps a non-admin's request off the service bus; the
   * one that matters is the handler's, because it is the one the single-container
   * topology also runs.
   */
  @httpGet('/users/:userUuid/mfa/status', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async getUserMfaStatus(request: Request, response: Response): Promise<void> {
    if (!this.requestorIsAdmin(response)) {
      response.status(403).json({ error: { message: 'Admin role required.' } })
      return
    }
    await this.serviceProxy.callAuthServer(
      request,
      response,
      this.endpointResolver.resolveEndpointOrMethodIdentifier(
        'GET',
        'admin/users/:userUuid/mfa/status',
        request.params.userUuid as string,
      ),
      request.body,
    )
  }
  @httpPost('/users/:userUuid/mfa/reset', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async resetUserMfa(request: Request, response: Response): Promise<void> {
    if (!this.requestorIsAdmin(response)) {
      response.status(403).json({ error: { message: 'Admin role required.' } })
      return
    }
    if (response.locals.readOnlyAccess) {
      response.status(403).json({ error: { message: 'Writable admin session required.' } })
      return
    }
    await this.serviceProxy.callAuthServer(
      request,
      response,
      this.endpointResolver.resolveEndpointOrMethodIdentifier(
        'POST',
        'admin/users/:userUuid/mfa/reset',
        request.params.userUuid as string,
      ),
      request.body,
    )
  }

  @httpGet('/users/:userUuid/storage-usage', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async getUserStorageUsage(request: Request, response: Response): Promise<void> {
    if (!this.requestorIsAdmin(response)) {
      response.status(403).json({ error: { message: 'Admin role required.' } })
      return
    }
    await this.serviceProxy.callSyncingServer(
      request,
      response,
      this.endpointResolver.resolveEndpointOrMethodIdentifier(
        'GET',
        'items/storage-usage/:userUuid',
        request.params.userUuid as string,
      ),
      request.body,
    )
  }

  @httpGet('/users/:userUuid/sessions', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async getUserSessions(request: Request, response: Response): Promise<void> {
    if (!this.requestorIsAdmin(response)) {
      response.status(403).json({ error: { message: 'Admin role required.' } })
      return
    }
    await this.serviceProxy.callAuthServer(
      request,
      response,
      this.endpointResolver.resolveEndpointOrMethodIdentifier(
        'GET',
        'admin/users/:userUuid/sessions',
        request.params.userUuid as string,
      ),
      request.body,
    )
  }

  @httpPost('/item-storage-usage', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async getUsersItemStorageUsage(request: Request, response: Response): Promise<void> {
    if (!this.requestorIsAdmin(response)) {
      response.status(403).json({ error: { message: 'Admin role required.' } })
      return
    }

    await this.serviceProxy.callSyncingServer(
      request,
      response,
      this.endpointResolver.resolveEndpointOrMethodIdentifier('POST', 'items/storage-usage/by-user'),
      request.body,
    )
  }

  @httpGet('/roles', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async getAvailableRoles(request: Request, response: Response): Promise<void> {
    await this.serviceProxy.callAuthServer(
      request,
      response,
      this.endpointResolver.resolveEndpointOrMethodIdentifier('GET', 'admin/roles'),
      request.body,
    )
  }

  // Standard Red Notes: RBAC role management (read all roles with permissions +
  // edit a role's permission assignments). Proxied to the auth admin controller,
  // which re-gates on the ADMIN_USER role.
  @httpGet('/roles/detailed', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async listRolesWithPermissions(request: Request, response: Response): Promise<void> {
    await this.serviceProxy.callAuthServer(
      request,
      response,
      this.endpointResolver.resolveEndpointOrMethodIdentifier('GET', 'admin/roles/detailed'),
      request.body,
    )
  }

  @httpPut('/roles/:roleUuid/permissions', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async setRolePermissions(request: Request, response: Response): Promise<void> {
    await this.serviceProxy.callAuthServer(
      request,
      response,
      this.endpointResolver.resolveEndpointOrMethodIdentifier(
        'PUT',
        'admin/roles/:roleUuid/permissions',
        request.params.roleUuid as string,
      ),
      request.body,
    )
  }

  // Standard Red Notes: EXTENSIVE RBAC management — the permission CATALOG
  // browser, effective-permissions SIMULATOR, custom-role create/delete and the
  // role-holders INSPECTOR. All proxied to the auth admin controller, which
  // re-gates on the ADMIN_USER role.
  @httpGet('/permissions', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async getPermissionCatalog(request: Request, response: Response): Promise<void> {
    await this.serviceProxy.callAuthServer(
      request,
      response,
      this.endpointResolver.resolveEndpointOrMethodIdentifier('GET', 'admin/permissions'),
      request.body,
    )
  }

  // NOTE: static '/roles/resolve-permissions' — declared before the ':roleUuid'
  // param routes so it is never shadowed by them.
  @httpPost('/roles/resolve-permissions', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async resolveRoleSetPermissions(request: Request, response: Response): Promise<void> {
    await this.serviceProxy.callAuthServer(
      request,
      response,
      this.endpointResolver.resolveEndpointOrMethodIdentifier('POST', 'admin/roles/resolve-permissions'),
      request.body,
    )
  }

  @httpPost('/roles', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async createCustomRole(request: Request, response: Response): Promise<void> {
    await this.serviceProxy.callAuthServer(
      request,
      response,
      this.endpointResolver.resolveEndpointOrMethodIdentifier('POST', 'admin/roles'),
      request.body,
    )
  }

  @httpGet('/roles/:roleUuid/holders', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async getRoleHolders(request: Request, response: Response): Promise<void> {
    await this.serviceProxy.callAuthServer(
      request,
      response,
      this.endpointResolver.resolveEndpointOrMethodIdentifier(
        'GET',
        'admin/roles/:roleUuid/holders',
        request.params.roleUuid as string,
      ),
      request.body,
    )
  }

  @httpDelete('/roles/:roleUuid', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async deleteCustomRole(request: Request, response: Response): Promise<void> {
    await this.serviceProxy.callAuthServer(
      request,
      response,
      this.endpointResolver.resolveEndpointOrMethodIdentifier(
        'DELETE',
        'admin/roles/:roleUuid',
        request.params.roleUuid as string,
      ),
      request.body,
    )
  }

  @httpGet('/groups', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async listGroups(request: Request, response: Response): Promise<void> {
    await this.serviceProxy.callAuthServer(
      request,
      response,
      this.endpointResolver.resolveEndpointOrMethodIdentifier('GET', 'admin/groups'),
      request.body,
    )
  }

  @httpPost('/groups', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async createGroup(request: Request, response: Response): Promise<void> {
    await this.serviceProxy.callAuthServer(
      request,
      response,
      this.endpointResolver.resolveEndpointOrMethodIdentifier('POST', 'admin/groups'),
      request.body,
    )
  }

  @httpDelete('/groups/:groupUuid', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async deleteGroup(request: Request, response: Response): Promise<void> {
    await this.serviceProxy.callAuthServer(
      request,
      response,
      this.endpointResolver.resolveEndpointOrMethodIdentifier(
        'DELETE',
        'admin/groups/:groupUuid',
        request.params.groupUuid as string,
      ),
      request.body,
    )
  }

  @httpPut('/groups/:groupUuid/roles', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async setGroupRoles(request: Request, response: Response): Promise<void> {
    await this.serviceProxy.callAuthServer(
      request,
      response,
      this.endpointResolver.resolveEndpointOrMethodIdentifier(
        'PUT',
        'admin/groups/:groupUuid/roles',
        request.params.groupUuid as string,
      ),
      request.body,
    )
  }

  @httpGet('/groups/:groupUuid/members', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async listGroupMembers(request: Request, response: Response): Promise<void> {
    await this.serviceProxy.callAuthServer(
      request,
      response,
      this.endpointResolver.resolveEndpointOrMethodIdentifier(
        'GET',
        'admin/groups/:groupUuid/members',
        request.params.groupUuid as string,
      ),
      request.body,
    )
  }

  @httpPost('/groups/:groupUuid/members', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async addUserToGroup(request: Request, response: Response): Promise<void> {
    await this.serviceProxy.callAuthServer(
      request,
      response,
      this.endpointResolver.resolveEndpointOrMethodIdentifier(
        'POST',
        'admin/groups/:groupUuid/members',
        request.params.groupUuid as string,
      ),
      request.body,
    )
  }

  @httpDelete('/groups/:groupUuid/members/:userUuid', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async removeUserFromGroup(request: Request, response: Response): Promise<void> {
    await this.serviceProxy.callAuthServer(
      request,
      response,
      this.endpointResolver.resolveEndpointOrMethodIdentifier(
        'DELETE',
        'admin/groups/:groupUuid/members/:userUuid',
        request.params.groupUuid as string,
        request.params.userUuid as string,
      ),
      request.body,
    )
  }

  @httpGet('/users/:userUuid/effective-permissions', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async getUserEffectivePermissions(request: Request, response: Response): Promise<void> {
    await this.serviceProxy.callAuthServer(
      request,
      response,
      this.endpointResolver.resolveEndpointOrMethodIdentifier(
        'GET',
        'admin/users/:userUuid/effective-permissions',
        request.params.userUuid as string,
      ),
      request.body,
    )
  }

  @httpPut('/users/:userUuid/admin-role', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async setUserAdminRole(request: Request, response: Response): Promise<void> {
    await this.serviceProxy.callAuthServer(
      request,
      response,
      this.endpointResolver.resolveEndpointOrMethodIdentifier(
        'PUT',
        'admin/users/:userUuid/admin-role',
        request.params.userUuid as string,
      ),
      request.body,
    )
  }

  @httpDelete('/users/:userUuid/mfa-secret', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async resetUserMFA(request: Request, response: Response): Promise<void> {
    await this.serviceProxy.callAuthServer(
      request,
      response,
      this.endpointResolver.resolveEndpointOrMethodIdentifier(
        'DELETE',
        'admin/users/:userUuid/mfa-secret',
        request.params.userUuid as string,
      ),
      request.body,
    )
  }

  @httpPost('/users/:userUuid/fix-quota', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async fixUserQuota(request: Request, response: Response): Promise<void> {
    await this.serviceProxy.callAuthServer(
      request,
      response,
      this.endpointResolver.resolveEndpointOrMethodIdentifier(
        'POST',
        'admin/users/:userUuid/fix-quota',
        request.params.userUuid as string,
      ),
      request.body,
    )
  }

  // Standard Red Notes: admin-initiated HARD DELETE of a target account across all
  // services (reuses the existing DeleteAccount pipeline server-side). Declared
  // AFTER the more specific '/users/:userUuid/mfa-secret' DELETE above so this
  // bare ':userUuid' route never shadows it. The auth admin controller re-gates on
  // ADMIN_USER and enforces the self / last-admin / confirm-email guards; the
  // type-the-email confirmation rides along in the request body.
  @httpDelete('/users/:userUuid', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async deleteUser(request: Request, response: Response): Promise<void> {
    await this.serviceProxy.callAuthServer(
      request,
      response,
      this.endpointResolver.resolveEndpointOrMethodIdentifier(
        'DELETE',
        'admin/users/:userUuid',
        request.params.userUuid as string,
      ),
      request.body,
    )
    // Only after auth answered with a success: a refused deletion (last admin,
    // wrong confirmation, not an admin) leaves the gateway's stores alone.
    await purgeGatewayUserDataAfterDeletion(this.userDataPurger, response, request.params.userUuid)
  }

  /**
   * Standard Red Notes: gateway-LOCAL read-only server status for the admin
   * panel's Server tab. Admin-gated (403 for non-admins, mirroring the auth
   * admin controller) because it reveals deployment/topology detail. Returns:
   *   - masterSwitches: which env-gated operator features are on at the gateway
   *     (server OCR, workflows, assistant providers, update check). The
   *     auth-held switches (NEXTCLOUD_BACKUPS_ENABLED, DISABLE_USER_REGISTRATION)
   *     ride along on GET /v1/admin/registration instead.
   *   - health: the gateway's own Redis reachability (null = no Redis
   *     configured) plus the auth server's /healthcheck/readiness (DB + Redis),
   *     probed server-side under a short timeout. Every failure degrades to a
   *     field value — this endpoint itself always answers 200 for admins.
   */
  @httpGet('/server-status', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async getServerStatus(_request: Request, response: Response): Promise<void> {
    if (!this.requestorIsAdmin(response)) {
      response.status(403).json({ error: { message: 'Admin role required.' } })

      return
    }

    // Effective assistant config: persisted admin overrides win over env (see
    // ServerSettingsResolver); the env-bound config is the fallback.
    let assistantConfig = this.assistantProviderConfig
    if (this.serverSettingsResolver) {
      try {
        assistantConfig = await this.serverSettingsResolver.resolveAssistantConfig()
      } catch {
        // A broken settings overlay must not take server-status down.
      }
    }
    const assistantProviders = assistantConfig ? configuredProviders(assistantConfig) : []
    // Never throws; unset UPDATE_CHECK_URL reports { configured: false }.
    const updateCheck = this.updateCheckService ? await this.updateCheckService.getStatus(false) : null

    let gatewayRedis: boolean | null = null
    if (this.redis) {
      try {
        await this.withTimeout(this.redis.ping(), 2000)
        gatewayRedis = true
      } catch {
        gatewayRedis = false
      }
    }

    const auth = await this.probeAuthReadiness()

    // Standard Red Notes: per-service readiness for EVERY backend service, probed
    // in parallel over the internal network under a short timeout. Degrades per
    // field (never 5xx).
    const services = await this.probeServices(auth)

    response.json({
      masterSwitches: {
        ocrServerEnabled: this.ocrServerEnabled ?? false,
        workflowsEnabled: this.workflowsEnabled ?? false,
        assistantConfigured: assistantProviders.length > 0,
        assistantProviders,
        updateCheckConfigured: updateCheck?.configured ?? false,
        currentVersion: updateCheck?.currentVersion ?? null,
        currentRevision: updateCheck?.currentRevision,
      },
      health: {
        gateway: { redis: gatewayRedis },
        auth,
      },
      // Standard Red Notes: read-only forwarded-client-IP config (boot settings). The
      // admin panel shows these so an operator can confirm how the real client IP is
      // resolved for rate limiting / session security. `trustProxy` empty means the
      // built-in default (loopback/linklocal/uniquelocal); `clientIpHeader` empty
      // means no trusted header is read (request.ip only).
      network: {
        trustProxy: this.trustProxy && this.trustProxy.trim() !== '' ? this.trustProxy.trim() : null,
        clientIpHeader: this.clientIpHeader && this.clientIpHeader !== '' ? this.clientIpHeader : null,
      },
      services,
    })
  }

  /**
   * Standard Red Notes: gateway-LOCAL diagnosis of the realtime sync lane, for
   * the admin panel's Diagnostics tab. Admin-gated HARD (403 for non-admins),
   * exactly like /server-status.
   *
   * This exists because the deployment's most expensive question — "why is
   * everything running over HTTP?" — has had no answer reachable from a browser.
   * `/v1/sockets/sync/capabilities` is public and static by design, so it returns
   * a bare empty list; the boot log narrows it only as far as "durable backend and
   * shared Redis state are required", which does not say WHICH. Answering it has
   * meant reading bin/server.ts against the running environment by hand.
   *
   * Three layers, because they fail independently and an operator needs to know
   * which one to fix:
   *   - `gate`: the BOOT-time conjunction. Names each unmet condition by the
   *     environment variable that fixes it, plus the FILES_V1 sub-gate.
   *   - `live`: what the gateway is doing RIGHT NOW — the capability list it
   *     would serve, and its own refusal reasons for a lane that was built but is
   *     currently declining (stopping, a store that went away).
   *   - `protocol`: what this server build can negotiate at all, so the client
   *     can flag operations it does not implement.
   *
   * *** SECURITY ***
   * Presence, never values. Every string in this payload is a compile-time
   * constant or a closed-enum code; no environment value, URL, host or secret can
   * reach it — see SyncGateDiagnostics, whose recorder accepts only booleans and
   * literal keys. `AdminController.spec.ts` pins that with a scan of the whole
   * serialized response against planted secret values.
   */
  @httpGet('/sync-diagnostics', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async getSyncDiagnostics(request: Request, response: Response): Promise<void> {
    if (!this.requestorIsAdmin(response)) {
      response.status(403).json({ error: { message: 'Admin role required.' } })

      return
    }

    const capabilities = syncWebSocketAccessService.capabilities().capabilities
    const unavailabilityReasons = [...syncWebSocketAccessService.unavailabilityReasons()]
    const deployment = deploymentDiagnostics.report()

    // Standard Red Notes: the two reads that need I/O, taken together so the
    // admin request pays for one round trip rather than two. Neither can fail
    // the endpoint: each degrades to a closed token or an absent field.
    const [authRuntime, consumerCount] = await Promise.all([
      this.probeAuthRuntime(),
      this.probeQueueConsumerCount(
        deployment.presence['SQS_QUEUE_URL'] === true || deployment.presence['API_GATEWAY_SQS_QUEUE_URL'] === true,
      ),
    ])
    // Split rather than spread whole: the datastore is its own top-level block
    // (the Backend section owns it) and the outbox census belongs under
    // `queues`, so a blind spread would also plant both inside `runtime`, where
    // a second copy would start drifting.
    const { datastore, queue, ...authSession } = authRuntime.reading ?? {}

    response.json({
      capturedAt: new Date().toISOString(),
      gate: syncGateDiagnostics.report(),
      // Standard Red Notes: the RUNTIME facts the panel could not reach. The
      // gateway's own uptime (the answer to "I changed the setting and
      // restarted — did it take?"), and the auth-owned half: the EFFECTIVE
      // session-cookie attributes and the legacy-session switch, which are read
      // by the AUTH process, default to ON when unset (so a presence boolean
      // would invert the diagnosis), and are not observable from a browser at
      // all — the session cookie is HttpOnly and a cookie's attributes are never
      // exposed to a page even when the cookie is.
      //
      // Deliberately NOT here: the internal gRPC secret's threshold state. It is
      // derivable from the lane decision plus one presence boolean that
      // `deployment` below already carries, and the panel already derives it
      // there; a second derivation on this side would be two implementations of
      // one rule, and the one that disagrees silently is the server's.
      runtime: {
        processUptimeSeconds: Math.min(Math.floor(process.uptime()), MAX_UPTIME_SECONDS),
        authRuntimeProbe: authRuntime.outcome,
        ...authSession,
      },
      // Standard Red Notes: the durable store, as the service that OWNS the
      // handle reports it. The gateway holds no database handle, and a readiness
      // probe cannot see the defect this block exists for: an initialized
      // `DataSource` whose queries do not complete answers HTTP perfectly.
      // Absent when the auth runtime route did not answer.
      datastore,
      // Standard Red Notes: the queue census and the verdict it resolves.
      //
      // `collided` is not derivable from presence: a standalone gateway with one
      // bare queue and a compose stack whose workers inherited the gateway's
      // bare queue produce IDENTICAL presence booleans. The missing half is
      // whether a SECOND consumer exists, which only this process can see — the
      // sibling workers are supervisord programs in this container. The count is
      // published as the primitive, and `separation` combines it with presence
      // once, here, so the two can never disagree.
      //
      // Both are omitted rather than guessed when the control channel did not
      // answer. ABSENT IS NOT `1`: a census that was never taken must not read as
      // "I am the only consumer" on the deployment whose workers are elsewhere.
      //
      // The DEAD-ROW CENSUS rides along here, from the service that owns the
      // handle. A terminal outbox row is the one queue fact with no observer
      // anywhere: the dispatcher's claim predicate never matches it again, so
      // the realtime invalidation it carries is retried by nothing, nothing logs
      // a second time, and the pane has stated in its own report that no
      // endpoint reports a count. `deadLetterRequeueable` is published beside it
      // because it decides what the count means — rows a drain loop could still
      // take, or a backlog whose remedy is to re-trigger the source event.
      // Both are ABSENT, never zero, when the census was not taken.
      queues: {
        separation: deriveQueueSeparation({
          ownPrefixedQueuePresent: deployment.presence['API_GATEWAY_SQS_QUEUE_URL'] === true,
          bareQueuePresent: deployment.presence['SQS_QUEUE_URL'] === true,
          mode: deployment.mode,
          consumerCount,
        }),
        consumerCount,
        // Named field by field rather than spread: the reading is reconstructed
        // by the allowlist, and naming the two members here keeps the block's
        // shape a statement this file makes rather than one it inherits.
        deadLetterRows: queue?.deadLetterRows,
        deadLetterRequeueable: queue?.deadLetterRequeueable,
      },
      // Standard Red Notes: GATEWAY ADMISSION AND TRAFFIC — whether clients
      // arrive at the socket at all, and whether they are being turned away.
      //
      // No endpoint published one of these, so the panel's whole block rendered
      // a single sentence saying so. They are unreachable from a browser by
      // construction: a refused upgrade is closed with a 1008 no screen reads,
      // and the browser that was refused is not the browser reading this pane.
      //
      // ALL OR NOTHING. The panel renders all ten rows the moment ONE member is
      // defined, so a partial fill would be nine rows reading "not reported" as
      // though they had been measured and found empty. The block is therefore
      // omitted ENTIRELY when no gateway is attached, and otherwise carries
      // every member.
      //
      // The probe is built from THIS request's headers so the one per-request
      // member — "would you admit the origin I arrived from" — is answered by
      // the gateway's own upgrade predicate rather than by a second copy of the
      // rule. What comes back is read BY ALLOWLIST: the gateway is a separately
      // versioned package, and a field it grows later must not reach a client
      // by riding along in a spread.
      //
      // SECRECY: a refusal is a count against a closed cause, never an
      // identified client. The allowlist's CONTENTS never leave the gateway —
      // only how many rules it holds and one boolean about the asking client's
      // own origin, which that client already possesses.
      admission: readGatewayAdmission(
        webSocketGatewayAccessService.admission(
          admissionProbeFromHeaders(
            request.headers,
            (request.socket as { encrypted?: boolean } | undefined)?.encrypted === true,
          ),
        ),
      ),
      // Standard Red Notes: topology + configuration PRESENCE. The gate says
      // which precondition is unmet; this says what the operator can actually do
      // about it, because the right action differs per topology and the panel
      // must not recommend a variable this deployment never reads. Same secrecy
      // contract as the gate: booleans and closed enums only.
      deployment,
      // Standard Red Notes: the RUNTIME counterpart to `deployment`. The
      // service-proxy branch is recorded once at boot, so a gRPC listener that
      // dies afterwards leaves `boundServiceProxy: 'grpc'` reading healthy
      // forever while every call is actually served over HTTP. These counters
      // are what separate "bound gRPC and healthy" from "bound gRPC, serving
      // HTTP" — and `refusedCalls` keeps the calls the gateway correctly
      // DECLINED to re-deliver visible beside them. Same secrecy contract:
      // counts, durations and closed enums only.
      transportFallback: grpcTransportFallbackDiagnostics.report(),
      live: {
        capabilities,
        unavailabilityReasons,
        // C9: the attached gateway's own health snapshot (push bridge, SQS
        // consumer, relay, sync lane); undefined when no gateway is attached.
        realtime: webSocketGatewayAccessService.health(),
        // What POST /v1/sockets/sync/ticket would do if asked right now: it
        // refuses with 503 SYNC_DISABLED on an empty capability list, so this is
        // the single field that answers "can this client get onto the socket".
        ticketAvailable: capabilities.length > 0 && unavailabilityReasons.length === 0,
      },
      protocol: {
        version: SYNC_PROTOCOL_VERSION,
        // Every operation this SERVER build knows how to negotiate. Whether a
        // given one is actually offered is decided per connection at AUTHENTICATED
        // time (it depends on which adapters composed), so the client compares
        // this against what its own socket negotiated.
        serverOperations: [...SYNC_SERVER_OPERATIONS],
      },
    })
  }

  /**
   * Standard Red Notes: list the supervisord programs the admin panel may control
   * plus whether service control is actually usable on this server. Admin-gated
   * HARD (403 for non-admins). `available` is false on an older image whose
   * supervisord conf lacks the [supervisorctl] socket sections (supervisorctl
   * cannot reach supervisord) — the UI then hides the lifecycle controls. When
   * the service is not bound at all it also degrades to available:false rather
   * than 404, so the whole feature is a single clean signal for the UI.
   */
  @httpGet('/services', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async listControllableServices(_request: Request, response: Response): Promise<void> {
    if (!this.requestorIsAdmin(response)) {
      response.status(403).json({ error: { message: 'Admin role required.' } })

      return
    }

    // Standard Red Notes: the OPT-IN container-restart (docker-socket-proxy)
    // capability rides along in the same response so the UI learns about it in
    // one call. `enabled` = operator set the flag + proxy URL; `available` =
    // enabled AND the proxy is actually reachable. Both false (with an empty
    // allowlist) when the service is unbound / off — the UI then hides the
    // Redis/DB controls entirely.
    const docker = await this.dockerCapability()

    if (!this.serviceControlService) {
      response.json({ available: false, programs: [], docker })

      return
    }

    const available = await this.serviceControlService.isAvailable()

    response.json({ available, programs: this.serviceControlService.getControllablePrograms(), docker })
  }

  /**
   * Standard Red Notes: resolve the docker-restart capability block for the
   * /services response. OFF BY DEFAULT — reports enabled:false/available:false
   * (empty allowlist) when the service is unbound or the operator has not turned
   * it on. Never throws.
   */
  private async dockerCapability(): Promise<{ enabled: boolean; available: boolean; containers: string[] }> {
    if (!this.dockerServiceControlService || !this.dockerServiceControlService.isEnabled()) {
      return { enabled: false, available: false, containers: [] }
    }

    const available = await this.dockerServiceControlService.isAvailable()

    return { enabled: true, available, containers: this.dockerServiceControlService.getAllowedContainers() }
  }

  /**
   * Standard Red Notes: OPT-IN container restart (Redis cache / MariaDB) through
   * the locked-down docker-socket-proxy. Admin-gated HARD (403 for non-admins),
   * allowlist-gated ({cache, db} only — anything else 400 with no HTTP call),
   * and audit-logged on every attempt. OFF BY DEFAULT: when the capability is not
   * enabled it returns 503 (never actually touching Docker); an unreachable proxy
   * likewise degrades to 503. NEVER a 500.
   */
  @httpPost('/containers/:name/restart', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async restartContainer(request: Request, response: Response): Promise<void> {
    if (!this.requestorIsAdmin(response)) {
      response.status(403).json({ error: { message: 'Admin role required.' } })

      return
    }

    const name = String(request.params.name ?? '')
    const adminUuid = ((response.locals as { user?: { uuid?: string } }).user ?? {}).uuid ?? null
    const audit = (outcome: string): void => {
      this.logger?.info('admin container-control', {
        audit: 'admin.container-control',
        adminUuid,
        container: name,
        action: 'restart',
        outcome,
      })
    }

    if (!this.dockerServiceControlService || !this.dockerServiceControlService.isEnabled()) {
      audit('disabled')
      response.status(503).json({
        error: {
          message: 'Container control is not enabled on this server. Enable the docker-socket-proxy (ops profile).',
        },
      })

      return
    }

    // Reject non-allowlisted names up front — before any HTTP call to the proxy.
    if (!this.dockerServiceControlService.isAllowed(name)) {
      audit('invalid-container')
      response.status(400).json({ error: { message: `Unknown or non-restartable container: ${name}.` } })

      return
    }

    const outcome = await this.dockerServiceControlService.restart(name)
    audit(outcome.kind)

    switch (outcome.kind) {
      case 'ok':
        response.json({ container: outcome.container, action: 'restart', status: 'restarting' })

        return
      case 'disabled':
        response.status(503).json({ error: { message: 'Container control is not enabled on this server.' } })

        return
      case 'invalid-container':
        response.status(400).json({ error: { message: `Unknown or non-restartable container: ${outcome.container}.` } })

        return
      case 'unavailable':
        response.status(503).json({ error: { message: outcome.message } })

        return
      case 'error':
        response.status(502).json({ error: { message: outcome.message } })

        return
    }
  }

  /**
   * Standard Red Notes: restart a supervisord-managed program. For the special
   * api-gateway program (the process serving THIS request) a restart requires
   * `?confirmSelfInterrupt=true`; the response is sent (202) BEFORE the restart
   * is fired, since supervisord terminates this process mid-restart and the
   * admin's connection drops for a few seconds.
   */
  @httpPost('/services/:name/restart', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async restartService(request: Request, response: Response): Promise<void> {
    await this.handleServiceControl(request, response, 'restart')
  }

  /**
   * Standard Red Notes: stop a supervisord-managed program. Stopping the
   * api-gateway is FORBIDDEN (it would take the whole server offline and kill the
   * responder) — that returns 409, never actually stopping the gateway.
   */
  @httpPost('/services/:name/stop', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async stopService(request: Request, response: Response): Promise<void> {
    await this.handleServiceControl(request, response, 'stop')
  }

  /** Standard Red Notes: start a stopped supervisord-managed program. */
  @httpPost('/services/:name/start', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async startService(request: Request, response: Response): Promise<void> {
    await this.handleServiceControl(request, response, 'start')
  }

  /**
   * Shared handler for the three lifecycle actions. Admin-gated, allowlist-gated
   * (invalid names 400 BEFORE any process spawn), audit-logged on every attempt
   * (action + target program + outcome, never any secret), and self-interrupt
   * safe for the api-gateway program. Fails soft: an unavailable supervisorctl
   * degrades to 503, an action failure to 502 — never a 500 crash.
   */
  private async handleServiceControl(request: Request, response: Response, action: ServiceAction): Promise<void> {
    if (!this.requestorIsAdmin(response)) {
      response.status(403).json({ error: { message: 'Admin role required.' } })

      return
    }

    if (!this.serviceControlService) {
      response.status(503).json({ error: { message: 'Service control is not available on this server.' } })

      return
    }

    const name = String(request.params.name ?? '')
    const confirmSelfInterrupt =
      String((request.query as Record<string, unknown>).confirmSelfInterrupt ?? '') === 'true'
    const adminUuid = ((response.locals as { user?: { uuid?: string } }).user ?? {}).uuid ?? null

    const audit = (outcome: string): void => {
      this.logger?.info('admin service-control', {
        audit: 'admin.service-control',
        adminUuid,
        program: name,
        action,
        outcome,
        confirmSelfInterrupt,
      })
    }

    // Reject non-allowlisted names up front — before the gateway self-restart
    // fast path — so a bogus :name can never trigger a real restart.
    if (!this.serviceControlService.isControllable(name)) {
      audit('invalid-program')
      response.status(400).json({ error: { message: `Unknown or non-controllable service: ${name}.` } })

      return
    }

    // api-gateway self-restart: answer FIRST (202), then fire the restart. We do
    // not await it — supervisord kills this process during the restart, so the
    // promise would never resolve to write a response.
    if (name === API_GATEWAY_PROGRAM && action === 'restart') {
      if (!confirmSelfInterrupt) {
        audit('forbidden:requires-confirmation')
        response.status(409).json({
          error: {
            message:
              'Restarting the API gateway will drop your admin connection for a few seconds. Retry with confirmSelfInterrupt=true to proceed.',
          },
          requiresConfirmation: true,
        })

        return
      }

      audit('accepted:self-interrupt')
      response.status(202).json({
        program: name,
        action,
        selfInterrupt: true,
        status: 'restarting',
        message: 'API gateway restart requested. Your connection will drop briefly while it restarts.',
      })

      void this.serviceControlService.control(name, 'restart', { confirmSelfInterrupt: true })

      return
    }

    const outcome = await this.serviceControlService.control(name, action, { confirmSelfInterrupt })
    audit(outcome.kind)

    switch (outcome.kind) {
      case 'ok':
        response.json({ program: outcome.program, action: outcome.action, status: outcome.status })

        return
      case 'invalid-program':
        response.status(400).json({ error: { message: `Unknown or non-controllable service: ${outcome.program}.` } })

        return
      case 'forbidden':
        response
          .status(409)
          .json({ error: { message: outcome.reason }, requiresConfirmation: outcome.requiresConfirmation ?? false })

        return
      case 'unavailable':
        response.status(503).json({ error: { message: outcome.message } })

        return
      case 'error':
        response.status(502).json({ error: { message: outcome.message } })

        return
    }
  }

  /**
   * Standard Red Notes: tail recent server logs for the admin panel's Logs tab.
   * Admin-gated HARD (403 for non-admins). Read-only, so no audit entry. Reads
   * the container's supervisord per-service log files through AdminLogsService;
   * when logs are not file-based/available it degrades to an empty result.
   * Query params: limit (default 200, MAX 500), service (filter), level (filter).
   */
  @httpGet('/logs', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async getLogs(request: Request, response: Response): Promise<void> {
    if (!this.requestorIsAdmin(response)) {
      response.status(403).json({ error: { message: 'Admin role required.' } })

      return
    }

    if (!this.adminLogsService) {
      response.json({ entries: [], truncated: false })

      return
    }

    const query = request.query as Record<string, string | undefined>

    const MAX_LIMIT = 500
    let limit = query.limit !== undefined ? Number.parseInt(query.limit, 10) : 200
    if (!Number.isFinite(limit) || limit <= 0) {
      limit = 200
    }
    limit = Math.min(limit, MAX_LIMIT)

    const order = request.query.order
    const search = request.query.search
    const since = request.query.since
    if (
      (order !== undefined && order !== 'asc' && order !== 'desc') ||
      (request.query.service !== undefined && typeof request.query.service !== 'string') ||
      (request.query.level !== undefined && typeof request.query.level !== 'string') ||
      (search !== undefined && (typeof search !== 'string' || search.length > 256)) ||
      (since !== undefined && (typeof since !== 'string' || normalizeLogTimestamp(since) === null))
    ) {
      response.status(400).json({ error: { message: 'Invalid log order, search, or since filter.' } })
      return
    }

    try {
      const result = await this.adminLogsService.tail({
        limit,
        service: query.service !== undefined && query.service.trim() !== '' ? query.service.trim() : undefined,
        level: query.level !== undefined && query.level.trim() !== '' ? query.level.trim() : undefined,
        ...(order !== undefined ? { order } : {}),
        ...(typeof search === 'string' && search.trim() ? { search: search.trim() } : {}),
        ...(typeof since === 'string' ? { since: normalizeLogTimestamp(since)! } : {}),
      })
      response.json(result)
    } catch {
      response.json({ entries: [], truncated: false })

      return
    }
  }

  /** Effective application policy for the signed-in account. */
  @httpGet('/editor-policy', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async getEditorPolicy(_request: Request, response: Response): Promise<void> {
    const userId = (response.locals as { user?: { uuid?: string } }).user?.uuid?.toLowerCase()
    const { server = {}, override = {} } = (await this.serverSettingsResolver?.readUserEditorPolicy(userId)) ?? {}
    const policy = { ...server, ...override }
    response.setHeader('Cache-Control', 'no-store')
    response.json({
      ...(this.requestorIsAdmin(response)
        ? {
            instanceAppearance: {
              hideSingleTab: server.hideSingleTab,
              useSkeletonLoaders: server.useSkeletonLoaders,
              notesPanelEnabled: server.notesPanelEnabled,
              showLegacyNoteTypes: server.showLegacyNoteTypes,
              formBuilderEnabled: server.formBuilderEnabled,
              showMissingSurvivorAlert: server.showMissingSurvivorAlert,
            },
          }
        : {}),
      hideSingleTab: policy.hideSingleTab,
      allowRecurringSubtasks: policy.allowRecurringSubtasks,
      localMultiCursorEnabled: policy.localMultiCursorEnabled ?? true,
      useSkeletonLoaders: policy.useSkeletonLoaders,
      notesPanelEnabled: policy.notesPanelEnabled,
      showLegacyNoteTypes: policy.showLegacyNoteTypes,
      formBuilderEnabled: policy.formBuilderEnabled,
      showMissingSurvivorAlert: policy.showMissingSurvivorAlert,
      contactDiscovery: policy.contactDiscovery,
      trashAlertItems: server.trashAlertItems,
      trashAlertMiB: server.trashAlertMiB,
      allowContactDiscoveryAvatars: policy.allowContactDiscoveryAvatars ?? false,
    })
  }

  @httpGet('/users/:userUuid/editor-policy', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async getUserEditorPolicy(request: Request, response: Response): Promise<void> {
    await this.handleUserEditorPolicy(request, response, false)
  }

  @httpPut('/users/:userUuid/editor-policy', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async setUserEditorPolicy(request: Request, response: Response): Promise<void> {
    await this.handleUserEditorPolicy(request, response, true)
  }

  private async handleUserEditorPolicy(request: Request, response: Response, update: boolean): Promise<void> {
    if (!this.requestorIsAdmin(response)) {
      response.status(403).json({ error: { message: 'Admin role required.' } })
      return
    }
    const userId = String(request.params.userUuid).toLowerCase()
    if (!isEditorPolicyUserId(userId)) {
      response.status(400).json({ error: { message: 'Invalid user ID.' } })
      return
    }
    if (!this.serverSettingsResolver) {
      response.status(503).json({ error: { message: 'Server settings are not available on this deployment.' } })
      return
    }
    response.setHeader('Cache-Control', 'no-store')
    if (!update) {
      response.json((await this.serverSettingsResolver.readUserEditorPolicy(userId, true)).override)
      return
    }
    const body: unknown = request.body
    if (!body || typeof body !== 'object' || Array.isArray(body) || !Object.keys(body).length) {
      response.status(400).json({ error: { message: 'Provide at least one account policy.' } })
      return
    }
    const patch: UserEditorPolicyPatch = {}
    for (const [name, value] of Object.entries(body)) {
      const key = USER_EDITOR_POLICY_KEYS.find((candidate) => candidate === name)
      if (!key || (value !== null && typeof value !== 'boolean')) {
        response.status(400).json({ error: { message: 'Invalid account policy.' } })
        return
      }
      patch[key] = value
    }
    const policy = await this.serverSettingsResolver.setUserEditorPolicy(userId, patch)
    this.logger?.info('admin account editor policy updated', {
      audit: 'admin.user-editor-policy.update',
      adminUuid: (response.locals as { user?: { uuid?: string } }).user?.uuid,
      userUuid: userId,
      changedSettings: Object.keys(patch),
    })
    response.json(policy)
  }

  @httpGet('/language-policy')
  async getLanguagePolicy(_request: Request, response: Response): Promise<void> {
    const policy = await this.serverSettingsResolver?.resolveEditorPolicy()
    response.setHeader('Cache-Control', 'no-store')
    response.json({ interfaceLanguage: policy?.interfaceLanguage })
  }

  @httpGet('/branding')
  async getBranding(_request: Request, response: Response): Promise<void> {
    response.setHeader('Cache-Control', 'no-store')
    response.json((await this.serverSettingsResolver?.resolveBranding()) ?? effectiveInstanceBranding())
  }

  @httpGet('/branding/manifest')
  async getBrandingManifest(request: Request, response: Response): Promise<void> {
    response.setHeader('Cache-Control', 'no-store')
    response.setHeader('Content-Type', 'application/manifest+json')
    const branding = (await this.serverSettingsResolver?.resolveBranding()) ?? effectiveInstanceBranding()
    const manifest = instanceBrandingManifest(branding, request.query?.theme === 'dark', request.query?.locale)
    response.setHeader('Content-Language', manifest.lang)
    response.json(manifest)
  }

  @httpPut('/branding', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async setBranding(request: Request, response: Response): Promise<void> {
    if (!this.requestorIsAdmin(response)) {
      response.status(403).json({ error: { message: 'Admin role required.' } })
      return
    }
    if (!this.serverSettingsResolver) {
      response.status(503).json({ error: { message: 'Server settings are not available on this deployment.' } })
      return
    }
    const branding = parseBrandingSettings(request.body)
    if (!branding) {
      response.status(400).json({ error: { message: 'Invalid branding names, image URLs, or accent colors.' } })
      return
    }
    const result = await this.serverSettingsResolver.replaceBranding(branding)
    this.logger?.info('admin instance branding updated', {
      audit: 'admin.branding.update',
      adminUuid: (response.locals as { user?: { uuid?: string } }).user?.uuid,
    })
    response.setHeader('Cache-Control', 'no-store')
    response.json(result)
  }

  @httpGet('/access-policies', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async getAccessPolicies(_request: Request, response: Response): Promise<void> {
    response.setHeader('Cache-Control', 'no-store')
    if (response.locals.mcpScope || !this.requestorIsAdmin(response)) {
      response.status(403).json({ error: { message: 'Admin role required.' } })
      return
    }
    if (!this.serverSettingsResolver) {
      response.status(503).json({ error: { message: 'Server settings are not available on this deployment.' } })
      return
    }
    try {
      response.json(await this.serverSettingsResolver.readAccessPolicies())
    } catch {
      response.status(503).json({ error: { message: 'Access policies could not be read.' } })
    }
  }

  @httpPut('/access-policies', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async setAccessPolicies(request: Request, response: Response): Promise<void> {
    response.setHeader('Cache-Control', 'no-store')
    if (response.locals.mcpScope || !this.requestorIsAdmin(response)) {
      response.status(403).json({ error: { message: 'Admin role required.' } })
      return
    }
    if (!this.serverSettingsResolver) {
      response.status(503).json({ error: { message: 'Server settings are not available on this deployment.' } })
      return
    }
    const body: unknown = request.body
    if (
      !hasOnlyKeys(body, ['policies', 'previous']) ||
      !Object.hasOwn(body, 'policies') ||
      !Object.hasOwn(body, 'previous')
    ) {
      response.status(400).json({ error: { message: 'Invalid access policies or previous policies.' } })
      return
    }
    // A JSON parser in another VM can produce foreign prototypes. Normalize
    // those arrays before both domain validation and strict snapshot comparison.
    const localJson = (value: unknown): unknown =>
      Array.isArray(value) && !(value instanceof Array) ? JSON.parse(JSON.stringify(value)) : value
    const policies = localJson(body.policies)
    const previous = localJson(body.previous)
    if (!validAccessPolicies(policies) || !validAccessPolicies(previous)) {
      response.status(400).json({ error: { message: 'Invalid access policies or previous policies.' } })
      return
    }
    const result = await this.serverSettingsResolver.replaceAccessPolicies(policies, previous).catch(() => 'failed')
    if (result === 'conflict') {
      response.status(409).json({ error: { message: 'Access policies changed. Reload before saving.' } })
      return
    }
    if (result === 'too-large') {
      response.status(413).json({ error: { message: 'Access policies exceed the shared settings size limit.' } })
      return
    }
    if (result !== 'updated') {
      const message =
        result === 'unconfigured' ? 'Configure a shared SERVER_SETTINGS_PATH first.' : 'Access policies could not be saved.'
      response.status(503).json({ error: { message } })
      return
    }
    this.logger?.info('admin access policies updated', {
      audit: 'admin.access-policies.update',
      adminUuid: (response.locals as { user?: { uuid?: string } }).user?.uuid,
      changedSettings: ['accessPolicies'],
    })
    response.json({ policies, configured: true })
  }

  /** Masked runtime settings and their sources, available to instance administrators. */
  @httpGet('/server-settings', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async getServerSettings(_request: Request, response: Response): Promise<void> {
    if (!this.requestorIsAdmin(response)) {
      response.status(403).json({ error: { message: 'Admin role required.' } })

      return
    }

    if (!this.serverSettingsResolver) {
      response.status(503).json({ error: { message: 'Server settings are not available on this deployment.' } })

      return
    }

    response.json(await this.serverSettingsResolver.view())
  }

  /**
   * Standard Red Notes: update runtime server settings. Accepts a PARTIAL body —
   * only the provided keys change. Per key: a concrete value persists an
   * admin override (which WINS over env), an explicit `null` CLEARS the
   * persisted override (falling back to env), and an absent key is untouched.
   * Values are validated (URLs must parse as http/https, the daily limit must
   * be an integer >= 0, keys must be non-empty strings). Changes take effect on
   * next use — consumers read through the ServerSettingsResolver per request.
   * The change is audit-logged as a structured log line carrying setting NAMES
   * only, never values (the gateway has no audit-log store of its own; the
   * auth-side audit log is not reachable from this gateway-local endpoint).
   */
  @httpPut('/server-settings', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async setServerSettings(request: Request, response: Response): Promise<void> {
    if (!this.requestorIsAdmin(response)) {
      response.status(403).json({ error: { message: 'Admin role required.' } })

      return
    }

    if (!this.serverSettingsResolver) {
      response.status(503).json({ error: { message: 'Server settings are not available on this deployment.' } })

      return
    }

    // Read the raw persisted profiles first so the validator can preserve a
    // profile's (and a backend profile's) write-only key when the UI resubmits
    // it without the secret.
    let existingProfiles: PersistedAiProfile[] | undefined
    let existingBackendProfiles: PersistedBackendProfile[] | undefined
    try {
      existingProfiles = await this.serverSettingsResolver.getPersistedAiProfiles()
    } catch {
      existingProfiles = undefined
    }
    try {
      existingBackendProfiles = await this.serverSettingsResolver.getPersistedBackendProfiles()
    } catch {
      existingBackendProfiles = undefined
    }

    const parsed = this.parseServerSettingsBody(request.body, existingProfiles, existingBackendProfiles)
    if ('error' in parsed) {
      response.status(400).json({ error: { message: parsed.error } })

      return
    }
    if (parsed.changedSettings.length === 0) {
      response.status(400).json({ error: { message: 'No recognized settings provided.' } })

      return
    }

    if (parsed.patch.emailDelivery) {
      const emailDeliveryError = await this.serverSettingsResolver.validateEmailDeliveryPatch(
        parsed.patch.emailDelivery,
      )
      if (emailDeliveryError) {
        response.status(400).json({ error: { message: emailDeliveryError } })

        return
      }
    }

    await this.serverSettingsResolver.applyPatch(parsed.patch)

    // Audit: setting NAMES only — never values, never key material.
    const adminUuid = ((response.locals as { user?: { uuid?: string } }).user ?? {}).uuid ?? null
    this.logger?.info('admin server-settings updated', {
      audit: 'admin.server-settings.update',
      adminUuid,
      changedSettings: parsed.changedSettings,
    })

    response.json(await this.serverSettingsResolver.view())
  }

  /** Admin-only, redacted smoke test using the active relay topology. */
  @httpPost('/email-delivery/test', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async testEmailDelivery(request: Request, response: Response): Promise<void> {
    if (!this.requestorIsAdmin(response)) {
      response.status(403).json({ error: { message: 'Admin role required.' } })

      return
    }
    const body = request.body as { recipient?: unknown; relayId?: unknown; locale?: unknown } | undefined
    const recipient = validateEmailRecipient(body?.recipient)
    if (!recipient) {
      response.status(400).json({ error: { message: 'A valid test recipient email address is required.' } })

      return
    }
    const relayId = body?.relayId
    if (relayId !== undefined && (typeof relayId !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(relayId))) {
      response.status(400).json({ error: { message: 'A valid relay id is required when selecting a profile.' } })

      return
    }
    const locale = body?.locale
    if (locale !== undefined && !isTestEmailLocale(locale)) {
      response.status(400).json({ error: { message: 'Test email locale must be a supported language.' } })

      return
    }

    const adminUuid = ((response.locals as { user?: { uuid?: string } }).user ?? {}).uuid ?? null
    if (this.adminEmailDeliveryService) {
      try {
        const result = await this.adminEmailDeliveryService.testDelivery({
          recipient,
          ...(typeof relayId === 'string' ? { relayId } : {}),
          ...(locale === undefined ? {} : { locale }),
        })
        this.logger?.info('admin email-delivery test completed', {
          audit: 'admin.email-delivery.test',
          adminUuid,
          outcome: result.outcome,
        })
        response.json({
          accepted: result.accepted,
          relayId: result.relayId,
          relayKind: result.relayKind,
          outcome: result.outcome,
        })
      } catch (error) {
        const code = error instanceof AdminEmailDeliveryServiceError ? error.code : 'unavailable'
        const status =
          code === 'bad-request' ? 400 : code === 'rate-limited' ? 429 : code === 'provider-failure' ? 502 : 503
        if (
          status === 429 &&
          error instanceof AdminEmailDeliveryServiceError &&
          Number.isSafeInteger(error.retryAfterSeconds) &&
          (error.retryAfterSeconds as number) > 0
        ) {
          response.setHeader('Retry-After', String(error.retryAfterSeconds))
        }
        this.logger?.info('admin email-delivery test completed', {
          audit: 'admin.email-delivery.test',
          adminUuid,
          outcome: code,
        })
        response.status(status).json({
          error: {
            message:
              status === 400
                ? 'The email delivery test request was rejected.'
                : status === 429
                  ? 'The email delivery test is rate limited.'
                  : status === 502
                    ? 'The provider test failed. Check the redacted delivery log.'
                    : 'The email delivery subsystem is unavailable.',
          },
        })
      }

      return
    }
    if (!this.serverSettingsResolver) {
      response.status(503).json({ error: { message: 'Email delivery settings are not available.' } })

      return
    }

    let outcome = 'failed'
    try {
      const provider = new EmailProvider(() => this.serverSettingsResolver!.resolveEmailDeliveryConfig())
      const result = await provider.sendTest(recipient, locale)
      outcome = result.ok ? 'accepted' : result.notConfigured ? 'not-configured' : 'failed'
      this.logger?.info('admin email-delivery test completed', {
        audit: 'admin.email-delivery.test',
        adminUuid,
        outcome,
      })

      if (result.ok) {
        response.json({ ok: true, message: 'The SMTP server accepted the test email.' })

        return
      }

      response.status(result.notConfigured ? 400 : 502).json({
        ok: false,
        message: result.notConfigured
          ? 'Email delivery is not configured correctly.'
          : 'The email delivery test failed. Check the server logs and SMTP configuration.',
      })
    } catch {
      this.logger?.info('admin email-delivery test completed', {
        audit: 'admin.email-delivery.test',
        adminUuid,
        outcome,
      })
      response.status(502).json({
        ok: false,
        message: 'The email delivery test failed. Check the server logs and SMTP configuration.',
      })
    }
  }

  /**
   * Validates a PUT /server-settings body into a store patch. Returns the patch
   * plus the dot-path names of every setting it changes (for the audit line),
   * or a human-readable validation error. `null` means CLEAR, a value means
   * SET, an absent key means leave untouched.
   */
  private parseServerSettingsBody(
    body: unknown,
    existingProfiles?: PersistedAiProfile[],
    existingBackendProfiles?: PersistedBackendProfile[],
  ): { patch: ServerSettingsPatch; changedSettings: string[] } | { error: string } {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return { error: 'Request body must be a JSON object.' }
    }
    const root = body as Record<string, unknown>
    const patch: ServerSettingsPatch = {}
    const changedSettings: string[] = []

    if (root.editor !== undefined) {
      if (!root.editor || typeof root.editor !== 'object' || Array.isArray(root.editor)) {
        return { error: 'editor must be an object.' }
      }
      const editor = root.editor as Record<string, unknown>
      patch.editor = {}
      for (const key of [
        'hideSingleTab',
        'allowRecurringSubtasks',
        'localMultiCursorEnabled',
        'useSkeletonLoaders',
        'notesPanelEnabled',
        'showLegacyNoteTypes',
        'formBuilderEnabled',
        'showMissingSurvivorAlert',
        'allowContactDiscoveryAvatars',
      ] as const) {
        const value = editor[key]
        if (value !== undefined) {
          if (value !== null && typeof value !== 'boolean') {
            return { error: `editor.${key} must be a boolean or null.` }
          }
          patch.editor[key] = value
          changedSettings.push(`editor.${key}`)
        }
      }
      for (const key of ['trashAlertItems', 'trashAlertMiB'] as const) {
        const value = editor[key]
        if (value === undefined) {
          continue
        }
        if (
          value !== null &&
          (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 1_000_000)
        ) {
          return { error: `editor.${key} must be an integer from 0 to 1000000 or null.` }
        }
        patch.editor[key] = value
        changedSettings.push(`editor.${key}`)
      }
      if (editor.contactDiscovery !== undefined) {
        const value = editor.contactDiscovery
        if (value !== null && value !== 'off' && value !== 'mutual' && value !== 'approval' && value !== 'open') {
          return { error: 'editor.contactDiscovery must be off, mutual, approval, open, or null.' }
        }
        patch.editor.contactDiscovery = value
        changedSettings.push('editor.contactDiscovery')
      }
      if (editor.interfaceLanguage !== undefined) {
        const value = editor.interfaceLanguage
        if (value !== null && !isInterfaceLanguagePolicy(value)) {
          return { error: 'editor.interfaceLanguage must be auto, a supported language code, or null.' }
        }
        patch.editor.interfaceLanguage = value
        changedSettings.push('editor.interfaceLanguage')
      }
    }

    const secret = (value: unknown, name: string): string | null | { error: string } => {
      if (value === null) {
        return null
      }
      if (typeof value === 'string' && value.trim() !== '') {
        return value.trim()
      }

      return { error: `${name} must be a non-empty string, or null to clear it.` }
    }
    const url = (value: unknown, name: string): string | null | { error: string } => {
      if (value === null) {
        return null
      }
      if (typeof value === 'string' && value.trim() !== '') {
        try {
          const parsedUrl = new URL(value.trim())
          if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
            return { error: `${name} must be an http(s) URL.` }
          }

          return value.trim()
        } catch {
          return { error: `${name} must be a valid URL.` }
        }
      }

      return { error: `${name} must be a URL string, or null to clear it.` }
    }

    const smtpText = (value: unknown, name: string, maximum: number): string | null | { error: string } => {
      if (value === null) {
        return null
      }
      if (
        typeof value === 'string' &&
        value.trim().length > 0 &&
        value.trim().length <= maximum &&
        !/[\r\n\0]/.test(value)
      ) {
        return value.trim()
      }

      return { error: `${name} must be a bounded string without line breaks, or null to clear it.` }
    }

    if (root.emailDelivery !== undefined) {
      if (!root.emailDelivery || typeof root.emailDelivery !== 'object' || Array.isArray(root.emailDelivery)) {
        return { error: 'emailDelivery must be an object.' }
      }
      const emailDelivery = root.emailDelivery as Record<string, unknown>
      patch.emailDelivery = {}

      for (const [key, maximum] of [
        ['host', EMAIL_DELIVERY_LIMITS.host],
        ['username', EMAIL_DELIVERY_LIMITS.username],
        ['from', EMAIL_DELIVERY_LIMITS.from],
      ] as const) {
        if (emailDelivery[key] !== undefined) {
          const value = smtpText(emailDelivery[key], `emailDelivery.${key}`, maximum)
          if (value !== null && typeof value === 'object') {
            return value
          }
          patch.emailDelivery[key] = value
          changedSettings.push(`emailDelivery.${key}`)
        }
      }
      if (emailDelivery.password !== undefined) {
        const value = emailDelivery.password
        if (
          value !== null &&
          (typeof value !== 'string' ||
            value.length < 1 ||
            value.length > EMAIL_DELIVERY_LIMITS.password ||
            value.includes('\0'))
        ) {
          return { error: 'emailDelivery.password must be a bounded non-empty string, or null to clear it.' }
        }
        patch.emailDelivery.password = value as string | null
        changedSettings.push('emailDelivery.password')
      }
      if (emailDelivery.port !== undefined) {
        const value = emailDelivery.port
        if (value !== null && (!Number.isSafeInteger(value) || (value as number) < 1 || (value as number) > 65_535)) {
          return { error: 'emailDelivery.port must be an integer between 1 and 65535, or null to clear it.' }
        }
        patch.emailDelivery.port = value as number | null
        changedSettings.push('emailDelivery.port')
      }
      if (emailDelivery.tlsMode !== undefined) {
        const value = emailDelivery.tlsMode
        if (value !== null && value !== 'implicit' && value !== 'starttls' && value !== 'insecure') {
          return { error: 'emailDelivery.tlsMode must be implicit, starttls, insecure, or null to clear it.' }
        }
        patch.emailDelivery.tlsMode = value as 'implicit' | 'starttls' | 'insecure' | null
        changedSettings.push('emailDelivery.tlsMode')
      }
    }

    if (root.ai !== undefined) {
      if (!root.ai || typeof root.ai !== 'object' || Array.isArray(root.ai)) {
        return { error: 'ai must be an object.' }
      }
      const ai = root.ai as Record<string, unknown>
      patch.ai = {}

      for (const key of ['anthropicApiKey', 'openaiApiKey'] as const) {
        if (ai[key] !== undefined) {
          const value = secret(ai[key], `ai.${key}`)
          if (value !== null && typeof value === 'object') {
            return value
          }
          patch.ai[key] = value
          changedSettings.push(`ai.${key}`)
        }
      }
      for (const key of ['openaiBaseUrl', 'ollamaUrl'] as const) {
        if (ai[key] !== undefined) {
          const value = url(ai[key], `ai.${key}`)
          if (value !== null && typeof value === 'object') {
            return value
          }
          patch.ai[key] = value
          changedSettings.push(`ai.${key}`)
        }
      }
      if (ai.internetAccessEnabled !== undefined) {
        if (ai.internetAccessEnabled !== null && typeof ai.internetAccessEnabled !== 'boolean') {
          return { error: 'ai.internetAccessEnabled must be a boolean, or null to clear it.' }
        }
        patch.ai.internetAccessEnabled = ai.internetAccessEnabled as boolean | null
        changedSettings.push('ai.internetAccessEnabled')
      }
      if (ai.dailyRequestLimit !== undefined) {
        if (ai.dailyRequestLimit === null) {
          patch.ai.dailyRequestLimit = null
        } else if (
          typeof ai.dailyRequestLimit === 'number' &&
          Number.isInteger(ai.dailyRequestLimit) &&
          ai.dailyRequestLimit >= 0
        ) {
          patch.ai.dailyRequestLimit = ai.dailyRequestLimit
        } else {
          return { error: 'ai.dailyRequestLimit must be an integer >= 0, or null to clear it.' }
        }
        changedSettings.push('ai.dailyRequestLimit')
      }

      // Standard Red Notes: per-user rolling-window TOKEN limits. Same shape as
      // dailyRequestLimit: integer >= 0 (0 = unlimited), or null to clear.
      for (const key of ['fiveHourTokenLimit', 'weeklyTokenLimit'] as const) {
        if (ai[key] !== undefined) {
          if (ai[key] === null) {
            patch.ai[key] = null
          } else if (typeof ai[key] === 'number' && Number.isInteger(ai[key]) && (ai[key] as number) >= 0) {
            patch.ai[key] = ai[key] as number
          } else {
            return { error: `ai.${key} must be an integer >= 0, or null to clear it.` }
          }
          changedSettings.push(`ai.${key}`)
        }
      }

      // Standard Red Notes: MULTIPLE named profiles + a default selector. The
      // heavy validation (provider kinds, URLs, write-only key preservation)
      // lives in the Assistant subsystem's validateProfilesPatch.
      if (ai.profiles !== undefined || ai.defaultProfileId !== undefined) {
        const validated = validateProfilesPatch(ai.profiles, ai.defaultProfileId, existingProfiles)
        if ('error' in validated) {
          return { error: validated.error }
        }
        if (validated.profiles !== undefined) {
          patch.ai.profiles = validated.profiles
          changedSettings.push('ai.profiles')
        }
        if (validated.defaultProfileId !== undefined) {
          patch.ai.defaultProfileId = validated.defaultProfileId
          changedSettings.push('ai.defaultProfileId')
        }
      }

      // Standard Red Notes: DECOUPLED backend (provider/connection) profiles.
      // Same write-only key preservation as assistant profiles (by backend id).
      if (ai.backendProfiles !== undefined) {
        const validated = validateBackendProfilesPatch(ai.backendProfiles, existingBackendProfiles)
        if ('error' in validated) {
          return { error: validated.error }
        }
        if (validated.backendProfiles !== undefined) {
          patch.ai.backendProfiles = validated.backendProfiles
          changedSettings.push('ai.backendProfiles')
        }
      }

      // Standard Red Notes: assistant-profile assignments (user/role -> profile).
      if (ai.assignments !== undefined) {
        const validated = validateAssignmentsPatch(ai.assignments)
        if ('error' in validated) {
          return { error: validated.error }
        }
        if (validated.assignments !== undefined) {
          patch.ai.assignments = validated.assignments
          changedSettings.push('ai.assignments')
        }
      }
    }

    if (root.updateCheck !== undefined) {
      if (!root.updateCheck || typeof root.updateCheck !== 'object' || Array.isArray(root.updateCheck)) {
        return { error: 'updateCheck must be an object.' }
      }
      const updateCheck = root.updateCheck as Record<string, unknown>
      if (updateCheck.url !== undefined) {
        const value = url(updateCheck.url, 'updateCheck.url')
        if (value !== null && typeof value === 'object') {
          return value
        }
        patch.updateCheck = { url: value }
        changedSettings.push('updateCheck.url')
      }
    }

    if (root.nextcloudBackups !== undefined) {
      if (!root.nextcloudBackups || typeof root.nextcloudBackups !== 'object' || Array.isArray(root.nextcloudBackups)) {
        return { error: 'nextcloudBackups must be an object.' }
      }
      const nextcloudBackups = root.nextcloudBackups as Record<string, unknown>
      if (nextcloudBackups.enabled !== undefined) {
        if (nextcloudBackups.enabled !== null && typeof nextcloudBackups.enabled !== 'boolean') {
          return { error: 'nextcloudBackups.enabled must be a boolean, or null to clear it.' }
        }
        patch.nextcloudBackups = { enabled: nextcloudBackups.enabled }
        changedSettings.push('nextcloudBackups.enabled')
      }
    }

    // Standard Red Notes: PROOF-OF-WORK anti-bot knobs. The gateway only
    // PERSISTS these (admin pane); the AUTH server reads the same overlay file
    // and does the actual gating. Booleans (or null to clear); difficulties are
    // integers 0..32; the adaptive threshold is an integer 0..100; signInMode is
    // 'always' | 'adaptive' (or null to clear).
    if (root.security !== undefined) {
      if (!root.security || typeof root.security !== 'object' || Array.isArray(root.security)) {
        return { error: 'security must be an object.' }
      }
      const security = root.security as Record<string, unknown>
      if (security.proofOfWork !== undefined) {
        if (!security.proofOfWork || typeof security.proofOfWork !== 'object' || Array.isArray(security.proofOfWork)) {
          return { error: 'security.proofOfWork must be an object.' }
        }
        const pow = security.proofOfWork as Record<string, unknown>
        patch.security = { proofOfWork: {} }
        const powPatch = patch.security.proofOfWork as Record<string, unknown>

        for (const key of ['registerEnabled', 'signInEnabled'] as const) {
          if (pow[key] !== undefined) {
            if (pow[key] !== null && typeof pow[key] !== 'boolean') {
              return { error: `security.proofOfWork.${key} must be a boolean, or null to clear it.` }
            }
            powPatch[key] = pow[key]
            changedSettings.push(`security.proofOfWork.${key}`)
          }
        }

        const boundedInt = (
          key: 'registerDifficulty' | 'signInDifficulty' | 'signInAdaptiveThreshold',
          max: number,
        ): { error: string } | undefined => {
          if (pow[key] === undefined) {
            return undefined
          }
          if (pow[key] === null) {
            powPatch[key] = null
          } else if (
            typeof pow[key] === 'number' &&
            Number.isInteger(pow[key]) &&
            (pow[key] as number) >= 0 &&
            (pow[key] as number) <= max
          ) {
            powPatch[key] = pow[key] as number
          } else {
            return {
              error: `security.proofOfWork.${key} must be an integer between 0 and ${max}, or null to clear it.`,
            }
          }
          changedSettings.push(`security.proofOfWork.${key}`)

          return undefined
        }

        for (const [key, max] of [
          ['registerDifficulty', SERVER_SETTINGS_BOUNDS.proofOfWorkDifficulty.maximum],
          ['signInDifficulty', SERVER_SETTINGS_BOUNDS.proofOfWorkDifficulty.maximum],
          ['signInAdaptiveThreshold', SERVER_SETTINGS_BOUNDS.proofOfWorkAdaptiveThreshold.maximum],
        ] as const) {
          const invalid = boundedInt(key, max)
          if (invalid) {
            return invalid
          }
        }

        if (pow.signInMode !== undefined) {
          if (pow.signInMode !== null && pow.signInMode !== 'always' && pow.signInMode !== 'adaptive') {
            return { error: "security.proofOfWork.signInMode must be 'always' or 'adaptive', or null to clear it." }
          }
          powPatch.signInMode = pow.signInMode
          changedSettings.push('security.proofOfWork.signInMode')
        }
      }

      if (security.websocketTraffic !== undefined) {
        const values = security.websocketTraffic
        if (!values || typeof values !== 'object' || Array.isArray(values)) {
          return { error: 'security.websocketTraffic must be an object.' }
        }
        const entries = values as Record<string, unknown>
        if (Object.keys(entries).some((key) => !Object.hasOwn(SYNC_TRAFFIC_BOUNDS, key))) {
          return { error: 'Unknown websocket traffic setting.' }
        }
        patch.security = patch.security ?? {}
        patch.security.websocketTraffic = {}
        const target = patch.security.websocketTraffic as Record<string, number | null>
        for (const key of Object.keys(entries) as Array<keyof SyncTrafficLimits>) {
          const value = entries[key]
          if (value !== null && !validSyncTrafficValue(key, value)) {
            return { error: `security.websocketTraffic.${key} must be a bounded positive integer, or null to reset.` }
          }
          target[key] = value as number | null
          changedSettings.push(`security.websocketTraffic.${key}`)
        }
      }

      // Standard Red Notes: RATE-LIMIT tier knobs. Enforced by the gateway itself
      // (RateLimitMiddleware reads the resolved config per request). enabled /
      // adaptiveEscalation are booleans; window/max knobs are bounded integers so
      // a bad value can never silently disable protection. `null` clears any.
      if (security.rateLimit !== undefined) {
        if (!security.rateLimit || typeof security.rateLimit !== 'object' || Array.isArray(security.rateLimit)) {
          return { error: 'security.rateLimit must be an object.' }
        }
        const rl = security.rateLimit as Record<string, unknown>
        patch.security = patch.security ?? {}
        patch.security.rateLimit = {}
        const rlPatch = patch.security.rateLimit as Record<string, unknown>

        for (const key of ['enabled', 'adaptiveEscalation'] as const) {
          if (rl[key] !== undefined) {
            if (rl[key] !== null && typeof rl[key] !== 'boolean') {
              return { error: `security.rateLimit.${key} must be a boolean, or null to clear it.` }
            }
            rlPatch[key] = rl[key]
            changedSettings.push(`security.rateLimit.${key}`)
          }
        }

        const rlBoundedInt = (
          key: 'windowSeconds' | 'loginMax' | 'registrationMax' | 'userWindowSeconds' | 'userMax',
          min: number,
          max: number,
        ): { error: string } | undefined => {
          if (rl[key] === undefined) {
            return undefined
          }
          if (rl[key] === null) {
            rlPatch[key] = null
          } else if (
            typeof rl[key] === 'number' &&
            Number.isInteger(rl[key]) &&
            (rl[key] as number) >= min &&
            (rl[key] as number) <= max
          ) {
            rlPatch[key] = rl[key] as number
          } else {
            return {
              error: `security.rateLimit.${key} must be an integer between ${min} and ${max}, or null to clear it.`,
            }
          }
          changedSettings.push(`security.rateLimit.${key}`)

          return undefined
        }

        for (const [key, min, max] of [
          [
            'windowSeconds',
            SERVER_SETTINGS_BOUNDS.rateLimitWindowSeconds.minimum,
            SERVER_SETTINGS_BOUNDS.rateLimitWindowSeconds.maximum,
          ],
          [
            'loginMax',
            SERVER_SETTINGS_BOUNDS.rateLimitMaximum.minimum,
            SERVER_SETTINGS_BOUNDS.rateLimitMaximum.maximum,
          ],
          [
            'registrationMax',
            SERVER_SETTINGS_BOUNDS.rateLimitMaximum.minimum,
            SERVER_SETTINGS_BOUNDS.rateLimitMaximum.maximum,
          ],
          [
            'userWindowSeconds',
            SERVER_SETTINGS_BOUNDS.rateLimitWindowSeconds.minimum,
            SERVER_SETTINGS_BOUNDS.rateLimitWindowSeconds.maximum,
          ],
          ['userMax', SERVER_SETTINGS_BOUNDS.rateLimitMaximum.minimum, SERVER_SETTINGS_BOUNDS.rateLimitMaximum.maximum],
        ] as const) {
          const invalid = rlBoundedInt(key, min, max)
          if (invalid) {
            return invalid
          }
        }
      }
    }

    // Standard Red Notes: REGISTRATION policy (default role + email-domain policy).
    // The gateway only PERSISTS these; the AUTH server reads the same overlay file
    // and ENFORCES them in Register. defaultRole must be an assignable (canonical
    // non-admin) role; domainMode is off|allowlist|blocklist; domainList is an
    // array of non-empty domain strings. `null` clears any of them.
    if (root.registration !== undefined) {
      if (!root.registration || typeof root.registration !== 'object' || Array.isArray(root.registration)) {
        return { error: 'registration must be an object.' }
      }
      const registration = root.registration as Record<string, unknown>
      patch.registration = {}

      if (registration.defaultRole !== undefined) {
        if (registration.defaultRole === null) {
          patch.registration.defaultRole = null
        } else if (
          typeof registration.defaultRole === 'string' &&
          REGISTRATION_ASSIGNABLE_ROLES.includes(registration.defaultRole)
        ) {
          patch.registration.defaultRole = registration.defaultRole
        } else {
          return {
            error: `registration.defaultRole must be one of ${REGISTRATION_ASSIGNABLE_ROLES.join(', ')}, or null to clear it.`,
          }
        }
        changedSettings.push('registration.defaultRole')
      }

      if (registration.domainMode !== undefined) {
        if (
          registration.domainMode !== null &&
          registration.domainMode !== 'off' &&
          registration.domainMode !== 'allowlist' &&
          registration.domainMode !== 'blocklist'
        ) {
          return { error: "registration.domainMode must be 'off', 'allowlist' or 'blocklist', or null to clear it." }
        }
        patch.registration.domainMode = registration.domainMode as 'off' | 'allowlist' | 'blocklist' | null
        changedSettings.push('registration.domainMode')
      }

      if (registration.domainList !== undefined) {
        if (registration.domainList === null) {
          patch.registration.domainList = null
        } else if (
          Array.isArray(registration.domainList) &&
          registration.domainList.every((entry) => typeof entry === 'string')
        ) {
          const cleaned = (registration.domainList as string[])
            .map((entry) =>
              entry
                .trim()
                .toLowerCase()
                .replace(/^[@.]+/, ''),
            )
            .filter((entry, index, all) => entry.length > 0 && all.indexOf(entry) === index)
          patch.registration.domainList = cleaned
        } else {
          return { error: 'registration.domainList must be an array of domain strings, or null to clear it.' }
        }
        changedSettings.push('registration.domainList')
      }

      // Standard Red Notes: EMAIL CONFIRMATION (part 2). Enforced auth-side; the
      // gateway only persists these. Enabled is a boolean; gating is
      // block_signin|warn; subject/body/baseUrl are strings (base URL must be an
      // absolute http(s) URL when non-empty). `null` clears any of them.
      if (registration.emailConfirmationEnabled !== undefined) {
        if (
          registration.emailConfirmationEnabled !== null &&
          typeof registration.emailConfirmationEnabled !== 'boolean'
        ) {
          return { error: 'registration.emailConfirmationEnabled must be a boolean, or null to clear it.' }
        }
        patch.registration.emailConfirmationEnabled = registration.emailConfirmationEnabled as boolean | null
        changedSettings.push('registration.emailConfirmationEnabled')
      }

      if (registration.emailConfirmationGating !== undefined) {
        if (
          registration.emailConfirmationGating !== null &&
          registration.emailConfirmationGating !== 'block_signin' &&
          registration.emailConfirmationGating !== 'warn'
        ) {
          return {
            error: "registration.emailConfirmationGating must be 'block_signin' or 'warn', or null to clear it.",
          }
        }
        patch.registration.emailConfirmationGating = registration.emailConfirmationGating as
          'block_signin' | 'warn' | null
        changedSettings.push('registration.emailConfirmationGating')
      }

      for (const key of ['emailConfirmationSubject', 'emailConfirmationBody'] as const) {
        if (registration[key] !== undefined) {
          const value = registration[key]
          const maxLength =
            key === 'emailConfirmationSubject'
              ? SERVER_SETTINGS_BOUNDS.emailSubjectLength.maximum
              : SERVER_SETTINGS_BOUNDS.emailBodyLength.maximum
          if (value !== null && (typeof value !== 'string' || value.length > maxLength)) {
            return {
              error: `registration.${key} must be a string of at most ${maxLength} characters, or null to clear it.`,
            }
          }
          patch.registration[key] = value as string | null
          changedSettings.push(`registration.${key}`)
        }
      }

      if (registration.emailConfirmationBaseUrl !== undefined) {
        const value = registration.emailConfirmationBaseUrl
        if (value === null) {
          patch.registration.emailConfirmationBaseUrl = null
        } else if (typeof value === 'string' && (value.trim() === '' || /^https?:\/\/.+/i.test(value.trim()))) {
          patch.registration.emailConfirmationBaseUrl = value.trim()
        } else {
          return {
            error: 'registration.emailConfirmationBaseUrl must be an absolute http(s) URL, empty, or null to clear it.',
          }
        }
        changedSettings.push('registration.emailConfirmationBaseUrl')
      }

      // Standard Red Notes: SIGNUP CAPS. The gateway only PERSISTS these; the AUTH
      // server reads the same overlay file and ENFORCES them in Register (per-IP +
      // global per-week durable caps; a SOFT per-device best-effort cap). Each is
      // a bounded integer (maxes: 0 = unlimited; windows are hours 1..168) so a bad
      // value can never silently disable a cap. `null` clears any of them.
      const regBoundedInt = (
        key:
          | 'signupsPerIpMax'
          | 'signupsPerIpWindowHours'
          | 'signupsPerWeekMax'
          | 'signupsPerDeviceMax'
          | 'signupsPerDeviceWindowHours'
          | 'maxTotalAccounts'
          | 'invitesPerUser',
        min: number,
        max: number,
      ): { error: string } | undefined => {
        if (registration[key] === undefined) {
          return undefined
        }
        if (registration[key] === null) {
          patch.registration![key] = null
        } else if (
          typeof registration[key] === 'number' &&
          Number.isInteger(registration[key]) &&
          (registration[key] as number) >= min &&
          (registration[key] as number) <= max
        ) {
          patch.registration![key] = registration[key] as number
        } else {
          return { error: `registration.${key} must be an integer between ${min} and ${max}, or null to clear it.` }
        }
        changedSettings.push(`registration.${key}`)

        return undefined
      }

      for (const [key, min, max] of [
        [
          'signupsPerIpMax',
          SERVER_SETTINGS_BOUNDS.registrationMaximum.minimum,
          SERVER_SETTINGS_BOUNDS.registrationMaximum.maximum,
        ],
        [
          'signupsPerIpWindowHours',
          SERVER_SETTINGS_BOUNDS.registrationWindowHours.minimum,
          SERVER_SETTINGS_BOUNDS.registrationWindowHours.maximum,
        ],
        [
          'signupsPerWeekMax',
          SERVER_SETTINGS_BOUNDS.registrationWeeklyOrTotalMaximum.minimum,
          SERVER_SETTINGS_BOUNDS.registrationWeeklyOrTotalMaximum.maximum,
        ],
        [
          'signupsPerDeviceMax',
          SERVER_SETTINGS_BOUNDS.registrationMaximum.minimum,
          SERVER_SETTINGS_BOUNDS.registrationMaximum.maximum,
        ],
        [
          'signupsPerDeviceWindowHours',
          SERVER_SETTINGS_BOUNDS.registrationWindowHours.minimum,
          SERVER_SETTINGS_BOUNDS.registrationWindowHours.maximum,
        ],
      ] as const) {
        const invalid = regBoundedInt(key, min, max)
        if (invalid) {
          return invalid
        }
      }

      // Standard Red Notes: INVITE-URL signup control + extended capabilities.
      // Enforced auth-side; the gateway only persists these. inviteOnly /
      // approvalRequired are booleans; maxTotalAccounts (0 = unlimited) and
      // invitesPerUser (0 = self-serve disabled) are bounded integers;
      // signupsOpenAt/CloseAt are parseable ISO-8601 datetimes normalized to
      // canonical UTC (or null to clear = open-ended on that side).
      for (const key of ['inviteOnly', 'approvalRequired'] as const) {
        if (registration[key] !== undefined) {
          if (registration[key] !== null && typeof registration[key] !== 'boolean') {
            return { error: `registration.${key} must be a boolean, or null to clear it.` }
          }
          patch.registration[key] = registration[key] as boolean | null
          changedSettings.push(`registration.${key}`)
        }
      }

      for (const [key, min, max] of [
        [
          'maxTotalAccounts',
          SERVER_SETTINGS_BOUNDS.registrationWeeklyOrTotalMaximum.minimum,
          SERVER_SETTINGS_BOUNDS.registrationWeeklyOrTotalMaximum.maximum,
        ],
        [
          'invitesPerUser',
          SERVER_SETTINGS_BOUNDS.registrationMaximum.minimum,
          SERVER_SETTINGS_BOUNDS.registrationMaximum.maximum,
        ],
      ] as const) {
        const invalid = regBoundedInt(key, min, max)
        if (invalid) {
          return invalid
        }
      }

      for (const key of ['signupsOpenAt', 'signupsCloseAt'] as const) {
        if (registration[key] !== undefined) {
          const value = registration[key]
          if (value === null) {
            patch.registration[key] = null
          } else if (typeof value === 'string' && value.trim() !== '' && !Number.isNaN(Date.parse(value.trim()))) {
            // Persist the canonical UTC instant so the admin view + auth enforcement
            // compare an unambiguous absolute time regardless of the input offset.
            patch.registration[key] = new Date(Date.parse(value.trim())).toISOString()
          } else {
            return {
              error: `registration.${key} must be a parseable ISO-8601 datetime, or null to clear it.`,
            }
          }
          changedSettings.push(`registration.${key}`)
        }
      }
    }

    // Standard Red Notes: RUNTIME LOG VERBOSITY. The gateway persists
    // `logging.level`; one shared reader/applier contract updates every deployed
    // server/worker logger. Must be a Winston level, or null to clear (fall back
    // to that process's LOG_LEVEL env, then 'info').
    if (root.revisions !== undefined) {
      if (!validRevisionPolicy(root.revisions, true)) {
        return {
          error:
            'revisions must contain valid non-negative integer limits and UUID-keyed user overrides, or null to clear a limit.',
        }
      }
      patch.revisions = root.revisions as NonNullable<ServerSettingsPatch['revisions']>
      changedSettings.push('revisions')
    }
    if (root.logging !== undefined) {
      if (!root.logging || typeof root.logging !== 'object' || Array.isArray(root.logging)) {
        return { error: 'logging must be an object.' }
      }
      const logging = root.logging as Record<string, unknown>
      if (logging.level !== undefined) {
        if (logging.level === null) {
          patch.logging = { level: null }
        } else if (typeof logging.level === 'string' && LOG_LEVELS.includes(logging.level)) {
          patch.logging = { level: logging.level }
        } else {
          return { error: `logging.level must be one of ${LOG_LEVELS.join(', ')}, or null to clear it.` }
        }
        changedSettings.push('logging.level')
      }
    }

    // Standard Red Notes: OCR knobs. serverEnabled/clientEnabled are booleans;
    // the languages are tesseract codes ([a-zA-Z] groups joined by _ or +);
    // maxPages/maxImageBytes are bounded integers. Enforced gateway-side (server
    // OCR) or surfaced via /v1/ocr/config (browser OCR). `null` clears any.
    if (root.ocr !== undefined) {
      if (!root.ocr || typeof root.ocr !== 'object' || Array.isArray(root.ocr)) {
        return { error: 'ocr must be an object.' }
      }
      const ocr = root.ocr as Record<string, unknown>
      patch.ocr = {}
      const ocrPatch = patch.ocr as Record<string, unknown>

      for (const key of ['serverEnabled', 'clientEnabled'] as const) {
        if (ocr[key] !== undefined) {
          if (ocr[key] !== null && typeof ocr[key] !== 'boolean') {
            return { error: `ocr.${key} must be a boolean, or null to clear it.` }
          }
          ocrPatch[key] = ocr[key]
          changedSettings.push(`ocr.${key}`)
        }
      }

      for (const key of ['defaultLanguage', 'clientDefaultLanguage'] as const) {
        if (ocr[key] !== undefined) {
          if (ocr[key] === null) {
            ocrPatch[key] = null
          } else if (
            typeof ocr[key] === 'string' &&
            /^[a-zA-Z]{2,}([_+][a-zA-Z]{2,})*$/.test((ocr[key] as string).trim())
          ) {
            ocrPatch[key] = (ocr[key] as string).trim()
          } else {
            return {
              error: `ocr.${key} must be a tesseract language code (e.g. "eng" or "eng+deu"), or null to clear it.`,
            }
          }
          changedSettings.push(`ocr.${key}`)
        }
      }

      for (const [key, min, max] of [
        ['maxPages', SERVER_SETTINGS_BOUNDS.ocrPages.minimum, SERVER_SETTINGS_BOUNDS.ocrPages.maximum],
        ['maxImageBytes', SERVER_SETTINGS_BOUNDS.ocrImageBytes.minimum, SERVER_SETTINGS_BOUNDS.ocrImageBytes.maximum],
      ] as const) {
        if (ocr[key] !== undefined) {
          if (ocr[key] === null) {
            ocrPatch[key] = null
          } else if (
            typeof ocr[key] === 'number' &&
            Number.isInteger(ocr[key]) &&
            (ocr[key] as number) >= min &&
            (ocr[key] as number) <= max
          ) {
            ocrPatch[key] = ocr[key] as number
          } else {
            return { error: `ocr.${key} must be an integer between ${min} and ${max}, or null to clear it.` }
          }
          changedSettings.push(`ocr.${key}`)
        }
      }
    }

    // Workflows discovery: only the master switch and the separate-origin,
    // browser-facing public URL are writable. Proxy-era knobs are rejected.
    if (root.workflows !== undefined) {
      if (!root.workflows || typeof root.workflows !== 'object' || Array.isArray(root.workflows)) {
        return { error: 'workflows must be an object.' }
      }
      const workflows = root.workflows as Record<string, unknown>
      const unknownKeys = Object.keys(workflows).filter((key) => !['enabled', 'publicUrl'].includes(key))
      if (unknownKeys.length > 0) {
        return {
          error: `Unsupported workflows setting: ${unknownKeys.sort().join(', ')}. Use workflows.publicUrl for the separately authenticated n8n origin.`,
        }
      }
      patch.workflows = {}
      const wfPatch = patch.workflows as Record<string, unknown>

      if (workflows.enabled !== undefined) {
        if (workflows.enabled !== null && typeof workflows.enabled !== 'boolean') {
          return { error: 'workflows.enabled must be a boolean, or null to clear it.' }
        }
        wfPatch.enabled = workflows.enabled
        changedSettings.push('workflows.enabled')
      }

      if (workflows.publicUrl !== undefined) {
        if (workflows.publicUrl === null) {
          wfPatch.publicUrl = null
        } else {
          if (!this.workflowsService) {
            return { error: 'Workflows URL validation is unavailable on this deployment.' }
          }
          const result = this.workflowsService.validateConfiguredPublicUrl(workflows.publicUrl)
          if (!result.valid) {
            return { error: `workflows.publicUrl: ${result.message}` }
          }
          wfPatch.publicUrl = result.url
        }
        changedSettings.push('workflows.publicUrl')
      }
    }

    // Standard Red Notes: PLUGINS gallery repo base URL. An http(s) URL (the base
    // directory — the index is fetched at `<repoUrl>/packages.json`), or null to
    // clear (fall back to PLUGINS_REPO_URL env, then the Standard Notes default).
    if (root.plugins !== undefined) {
      if (!root.plugins || typeof root.plugins !== 'object' || Array.isArray(root.plugins)) {
        return { error: 'plugins must be an object.' }
      }
      const plugins = root.plugins as Record<string, unknown>
      if (plugins.repoUrl !== undefined) {
        const value = url(plugins.repoUrl, 'plugins.repoUrl')
        if (value !== null && typeof value === 'object') {
          return value
        }
        patch.plugins = { ...(patch.plugins ?? {}), repoUrl: value }
        changedSettings.push('plugins.repoUrl')
      }
      // Same-origin component RENDERING opt-in. A boolean (serve trusted-repo
      // components same-origin so their iframes render under `frame-src 'self'`),
      // or null to clear (fall back to PLUGINS_SAME_ORIGIN_RENDERING env / OFF).
      if (plugins.sameOriginRendering !== undefined) {
        if (plugins.sameOriginRendering !== null && typeof plugins.sameOriginRendering !== 'boolean') {
          return { error: 'plugins.sameOriginRendering must be a boolean, or null to clear it.' }
        }
        patch.plugins = { ...(patch.plugins ?? {}), sameOriginRendering: plugins.sameOriginRendering }
        changedSettings.push('plugins.sameOriginRendering')
      }
    }

    return { patch, changedSettings }
  }

  /**
   * Standard Red Notes: anti-abuse LIVE view for the admin Security tab. Returns
   * the effective (resolved) rate-limit tier config, the admin-managed IP
   * allow/block lists, and best-effort throttle telemetry (per-tier hit counts,
   * total IP-block hits, a recent-events ring). Admin-gated HARD (403 for
   * non-admins). Read-only, so no audit entry. Degrades field-by-field when the
   * Redis-backed stores are absent (in-memory cache deployment) — never 5xx.
   */
  @httpGet('/anti-abuse', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async getAntiAbuse(_request: Request, response: Response): Promise<void> {
    if (!this.requestorIsAdmin(response)) {
      response.status(403).json({ error: { message: 'Admin role required.' } })

      return
    }

    let config = null
    if (this.serverSettingsResolver) {
      try {
        config = await this.serverSettingsResolver.resolveRateLimitConfig()
      } catch {
        // a broken overlay must not take the view down.
      }
    }

    let websocketTraffic = null
    try {
      websocketTraffic = (await this.serverSettingsResolver?.resolveWebSocketTrafficConfig()) ?? null
    } catch {
      /* Preserve the last runtime policy if overlay cannot be read. */
    }

    let allow: string[] = []
    let block: string[] = []
    if (this.ipAccessListStore) {
      try {
        ;[allow, block] = await Promise.all([
          this.ipAccessListStore.list('allow'),
          this.ipAccessListStore.list('block'),
        ])
      } catch {
        // degrade to empty lists on a Redis error.
      }
    }

    const metrics = this.rateLimitMetricsStore
      ? await this.rateLimitMetricsStore.view()
      : { tierHits: {}, blockHits: 0, recent: [] }

    response.json({
      available: this.ipAccessListStore !== undefined,
      config,
      websocketTraffic,
      ipLists: { allow, block },
      metrics,
    })
  }

  /**
   * Standard Red Notes: anti-abuse LOCKED ACCOUNTS list — proxied to the auth
   * admin controller (the failed-login lock counters live in auth's Redis). The
   * auth side SCANs the lock keys and re-gates on the ADMIN_USER role.
   */
  @httpGet('/anti-abuse/locked-accounts', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async getLockedAccounts(request: Request, response: Response): Promise<void> {
    await this.serviceProxy.callAuthServer(
      request,
      response,
      this.endpointResolver.resolveEndpointOrMethodIdentifier('GET', 'admin/anti-abuse/locked-accounts'),
      request.body,
    )
  }

  /**
   * Standard Red Notes: anti-abuse UNLOCK — clears a user's failed-login lock
   * counter(s). Proxied to the auth admin controller, which re-gates on the
   * ADMIN_USER role and audits the action. The identifier rides in the body so an
   * email (dots/@) is carried safely.
   */
  @httpPost('/anti-abuse/unlock', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async unlockAccount(request: Request, response: Response): Promise<void> {
    await this.serviceProxy.callAuthServer(
      request,
      response,
      this.endpointResolver.resolveEndpointOrMethodIdentifier('POST', 'admin/anti-abuse/unlock'),
      request.body,
    )
  }

  @httpPost('/anti-abuse/ip-block', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async blockIp(request: Request, response: Response): Promise<void> {
    await this.mutateIpList(request, response, 'block', 'add')
  }

  @httpPost('/anti-abuse/ip-unblock', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async unblockIp(request: Request, response: Response): Promise<void> {
    await this.mutateIpList(request, response, 'block', 'remove')
  }

  @httpPost('/anti-abuse/ip-allow', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async allowIp(request: Request, response: Response): Promise<void> {
    await this.mutateIpList(request, response, 'allow', 'add')
  }

  @httpPost('/anti-abuse/ip-unallow', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async unallowIp(request: Request, response: Response): Promise<void> {
    await this.mutateIpList(request, response, 'allow', 'remove')
  }

  /**
   * Shared handler for the four IP-list mutations. Admin-gated, validated (the
   * entry must be a valid IPv4 / IPv4-CIDR / IPv6 — nothing else is ever stored,
   * so there is no injection surface), and audit-logged on every attempt (list +
   * action + the canonical entry + outcome). Uses the request BODY for the entry
   * (not the path) so CIDR slashes and IPv6 colons are carried safely.
   */
  private async mutateIpList(
    request: Request,
    response: Response,
    list: IpAclList,
    action: 'add' | 'remove',
  ): Promise<void> {
    if (!this.requestorIsAdmin(response)) {
      response.status(403).json({ error: { message: 'Admin role required.' } })

      return
    }
    if (!this.ipAccessListStore) {
      response.status(503).json({ error: { message: 'IP access lists are not available on this deployment.' } })

      return
    }

    const body = (request.body ?? {}) as Record<string, unknown>
    const entry = body.entry
    if (typeof entry !== 'string' || entry.trim() === '') {
      response.status(400).json({ error: { message: 'entry must be a non-empty IP or CIDR string.' } })

      return
    }

    const result =
      action === 'add'
        ? await this.ipAccessListStore.add(list, entry)
        : await this.ipAccessListStore.remove(list, entry)
    if (!result.ok) {
      response.status(400).json({ error: { message: result.error } })

      return
    }

    const adminUuid = ((response.locals as { user?: { uuid?: string } }).user ?? {}).uuid ?? null
    this.logger?.info('admin anti-abuse ip-list update', {
      audit: 'admin.anti-abuse.ip-list',
      adminUuid,
      list,
      action,
      entry: result.value,
    })

    const [allow, block] = await Promise.all([
      this.ipAccessListStore.list('allow'),
      this.ipAccessListStore.list('block'),
    ])
    response.json({ list, action, entry: result.value, ipLists: { allow, block } })
  }

  /**
   * Standard Red Notes: build the server-status `services` array — the gateway
   * itself, the auth server (from the readiness probe already taken), and each
   * of the other backend services probed for /healthcheck/readiness in parallel.
   */
  private async probeServices(auth: AuthReadiness): Promise<ServiceStatusEntry[]> {
    // Probe bases come from the SERVICE_PROBE_URLS map (single-container
    // defaults to the supervisord sibling ports; env-overridable), falling back
    // to the raw service-URL fields when the map is not bound (unit tests).
    // NOTE: files deliberately has NO filesServerUrl fallback beyond the map —
    // FILES_SERVER_URL is the PUBLIC files URL in this fork's entrypoint and is
    // not reachable from inside the container.
    const targets: Array<[string, string | undefined]> = [
      ['syncing-server', this.serviceProbeUrls?.['syncing-server'] ?? this.syncingServerUrl],
      ['files', this.serviceProbeUrls?.['files'] ?? this.filesServerUrl],
      ['revisions', this.serviceProbeUrls?.['revisions'] ?? this.revisionsServerUrl],
      // No websocket gateway runs in the single-container image, so it keeps
      // reporting 'unknown' (not configured) unless WEB_SOCKET_SERVER_URL is set.
      ['websocket-gateway', this.serviceProbeUrls?.['websocket-gateway'] ?? this.webSocketServerUrl],
    ]

    const probed = await Promise.all(targets.map(([name, url]) => this.probeServiceReadiness(name, url)))

    return [
      // The gateway is not probed: it is the process answering this request, so
      // its `ok` is self-reported rather than established by a route. That is
      // exactly what `'unknown'` says, and saying it keeps a reader from
      // counting this entry as a readiness verdict it never was.
      { name: 'api-gateway', reachable: true, status: 'ok', probeDepth: 'unknown' },
      this.authServiceEntry(auth),
      ...probed,
    ]
  }

  /**
   * Map the auth readiness probe (already taken for the `health` block) onto a
   * services-array entry so the array is a complete view of every service.
   */
  private authServiceEntry(auth: AuthReadiness): ServiceStatusEntry {
    if (!auth.reachable) {
      return {
        name: 'auth',
        reachable: false,
        status: 'down',
        detail: 'unreachable',
        responseTimeMs: auth.responseTimeMs,
        // Nothing was established: the auth probe treats any status but 200/503
        // as unreachable, so there is no route verdict behind this entry.
        probeDepth: 'unknown',
      }
    }

    const checks = auth.checks ?? {}
    const allChecksOk = Object.values(checks).every(Boolean)
    const ready = auth.status === undefined || auth.status === 'ready'

    return {
      name: 'auth',
      reachable: true,
      status: ready && allChecksOk ? 'ok' : 'degraded',
      responseTimeMs: auth.responseTimeMs,
      // Auth is reachable only via its READINESS route here — the probe reads
      // the per-check body and accepts nothing but 200/503 — so a reachable auth
      // is always a readiness verdict and never a liveness fallback.
      probeDepth: 'readiness',
    }
  }

  /**
   * Probe a single backend service's /healthcheck/readiness under a short (2.5s)
   * timeout. Never throws — every failure mode degrades to a status value.
   */
  private async probeServiceReadiness(
    name: string,
    url: string | undefined,
    fetchFn: ReadinessFetchLike = globalThis.fetch.bind(globalThis) as unknown as ReadinessFetchLike,
  ): Promise<ServiceStatusEntry> {
    if (!url) {
      // No probe ran at all, so no route established anything. Reported as
      // `'unknown'` rather than omitted: an absent `probeDepth` has to keep
      // meaning "a server too old to publish one".
      return { name, reachable: false, status: 'unknown', detail: 'not configured', probeDepth: 'unknown' }
    }

    // Standard Red Notes (task #66): time the readiness probe. The probe already
    // runs; we just measure the wall-clock ms around it and surface it so the UI
    // can warn on a slow/failing service. Cheap — no extra I/O.
    const started = Date.now()
    const elapsed = (): number => Date.now() - started
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 2500)
    try {
      const readinessResponse = await fetchFn(`${url}/healthcheck/readiness`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      })
      if (readinessResponse.status === 200) {
        return { name, reachable: true, status: 'ok', responseTimeMs: elapsed(), probeDepth: 'readiness' }
      }
      if (readinessResponse.status === 503) {
        return {
          name,
          reachable: true,
          status: 'degraded',
          detail: 'readiness reported unavailable',
          responseTimeMs: elapsed(),
          // A 503 IS the readiness route reporting: it answered, with its own
          // verdict. The depth is about which route spoke, not about whether the
          // news was good.
          probeDepth: 'readiness',
        }
      }
      if (readinessResponse.status === 404) {
        // Standard Red Notes: builds whose service predates the readiness route
        // 404 here while being perfectly healthy. Fall back to the plain
        // /healthcheck liveness probe and report honestly that only liveness
        // was verified, instead of a false 'down'.
        const livenessResponse = await fetchFn(`${url}/healthcheck`, {
          method: 'GET',
          headers: { Accept: 'application/json' },
          signal: controller.signal,
        })
        if (livenessResponse.status === 200) {
          return {
            name,
            reachable: true,
            status: 'ok',
            detail: 'liveness only',
            responseTimeMs: elapsed(),
            // THE ENTRY THIS FIELD EXISTS FOR. An `ok` that only the liveness
            // route backs; the same `ok` a fully-ready service reports, and the
            // one a reader with no depth counted as the same claim. The panel
            // cannot learn it from `detail`, which it refuses to read.
            probeDepth: 'liveness',
          }
        }

        return {
          name,
          reachable: true,
          status: 'down',
          detail: `unexpected status ${livenessResponse.status}`,
          responseTimeMs: elapsed(),
          // Both routes were asked and neither confirmed the service.
          probeDepth: 'unknown',
        }
      }

      return {
        name,
        reachable: true,
        status: 'down',
        detail: `unexpected status ${readinessResponse.status}`,
        responseTimeMs: elapsed(),
        // A status neither route is supposed to give — a proxy answering in the
        // service's place, a 500 out of a half-started process. Something
        // answered; nothing was established.
        probeDepth: 'unknown',
      }
    } catch {
      return {
        name,
        reachable: false,
        status: 'down',
        detail: 'unreachable',
        responseTimeMs: elapsed(),
        probeDepth: 'unknown',
      }
    } finally {
      clearTimeout(timer)
    }
  }

  /**
   * Probe the auth server's /healthcheck/readiness (DB `SELECT 1` + Redis PING)
   * server-side. A 503 from the endpoint still carries the per-check states, so
   * both 200 and 503 bodies are surfaced; anything else degrades to
   * { reachable: false }.
   */
  private async probeAuthReadiness(
    fetchFn: ReadinessFetchLike = globalThis.fetch.bind(globalThis) as unknown as ReadinessFetchLike,
  ): Promise<AuthReadiness> {
    // Same probe-base resolution as the services array: probe map (defaults to
    // the supervisord sibling port) first, raw AUTH_SERVER_URL as fallback.
    const authProbeUrl = this.serviceProbeUrls?.['auth'] ?? this.authServerUrl
    if (!authProbeUrl) {
      return { reachable: false }
    }

    // Standard Red Notes (task #66): time the auth readiness probe too.
    const started = Date.now()
    const elapsed = (): number => Date.now() - started
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 3000)
    try {
      const readinessResponse = await fetchFn(`${authProbeUrl}/healthcheck/readiness`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      })
      if (readinessResponse.status !== 200 && readinessResponse.status !== 503) {
        return { reachable: false, responseTimeMs: elapsed() }
      }
      const body = (await readinessResponse.json()) as { status?: string; checks?: Record<string, boolean> }

      return { reachable: true, status: body.status, checks: body.checks, responseTimeMs: elapsed() }
    } catch {
      return { reachable: false, responseTimeMs: elapsed() }
    } finally {
      clearTimeout(timer)
    }
  }

  /**
   * Standard Red Notes: fetch the auth process's runtime diagnostics and read
   * them BY ALLOWLIST.
   *
   * Same probe-base resolution as every other probe here, so it reaches auth on
   * exactly the deployments the readiness probe already reaches it on. Never
   * throws: each failure mode becomes one of four closed tokens.
   *
   * THE ALLOWLIST IS THE BOUNDARY, not this method. `readAuthRuntimeBody`
   * reconstructs every field from an admitted value, so a key a newer auth grows
   * — or that something else answering on that port invents — cannot reach a
   * client by riding along in a spread. A probe FAILURE is reduced to a token
   * and its error is never inspected: that is where a driver puts a host and a
   * port.
   */
  private async probeAuthRuntime(
    fetchFn: ReadinessFetchLike = globalThis.fetch.bind(globalThis) as unknown as ReadinessFetchLike,
  ): Promise<{ outcome: AuthRuntimeProbeOutcome; reading?: AuthRuntimeReading }> {
    const authProbeUrl = this.serviceProbeUrls?.['auth'] ?? this.authServerUrl
    if (!authProbeUrl) {
      return { outcome: 'not-configured' }
    }

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 3000)
    try {
      const diagnosticsResponse = await fetchFn(`${authProbeUrl}/healthcheck/diagnostics`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      })
      if (diagnosticsResponse.status !== 200) {
        // A 404 is an auth older than the route; anything else is an auth that
        // declined. Neither is a dial failure, and neither carries a reading.
        return { outcome: 'unreadable' }
      }

      const reading = readAuthRuntimeBody(await diagnosticsResponse.json())

      return reading === undefined ? { outcome: 'unreadable' } : { outcome: 'answered', reading }
    } catch {
      return { outcome: 'unreachable' }
    } finally {
      clearTimeout(timer)
    }
  }

  /**
   * Standard Red Notes: how many queue consumers live in this process group —
   * the census that turns two identical queue presence booleans into a verdict.
   * `undefined` when the control channel said nothing, which is the absence of
   * evidence and neither a zero nor a one.
   */
  private async probeQueueConsumerCount(queueConfigured: boolean): Promise<number | undefined> {
    if (!this.serviceControlService) {
      return undefined
    }

    try {
      return deriveQueueConsumerCount({
        queueConfigured,
        supervisord: await this.serviceControlService.getProgramStatuses(),
      })
    } catch {
      return undefined
    }
  }

  private async withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
    let timer: NodeJS.Timeout | undefined
    try {
      return await Promise.race([
        promise,
        new Promise<T>((_resolve, reject) => {
          timer = setTimeout(() => reject(new Error('health check timed out')), timeoutMs)
        }),
      ])
    } finally {
      if (timer) {
        clearTimeout(timer)
      }
    }
  }
}
