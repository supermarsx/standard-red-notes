import { TELEGRAM_BRIDGE_SERVICE, TelegramBridgeService } from '../Service/Telegram/TelegramBridgeService'
import { TelegramBridgeStore } from '../Service/Telegram/TelegramBridgeStore'
import * as winston from 'winston'
import AgentKeepAlive from 'agentkeepalive'
import * as grpc from '@grpc/grpc-js'
import { SNSClient, SNSClientConfig } from '@aws-sdk/client-sns'
import axios, { AxiosInstance } from 'axios'
import Redis from 'ioredis'
import { Container } from 'inversify'
import { Timer, TimerInterface } from '@standardrednotes/time'

import { Env } from './Env'
import { WebDeploymentMarkerReader } from '../Service/Readiness/WebDeploymentMarker'
import { parseCollaborationCapabilityTtlSeconds } from './CollaborationCapabilityTtl'
import { TYPES } from './Types'
import { ServiceProxyInterface } from '../Service/Proxy/ServiceProxyInterface'
import { HttpServiceProxy } from '../Service/Http/HttpServiceProxy'
import { SubscriptionTokenAuthMiddleware } from '../Controller/SubscriptionTokenAuthMiddleware'
import { CrossServiceTokenCacheInterface } from '../Service/Cache/CrossServiceTokenCacheInterface'
import { RedisCrossServiceTokenCache } from '../Infra/Redis/RedisCrossServiceTokenCache'
import { InMemoryCrossServiceTokenCache } from '../Infra/InMemory/InMemoryCrossServiceTokenCache'
import { DirectCallServiceProxy } from '../Service/DirectCall/DirectCallServiceProxy'
import {
  deploymentDiagnostics,
  observeDeployment,
  type BoundServiceProxy,
} from '../Service/Diagnostics/DeploymentDiagnostics'
import { createSafeLogFormat } from '../Service/Logging/SafeLog'
import {
  revisionPolicyBaseline,
  CacheEntryRepositoryInterface,
  MapperInterface,
  EmailDeliveryConfig,
  RedisEncryptedEmailQueueProducer,
  PinnedHttpTransport,
  RuntimeLogLevelApplier,
  ServerSettingsLogLevelResolver,
  ServiceContainerInterface,
} from '@standardrednotes/domain-core'
import { EndpointResolverInterface } from '../Service/Resolver/EndpointResolverInterface'
import { EndpointResolver } from '../Service/Resolver/EndpointResolver'
import { HttpSyncAdmission } from '../Service/Sync/HttpSyncAdmission'
import { parseOptionalPositiveInteger } from '../Service/Sync/SyncWebSocketConfiguration'
import { RequiredCrossServiceTokenMiddleware } from '../Controller/RequiredCrossServiceTokenMiddleware'
import { UserRateLimitMiddleware } from '../Controller/UserRateLimitMiddleware'
import { OptionalCrossServiceTokenMiddleware } from '../Controller/OptionalCrossServiceTokenMiddleware'
import { Transform } from 'stream'
import { AuthClient, IAuthClient, ISyncingClient, SyncRequest, SyncResponse, SyncingClient } from '@standardrednotes/grpc'
import { GRPCServiceProxy } from '../Service/gRPC/GRPCServiceProxy'
import { GRPCSyncingServerServiceProxy } from '../Service/gRPC/GRPCSyncingServerServiceProxy'
import { SyncResponseHttpRepresentation } from '../Mapping/Sync/Http/SyncResponseHttpRepresentation'
import { SyncRequestGRPCMapper } from '../Mapping/Sync/GRPC/SyncRequestGRPCMapper'
import { SyncResponseGRPCMapper } from '../Mapping/Sync/GRPC/SyncResponseGRPCMapper'
import { DomainEventPublisherInterface } from '@standardrednotes/domain-events'
import { SNSDomainEventPublisher } from '@standardrednotes/domain-events-infra'
import { DomainEventFactoryInterface } from '../Event/DomainEventFactoryInterface'
import { DomainEventFactory } from '../Event/DomainEventFactory'
import { AssistantProviderConfig } from '../Service/Assistant/providers/factory'
import { FetchLike, GitHubPublishService } from '../Service/Integrations/GitHubPublishService'
import { createTesseractRecognizer, OcrService } from '../Service/Ocr/OcrService'
import { InternetResearchService } from '../Service/Web/InternetResearchService'
import { PdfExtractionService } from '../Service/Web/PdfExtractionService'
import { createPdfExtractorTransport } from '../Service/Web/PdfExtractorTransport'
import { resolveWebSearchApiUrl, WebFetchLike, WebService } from '../Service/Web/WebService'
import { resolveUpdateIdentity, UpdateCheckFetchLike, UpdateCheckService } from '../Service/Updates/UpdateCheckService'
import { PluginsFetchLike, PluginsProxyService } from '../Service/Plugins/PluginsProxyService'
import { AdminLogsService } from '../Service/AdminLogs/AdminLogsService'
import { CaldavService } from '../Service/Caldav/CaldavService'
import { createDavBridgeService } from '../Service/DavBridge/DavBridgeFactory'
import { DavBridgeService } from '../Service/DavBridge/DavBridgeService'
import { DavSharedCounterStore } from '../Service/DavBridge/DavRelayLimiter'
import { GatewayUserDataPurger, startGatewayUserDataPurger } from '../Service/UserData/GatewayUserDataPurger'
import { CaldavTokenStore } from '../Service/Caldav/CaldavTokenStore'
import { CalendarProjectionStore } from '../Service/Caldav/CalendarProjectionStore'
import { PublishedCalendarStore } from '../Service/Caldav/PublishedCalendarStore'
import { ReminderDeliveryService } from '../Service/ReminderDelivery/ReminderDeliveryService'
import { ReminderDeliveryScheduler } from '../Service/ReminderDelivery/ReminderDeliveryScheduler'
import { PublishedRemindersStore } from '../Service/ReminderDelivery/PublishedRemindersStore'
import { DeliveryConfigStore } from '../Service/ReminderDelivery/DeliveryConfigStore'
import { ProviderRegistry } from '../Service/ReminderDelivery/Providers/ProviderRegistry'
import { TelegramProvider } from '../Service/ReminderDelivery/Providers/TelegramProvider'
import { EmailProvider } from '../Service/ReminderDelivery/Providers/EmailProvider'
import { WhatsAppProvider } from '../Service/ReminderDelivery/Providers/WhatsAppProvider'
import { WorkflowsService } from '../Service/Workflows/WorkflowsService'
import { ServerSettingsStore } from '../Service/ServerSettings/ServerSettingsStore'
import { ServerSettingsResolver } from '../Service/ServerSettings/ServerSettingsResolver'
import { ServiceControlService } from '../Service/ServiceControl/ServiceControlService'
import { DockerServiceControlService } from '../Service/ServiceControl/DockerServiceControlService'
import { IpAccessListStore, IpAccessListRedis } from '../Controller/IpAccessList'
import { parseClientIpHeaderName } from '../Controller/ClientIp'
import { RateLimitMetricsStore, RateLimitMetricsRedis } from '../Controller/RateLimitMetrics'
import { CacheEntryRateLimitStore } from '../Controller/CacheEntryRateLimitStore'
import { RateLimitStore } from '../Controller/RateLimitMiddleware'
import { AggregateReadinessService } from '../Service/Readiness/AggregateReadinessService'
import { DEFAULT_DEPLOYMENT_MARKER_PATH, readDeploymentMarker } from '../Service/Readiness/DeploymentIdentity'
import { ReadinessState } from '../Service/Readiness/ReadinessState'
import { webSocketGatewayAccessService } from '../Service/Sync/SyncWebSocketRuntime'
import { SubscriptionTokenStore } from '../Service/Assistant/subscription/SubscriptionTokenStore'
import { SubscriptionCredentialProvider } from '../Service/Assistant/subscription/SubscriptionCredentialProvider'
import { UserSubscriptionCredentialProvider } from '../Service/Assistant/subscription/UserSubscriptionCredentialProvider'
import { buildDefaultOAuthConfig } from '../Service/Assistant/subscription/oauthConfig'
import {
  AdminEmailDeliveryService,
  DefaultAdminEmailDeliveryService,
  DefaultEmailRelayFactory,
  EmailDeliveryRuntime,
  EmailDeliveryRuntimeRedis,
  EmailDeliveryService,
  EmailDeliveryWorker,
  QueuedReminderEmailProvider,
  RedisEmailAttemptLog,
  RedisEmailDeliveryQueue,
  RedisEmailProfileRateLimiter,
  resolveEmailDeliveryRuntimeOptions,
  supportsAdvancedEmailDeliveryRedis,
} from '../Service/EmailDelivery'
import * as path from 'path'

