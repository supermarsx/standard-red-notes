export const TYPES = {
  ApiGateway_Logger: Symbol.for('ApiGateway_Logger'),
  ApiGateway_Redis: Symbol.for('ApiGateway_Redis'),
  ApiGateway_RateLimitStore: Symbol.for('ApiGateway_RateLimitStore'),
  ApiGateway_AggregateReadinessService: Symbol.for('ApiGateway_AggregateReadinessService'),
  ApiGateway_ReadinessState: Symbol.for('ApiGateway_ReadinessState'),
  ApiGateway_WebDeploymentMarkerReader: Symbol.for('ApiGateway_WebDeploymentMarkerReader'),
  ApiGateway_HTTPClient: Symbol.for('ApiGateway_HTTPClient'),
  ApiGateway_SNS: Symbol.for('ApiGateway_SNS'),
  ApiGateway_DomainEventPublisher: Symbol.for('ApiGateway_DomainEventPublisher'),
  // env vars
  ApiGateway_CORS_ALLOWED_ORIGINS: Symbol.for('ApiGateway_CORS_ALLOWED_ORIGINS'),
  ApiGateway_SNS_TOPIC_ARN: Symbol.for('ApiGateway_SNS_TOPIC_ARN'),
  ApiGateway_SNS_AWS_REGION: Symbol.for('ApiGateway_SNS_AWS_REGION'),
  ApiGateway_SYNCING_SERVER_JS_URL: Symbol.for('ApiGateway_SYNCING_SERVER_JS_URL'),
  ApiGateway_AUTH_SERVER_URL: Symbol.for('ApiGateway_AUTH_SERVER_URL'),
  ApiGateway_AUTH_SERVER_GRPC_URL: Symbol.for('ApiGateway_AUTH_SERVER_GRPC_URL'),
  ApiGateway_SYNCING_SERVER_GRPC_URL: Symbol.for('ApiGateway_SYNCING_SERVER_GRPC_URL'),
  ApiGateway_PAYMENTS_SERVER_URL: Symbol.for('ApiGateway_PAYMENTS_SERVER_URL'),
  ApiGateway_FILES_SERVER_URL: Symbol.for('ApiGateway_FILES_SERVER_URL'),
  ApiGateway_REVISIONS_SERVER_URL: Symbol.for('ApiGateway_REVISIONS_SERVER_URL'),
  ApiGateway_EMAIL_SERVER_URL: Symbol.for('ApiGateway_EMAIL_SERVER_URL'),
  ApiGateway_WEB_SOCKET_SERVER_URL: Symbol.for('ApiGateway_WEB_SOCKET_SERVER_URL'),
  ApiGateway_AUTH_JWT_SECRET: Symbol.for('ApiGateway_AUTH_JWT_SECRET'),
  // Standard Red Notes: forwarded-client-IP configuration. TRUST_PROXY is the raw
  // Express `trust proxy` spec (kept for the read-only admin display); CLIENT_IP_HEADER
  // is the optional trusted client-IP header name (empty = off), consumed by the
  // canonical resolveClientIp so every IP consumer agrees on one address.
  ApiGateway_TRUST_PROXY: Symbol.for('ApiGateway_TRUST_PROXY'),
  ApiGateway_CLIENT_IP_HEADER: Symbol.for('ApiGateway_CLIENT_IP_HEADER'),
  // Standard Red Notes: secret + TTL used to mint short-lived collaboration-room
  // capabilities (same HS256 secret the websocket-gateway verifies connection
  // tokens with, so the gateway can verify a capability locally).
  ApiGateway_WEB_SOCKET_CONNECTION_TOKEN_SECRET: Symbol.for('ApiGateway_WEB_SOCKET_CONNECTION_TOKEN_SECRET'),
  ApiGateway_COLLABORATION_CAPABILITY_TTL: Symbol.for('ApiGateway_COLLABORATION_CAPABILITY_TTL'),
  ApiGateway_HTTP_CALL_TIMEOUT: Symbol.for('ApiGateway_HTTP_CALL_TIMEOUT'),
  ApiGateway_VERSION: Symbol.for('ApiGateway_VERSION'),
  ApiGateway_CROSS_SERVICE_TOKEN_CACHE_TTL: Symbol.for('ApiGateway_CROSS_SERVICE_TOKEN_CACHE_TTL'),
  ApiGateway_IS_CONFIGURED_FOR_HOME_SERVER: Symbol.for('ApiGateway_IS_CONFIGURED_FOR_HOME_SERVER'),
  ApiGateway_IS_CONFIGURED_FOR_HOME_SERVER_OR_SELF_HOSTING: Symbol.for(
    'ApiGateway_IS_CONFIGURED_FOR_HOME_SERVER_OR_SELF_HOSTING',
  ),
  ApiGateway_CAPTCHA_UI_URL: Symbol.for('ApiGateway_CAPTCHA_UI_URL'),
  ApiGateway_ASSISTANT_PROVIDER_CONFIG: Symbol.for('ApiGateway_ASSISTANT_PROVIDER_CONFIG'),
  ApiGateway_ASSISTANT_DEFAULT_PROVIDER: Symbol.for('ApiGateway_ASSISTANT_DEFAULT_PROVIDER'),
  ApiGateway_ASSISTANT_DEFAULT_MODEL: Symbol.for('ApiGateway_ASSISTANT_DEFAULT_MODEL'),
  ApiGateway_ASSISTANT_DAILY_REQUEST_LIMIT: Symbol.for('ApiGateway_ASSISTANT_DAILY_REQUEST_LIMIT'),
  // Standard Red Notes: per-user rolling-window AI TOKEN limits (env fallback;
  // persisted admin overrides win via ServerSettingsResolver). 0 = unlimited.
  ApiGateway_ASSISTANT_5H_TOKEN_LIMIT: Symbol.for('ApiGateway_ASSISTANT_5H_TOKEN_LIMIT'),
  ApiGateway_ASSISTANT_WEEKLY_TOKEN_LIMIT: Symbol.for('ApiGateway_ASSISTANT_WEEKLY_TOKEN_LIMIT'),
  // Standard Red Notes: ChatGPT/Codex subscription pairing credential provider
  // (PKCE OAuth lifecycle + encrypted token store). Optional — only bound when
  // ASSISTANT_SUBSCRIPTION_ENCRYPTION_KEY is set so pairing fails closed.
  ApiGateway_AssistantSubscriptionCredentialProvider: Symbol.for('ApiGateway_AssistantSubscriptionCredentialProvider'),
  ApiGateway_UserSubscriptionCredentialProvider: Symbol.for('ApiGateway_UserSubscriptionCredentialProvider'),
  // Standard Red Notes: operator-configured list of speech-to-text (STT) model ids
  // advertised to clients for the audio-recorder transcription model picker.
  ApiGateway_ASSISTANT_TRANSCRIPTION_MODELS: Symbol.for('ApiGateway_ASSISTANT_TRANSCRIPTION_MODELS'),
  // Standard Red Notes: opt-in server-side PDF OCR (tesseract-in-Node).
  ApiGateway_OCR_SERVER_ENABLED: Symbol.for('ApiGateway_OCR_SERVER_ENABLED'),
  ApiGateway_OCR_DEFAULT_LANGUAGE: Symbol.for('ApiGateway_OCR_DEFAULT_LANGUAGE'),
  ApiGateway_OCR_MAX_PAGES: Symbol.for('ApiGateway_OCR_MAX_PAGES'),
  ApiGateway_OCR_MAX_IMAGE_BYTES: Symbol.for('ApiGateway_OCR_MAX_IMAGE_BYTES'),
  ApiGateway_OcrService: Symbol.for('ApiGateway_OcrService'),
  // Middleware
  ApiGateway_RequiredCrossServiceTokenMiddleware: Symbol.for('ApiGateway_RequiredCrossServiceTokenMiddleware'),
  ApiGateway_UserRateLimitMiddleware: Symbol.for('ApiGateway_UserRateLimitMiddleware'),
  ApiGateway_OptionalCrossServiceTokenMiddleware: Symbol.for('ApiGateway_OptionalCrossServiceTokenMiddleware'),
  ApiGateway_SubscriptionTokenAuthMiddleware: Symbol.for('ApiGateway_SubscriptionTokenAuthMiddleware'),
  // Realtime-sync collaborators of SyncWebSocketController.
  //
  // DELIBERATELY UNBOUND in every composition root. Both are module-level
  // singletons that the boot gate late-binds AFTER app.build() (see
  // SyncWebSocketAccessService / SyncGateDiagnostics), so the container is not
  // their owner and a binding would only be a second, drift-prone handle on the
  // same object. They exist so the constructor parameters can carry
  // `@inject() @optional()`: an undecorated parameter makes Inversify read the
  // emitted `design:paramtypes` and try to resolve the CLASS as a service
  // identifier, which throws on every request. See the constructor comment.
  ApiGateway_SyncWebSocketAccessService: Symbol.for('ApiGateway_SyncWebSocketAccessService'),
  ApiGateway_SyncGateDiagnostics: Symbol.for('ApiGateway_SyncGateDiagnostics'),
  // Mapping
  Mapper_SyncRequestGRPCMapper: Symbol.for('Mapper_SyncRequestGRPCMapper'),
  Mapper_SyncResponseGRPCMapper: Symbol.for('Mapper_SyncResponseGRPCMapper'),
  // Services
  ApiGateway_DomainEventFactory: Symbol.for('ApiGateway_DomainEventFactory'),
  ApiGateway_GRPCSyncingServerServiceProxy: Symbol.for('ApiGateway_GRPCSyncingServerServiceProxy'),
  ApiGateway_ServiceProxy: Symbol.for('ApiGateway_ServiceProxy'),
  ApiGateway_CrossServiceTokenCache: Symbol.for('ApiGateway_CrossServiceTokenCache'),
  ApiGateway_Timer: Symbol.for('ApiGateway_Timer'),
  ApiGateway_EndpointResolver: Symbol.for('ApiGateway_EndpointResolver'),
  ApiGateway_HttpSyncAdmission: Symbol.for('ApiGateway_HttpSyncAdmission'),
  ApiGateway_GRPCAuthClient: Symbol.for('ApiGateway_GRPCAuthClient'),
  ApiGateway_GRPCSyncingClient: Symbol.for('ApiGateway_GRPCSyncingClient'),
  // Standard Red Notes: optional server-mediated "Publish note to GitHub" use-case.
  ApiGateway_GitHubPublishService: Symbol.for('ApiGateway_GitHubPublishService'),
  // Standard Red Notes: server-side WEB proxy (fetch + search) for the browser AI agent.
  ApiGateway_WebService: Symbol.for('ApiGateway_WebService'),
  ApiGateway_InternetResearchService: Symbol.for('ApiGateway_InternetResearchService'),
  ApiGateway_PdfExtractionService: Symbol.for('ApiGateway_PdfExtractionService'),
  // Standard Red Notes: self-hosted "Check for updates" (UPDATE_CHECK_URL).
  ApiGateway_UpdateCheckService: Symbol.for('ApiGateway_UpdateCheckService'),
  // Standard Red Notes: same-origin plugins gallery proxy (PLUGINS_REPO_URL).
  ApiGateway_PluginsProxyService: Symbol.for('ApiGateway_PluginsProxyService'),
  // Standard Red Notes: read-only CalDAV feed of EXPLICITLY published reminders.
  ApiGateway_CALDAV_ENABLED: Symbol.for('ApiGateway_CALDAV_ENABLED'),
  ApiGateway_CALDAV_BASE_PATH: Symbol.for('ApiGateway_CALDAV_BASE_PATH'),
  ApiGateway_CaldavService: Symbol.for('ApiGateway_CaldavService'),
  // Standard Red Notes: the DAV bridge (two-way calendar and task sync with a
  // user's own Nextcloud/CalDAV account; the gateway relays, stores nothing).
  ApiGateway_DavBridgeService: Symbol.for('ApiGateway_DavBridgeService'),
  // Standard Red Notes: removes what the gateway's own JSON stores hold about a
  // user when that user's account is deleted.
  ApiGateway_GatewayUserDataPurger: Symbol.for('ApiGateway_GatewayUserDataPurger'),
  // Standard Red Notes: server-side reminder DELIVERY of EXPLICITLY published reminders.
  ApiGateway_REMINDER_DELIVERY_ENABLED: Symbol.for('ApiGateway_REMINDER_DELIVERY_ENABLED'),
  ApiGateway_ReminderDeliveryService: Symbol.for('ApiGateway_ReminderDeliveryService'),
  ApiGateway_ReminderDeliveryScheduler: Symbol.for('ApiGateway_ReminderDeliveryScheduler'),
  // Standard Red Notes: WORKFLOWS (n8n-backed automation) — master switch and
  // validated, separate-origin link-discovery service.
  ApiGateway_WORKFLOWS_ENABLED: Symbol.for('ApiGateway_WORKFLOWS_ENABLED'),
  ApiGateway_WorkflowsService: Symbol.for('ApiGateway_WorkflowsService'),
  // Standard Red Notes: admin-panel server-log tailing (reads the container's
  // supervisord log directory). SERVER_LOGS_PATH configures the directory.
  ApiGateway_SERVER_LOGS_PATH: Symbol.for('ApiGateway_SERVER_LOGS_PATH'),
  ApiGateway_AdminLogsService: Symbol.for('ApiGateway_AdminLogsService'),
  // Standard Red Notes: internal probe base URLs for the admin server-status
  // endpoint (name -> http://host:port). Defaults match the single-container
  // supervisord port layout (see docker/docker-entrypoint.sh); each is
  // overridable via <SERVICE>_PROBE_URL for multi-service topologies.
  ApiGateway_SERVICE_PROBE_URLS: Symbol.for('ApiGateway_SERVICE_PROBE_URLS'),
  // Standard Red Notes: runtime-configurable server settings (persisted overlay
  // over env; persisted wins). Store = the atomic JSON file, Resolver = the
  // persisted→env→default read path consumers go through.
  ApiGateway_ServerSettingsStore: Symbol.for('ApiGateway_ServerSettingsStore'),
  ApiGateway_ServerSettingsResolver: Symbol.for('ApiGateway_ServerSettingsResolver'),
  // Standard Red Notes: Redis-backed, encrypted multi-relay email runtime.
  // These are deliberately absent in CACHE_TYPE=memory deployments, which
  // retain legacy direct SMTP and report the advanced capability unavailable.
  ApiGateway_EmailDeliveryService: Symbol.for('ApiGateway_EmailDeliveryService'),
  ApiGateway_AdminEmailDeliveryService: Symbol.for('ApiGateway_AdminEmailDeliveryService'),
  ApiGateway_EmailDeliveryWorker: Symbol.for('ApiGateway_EmailDeliveryWorker'),
  ApiGateway_EmailDeliveryRuntime: Symbol.for('ApiGateway_EmailDeliveryRuntime'),
  // Standard Red Notes: admin-panel service lifecycle control. Shells out to
  // `supervisorctl` (allowlisted program names only) to restart/stop/start the
  // sibling server processes in the single-container image.
  ApiGateway_ServiceControlService: Symbol.for('ApiGateway_ServiceControlService'),
  // Standard Red Notes: OPT-IN, off-by-default container restart (Redis cache +
  // MariaDB, which run OUTSIDE the server container's supervisord) via a
  // locked-down docker-socket-proxy sidecar. The raw docker socket is NEVER
  // mounted here — only into the proxy.
  ApiGateway_DockerServiceControlService: Symbol.for('ApiGateway_DockerServiceControlService'),
  // Standard Red Notes: anti-abuse infrastructure — admin-managed IP allow/block
  // lists (Redis sets) enforced before rate-limit tiers, and best-effort throttle
  // telemetry for the admin Anti-abuse view. Bound only when Redis is configured.
  ApiGateway_IpAccessListStore: Symbol.for('ApiGateway_IpAccessListStore'),
  ApiGateway_RateLimitMetricsStore: Symbol.for('ApiGateway_RateLimitMetricsStore'),
}