export class ContainerConfigLoader {
  async load(configuration?: {
    serviceContainer?: ServiceContainerInterface
    logger?: Transform
    environmentOverrides?: { [name: string]: string }
    container?: Container
  }): Promise<Container> {
    const env: Env = new Env(configuration?.environmentOverrides)
    env.load()

    const container = configuration?.container ?? new Container()

    const isConfiguredForHomeServer = env.get('MODE', true) === 'home-server'
    const isConfiguredForSelfHosting = env.get('MODE', true) === 'self-hosted'
    const isConfiguredForHomeServerOrSelfHosting = isConfiguredForHomeServer || isConfiguredForSelfHosting
    const isConfiguredForInMemoryCache = env.get('CACHE_TYPE', true) === 'memory'
    const isConfiguredForGRPCProxy = env.get('SERVICE_PROXY_TYPE', true) === 'grpc'

    container
      .bind<boolean>(TYPES.ApiGateway_IS_CONFIGURED_FOR_HOME_SERVER_OR_SELF_HOSTING)
      .toConstantValue(isConfiguredForHomeServerOrSelfHosting)

    if (!isConfiguredForHomeServerOrSelfHosting) {
      const snsConfig: SNSClientConfig = {
        region: env.get('SNS_AWS_REGION', true),
      }
      if (env.get('SNS_ENDPOINT', true)) {
        snsConfig.endpoint = env.get('SNS_ENDPOINT', true)
      }
      if (env.get('SNS_ACCESS_KEY_ID', true) && env.get('SNS_SECRET_ACCESS_KEY', true)) {
        snsConfig.credentials = {
          accessKeyId: env.get('SNS_ACCESS_KEY_ID', true),
          secretAccessKey: env.get('SNS_SECRET_ACCESS_KEY', true),
        }
      }
      const snsClient = new SNSClient(snsConfig)
      container.bind<SNSClient>(TYPES.ApiGateway_SNS).toConstantValue(snsClient)

      container.bind(TYPES.ApiGateway_SNS_TOPIC_ARN).toConstantValue(env.get('SNS_TOPIC_ARN', true))

      container
        .bind<DomainEventPublisherInterface>(TYPES.ApiGateway_DomainEventPublisher)
        .toConstantValue(
          new SNSDomainEventPublisher(
            container.get(TYPES.ApiGateway_SNS),
            container.get(TYPES.ApiGateway_SNS_TOPIC_ARN),
          ),
        )
    }

    const winstonFormatters = [
      winston.format.timestamp(),
      winston.format.splat(),
      createSafeLogFormat(),
      winston.format.json(),
    ]

    let logger: winston.Logger
    if (configuration?.logger) {
      logger = configuration.logger as winston.Logger
    } else {
      logger = winston.createLogger({
        level: env.get('LOG_LEVEL', true) || 'info',
        format: winston.format.combine(...winstonFormatters),
        transports: [new winston.transports.Console({ level: env.get('LOG_LEVEL', true) || 'info' })],
        defaultMeta: { service: 'api-gateway' },
      })
    }
    container.bind<winston.Logger>(TYPES.ApiGateway_Logger).toConstantValue(logger)

    if (!isConfiguredForInMemoryCache) {
      const redisUrl = env.get('REDIS_URL')
      const isRedisInClusterMode = redisUrl.indexOf(',') > 0
      // Standard Red Notes: bounded exponential reconnection backoff (cap 5s) plus
      // an explicit per-request retry ceiling so a brief Redis blip self-heals
      // instead of wedging the process. No BullMQ here, so a finite
      // maxRetriesPerRequest is safe. Connection target/secrets are unchanged.
      const redisRetryStrategy = (times: number): number => Math.min(times * 200, 5000)
      let redis
      if (isRedisInClusterMode) {
        redis = new Redis.Cluster(redisUrl.split(','), {
          clusterRetryStrategy: redisRetryStrategy,
          redisOptions: { maxRetriesPerRequest: 20 },
        })
      } else {
        redis = new Redis(redisUrl, {
          maxRetriesPerRequest: 20,
          retryStrategy: redisRetryStrategy,
        })
      }
      container.bind(TYPES.ApiGateway_Redis).toConstantValue(redis)
    }

    const httpAgentKeepAliveTimeout = env.get('HTTP_AGENT_KEEP_ALIVE_TIMEOUT', true)
      ? +env.get('HTTP_AGENT_KEEP_ALIVE_TIMEOUT', true)
      : 4_000

    container.bind<AxiosInstance>(TYPES.ApiGateway_HTTPClient).toConstantValue(
      axios.create({
        httpAgent: new AgentKeepAlive({
          keepAlive: true,
          timeout: 2 * httpAgentKeepAliveTimeout,
          freeSocketTimeout: httpAgentKeepAliveTimeout,
        }),
      }),
    )

    // env vars
    container.bind(TYPES.ApiGateway_SYNCING_SERVER_JS_URL).toConstantValue(env.get('SYNCING_SERVER_JS_URL', true))
    container.bind(TYPES.ApiGateway_AUTH_SERVER_URL).toConstantValue(env.get('AUTH_SERVER_URL', true))
    container.bind(TYPES.ApiGateway_REVISIONS_SERVER_URL).toConstantValue(env.get('REVISIONS_SERVER_URL', true))
    container.bind(TYPES.ApiGateway_EMAIL_SERVER_URL).toConstantValue(env.get('EMAIL_SERVER_URL', true))
    container.bind(TYPES.ApiGateway_PAYMENTS_SERVER_URL).toConstantValue(env.get('PAYMENTS_SERVER_URL', true))
    container.bind(TYPES.ApiGateway_FILES_SERVER_URL).toConstantValue(env.get('FILES_SERVER_URL', true))
    container.bind(TYPES.ApiGateway_WEB_SOCKET_SERVER_URL).toConstantValue(env.get('WEB_SOCKET_SERVER_URL', true))
    container.bind(TYPES.ApiGateway_AUTH_JWT_SECRET).toConstantValue(env.get('AUTH_JWT_SECRET'))
    // Standard Red Notes: forwarded-client-IP config. TRUST_PROXY is bound raw for
    // the read-only admin display (Express itself is configured from it in
    // bin/server.ts / HomeServer.ts). CLIENT_IP_HEADER is parsed to its lower-case
    // header name (empty = off) and consumed by the canonical resolveClientIp so
    // the auth session IP, rate limiter, ACL and workflows audit all agree.
    container.bind<string>(TYPES.ApiGateway_TRUST_PROXY).toConstantValue(env.get('TRUST_PROXY', true) ?? '')
    container
      .bind<string>(TYPES.ApiGateway_CLIENT_IP_HEADER)
      .toConstantValue(parseClientIpHeaderName(env.get('CLIENT_IP_HEADER', true)))
    // Standard Red Notes: collaboration-room capability signing. Reuses the
    // websocket-gateway connection-token secret so the gateway verifies the
    // capability with the SAME secret it already holds. Empty when the realtime
    // gateway is not configured -> the CollaborationController fails closed.
    container
      .bind<string>(TYPES.ApiGateway_WEB_SOCKET_CONNECTION_TOKEN_SECRET)
      .toConstantValue(env.get('WEB_SOCKET_CONNECTION_TOKEN_SECRET', true) || '')
    container
      .bind<number>(TYPES.ApiGateway_COLLABORATION_CAPABILITY_TTL)
      .toConstantValue(parseCollaborationCapabilityTtlSeconds(env.get('COLLABORATION_CAPABILITY_TTL_SECONDS', true)))
    const configuredCallTimeout = Number(env.get('HTTP_CALL_TIMEOUT', true))
    const callTimeout =
      Number.isSafeInteger(configuredCallTimeout) && configuredCallTimeout > 0 && configuredCallTimeout <= 2_147_483_647
        ? configuredCallTimeout
        : 60_000
    container.bind(TYPES.ApiGateway_HTTP_CALL_TIMEOUT).toConstantValue(callTimeout)
    container.bind(TYPES.ApiGateway_VERSION).toConstantValue(env.get('VERSION', true) ?? 'development')
    container
      .bind(TYPES.ApiGateway_CROSS_SERVICE_TOKEN_CACHE_TTL)
      .toConstantValue(+env.get('CROSS_SERVICE_TOKEN_CACHE_TTL', true))
    container.bind(TYPES.ApiGateway_IS_CONFIGURED_FOR_HOME_SERVER).toConstantValue(isConfiguredForHomeServer)
    container
      .bind<ReadinessState>(TYPES.ApiGateway_ReadinessState)
      .toConstantValue(new ReadinessState(!isConfiguredForHomeServer))
    container
      .bind<string[]>(TYPES.ApiGateway_CORS_ALLOWED_ORIGINS)
      .toConstantValue(env.get('CORS_ALLOWED_ORIGINS', true) ? env.get('CORS_ALLOWED_ORIGINS', true).split(',') : [])
    container.bind<string>(TYPES.ApiGateway_CAPTCHA_UI_URL).toConstantValue(env.get('CAPTCHA_UI_URL', true))

    // Assistant LLM proxy configuration (server-held provider credentials).
    // The "openai" provider is the general OpenAI-compatible case driven by a
    // configurable base URL (OpenAI, LM Studio, Ollama, OpenRouter, custom).
    // NOTE: this is the ENV baseline only — the effective config is resolved per
    // request through the ServerSettingsResolver bound below (persisted admin
    // overrides WIN over these env values).
    const envAssistantProviderConfig: AssistantProviderConfig = {
      anthropicApiKey: env.get('ASSISTANT_ANTHROPIC_API_KEY', true) || undefined,
      openaiApiKey: env.get('ASSISTANT_OPENAI_API_KEY', true) || undefined,
      openaiBaseURL: env.get('ASSISTANT_OPENAI_BASE_URL', true) || undefined,
      openaiModel: env.get('ASSISTANT_OPENAI_MODEL', true) || undefined,
      ollamaUrl: env.get('ASSISTANT_OLLAMA_URL', true) || undefined,
      // OpenAI Codex / ChatGPT subscription mode (opt-in). Leave ASSISTANT_OPENAI_AUTH_MODE
      // unset or 'api-key' to keep the default OpenAI API-key behavior unchanged.
      openaiAuthMode: env.get('ASSISTANT_OPENAI_AUTH_MODE', true) === 'subscription' ? 'subscription' : 'api-key',
      openaiSubscriptionToken: env.get('ASSISTANT_OPENAI_SUBSCRIPTION_TOKEN', true) || undefined,
      openaiSubscriptionBaseURL: env.get('ASSISTANT_OPENAI_SUBSCRIPTION_BASE_URL', true) || undefined,
      openaiAccountId: env.get('ASSISTANT_OPENAI_ACCOUNT_ID', true) || undefined,
      openaiBeta: env.get('ASSISTANT_OPENAI_BETA', true) || undefined,
      openaiExtraHeaders: env.get('ASSISTANT_OPENAI_EXTRA_HEADERS', true) || undefined,
    }
    container
      .bind<AssistantProviderConfig>(TYPES.ApiGateway_ASSISTANT_PROVIDER_CONFIG)
      .toConstantValue(envAssistantProviderConfig)

    // Standard Red Notes: runtime-configurable server settings (admin pane).
    // A persisted JSON overlay over env config — PRECEDENCE: persisted (admin-set)
    // WINS over env; env is the fallback; hardcoded defaults last. Consumers
    // (assistant provider factory calls, UpdateCheckService, the Nextcloud gate
    // view) read through the resolver per request, so admin changes take effect
    // on next use without a restart. Default path sits next to the other
    // gateway JSON stores; SERVER_SETTINGS_PATH overrides it (the docker
    // entrypoint points every deployed server/worker process at the same file).
    const serverSettingsPath =
      env.get('SERVER_SETTINGS_PATH', true) || path.resolve(process.cwd(), 'data', 'server-settings.json')
    // Purpose-specific HKDF contexts protect relay credentials and queued mail
    // with the already-required stable server key; no additional setup secret
    // is introduced. The narrowly named override supports split deployments,
    // while the fallbacks keep bundled/home-server environments compatible.
    const emailDeliveryEncryptionKey =
      env.get('EMAIL_DELIVERY_ENCRYPTION_KEY', true) ||
      env.get('ENCRYPTION_SERVER_KEY', true) ||
      env.get('AUTH_SERVER_ENCRYPTION_SERVER_KEY', true) ||
      undefined
    const serverSettingsStore = new ServerSettingsStore(serverSettingsPath, emailDeliveryEncryptionKey)
    const smtpPortValue = env.get('SMTP_PORT', true)
    const smtpSecureValue = env.get('SMTP_SECURE', true)
    const smtpAllowInsecure = ['true', '1', 'yes', 'on'].includes(
      (env.get('SMTP_ALLOW_INSECURE', true) || '').toLowerCase(),
    )
    const smtpEnvBaseline: EmailDeliveryConfig = {
      host: env.get('SMTP_HOST', true) || undefined,
      port: smtpPortValue ? +smtpPortValue : undefined,
      username: env.get('SMTP_USER', true) || undefined,
      // SMTP_PASS is the canonical top-level deployment variable. Keep the
      // historical gateway-only SMTP_PASSWORD alias for compatibility.
      password: env.get('SMTP_PASS', true) || env.get('SMTP_PASSWORD', true) || undefined,
      from: env.get('SMTP_FROM', true) || undefined,
      tlsMode: smtpAllowInsecure
        ? 'insecure'
        : smtpSecureValue
          ? ['true', '1', 'yes', 'on'].includes(smtpSecureValue.toLowerCase())
            ? 'implicit'
            : 'starttls'
          : undefined,
    }
    const serverSettingsResolver = new ServerSettingsResolver(serverSettingsStore, {
      revisions: revisionPolicyBaseline((name) => env.get(name, true)),
      assistant: envAssistantProviderConfig,
      assistantDailyRequestLimit: env.get('ASSISTANT_DAILY_REQUEST_LIMIT', true)
        ? +env.get('ASSISTANT_DAILY_REQUEST_LIMIT', true)
        : undefined,
      assistantFiveHourTokenLimit: env.get('ASSISTANT_5H_TOKEN_LIMIT', true)
        ? +env.get('ASSISTANT_5H_TOKEN_LIMIT', true)
        : undefined,
      assistantWeeklyTokenLimit: env.get('ASSISTANT_WEEKLY_TOKEN_LIMIT', true)
        ? +env.get('ASSISTANT_WEEKLY_TOKEN_LIMIT', true)
        : undefined,
      updateCheckUrl: env.get('UPDATE_CHECK_URL', true) || undefined,
      nextcloudBackupsEnabled: env.get('NEXTCLOUD_BACKUPS_ENABLED', true)
        ? env.get('NEXTCLOUD_BACKUPS_ENABLED', true) === 'true'
        : undefined,
      emailDelivery: smtpEnvBaseline,
      // Standard Red Notes: PROOF-OF-WORK anti-bot env baseline. The gateway
      // persists + views these; the AUTH server reads the SAME overlay file and
      // enforces the gating. undefined when the env var is unset so the source
      // map reports 'default' (the resolver applies the hardcoded fallbacks:
      // registerEnabled=false, registerDifficulty=12, signInEnabled=false,
      // signInMode='adaptive', signInDifficulty=16, signInAdaptiveThreshold=3 —
      // both scopes DISABLED by default so a stock deploy locks nobody out).
      proofOfWorkRegisterEnabled: env.get('PROOF_OF_WORK_REGISTER_ENABLED', true)
        ? env.get('PROOF_OF_WORK_REGISTER_ENABLED', true) === 'true'
        : undefined,
      proofOfWorkRegisterDifficulty: env.get('PROOF_OF_WORK_REGISTER_DIFFICULTY', true)
        ? +env.get('PROOF_OF_WORK_REGISTER_DIFFICULTY', true)
        : undefined,
      proofOfWorkSignInEnabled: env.get('PROOF_OF_WORK_SIGNIN_ENABLED', true)
        ? env.get('PROOF_OF_WORK_SIGNIN_ENABLED', true) === 'true'
        : undefined,
      proofOfWorkSignInMode:
        env.get('PROOF_OF_WORK_SIGNIN_MODE', true) === 'always'
          ? 'always'
          : env.get('PROOF_OF_WORK_SIGNIN_MODE', true) === 'adaptive'
            ? 'adaptive'
            : undefined,
      proofOfWorkSignInDifficulty: env.get('PROOF_OF_WORK_SIGNIN_DIFFICULTY', true)
        ? +env.get('PROOF_OF_WORK_SIGNIN_DIFFICULTY', true)
        : undefined,
      proofOfWorkSignInAdaptiveThreshold: env.get('PROOF_OF_WORK_SIGNIN_ADAPTIVE_THRESHOLD', true)
        ? +env.get('PROOF_OF_WORK_SIGNIN_ADAPTIVE_THRESHOLD', true)
        : undefined,
      // Standard Red Notes: RATE-LIMIT env baseline. Enforced by the gateway's
      // RateLimitMiddleware, which reads the resolved config per request. undefined
      // when unset so the source map reports 'default' (the resolver applies the
      // hardcoded safe defaults that reproduce the historical hardcoded behavior:
      // enabled=true, window=60s, login=10, registration=5, per-user off).
      rateLimitEnabled: env.get('RATE_LIMIT_ENABLED', true)
        ? env.get('RATE_LIMIT_ENABLED', true) !== 'false'
        : undefined,
      rateLimitWindowSeconds: env.get('RATE_LIMIT_WINDOW_SECONDS', true)
        ? +env.get('RATE_LIMIT_WINDOW_SECONDS', true)
        : undefined,
      rateLimitLoginMax: env.get('RATE_LIMIT_LOGIN_MAX', true) ? +env.get('RATE_LIMIT_LOGIN_MAX', true) : undefined,
      rateLimitRegistrationMax: env.get('RATE_LIMIT_REGISTRATION_MAX', true)
        ? +env.get('RATE_LIMIT_REGISTRATION_MAX', true)
        : undefined,
      rateLimitUserWindowSeconds: env.get('RATE_LIMIT_USER_WINDOW_SECONDS', true)
        ? +env.get('RATE_LIMIT_USER_WINDOW_SECONDS', true)
        : undefined,
      rateLimitUserMax: env.get('RATE_LIMIT_USER_MAX', true) ? +env.get('RATE_LIMIT_USER_MAX', true) : undefined,
      rateLimitAdaptiveEscalation: env.get('RATE_LIMIT_ADAPTIVE_ESCALATION', true)
        ? env.get('RATE_LIMIT_ADAPTIVE_ESCALATION', true) === 'true'
        : undefined,
      // Standard Red Notes: REGISTRATION policy env baseline. The gateway persists
      // + views these; the AUTH server reads the SAME overlay file and enforces
      // them in Register. undefined when unset so the source map reports 'default'
      // (the resolver applies CORE_USER / off / [] fallbacks). REGISTRATION_DOMAINS
      // is a comma/whitespace-separated list.
      registrationDefaultRole: env.get('REGISTRATION_DEFAULT_ROLE', true) || undefined,
      registrationDomainMode:
        env.get('REGISTRATION_DOMAIN_MODE', true) === 'allowlist'
          ? 'allowlist'
          : env.get('REGISTRATION_DOMAIN_MODE', true) === 'blocklist'
            ? 'blocklist'
            : env.get('REGISTRATION_DOMAIN_MODE', true) === 'off'
              ? 'off'
              : undefined,
      registrationDomains: env.get('REGISTRATION_DOMAINS', true)
        ? env.get('REGISTRATION_DOMAINS', true).split(/[\s,]+/)
        : undefined,
      // Standard Red Notes: EMAIL CONFIRMATION env baseline (opt-in; only the
      // exact string 'true' enables it). Enforced auth-side; the gateway views it.
      registrationEmailConfirmationEnabled:
        env.get('REGISTRATION_EMAIL_CONFIRMATION', true) === 'true'
          ? true
          : env.get('REGISTRATION_EMAIL_CONFIRMATION', true) === 'false'
            ? false
            : undefined,
      registrationEmailConfirmationGating:
        env.get('REGISTRATION_EMAIL_CONFIRMATION_GATING', true) === 'block_signin'
          ? 'block_signin'
          : env.get('REGISTRATION_EMAIL_CONFIRMATION_GATING', true) === 'warn'
            ? 'warn'
            : undefined,
      registrationEmailConfirmationSubject: env.get('REGISTRATION_EMAIL_CONFIRMATION_SUBJECT', true) || undefined,
      registrationEmailConfirmationBody: env.get('REGISTRATION_EMAIL_CONFIRMATION_BODY', true) || undefined,
      registrationEmailConfirmationBaseUrl: env.get('REGISTRATION_EMAIL_CONFIRMATION_URL', true) || undefined,
      // Standard Red Notes: SIGNUP-CAP env baseline. The gateway persists + views
      // these; the AUTH server reads the SAME overlay file and enforces the caps
      // in Register. undefined when unset so the source map reports 'default' (the
      // resolver applies the unlimited/24h fallbacks). Caps: 0 = unlimited.
      registrationSignupsPerIpMax: env.get('REGISTRATION_SIGNUPS_PER_IP_MAX', true)
        ? +env.get('REGISTRATION_SIGNUPS_PER_IP_MAX', true)
        : undefined,
      registrationSignupsPerIpWindowHours: env.get('REGISTRATION_SIGNUPS_PER_IP_WINDOW_HOURS', true)
        ? +env.get('REGISTRATION_SIGNUPS_PER_IP_WINDOW_HOURS', true)
        : undefined,
      registrationSignupsPerWeekMax: env.get('REGISTRATION_SIGNUPS_PER_WEEK_MAX', true)
        ? +env.get('REGISTRATION_SIGNUPS_PER_WEEK_MAX', true)
        : undefined,
      registrationSignupsPerDeviceMax: env.get('REGISTRATION_SIGNUPS_PER_DEVICE_MAX', true)
        ? +env.get('REGISTRATION_SIGNUPS_PER_DEVICE_MAX', true)
        : undefined,
      registrationSignupsPerDeviceWindowHours: env.get('REGISTRATION_SIGNUPS_PER_DEVICE_WINDOW_HOURS', true)
        ? +env.get('REGISTRATION_SIGNUPS_PER_DEVICE_WINDOW_HOURS', true)
        : undefined,
      // Standard Red Notes: INVITE-URL signup control + extended capabilities env
      // baseline. The gateway persists + views these; the AUTH server reads the
      // SAME overlay file and enforces them. undefined when unset so the source map
      // reports 'default' (the resolver applies the OFF/unlimited/open fallbacks).
      // All default OFF so a stock deploy is unchanged until an admin opts in.
      registrationInviteOnly:
        env.get('REGISTRATION_INVITE_ONLY', true) === 'true'
          ? true
          : env.get('REGISTRATION_INVITE_ONLY', true) === 'false'
            ? false
            : undefined,
      registrationApprovalRequired:
        env.get('REGISTRATION_APPROVAL_REQUIRED', true) === 'true'
          ? true
          : env.get('REGISTRATION_APPROVAL_REQUIRED', true) === 'false'
            ? false
            : undefined,
      registrationMaxTotalAccounts: env.get('REGISTRATION_MAX_TOTAL_ACCOUNTS', true)
        ? +env.get('REGISTRATION_MAX_TOTAL_ACCOUNTS', true)
        : undefined,
      registrationSignupsOpenAt: env.get('REGISTRATION_SIGNUPS_OPEN_AT', true) || undefined,
      registrationSignupsCloseAt: env.get('REGISTRATION_SIGNUPS_CLOSE_AT', true) || undefined,
      registrationInvitesPerUser: env.get('REGISTRATION_INVITES_PER_USER', true)
        ? +env.get('REGISTRATION_INVITES_PER_USER', true)
        : undefined,
      // Standard Red Notes: RUNTIME LOG VERBOSITY env baseline (LOG_LEVEL). The
      // gateway persists + views `logging.level`; the shared runtime poller
      // applies it across every deployed logger. undefined when unset so the source
      // map reports 'default' (the resolver falls back to 'info').
      logLevel: env.get('LOG_LEVEL', true) || undefined,
      // Standard Red Notes: OCR env baseline. The SERVER-side knobs (OCR_SERVER_*)
      // are enforced by the gateway (OcrController/OcrService read the resolver per
      // request). The BROWSER-OCR knobs mirror OCR_ENABLED / OCR_DEFAULT_LANGUAGE
      // (in the single-container image the gateway shares the operator env, so it
      // reads them here as the baseline surfaced via GET /v1/ocr/config). undefined
      // when unset so the source map reports 'default'.
      ocrServerEnabled: env.get('OCR_SERVER_ENABLED', true)
        ? ['true', '1', 'yes', 'on'].includes(env.get('OCR_SERVER_ENABLED', true).toLowerCase())
        : undefined,
      ocrDefaultLanguage: env.get('OCR_SERVER_DEFAULT_LANGUAGE', true) || undefined,
      ocrMaxPages: env.get('OCR_SERVER_MAX_PAGES', true) ? +env.get('OCR_SERVER_MAX_PAGES', true) : undefined,
      ocrMaxImageBytes: env.get('OCR_SERVER_MAX_IMAGE_BYTES', true)
        ? +env.get('OCR_SERVER_MAX_IMAGE_BYTES', true)
        : undefined,
      ocrClientEnabled: env.get('OCR_ENABLED', true)
        ? ['true', '1', 'yes', 'on'].includes(env.get('OCR_ENABLED', true).toLowerCase())
        : undefined,
      ocrClientDefaultLanguage: env.get('OCR_DEFAULT_LANGUAGE', true) || undefined,
      // Standard Red Notes: WORKFLOWS (n8n) discovery baseline. The public URL
      // is browser navigation metadata for a separately authenticated origin.
      // Proxy-era variables are read only to surface a migration warning;
      // historical internal values are never interpreted or exposed.
      workflowsEnabled: env.get('WORKFLOWS_ENABLED', true)
        ? ['true', '1', 'yes', 'on'].includes(env.get('WORKFLOWS_ENABLED', true).toLowerCase())
        : undefined,
      workflowsPublicUrl: env.get('WORKFLOWS_PUBLIC_URL', true) || undefined,
      workflowsLegacyConfigurationPresent: [
        'WORKFLOWS_N8N_URL',
        'WORKFLOWS_UI_BASE_PATH',
        'WORKFLOWS_UI_TOKEN_TTL_SECONDS',
        'WORKFLOWS_DATA_PATH',
      ].some((name) => Boolean(env.get(name, true))),
      // Standard Red Notes: PLUGINS gallery repo base URL. The gateway proxies the
      // repo server-side so the client fetches it SAME-ORIGIN (strict CSP). Unset
      // => the resolver falls back to the Standard Notes default (behavior unchanged).
      pluginsRepoUrl: env.get('PLUGINS_REPO_URL', true) || undefined,
      // Standard Red Notes: same-origin component RENDERING opt-in. Default OFF —
      // the resolver falls back to OFF so a stock deploy keeps external hosted_url
      // (blocked by CSP) exactly as before. Admin overlay wins over this env.
      pluginsSameOriginRendering: env.get('PLUGINS_SAME_ORIGIN_RENDERING', true)
        ? env.get('PLUGINS_SAME_ORIGIN_RENDERING', true) === 'true'
        : undefined,
    })
    container.bind<ServerSettingsStore>(TYPES.ApiGateway_ServerSettingsStore).toConstantValue(serverSettingsStore)
    container
      .bind<ServerSettingsResolver>(TYPES.ApiGateway_ServerSettingsResolver)
      .toConstantValue(serverSettingsResolver)

    const reminderDeliveryEnabled = ['true', '1', 'yes', 'on'].includes(
      (env.get('REMINDER_DELIVERY_ENABLED', true) || '').toLowerCase(),
    )
    let advancedEmailDeliveryService: EmailDeliveryService | undefined
    let advancedEmailDeliveryRuntime: EmailDeliveryRuntime | undefined
    let advancedEmailDeliveryProducer: RedisEncryptedEmailQueueProducer | undefined
    const configuredEmailRedis = container.isBound(TYPES.ApiGateway_Redis)
      ? container.get(TYPES.ApiGateway_Redis)
      : undefined
    if (configuredEmailRedis && !supportsAdvancedEmailDeliveryRedis(configuredEmailRedis)) {
      logger.warn('Advanced email delivery is unavailable with Redis Cluster; legacy SMTP remains active.', {
        codeTag: 'EmailDeliveryBootstrap',
        topology: 'cluster',
      })
    }
    if (configuredEmailRedis && supportsAdvancedEmailDeliveryRedis(configuredEmailRedis)) {
      if (!emailDeliveryEncryptionKey) {
        throw new Error('Advanced email delivery requires a stable server encryption key.')
      }
      const runtimeOptions = resolveEmailDeliveryRuntimeOptions((name) => env.get(name, true) || undefined)
      const emailRedis = configuredEmailRedis as unknown as ConstructorParameters<typeof RedisEmailDeliveryQueue>[0] &
        ConstructorParameters<typeof RedisEmailProfileRateLimiter>[0] &
        ConstructorParameters<typeof RedisEncryptedEmailQueueProducer>[0] &
        EmailDeliveryRuntimeRedis
      const queue = new RedisEmailDeliveryQueue(emailRedis, {
        encryptionKey: emailDeliveryEncryptionKey,
        leaseMs: runtimeOptions.queue.leaseMs,
        retentionMs: runtimeOptions.queue.retentionMs,
        maxAttempts: runtimeOptions.delivery.maxAttempts,
        deadLetterRetentionMs: runtimeOptions.queue.deadLetterRetentionMs,
        maxJobBytes: runtimeOptions.queue.maxJobBytes,
        maxTotalBytes: runtimeOptions.queue.maxTotalBytes,
      })
      const attemptLogs = new RedisEmailAttemptLog(emailRedis, {
        retentionMs: runtimeOptions.logs.retentionMs,
        maximumEntries: runtimeOptions.logs.maximumEntries,
      })
      const rateLimiter = new RedisEmailProfileRateLimiter(emailRedis)
      advancedEmailDeliveryProducer = new RedisEncryptedEmailQueueProducer(emailRedis, emailDeliveryEncryptionKey, {
        retentionMs: runtimeOptions.queue.retentionMs,
        maxAttempts: runtimeOptions.delivery.maxAttempts,
        maxJobBytes: runtimeOptions.queue.maxJobBytes,
        maxTotalBytes: runtimeOptions.queue.maxTotalBytes,
      })
      const relayFactory = new DefaultEmailRelayFactory()
      advancedEmailDeliveryService = new EmailDeliveryService(
        queue,
        attemptLogs,
        rateLimiter,
        relayFactory,
        () => serverSettingsResolver.resolveEmailRelayConfiguration(),
        {
          ...runtimeOptions.delivery,
          allowSource: (source) => source !== 'published-reminder' || reminderDeliveryEnabled,
          onAttemptLogFailure: (reason) =>
            logger.warn('Email delivery attempt telemetry was not persisted.', {
              codeTag: 'EmailDeliveryAttemptLog',
              reason,
            }),
        },
      )
      const worker = new EmailDeliveryWorker(advancedEmailDeliveryService, logger, runtimeOptions.worker)
      advancedEmailDeliveryRuntime = new EmailDeliveryRuntime(
        emailRedis,
        worker,
        async () => (await serverSettingsResolver.viewEmailRelayConfiguration()).configured,
        {
          retentionMs: runtimeOptions.queue.retentionMs,
          maxAttempts: runtimeOptions.delivery.maxAttempts,
          maxJobBytes: runtimeOptions.queue.maxJobBytes,
          maxTotalBytes: runtimeOptions.queue.maxTotalBytes,
        },
        emailDeliveryEncryptionKey,
        logger,
      )
      const adminEmailDeliveryService = new DefaultAdminEmailDeliveryService(
        serverSettingsResolver,
        advancedEmailDeliveryService,
      )

      container
        .bind<EmailDeliveryService>(TYPES.ApiGateway_EmailDeliveryService)
        .toConstantValue(advancedEmailDeliveryService)
      container
        .bind<AdminEmailDeliveryService>(TYPES.ApiGateway_AdminEmailDeliveryService)
        .toConstantValue(adminEmailDeliveryService)
      container.bind<EmailDeliveryWorker>(TYPES.ApiGateway_EmailDeliveryWorker).toConstantValue(worker)
      container
        .bind<EmailDeliveryRuntime>(TYPES.ApiGateway_EmailDeliveryRuntime)
        .toConstantValue(advancedEmailDeliveryRuntime)
    }

    // Standalone gateway owns its logger. The bundled home-server injects a
    // named logger and updates the complete logger set through one outer poller.
    if (!configuration?.logger) {
      new RuntimeLogLevelApplier(
        logger,
        new ServerSettingsLogLevelResolver(serverSettingsPath, env.get('LOG_LEVEL', true) || undefined),
      ).start()
    }

    // Standard Red Notes: anti-abuse infrastructure. The IP allow/block lists and
    // throttle telemetry are Redis-backed, so bind them only when a Redis cache is
    // configured (the in-memory cache deployment has no shared store for these and
    // the whole rate-limit layer no-ops there). Both reuse the SAME ioredis client.
    if (container.isBound(TYPES.ApiGateway_Redis)) {
      const antiAbuseRedis = container.get(TYPES.ApiGateway_Redis) as IpAccessListRedis & RateLimitMetricsRedis
      container
        .bind<IpAccessListStore>(TYPES.ApiGateway_IpAccessListStore)
        .toConstantValue(new IpAccessListStore(antiAbuseRedis))
      container
        .bind<RateLimitMetricsStore>(TYPES.ApiGateway_RateLimitMetricsStore)
        .toConstantValue(new RateLimitMetricsStore(antiAbuseRedis))
    }

    // Standard Red Notes: ChatGPT/Codex subscription pairing credential provider.
    // Bound only when an encryption key is present (the token store fails closed
    // without one, never persisting a credential in plaintext). The PKCE OAuth
    // config is fully env-overridable (see oauthConfig.ts). The AssistantController
    // injects this @optional so pairing routes degrade to 503 when it is absent.
    const subscriptionEncryptionKey = env.get('ASSISTANT_SUBSCRIPTION_ENCRYPTION_KEY', true) || undefined
    if (subscriptionEncryptionKey) {
      const subscriptionTokenPath =
        env.get('ASSISTANT_SUBSCRIPTION_TOKEN_PATH', true) ||
        path.resolve(process.cwd(), 'data', 'assistant-subscription.json')
      const subscriptionTokenStore = new SubscriptionTokenStore(subscriptionTokenPath, subscriptionEncryptionKey)
      const oauthConfig = buildDefaultOAuthConfig((key: string) => env.get(key, true) || undefined)
      container
        .bind<SubscriptionCredentialProvider>(TYPES.ApiGateway_AssistantSubscriptionCredentialProvider)
        .toConstantValue(new SubscriptionCredentialProvider(subscriptionTokenStore, oauthConfig))
      container
        .bind<UserSubscriptionCredentialProvider>(TYPES.ApiGateway_UserSubscriptionCredentialProvider)
        .toConstantValue(new UserSubscriptionCredentialProvider(subscriptionTokenPath, subscriptionEncryptionKey))
    }

    container
      .bind<string>(TYPES.ApiGateway_ASSISTANT_DEFAULT_PROVIDER)
      .toConstantValue(env.get('ASSISTANT_DEFAULT_PROVIDER', true) || 'anthropic')
    container
      .bind<string>(TYPES.ApiGateway_ASSISTANT_DEFAULT_MODEL)
      .toConstantValue(env.get('ASSISTANT_DEFAULT_MODEL', true) || 'claude-3-5-sonnet-latest')
    // Global daily AI request ceiling enforced per user. 0 = unlimited.
    container
      .bind<number>(TYPES.ApiGateway_ASSISTANT_DAILY_REQUEST_LIMIT)
      .toConstantValue(
        env.get('ASSISTANT_DAILY_REQUEST_LIMIT', true) ? +env.get('ASSISTANT_DAILY_REQUEST_LIMIT', true) : 0,
      )
    // Per-user rolling-window AI TOKEN ceilings (env fallback; 0 = unlimited).
    container
      .bind<number>(TYPES.ApiGateway_ASSISTANT_5H_TOKEN_LIMIT)
      .toConstantValue(env.get('ASSISTANT_5H_TOKEN_LIMIT', true) ? +env.get('ASSISTANT_5H_TOKEN_LIMIT', true) : 0)
    container
      .bind<number>(TYPES.ApiGateway_ASSISTANT_WEEKLY_TOKEN_LIMIT)
      .toConstantValue(
        env.get('ASSISTANT_WEEKLY_TOKEN_LIMIT', true) ? +env.get('ASSISTANT_WEEKLY_TOKEN_LIMIT', true) : 0,
      )
    // Standard Red Notes: comma-separated STT model ids the audio-recorder model
    // picker offers. Empty by default — clients then fall back to a free-text field.
    container.bind<string[]>(TYPES.ApiGateway_ASSISTANT_TRANSCRIPTION_MODELS).toConstantValue(
      (env.get('TRANSCRIPTION_MODELS', true) || '')
        .split(',')
        .map((model) => model.trim())
        .filter((model) => model.length > 0),
    )

    // Standard Red Notes: OPT-IN server-side PDF OCR (tesseract-in-Node).
    //
    // E2E DOWNGRADE: when enabled (and a user is admin-allowed via the per-user
    // OCR_SERVER_ALLOWED setting), the client uploads DECRYPTED PDF page images
    // here for recognition — that content leaves end-to-end encryption, exactly
    // like the AI proxy. OFF by default; the browser OCR path stays the default.
    const ocrServerEnabled = ['true', '1', 'yes', 'on'].includes(
      (env.get('OCR_SERVER_ENABLED', true) || '').toLowerCase(),
    )
    container.bind<boolean>(TYPES.ApiGateway_OCR_SERVER_ENABLED).toConstantValue(ocrServerEnabled)
    container
      .bind<string>(TYPES.ApiGateway_OCR_DEFAULT_LANGUAGE)
      .toConstantValue(env.get('OCR_SERVER_DEFAULT_LANGUAGE', true) || 'eng')
    // Bound a single request: page count and per-image byte size, so an OCR call
    // cannot pin the box. Defaults: 50 pages, 12 MB per page image.
    const ocrMaxPages = env.get('OCR_SERVER_MAX_PAGES', true) ? +env.get('OCR_SERVER_MAX_PAGES', true) : 50
    const ocrMaxImageBytes = env.get('OCR_SERVER_MAX_IMAGE_BYTES', true)
      ? +env.get('OCR_SERVER_MAX_IMAGE_BYTES', true)
      : 12 * 1024 * 1024
    container.bind<number>(TYPES.ApiGateway_OCR_MAX_PAGES).toConstantValue(ocrMaxPages)
    container.bind<number>(TYPES.ApiGateway_OCR_MAX_IMAGE_BYTES).toConstantValue(ocrMaxImageBytes)
    container.bind<OcrService>(TYPES.ApiGateway_OcrService).toConstantValue(
      new OcrService(createTesseractRecognizer(), {
        defaultLanguage: env.get('OCR_SERVER_DEFAULT_LANGUAGE', true) || 'eng',
        maxPages: ocrMaxPages,
        maxImageBytes: ocrMaxImageBytes,
      }),
    )

    // Standard Red Notes: optional server-mediated "Publish note to GitHub".
    // Uses the runtime's global fetch for the outbound GitHub Contents API call.
    // The service holds no credentials of its own — the PAT arrives per request.
    container
      .bind<GitHubPublishService>(TYPES.ApiGateway_GitHubPublishService)
      .toConstantValue(new GitHubPublishService(globalThis.fetch.bind(globalThis) as unknown as FetchLike))

    // Standard Red Notes: server-side WEB proxy (fetch + search) for the browser
    // AI agent. fetch() has an SSRF guard (private/loopback/metadata hosts are
    // rejected, see WebService.assertPublicHttpUrl) and the outbound socket is
    // pinned to the same validated address. search() is a distinct operator
    // trust path: only the exact configured SEARCH_API_URL origin may use
    // private addressing (common for self-hosted SearXNG), the connection is
    // still DNS-pinned, redirects are rejected, and decoded JSON is bounded.
    // Both routes are authenticated by WebController so this is not an open
    // proxy.
    const searchProvider = env.get('SEARCH_PROVIDER', true) || undefined
    const searchApiUrl = resolveWebSearchApiUrl({
      searchProvider,
      searchApiUrl: env.get('SEARCH_API_URL', true) || undefined,
      searchSearxngUrl: env.get('SEARCH_SEARXNG_URL', true) || undefined,
    })
    const webOutboundTransport = new PinnedHttpTransport()
    const searchOutboundTransport = new PinnedHttpTransport(undefined, undefined, {
      allowedPrivateOrigins: searchApiUrl ? [searchApiUrl] : [],
    })
    container.bind<WebService>(TYPES.ApiGateway_WebService).toConstantValue(
      new WebService(
        webOutboundTransport.fetch.bind(webOutboundTransport) as WebFetchLike,
        {
          searchProvider,
          searchApiUrl,
          searchApiKey: env.get('SEARCH_API_KEY', true) || undefined,
          maxContentChars: env.get('WEB_FETCH_MAX_CHARS', true) ? +env.get('WEB_FETCH_MAX_CHARS', true) : undefined,
          maxFetchBytes: env.get('WEB_FETCH_MAX_BYTES', true) ? +env.get('WEB_FETCH_MAX_BYTES', true) : undefined,
          maxSearchBytes: env.get('WEB_SEARCH_MAX_BYTES', true) ? +env.get('WEB_SEARCH_MAX_BYTES', true) : undefined,
          fetchTimeoutMs: env.get('WEB_FETCH_TIMEOUT_MS', true) ? +env.get('WEB_FETCH_TIMEOUT_MS', true) : undefined,
          searchTimeoutMs: env.get('WEB_SEARCH_TIMEOUT_MS', true) ? +env.get('WEB_SEARCH_TIMEOUT_MS', true) : undefined,
        },
        undefined,
        searchOutboundTransport.fetch.bind(searchOutboundTransport) as WebFetchLike,
      ),
    )

    container.bind<TelegramBridgeService>(TELEGRAM_BRIDGE_SERVICE).toConstantValue(
      new TelegramBridgeService(
        new TelegramBridgeStore(
          env.get('TELEGRAM_ASSISTANT_STORE_PATH', true) ||
            '/opt/server/packages/api-gateway/data/telegram-assistant.json',
        ),
        {
          botToken: env.get('TELEGRAM_ASSISTANT_BOT_TOKEN', true) || undefined,
          webhookSecret: env.get('TELEGRAM_ASSISTANT_WEBHOOK_SECRET', true) || undefined,
        },
      ),
    )
    const researchWeb = container.get<WebService>(TYPES.ApiGateway_WebService)
    container
      .bind<InternetResearchService>(TYPES.ApiGateway_InternetResearchService)
      .toConstantValue(new InternetResearchService(researchWeb))
    container
      .bind<PdfExtractionService>(TYPES.ApiGateway_PdfExtractionService)
      .toConstantValue(
        new PdfExtractionService(
          (url) => researchWeb.fetchBytes(url),
          createPdfExtractorTransport(env.get('PDF_EXTRACTOR_URL', true) || undefined),
        ),
      )

    // Standard Red Notes: self-hosted "Check for updates".
    //
    // The gateway (never the browser) fetches the operator-configured
    // UPDATE_CHECK_URL — a GitHub releases/latest API URL or any endpoint
    // returning `{ version, url }` — with a short timeout, caching the result
    // in-memory (UPDATE_CHECK_CACHE_TTL_MS, default 15 min) so client checks
    // can't hammer the remote. Unset URL => the feature reports "not
    // configured" and the client renders that state gracefully. Read the same
    // marker once for readiness and updates, including sealed home-server builds.
    const deployment = {
      deploymentRevision: env.get('SRN_DEPLOY_REVISION', true),
      deploymentVersion: env.get('SRN_DEPLOY_VERSION', true),
      deploymentMarker:
        (isConfiguredForHomeServer
          ? readDeploymentMarker(path.resolve(process.cwd(), '../../../.srn-deployment.json'))
          : undefined) ?? readDeploymentMarker(DEFAULT_DEPLOYMENT_MARKER_PATH),
    }
    container.bind<UpdateCheckService>(TYPES.ApiGateway_UpdateCheckService).toConstantValue(
      new UpdateCheckService(globalThis.fetch.bind(globalThis) as unknown as UpdateCheckFetchLike, {
        url: env.get('UPDATE_CHECK_URL', true) || undefined,
        // Runtime settings overlay: an admin-persisted URL wins over the env
        // value and takes effect on the next check (no restart).
        urlResolver: () => serverSettingsResolver.resolveUpdateCheckUrl(),
        ...resolveUpdateIdentity(deployment, env.get('UPDATE_CHECK_CURRENT_VERSION', true)),
        cacheTtlMs: env.get('UPDATE_CHECK_CACHE_TTL_MS', true)
          ? +env.get('UPDATE_CHECK_CACHE_TTL_MS', true)
          : undefined,
        timeoutMs: env.get('UPDATE_CHECK_TIMEOUT_MS', true) ? +env.get('UPDATE_CHECK_TIMEOUT_MS', true) : undefined,
      }),
    )

    // Standard Red Notes: SAME-ORIGIN plugins (extensions) gallery proxy.
    //
    // The gateway (never the browser) fetches the operator-configured plugins
    // repo — base URL resolved per request through the ServerSettingsResolver
    // (admin `plugins.repoUrl` overlay wins over PLUGINS_REPO_URL env, over the
    // hardcoded Standard Notes default) — so the client fetches the index (and
    // package files) from THIS origin and the strict CSP `connect-src 'self'` is
    // satisfied with no CSP change. The proxy is SSRF-guarded: the client can only
    // request paths UNDER the configured base (see PluginsProxyService), never an
    // arbitrary host. Timeout + size cap are configurable via env.
    container.bind<PluginsProxyService>(TYPES.ApiGateway_PluginsProxyService).toConstantValue(
      new PluginsProxyService(globalThis.fetch.bind(globalThis) as unknown as PluginsFetchLike, {
        baseUrlResolver: () => serverSettingsResolver.resolvePluginsRepoUrl(),
        timeoutMs: env.get('PLUGINS_REPO_TIMEOUT_MS', true) ? +env.get('PLUGINS_REPO_TIMEOUT_MS', true) : undefined,
        maxBytes: env.get('PLUGINS_REPO_MAX_BYTES', true) ? +env.get('PLUGINS_REPO_MAX_BYTES', true) : undefined,
      }),
    )

    // Standard Red Notes: admin-panel server-log tailing. Reads the container's
    // supervisord per-service log directory (SERVER_LOGS_PATH, default
    // /var/lib/server/logs — see docker/supervisord.conf). Always bound; if the
    // directory is absent at runtime the service degrades to an empty result.
    const serverLogsPath = env.get('SERVER_LOGS_PATH', true) || '/var/lib/server/logs'
    container.bind<string>(TYPES.ApiGateway_SERVER_LOGS_PATH).toConstantValue(serverLogsPath)
    container
      .bind<AdminLogsService>(TYPES.ApiGateway_AdminLogsService)
      .toConstantValue(new AdminLogsService(serverLogsPath))

    // Standard Red Notes: internal PROBE base URLs for the admin server-status
    // endpoint. These are deliberately separate from the proxy URLs above:
    //   - FILES_SERVER_URL is defined as the PUBLIC files URL in this fork's
    //     docker entrypoint (PUBLIC_FILES_SERVER_URL, e.g. the app front door's
    //     /files prefix), so it is NOT reachable from inside the container and
    //     must never be used as a probe target.
    //   - In the single-container image the sibling services listen on
    //     localhost:<internal port> (ports exported by docker-entrypoint.sh:
    //     syncing 3101, auth 3103, files 3104, revisions 3105).
    // Resolution per service: <SERVICE>_PROBE_URL env override (multi-service
    // topologies) → the service-URL env where it is an internal URL → the
    // supervisord sibling port (from the entrypoint's port envs, with hardcoded
    // fallbacks matching the entrypoint).
    const probePort = (portEnvVar: string, fallback: number): string => env.get(portEnvVar, true) || String(fallback)
    const serviceProbeUrls: Record<string, string> = {
      'syncing-server':
        env.get('SYNCING_SERVER_PROBE_URL', true) ||
        env.get('SYNCING_SERVER_JS_URL', true) ||
        `http://localhost:${probePort('SYNCING_SERVER_PORT', 3101)}`,
      auth:
        env.get('AUTH_SERVER_PROBE_URL', true) ||
        env.get('AUTH_SERVER_URL', true) ||
        `http://localhost:${probePort('AUTH_SERVER_PORT', 3103)}`,
      files: env.get('FILES_SERVER_PROBE_URL', true) || `http://localhost:${probePort('FILES_SERVER_PORT', 3104)}`,
      revisions:
        env.get('REVISIONS_SERVER_PROBE_URL', true) ||
        env.get('REVISIONS_SERVER_URL', true) ||
        `http://localhost:${probePort('REVISIONS_SERVER_PORT', 3105)}`,
    }
    container.bind<Record<string, string>>(TYPES.ApiGateway_SERVICE_PROBE_URLS).toConstantValue(serviceProbeUrls)
    container.bind<WebDeploymentMarkerReader>(TYPES.ApiGateway_WebDeploymentMarkerReader).toConstantValue(
      new WebDeploymentMarkerReader({
        internalOrigin: env.get('WEB_APP_INTERNAL_ORIGIN', true),
        publicUrl: env.get('PUBLIC_URL', true),
      }),
    )

    // Standard Red Notes: admin-panel SERVICE LIFECYCLE control. Shells out to
    // `supervisorctl` to restart/stop/start the sibling server processes running
    // under supervisord in the single-container image. Program names are an
    // ALLOWLIST (never interpolated into a shell) so a malicious :name path
    // segment can never inject a command. SUPERVISORCTL_CONFIG_PATH overrides the
    // conf the CLI talks through (default /etc/supervisord.conf, where the
    // [supervisorctl] unix-socket sections live). Always bound; when supervisorctl
    // cannot reach supervisord (older image without the socket conf) the service
    // degrades to an "unavailable" outcome rather than throwing.
    container.bind<ServiceControlService>(TYPES.ApiGateway_ServiceControlService).toConstantValue(
      new ServiceControlService({
        configPath: env.get('SUPERVISORCTL_CONFIG_PATH', true) || '/etc/supervisord.conf',
      }),
    )

    const databaseReadinessCheck = (repositoryIdentifier: symbol) => async (): Promise<void> => {
      const repository = container.get<{ manager: { query(sql: string): Promise<unknown> } }>(repositoryIdentifier)
      await repository.manager.query('SELECT 1')
    }
    const inProcessChecks = isConfiguredForHomeServer
      ? {
          auth: databaseReadinessCheck(Symbol.for('Auth_ORMRoleRepository')),
          'syncing-server': databaseReadinessCheck(Symbol.for('Sync_ORMItemRepository')),
          revisions: databaseReadinessCheck(Symbol.for('Revisions_ORMRevisionRepository')),
          files: () => container.get<{ check(): Promise<void> }>(Symbol.for('Files_StorageReadiness')).check(),
        }
      : undefined
    container.bind<AggregateReadinessService>(TYPES.ApiGateway_AggregateReadinessService).toConstantValue(
      new AggregateReadinessService({
        homeServer: isConfiguredForHomeServer,
        state: container.get(TYPES.ApiGateway_ReadinessState),
        redis: container.isBound(TYPES.ApiGateway_Redis) ? container.get(TYPES.ApiGateway_Redis) : undefined,
        serviceProbeUrls,
        serviceControlService: container.get(TYPES.ApiGateway_ServiceControlService),
        inProcessChecks,
        // C9: the realtime gateway attaches to the owned http.Server AFTER this
        // container is built, so its health is read late-bound through the
        // module singleton the runtime publishes into. Informational only.
        realtime: () => webSocketGatewayAccessService.health(),
        ...deployment,
      }),
    )

    // Standard Red Notes: OPT-IN, OFF-BY-DEFAULT container restart (Redis cache +
    // MariaDB) via the locked-down docker-socket-proxy sidecar. It activates ONLY
    // when the operator BOTH sets SERVICE_CONTROL_DOCKER_ENABLED=true + the proxy
    // URL AND runs the `ops` compose profile. The raw docker socket is NEVER
    // mounted into this container — only into the proxy — and the proxy is
    // configured to permit ONLY container restart. When not enabled/reachable the
    // service degrades to a clear "disabled"/"unavailable" outcome (never a 500),
    // and the admin UI hides the controls. SERVICE_CONTROL_DOCKER_PROJECT sets the
    // compose project prefix used to resolve <project>-<service>-1 container
    // names (default 'standard-red-notes', matching docker-compose.yml `name:`);
    // SERVICE_CONTROL_DOCKER_CONTAINERS optionally overrides per service as a CSV
    // of logical=actual pairs (e.g. "cache=my-redis,db=my-mariadb").
    const parseContainerNames = (raw: string | undefined): Record<string, string> => {
      const map: Record<string, string> = {}
      if (!raw) {
        return map
      }
      for (const pair of raw.split(',')) {
        const [logical, actual] = pair.split('=').map((part) => part.trim())
        if (logical && actual) {
          map[logical] = actual
        }
      }

      return map
    }
    container.bind<DockerServiceControlService>(TYPES.ApiGateway_DockerServiceControlService).toConstantValue(
      new DockerServiceControlService({
        enabled: env.get('SERVICE_CONTROL_DOCKER_ENABLED', true) === 'true',
        proxyUrl: env.get('SERVICE_CONTROL_DOCKER_PROXY_URL', true) || '',
        project: env.get('SERVICE_CONTROL_DOCKER_PROJECT', true) || 'standard-red-notes',
        containerNames: parseContainerNames(env.get('SERVICE_CONTROL_DOCKER_CONTAINERS', true)),
      }),
    )

    // Standard Red Notes: OPT-IN read-only CalDAV feed.
    //
    // E2E NOTE: notes/reminders are end-to-end encrypted, so the server cannot
    // read them. This feed serves ONLY reminders the user has EXPLICITLY
    // published into a separate, server-readable store (plaintext by design) and
    // is OFF by default. Gated by the operator master switch CALDAV_ENABLED plus
    // the per-user CALDAV_ENABLED setting (enforced at token issuance). The
    // published store + scoped CalDAV tokens are kept in JSON files under
    // CALDAV_DATA_PATH (default ./data/caldav), keeping the feature self-contained
    // in the api-gateway, which has no database of its own.
    const caldavEnabled = ['true', '1', 'yes', 'on'].includes((env.get('CALDAV_ENABLED', true) || '').toLowerCase())
    const caldavDataPath = env.get('CALDAV_DATA_PATH', true) || path.resolve(process.cwd(), 'data', 'caldav')
    const caldavBasePath = env.get('CALDAV_BASE_PATH', true) || '/dav'
    container.bind<boolean>(TYPES.ApiGateway_CALDAV_ENABLED).toConstantValue(caldavEnabled)
    container.bind<string>(TYPES.ApiGateway_CALDAV_BASE_PATH).toConstantValue(caldavBasePath)
    container.bind<CaldavService>(TYPES.ApiGateway_CaldavService).toConstantValue(
      new CaldavService(
        caldavEnabled,
        new CaldavTokenStore(path.join(caldavDataPath, 'tokens.json')),
        new PublishedCalendarStore(path.join(caldavDataPath, 'published.json')),
        // Per-user due-date-to-event projection settings. Readable from a
        // CalDAV token's userUuid alone, because the DAV feed has no session.
        new CalendarProjectionStore(path.join(caldavDataPath, 'projection.json')),
      ),
    )

    // Standard Red Notes: OPT-IN server-side reminder DELIVERY (Telegram / Email /
    // WhatsApp).
    //
    // E2E NOTE: notes/reminders are end-to-end encrypted, so the server cannot read
    // them. This delivers ONLY reminders the user has EXPLICITLY PUBLISHED into a
    // separate, server-readable store (plaintext by design) to the user's configured
    // channel, and is OFF by default. Gated by the operator master switch
    // REMINDER_DELIVERY_ENABLED plus the per-user REMINDER_DELIVERY_ENABLED setting.
    // The published reminders + per-user delivery config are kept in JSON files under
    // REMINDER_DELIVERY_DATA_PATH (default ./data/reminder-delivery), keeping the
    // feature self-contained in the api-gateway, which has no database of its own.
    // Each provider adapter NO-OPs gracefully when its env credentials are absent.
    const reminderDeliveryDataPath =
      env.get('REMINDER_DELIVERY_DATA_PATH', true) || path.resolve(process.cwd(), 'data', 'reminder-delivery')
    container.bind<boolean>(TYPES.ApiGateway_REMINDER_DELIVERY_ENABLED).toConstantValue(reminderDeliveryEnabled)

    const reminderRegistry = new ProviderRegistry([
      new TelegramProvider(env.get('TELEGRAM_BOT_TOKEN', true) || undefined),
      advancedEmailDeliveryProducer && advancedEmailDeliveryRuntime
        ? new QueuedReminderEmailProvider(advancedEmailDeliveryProducer, advancedEmailDeliveryRuntime)
        : new EmailProvider(() => serverSettingsResolver.resolveEmailDeliveryConfig()),
      new WhatsAppProvider({
        meta: {
          token: env.get('WHATSAPP_TOKEN', true) || undefined,
          phoneId: env.get('WHATSAPP_PHONE_ID', true) || undefined,
        },
        twilio: {
          accountSid: env.get('TWILIO_ACCOUNT_SID', true) || undefined,
          authToken: env.get('TWILIO_AUTH_TOKEN', true) || undefined,
          from: env.get('TWILIO_WHATSAPP_FROM', true) || undefined,
        },
      }),
    ])

    const reminderDeliveryService = new ReminderDeliveryService(
      reminderDeliveryEnabled,
      new PublishedRemindersStore(path.join(reminderDeliveryDataPath, 'published-reminders.json')),
      new DeliveryConfigStore(path.join(reminderDeliveryDataPath, 'delivery-config.json')),
      reminderRegistry,
    )
    container
      .bind<ReminderDeliveryService>(TYPES.ApiGateway_ReminderDeliveryService)
      .toConstantValue(reminderDeliveryService)

    const reminderDeliveryIntervalSeconds = env.get('REMINDER_DELIVERY_INTERVAL_SECONDS', true)
      ? +env.get('REMINDER_DELIVERY_INTERVAL_SECONDS', true)
      : 60
    container
      .bind<ReminderDeliveryScheduler>(TYPES.ApiGateway_ReminderDeliveryScheduler)
      .toConstantValue(
        new ReminderDeliveryScheduler(
          reminderDeliveryService,
          Math.max(1, reminderDeliveryIntervalSeconds) * 1000,
          logger,
        ),
      )

    // Standard Red Notes: OPT-IN WORKFLOWS discovery. Both the operator switch
    // and per-user setting fail closed. The configured URL is opened by the
    // browser on a separate origin where n8n performs its own authentication;
    // the gateway never proxies n8n requests or forwards SRN credentials.
    const workflowsEnabled = ['true', '1', 'yes', 'on'].includes(
      (env.get('WORKFLOWS_ENABLED', true) || '').toLowerCase(),
    )
    container.bind<boolean>(TYPES.ApiGateway_WORKFLOWS_ENABLED).toConstantValue(workflowsEnabled)
    container.bind<WorkflowsService>(TYPES.ApiGateway_WorkflowsService).toConstantValue(
      new WorkflowsService(
        {
          enabled: workflowsEnabled,
          publicUrl: env.get('WORKFLOWS_PUBLIC_URL', true) || null,
          applicationPublicUrl: env.get('PUBLIC_URL', true) || null,
          cookieDomain: env.get('COOKIE_DOMAIN', true) || null,
        },
        // Persisted admin values win over the environment at request time.
        serverSettingsResolver,
      ),
    )

    // Middleware
    container
      .bind<RequiredCrossServiceTokenMiddleware>(TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
      .to(RequiredCrossServiceTokenMiddleware)
    // Standard Red Notes: the PER-USER rate tier for expensive authenticated
    // endpoints (mounted after RequiredCrossServiceTokenMiddleware on the
    // assistant streaming proxy). Off by default (userMax 0 => pass-through);
    // no-op when Redis is absent. See UserRateLimitMiddleware.
    container.bind<UserRateLimitMiddleware>(TYPES.ApiGateway_UserRateLimitMiddleware).to(UserRateLimitMiddleware)
    container
      .bind<OptionalCrossServiceTokenMiddleware>(TYPES.ApiGateway_OptionalCrossServiceTokenMiddleware)
      .to(OptionalCrossServiceTokenMiddleware)
    container
      .bind<SubscriptionTokenAuthMiddleware>(TYPES.ApiGateway_SubscriptionTokenAuthMiddleware)
      .to(SubscriptionTokenAuthMiddleware)

    // Services
    container.bind<TimerInterface>(TYPES.ApiGateway_Timer).toConstantValue(new Timer())

    // Standard Red Notes: THE RATE-LIMIT COUNTER STORE, bound separately from the
    // ioredis client it used to be read straight out of.
    //
    // `RateLimitMiddleware` returns a pass-through when it has no store, and
    // `CACHE_TYPE=memory` leaves ApiGateway_Redis unbound -- so on the single
    // container (and the LXC install, which is the same arm) the ENTIRE rate-limit
    // tier was inert: login, the second-factor gate, registration, magic-link
    // request, account recovery, MCP-token authenticate, session refresh and the
    // realtime mints all had no per-address ceiling. Measured: 13/13 logins and
    // 63/63 session refreshes with no 429 and no X-RateLimit-* header at all.
    //
    // WITH Redis the store IS that client, so every Redis topology keeps the exact
    // object and the exact INCR/EXPIRE path it had. Without it, the home-server
    // bundle (the single container) runs auth in THIS process and container, so the
    // `auth_cache_entries` table is reachable and `CacheEntryRateLimitStore` uses it
    // the way 77061ddc's session-token cooldown and the seven sibling repositories
    // in that same arm already do.
    //
    // The repository is resolved LAZILY: auth's container is loaded into this one
    // AFTER the gateway's (see HomeServer.ts), so Auth_CacheEntryRepository does not
    // exist yet at this line -- only by the time a request arrives.
    //
    // A standalone gateway with CACHE_TYPE=memory gets no store and keeps the
    // pass-through, because that process has no database of its own to count in.
    // The shipped composes never pair those two (docker-compose.yml is CACHE_TYPE
    // =redis; the memory arm is the home-server single container).
    if (container.isBound(TYPES.ApiGateway_Redis)) {
      container
        .bind<RateLimitStore>(TYPES.ApiGateway_RateLimitStore)
        .toConstantValue(container.get<RateLimitStore>(TYPES.ApiGateway_Redis))
    } else if (isConfiguredForHomeServer) {
      container
        .bind<RateLimitStore>(TYPES.ApiGateway_RateLimitStore)
        .toConstantValue(
          new CacheEntryRateLimitStore(
            () => container.get<CacheEntryRepositoryInterface>(Symbol.for('Auth_CacheEntryRepository')),
            container.get<TimerInterface>(TYPES.ApiGateway_Timer),
          ),
        )
    }

    // Standard Red Notes: THE DAV BRIDGE. Two-way calendar and task sync with a
    // user's own Nextcloud or CalDAV account. The app does the syncing (it holds
    // the keys); the gateway stores the account's credential encrypted under the
    // server's existing key, checks every address against the administrator's
    // network policy, and forwards one request at a time. It keeps no calendar
    // content. OFF unless DAV_BRIDGE_ENABLED is set (or an administrator
    // switches it on in the pane), and per user unless allowed.
    //
    // Bound here, after the rate-limit counter store, because the bridge shares
    // that store between gateway replicas when the deployment has one. Its own
    // in-process counters apply regardless, so with no shared store the budget
    // is per process rather than absent.
    container.bind<DavBridgeService>(TYPES.ApiGateway_DavBridgeService).toConstantValue(
      createDavBridgeService({
        env: (name) => env.get(name, true) || undefined,
        workingDirectory: process.cwd(),
        serverSettingsStore,
        // The same already-required server key that protects relay credentials,
        // under its own HKDF context. No new operator secret.
        encryptionKey: emailDeliveryEncryptionKey,
        logger,
        sharedCounterStore: container.isBound(TYPES.ApiGateway_RateLimitStore)
          ? (container.get<RateLimitStore>(TYPES.ApiGateway_RateLimitStore) as DavSharedCounterStore)
          : undefined,
      }),
    )

    // Standard Red Notes: WHAT THE GATEWAY HOLDS ABOUT A USER, removed when the
    // account is deleted. Every per-user JSON store of the gateway is listed
    // here; a store added later belongs in this list, or a deleted account
    // leaves it behind (which is what all of these did before this existed).
    //
    // A deletion that does not pass through the gateway (srn-admin on the
    // command line) is written down by auth as a marker beside the shared
    // settings file, and a purge that fails part-way leaves its marker in
    // place; the purger works through them shortly after start and every
    // minute. Started here, in the one place both the standalone gateway and
    // the home-server load, so that neither entry point can forget it.
    container.bind<GatewayUserDataPurger>(TYPES.ApiGateway_GatewayUserDataPurger).toConstantValue(
      startGatewayUserDataPurger({
        stores: [
          {
            name: 'dav-bridge-accounts',
            purge: (userUuid) =>
              container.get<DavBridgeService>(TYPES.ApiGateway_DavBridgeService).forgetUser(userUuid),
          },
          {
            name: 'caldav',
            purge: (userUuid) => container.get<CaldavService>(TYPES.ApiGateway_CaldavService).forgetUser(userUuid),
          },
          {
            name: 'account-editor-policy',
            purge: async (userUuid) => {
              await serverSettingsStore.updateUserEditorPolicy(userUuid.toLowerCase(), {
                hideSingleTab: null,
                useSkeletonLoaders: null,
                notesPanelEnabled: null,
                showLegacyNoteTypes: null,
                showMissingSurvivorAlert: null,
              })
              return 0
            },
          },
          {
            name: 'reminder-delivery',
            purge: async (userUuid) => {
              await reminderDeliveryService.optOut(userUuid)
              return 0
            },
          },
        ],
        logger,
        serverSettingsPath,
      }),
    )

    // Standard Red Notes: THE IP ALLOW/BLOCK LISTS AND THROTTLE TELEMETRY on the
    // no-Redis arm. The binding above (line ~620) is keyed off the ioredis client,
    // so with `CACHE_TYPE=memory` the middleware got `undefined` for both: an
    // operator's explicit block list did nothing, `POST
    // /v1/admin/anti-abuse/ip-block` answered 503 "IP access lists are not
    // available on this deployment", and `GET /v1/admin/anti-abuse` reported
    // `available: false` with every counter at zero -- so the panel could not tell
    // "nothing is attacking this instance" from "nothing is being recorded".
    //
    // `IpAccessListStore` and `RateLimitMetricsStore` take a MINIMAL slice of
    // ioredis rather than the client, so auth's `TypeORMAntiAbuseStore` (over
    // `auth_cache_entries`) drops in and NEITHER of those two classes changes --
    // every Redis topology keeps the exact client and commands it had. The store
    // lives in auth because `srn-admin` manages these lists from a SEPARATE
    // PROCESS and the table is the only state the two share.
    //
    // Resolved LAZILY, exactly like the rate-limit counter above: auth's container
    // is loaded into this one AFTER the gateway's (see HomeServer.ts), so
    // Auth_AntiAbuseStore does not exist at this line -- only by the time a request
    // or an admin call arrives.
    if (!container.isBound(TYPES.ApiGateway_IpAccessListStore) && isConfiguredForHomeServer) {
      const resolveAntiAbuseStore = (): IpAccessListRedis & RateLimitMetricsRedis =>
        container.get<IpAccessListRedis & RateLimitMetricsRedis>(Symbol.for('Auth_AntiAbuseStore'))
      const lazyAntiAbuseStore: IpAccessListRedis & RateLimitMetricsRedis = {
        sadd: (key: string, member: string) => resolveAntiAbuseStore().sadd(key, member),
        srem: (key: string, member: string) => resolveAntiAbuseStore().srem(key, member),
        smembers: (key: string) => resolveAntiAbuseStore().smembers(key),
        hincrby: (key: string, field: string, increment: number) =>
          resolveAntiAbuseStore().hincrby(key, field, increment),
        hgetall: (key: string) => resolveAntiAbuseStore().hgetall(key),
        lpush: (key: string, value: string) => resolveAntiAbuseStore().lpush(key, value),
        ltrim: (key: string, start: number, stop: number) => resolveAntiAbuseStore().ltrim(key, start, stop),
        lrange: (key: string, start: number, stop: number) => resolveAntiAbuseStore().lrange(key, start, stop),
        expire: (key: string, seconds: number) => resolveAntiAbuseStore().expire(key, seconds),
      }
      container
        .bind<IpAccessListStore>(TYPES.ApiGateway_IpAccessListStore)
        .toConstantValue(new IpAccessListStore(lazyAntiAbuseStore))
      container
        .bind<RateLimitMetricsStore>(TYPES.ApiGateway_RateLimitMetricsStore)
        .toConstantValue(new RateLimitMetricsStore(lazyAntiAbuseStore))
    }

    if (isConfiguredForHomeServer) {
      container
        .bind<CrossServiceTokenCacheInterface>(TYPES.ApiGateway_CrossServiceTokenCache)
        .toConstantValue(new InMemoryCrossServiceTokenCache(container.get(TYPES.ApiGateway_Timer)))
    } else {
      container
        .bind<CrossServiceTokenCacheInterface>(TYPES.ApiGateway_CrossServiceTokenCache)
        .to(RedisCrossServiceTokenCache)
    }
    container
      .bind<EndpointResolverInterface>(TYPES.ApiGateway_EndpointResolver)
      .toConstantValue(new EndpointResolver(isConfiguredForHomeServer))
    const syncConcurrency = (key: string, fallback: number): number =>
      parseOptionalPositiveInteger(key, env.get(key, true)) ?? fallback
    container
      .bind<HttpSyncAdmission>(TYPES.ApiGateway_HttpSyncAdmission)
      .toConstantValue(
        new HttpSyncAdmission(
          syncConcurrency('HTTP_SYNC_MAX_IN_FLIGHT', 128),
          syncConcurrency('HTTP_SYNC_MAX_IN_FLIGHT_PER_USER', 8),
        ),
      )

    // Standard Red Notes: recorded, not re-derived. The admin Diagnostics panel
    // must know WHICH proxy branch actually ran, because the remedy for an
    // unbound durable backend is different in each of them (see
    // Service/Diagnostics/DeploymentDiagnostics.ts). A second copy of these
    // conditions elsewhere would eventually disagree with the branch taken here,
    // and the panel would confidently recommend an environment variable that is
    // never read.
    let boundServiceProxy: BoundServiceProxy

    if (isConfiguredForHomeServer) {
      if (!configuration?.serviceContainer) {
        throw new Error('Service container is required when configured for home server')
      }
      boundServiceProxy = 'direct-call'
      container
        .bind<ServiceProxyInterface>(TYPES.ApiGateway_ServiceProxy)
        .toConstantValue(
          new DirectCallServiceProxy(configuration.serviceContainer, container.get(TYPES.ApiGateway_FILES_SERVER_URL)),
        )
    } else {
      if (isConfiguredForGRPCProxy) {
        boundServiceProxy = 'grpc'
        container.bind(TYPES.ApiGateway_AUTH_SERVER_GRPC_URL).toConstantValue(env.get('AUTH_SERVER_GRPC_URL'))
        container.bind(TYPES.ApiGateway_SYNCING_SERVER_GRPC_URL).toConstantValue(env.get('SYNCING_SERVER_GRPC_URL'))
        const grpcAgentKeepAliveTimeout = env.get('GRPC_AGENT_KEEP_ALIVE_TIMEOUT', true)
          ? +env.get('GRPC_AGENT_KEEP_ALIVE_TIMEOUT', true)
          : 20_000

        const grpcMaxMessageSize = env.get('GRPC_MAX_MESSAGE_SIZE', true)
          ? +env.get('GRPC_MAX_MESSAGE_SIZE', true)
          : 1024 * 1024 * 50

        container.bind<IAuthClient>(TYPES.ApiGateway_GRPCAuthClient).toConstantValue(
          new AuthClient(
            container.get<string>(TYPES.ApiGateway_AUTH_SERVER_GRPC_URL),
            grpc.credentials.createInsecure(),
            {
              'grpc.keepalive_timeout_ms': grpcAgentKeepAliveTimeout,
              'grpc.default_compression_algorithm': grpc.compressionAlgorithms.gzip,
              'grpc.default_compression_level': 2,
              'grpc.max_receive_message_length': grpcMaxMessageSize,
              'grpc.max_send_message_length': grpcMaxMessageSize,
            },
          ),
        )
        container.bind<ISyncingClient>(TYPES.ApiGateway_GRPCSyncingClient).toConstantValue(
          new SyncingClient(
            container.get<string>(TYPES.ApiGateway_SYNCING_SERVER_GRPC_URL),
            grpc.credentials.createInsecure(),
            {
              'grpc.keepalive_timeout_ms': grpcAgentKeepAliveTimeout,
              'grpc.default_compression_algorithm': grpc.compressionAlgorithms.gzip,
              'grpc.default_compression_level': 2,
              'grpc.max_receive_message_length': grpcMaxMessageSize,
              'grpc.max_send_message_length': grpcMaxMessageSize,
            },
          ),
        )

        container
          .bind<MapperInterface<Record<string, unknown>, SyncRequest>>(TYPES.Mapper_SyncRequestGRPCMapper)
          .toConstantValue(new SyncRequestGRPCMapper())
        container
          .bind<MapperInterface<SyncResponse, SyncResponseHttpRepresentation>>(TYPES.Mapper_SyncResponseGRPCMapper)
          .toConstantValue(new SyncResponseGRPCMapper())

        container
          .bind<DomainEventFactoryInterface>(TYPES.ApiGateway_DomainEventFactory)
          .toConstantValue(new DomainEventFactory(container.get<TimerInterface>(TYPES.ApiGateway_Timer)))

        container
          .bind<GRPCSyncingServerServiceProxy>(TYPES.ApiGateway_GRPCSyncingServerServiceProxy)
          .toConstantValue(
            new GRPCSyncingServerServiceProxy(
              container.get<ISyncingClient>(TYPES.ApiGateway_GRPCSyncingClient),
              container.get<MapperInterface<Record<string, unknown>, SyncRequest>>(TYPES.Mapper_SyncRequestGRPCMapper),
              container.get<MapperInterface<SyncResponse, SyncResponseHttpRepresentation>>(
                TYPES.Mapper_SyncResponseGRPCMapper,
              ),
              container.get<winston.Logger>(TYPES.ApiGateway_Logger),
              container.get<DomainEventFactoryInterface>(TYPES.ApiGateway_DomainEventFactory),
              isConfiguredForHomeServerOrSelfHosting
                ? undefined
                : container.get<DomainEventPublisherInterface>(TYPES.ApiGateway_DomainEventPublisher),
              env.get('SYNCING_SERVER_INTERNAL_GRPC_AUTH_SECRET', true) || '',
              container.get<number>(TYPES.ApiGateway_HTTP_CALL_TIMEOUT),
            ),
          )
        container
          .bind<ServiceProxyInterface>(TYPES.ApiGateway_ServiceProxy)
          .toConstantValue(
            new GRPCServiceProxy(
              container.get<AxiosInstance>(TYPES.ApiGateway_HTTPClient),
              container.get<string>(TYPES.ApiGateway_AUTH_SERVER_URL),
              container.get<string>(TYPES.ApiGateway_SYNCING_SERVER_JS_URL),
              container.get<string>(TYPES.ApiGateway_PAYMENTS_SERVER_URL),
              container.get<string>(TYPES.ApiGateway_FILES_SERVER_URL),
              container.get<string>(TYPES.ApiGateway_WEB_SOCKET_SERVER_URL),
              container.get<string>(TYPES.ApiGateway_REVISIONS_SERVER_URL),
              container.get<string>(TYPES.ApiGateway_EMAIL_SERVER_URL),
              container.get<number>(TYPES.ApiGateway_HTTP_CALL_TIMEOUT),
              container.get<CrossServiceTokenCacheInterface>(TYPES.ApiGateway_CrossServiceTokenCache),
              container.get<winston.Logger>(TYPES.ApiGateway_Logger),
              container.get<TimerInterface>(TYPES.ApiGateway_Timer),
              container.get<IAuthClient>(TYPES.ApiGateway_GRPCAuthClient),
              container.get<GRPCSyncingServerServiceProxy>(TYPES.ApiGateway_GRPCSyncingServerServiceProxy),
            ),
          )
      } else {
        boundServiceProxy = 'http'
        container.bind<ServiceProxyInterface>(TYPES.ApiGateway_ServiceProxy).to(HttpServiceProxy)
      }
    }

    // Standard Red Notes: presence and topology for the admin Diagnostics panel.
    // Recorded HERE rather than in either boot file because both of them route
    // through this loader — the bundled home-server hands its environment
    // OVERRIDES in through `configuration.environmentOverrides`, and those
    // overrides (MODE=home-server, CACHE_TYPE=memory) never reach `process.env`.
    // Reading them from this same `env` instance is what makes the panel's
    // topology-conditional remedies true on the bundled deployment too.
    deploymentDiagnostics.record(
      observeDeployment((key) => env.get(key, true), {
        boundServiceProxy,
        grpcSyncingProxyBound: container.isBound(TYPES.ApiGateway_GRPCSyncingServerServiceProxy),
        redisBound: container.isBound(TYPES.ApiGateway_Redis),
      }),
    )

    logger.debug('Configuration complete')

    return container
  }
}
