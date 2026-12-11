import adminAccountDiagnostics from './adminAccountDiagnostics'
import adminDiagnosticsEnvironment from './adminDiagnosticsEnvironment'
import adminBackendDiagnostics from './adminBackendDiagnostics'
import adminDiagnosticsExport from './adminDiagnosticsExport'
const adminDiagnosticsUi = {
  ...adminDiagnosticsEnvironment,
  ...adminBackendDiagnostics,
  adminDiagLiveSocketAbsent: 'no realtime transport in this client; syncing over HTTP',
  adminDiagLiveSocketAbsentDetail:
    'No realtime transport is installed in this client, so everything it sends goes over HTTP. Live updates are unavailable.',
  adminDiagLiveSocketReadyOne: 'READY, 1 operation negotiated',
  adminDiagLiveSocketReadyCount: 'READY, {{operationCount}} operations negotiated',
  adminDiagLiveSocketReadyDetail: 'This tab’s socket is up and negotiated: {{operations}}.',
  adminDiagLiveSocketReadyEmpty: 'This tab’s socket is up and negotiated no operations.',
  adminDiagLiveSocketRetry: 'on HTTP: reconnecting, and has not connected once',
  adminDiagLiveSocketRetryDetail:
    'This tab is between connection attempts ({{state}}) and has yet to connect since the ledger began. Sync continues over HTTP. The ledger records what ended each attempt.',
  adminDiagLiveSocketDial: 'dialling: {{state}}',
  adminDiagLiveSocketDialDetail:
    'A connection attempt is in progress ({{state}}). This reading updates automatically when the connection status changes.',
  adminDiagLiveSocketHttp: 'on HTTP: {{status}}',
  adminDiagLiveSocketHttpDetail: 'WebSocket is unavailable for this tab ({{state}}). The app keeps working over HTTP.',
  'adminDiagSyncFallback-http-only': 'This client is configured never to use the socket.',
  'adminDiagSyncFallback-unsupported-browser': 'This browser has no worker or WebSocket support the transport can use.',
  'adminDiagSyncFallback-capability-unavailable':
    'The server ANSWERED that it does not advertise the socket sync capability.',
  'adminDiagSyncFallback-ticket-unavailable':
    'A ticket could not be obtained. Retryable — a network error or a restarting gateway.',
  'adminDiagSyncFallback-ticket-expired': 'The ticket aged out before it was redeemed.',
  'adminDiagSyncFallback-auth-failed': 'The gateway rejected the ticket at the handshake.',
  'adminDiagSyncFallback-proxy-failed':
    'The socket was refused or cut before it authenticated — commonly a proxy that does not upgrade.',
  'adminDiagSyncFallback-frame-too-large': 'A request exceeded the socket frame limit and was replayed over HTTP.',
  'adminDiagSyncFallback-result-too-large':
    'The committed result exceeded the frame limit, so it was collected over HTTP instead.',
  'adminDiagSyncFallback-ack-timeout': 'The gateway did not acknowledge in time.',
  'adminDiagSyncFallback-server-kill': 'The gateway closed the socket deliberately.',
  'adminDiagSyncFallback-reconnect-gap': 'The sync connection was interrupted and needs to reconnect.',
  'adminDiagSyncFallback-backpressure': 'A socket send buffer or gateway queue reached its limit.',
  'adminDiagSyncFallback-outbox-unavailable':
    'The browser could not open or use the local sync journal. Pending saves are kept for recovery.',
  'adminDiagSyncFallback-multi-tab-not-owner':
    'Another tab of this account holds the socket. Expected, and not a fault.',
  'adminDiagSyncFallback-worker-error': 'The sync worker itself failed.',
  'adminDiagSyncFallback-operation-unavailable':
    'The socket is up but did not negotiate the operation this request needed.',
  'adminDiagSyncFallback-live-sync-disabled':
    'An administrator turned Live sync (LIVE_SYNC_ENABLED) off for this account, so note syncing stays on HTTP. Invites, API RPC, collaboration and files are unaffected.',
  'adminDiagSyncFallback-rate-limited':
    'The gateway closed the socket because this client sent frames faster than its ingress rate limit allows. Retryable after a backoff.',
  'adminDiagSyncFallback-server-policy':
    'The gateway refused the socket on policy grounds without a more specific recognised cause. Check gateway diagnostics before changing origin settings.',
  'adminDiagSyncFallback-frame-out-of-order':
    'The gateway rejected an out-of-order socket frame. The connection will recover before retrying pending saves.',
  'adminDiagSyncFallback-invalid-envelope':
    'The gateway rejected an invalid socket protocol frame. Check that the client and server builds match.',
  'adminDiagSyncFallback-sequence-exhausted':
    'The socket reached its protocol sequence limit and needs a fresh connection.',
  'adminDiagSyncFallback-invite-ack-invalid':
    'The gateway rejected an invitation acknowledgement that did not match its pending batch.',
  'adminDiagSyncFallback-server-unavailable':
    'The gateway is restarting, draining, or a store it needs to admit a socket was not ready. Retryable, and usually short-lived.',
  'adminDiagSyncFallback-socket-limit':
    'This account already holds as many sync sockets as the deployment allows, counting its other devices, or this socket lost its reservation.',
  'adminDiagSyncFallback-save-refused':
    'The gateway refused a save before executing it (not authorized, read-only, content limit or not ready). That save went over HTTP and the socket stayed up; saves use HTTP for a backoff window before the socket is tried again.',
  adminDiagSocketTransportNoStatus:
    'No transport status was reported. Without that reading, this panel cannot determine whether a realtime connection is available.',
  adminDiagSocketTransportReadyEvidence: 'The WebSocket is ready. This tab has no fallback reason to report.',
  adminDiagSocketTransportNoReason:
    'No fallback reason was reported. This is expected when the WebSocket is ready. If the transport status is missing, the reason is unknown.',
  adminDiagSocketTransportDispositionNote:
    'Permanent means that server capabilities, client support or configuration prevent WebSocket use. Retrying alone will have no effect. Retryable means that another attempt can succeed. Deferred means that another tab holds the connection and this one is waiting for it to become available.',
  adminDiagSocketTransportOperationsNote:
    'The count comes from this client’s handshake. See Negotiated capabilities for the operation names and the effects of any missing operations.',
  adminDiagSocketDescriptorRefusedTitle: 'The server does not advertise WebSocket sync',
  adminDiagSocketDescriptorRefusedDetail:
    'The capability check answered without offering WebSocket sync. Check the socket startup conditions below to see what prevented the gateway from enabling it.',
  adminDiagSocketDescriptorRefusedRemedy:
    'Review the startup conditions and the WebSocket sync switch to determine why the gateway withheld the capability.',
  adminDiagSocketDescriptorRefusedBootStep:
    'Check the socket startup conditions below. Each unmet condition describes what needs to change for this deployment.',
  adminDiagSocketDescriptorRefusedSwitchStep:
    'If the startup conditions show no cause, check the realtime sync switch in Environment & setup. The exact value "false" disables WebSocket sync.',
  adminDiagSocketDescriptorRefusedBootEvidence:
    'The server answered the capability request. The gateway decides which capabilities to offer when it starts.',
  adminDiagSocketDescriptorRefusedRetryEvidence:
    'The client stopped retrying when the server offered no sync capability. Further attempts would add load until the configuration changes.',
  adminDiagLedgerSocketUp: 'socket up',
  adminDiagLedgerSocketDialling: 'no socket yet',
  adminDiagLedgerSocketKept: 'socket kept',
  adminDiagLedgerSocketClosed: 'socket closed',
  adminDiagLedgerSocketUnreported: 'socket not reported',
  adminDiagLedgerUnderSecond: 'under 1s',
  adminDiagLedgerSeconds: '{{seconds}}s',
  adminDiagLedgerMinutes: '{{minutes}}m {{seconds}}s',
  adminDiagLedgerHours: '{{hours}}h {{minutes}}m',
  adminDiagLedgerDays: '{{days}}d {{hours}}h',
  adminDiagLedgerUnderSecondAgo: 'under 1s ago',
  adminDiagLedgerSecondsAgo: '{{seconds}}s ago',
  adminDiagLedgerMinutesAgo: '{{minutes}}m {{seconds}}s ago',
  adminDiagLedgerHoursAgo: '{{hours}}h {{minutes}}m ago',
  adminDiagLedgerDaysAgo: '{{days}}d {{hours}}h ago',
  adminDiagLedgerUptime: 'This socket has been up for',
  adminDiagLedgerUptimeNote:
    'Time since this tab established the current WebSocket connection. A short uptime and repeated recoveries can indicate that a proxy is closing idle connections.',
  adminDiagLedgerUptimeUnavailable:
    'The most recent transition did not establish a WebSocket connection, so there is no connection age to report.',
  adminDiagLedgerLatest: 'Most recent transition',
  adminDiagLedgerLatestNote: 'The latest recorded transport state and its reason, if one was reported.',
  adminDiagLedgerSocketAfter: 'The socket after that transition',
  adminDiagLedgerSocketAfterNote:
    'Whether the WebSocket was open, still connecting, kept during HTTP fallback, or closed. A kept socket retains active collaboration rooms and transfers.',
  adminDiagLedgerLatestAge: 'Most recent transition, how long ago',
  adminDiagLedgerLatestAgeNote: 'Time elapsed since the last recorded transport change.',
  adminDiagLedgerHistoryEntry: 'Transition {{number}}',
  adminDiagLedgerHistoryEntryNote:
    'A recorded change in order of occurrence, with the new state, reason, socket status, and time elapsed where available.',
  adminDiagProbeHttpResponse: 'HTTP {{status}}',
  adminDiagProbeCapabilitiesHttp: 'The capability descriptor returned HTTP {{status}}.',
  adminDiagProbeCapabilitiesEmpty: 'No capabilities advertised',
  adminDiagProbeCapabilitiesEmptyDetail:
    'The endpoint is reachable but advertises an EMPTY capability list. The client will stay on HTTP.',
  adminDiagProbeCapabilitiesCount: 'Advertised capabilities: {{total}}',
  adminDiagProbeCapabilitiesListed: 'The server published capabilities for the client to evaluate.',
  adminDiagProbeTicketIssued: 'Ticket issued',
  adminDiagProbeTicketIssuedDetail:
    'The server issued a short-lived, single-use ticket. The check lets it expire unused.',
  adminDiagProbeTicketDisabled: 'Ticket refused (SYNC_DISABLED)',
  adminDiagProbeTicketDisabledDetail: 'The sync transport did not start. Check the startup conditions in this section.',
  adminDiagProbeTicketHttp: 'The ticket request was refused with HTTP {{status}}.',
  adminDiagProbeControlUnreadable:
    'The admin endpoint returned HTTP {{status}}. This session cannot read the endpoint, so its availability is unknown.',
  adminDiagProbeControlError: 'The admin endpoint returned HTTP {{status}}.',
  adminDiagProbeControlSocket: 'answered over the socket’s control-plane lane',
  adminDiagProbeControlSocketTimed: 'answered over the socket’s control-plane lane · {{milliseconds}} ms',
  adminDiagProbeControlSocketDetail: 'The read succeeded over the WebSocket’s API_RPC channel.',
  adminDiagProbeControlRoundTrip: 'The round trip between this browser and the gateway took {{milliseconds}} ms.',
  adminDiagProbeControlFallback: 'answered over HTTP, although this socket negotiated API_RPC',
  adminDiagProbeControlFallbackDetail:
    'The read fell back to HTTP. The ledger in this section shows why requests leave the API_RPC channel.',
  adminDiagProbeControlHttp: 'answered over HTTP',
  adminDiagProbeControlHttpDetail: 'The read succeeded over HTTP. This tab has no negotiated API_RPC channel.',
  adminDiagProbeDeadline: 'no answer within {{seconds}} s',
  adminDiagProbeDeadlineDetail: 'The check timed out while waiting for a response.',
  adminDiagProbeSyncDeadline: 'application sync check unfinished after {{seconds}} s',
  adminDiagProbeSyncDeadlineDetail:
    'Sync may still be queued, recovering earlier work, or waiting for transport. Network dispatch or acceptance was not established.',
  adminDiagProbeRequestFailed: 'the request did not complete',
  adminDiagProbeRequestFailedDetail: 'The check ended without a usable response.',
  adminDiagProbeRevisionNoNote: 'This account has no notes. The check sent no revision-history request.',
  adminDiagProbeRevisionAnswered: 'answered',
  adminDiagProbeRevisionAnsweredDetail: 'The revisions service listed the history of one note through the gateway.',
  adminDiagProbeRevisionUnavailable:
    'The revision-history request returned HTTP {{status}}. The check could not establish whether the service is available.',
  adminDiagProbeRevisionError: 'The revision-history request failed with HTTP {{status}}.',
  adminDiagFileCheckUploadAuth: 'the server would not authorize an upload',
  adminDiagFileCheckUploadAuthDetail:
    'The authentication service did not issue an upload token for this account. Check file permissions and authentication service health.',
  adminDiagFileCheckOpen: 'the files service refused the upload',
  adminDiagFileCheckOpenDetail:
    'The upload token was issued. Check whether the file service is reachable and whether both services share the same token secret.',
  adminDiagFileCheckSend: 'the upload did not go through',
  adminDiagFileCheckSendDetail:
    'The file service opened the upload and stopped accepting bytes. Check storage and proxy request limits.',
  adminDiagFileCheckClose: 'the upload could not be completed',
  adminDiagFileCheckCloseDetail: 'The bytes were sent. The file service could not finalise the stored object.',
  adminDiagFileCheckReadAuth: 'the server would not authorize the read-back',
  adminDiagFileCheckReadAuthDetail:
    'The object was stored. The authentication service refused to issue a read token for this account.',
  adminDiagFileCheckRead: 'the stored object could not be read back',
  adminDiagFileCheckReadDetail:
    'The ranged read failed. Check the file service and whether the proxy forwards Range requests.',
  adminDiagFileCheckCompare: 'the bytes read back were not the bytes stored',
  adminDiagFileCheckCompareDetail:
    'The stored and retrieved bytes differ. Check the file service or proxy for altered or truncated responses.',
  adminDiagFileCheckDeleted: 'deleted',
  adminDiagFileCheckDeletedDetail: 'The test object was deleted.',
  adminDiagFileCheckNothingStored: 'nothing was stored',
  adminDiagFileCheckNothingStoredDetail: 'There is no test object to remove.',
  adminDiagFileCheckCleanupFailed: 'THE THROWAWAY OBJECT COULD NOT BE DELETED',
  adminDiagFileCheckCleanupDetail:
    'Up to {{kib}} KiB of unreferenced test data may remain. It counts against this account’s quota until an administrator deletes it.',
  adminDiagFileCheckStoredHttp: 'stored, read back intact over HTTP',
  adminDiagFileCheckStoredBoth: 'stored, read back intact over HTTP and over the socket',
  adminDiagFileCheckStoredDetail:
    'The test uploaded {{kib}} KiB over HTTP and verified every byte in two ranged reads.',
  adminDiagFileCheckSocketFailed: 'the socket lane did not return it',
  adminDiagFileCheckSocketReadFailed: 'FILES_V1 did not complete the read. HTTP file transfers still work.',
  adminDiagFileCheckSocketMismatch: 'FILES_V1 returned different bytes. HTTP file transfers still work.',
  adminDiagFileCheckSocketMatched: 'The FILES_V1 read returned the same bytes.',
  adminDiagFileCheckSocketSkipped: 'The tab had no negotiated FILES_V1 channel, so the check used HTTP only.',
  adminDiagFileCheckUsagePending: 'the usage counter did not come back',
  adminDiagFileCheckUsagePendingDetail:
    'The account’s usage may be off by up to {{kib}} KiB until the server recalculates it.',
  adminDiagFileCheckUsageRestored: 'The account’s file usage returned to its original value.',
  adminDiagCheckCardShellTitle: 'This tab is running an older build than the server serves',
  adminDiagCheckCardShellAction:
    'Reload this tab and every other open app tab. If the build is still stale, use “Reload app and clear cached files” in General preferences to refresh the app files.',
  adminDiagCheckCardWorkerTitle: 'This page and its sync worker are different builds',
  adminDiagCheckCardWorkerAction:
    'Reload this tab. If the mismatch persists, rebuild the web image without the build cache, redeploy it, and reload all open app tabs.',
  adminDiagCheckCardServerBuildTitle: 'The web app and the API server are different builds',
  adminDiagCheckCardServerBuildAction:
    'Deploy the web app and API server from the same commit so their endpoints and features match.',
  adminDiagCheckCardSyncFailedTitle: 'A sync from this tab did not complete',
  adminDiagCheckCardSyncFailedAction:
    'Reload and rerun the check. If it fails again, inspect the syncing server and database rows. If the WebSocket ledger shows repeated server-kill closures during sync, confirm both services use the same SYNCING_SERVER_INTERNAL_GRPC_AUTH_SECRET of at least 32 bytes.',
  adminDiagCheckCardSyncFallbackTitle: 'Sync works, but not over the socket that agreed to carry it',
  adminDiagCheckCardSyncFallbackAction:
    'Rerun the check. A large first sync can use HTTP. If it keeps happening, check the WebSocket ledger for the cause.',
  adminDiagCheckCardRevisionsTitle: 'The revisions service did not answer',
  adminDiagCheckCardRevisionsAction:
    'Check that the revisions service is running and that the gateway can reach it. Its probe row shows whether it responds.',
  adminDiagCheckCardFilesFailedTitle: 'A file could not be stored and read back',
  adminDiagCheckCardFilesFailedAction:
    'Check the failed step. Authorization involves the authentication service, upload involves the file service, and read-back involves the download path and its proxy.',
  adminDiagCheckCardFilesDegradedTitle: 'Files work over HTTP, with something lost',
  adminDiagCheckCardFilesDegradedAction:
    'Check the result for a WebSocket read failure, a leftover test object, or a usage counter that needs recalculation.',
  adminDiagCheckCardObserved: 'The check ran from this pane and reported the result shown above.',
  adminDiagCheckCardSectionHelp:
    'Each row shows the result of a check. Open the Checks tab to see what it does or run it on its own.',
  adminDiagTimeoutRequestTitle: 'A server check timed out',
  adminDiagTimeoutRequestDetail:
    'At least one server check received no response before its deadline. This can happen when the gateway cannot reach a dependency or when the network path stalls.',
  adminDiagTimeoutRequestAction: 'Check connectivity and gateway logs to find where the request stalled.',
  adminDiagTimeoutRequestHost:
    'On the host, use docker compose ps to check for stopped or restarting services, including the cache and database.',
  adminDiagTimeoutRequestLogs: 'Read the gateway logs for connection errors and dependencies it is waiting on.',
  adminDiagTimeoutRequestRefresh: 'Refresh diagnostics after connectivity or the affected service has recovered.',
  adminDiagTimeoutRequestEvidence:
    'Request delivery and server acceptance are unconfirmed. This finding groups server checks that exceed their deadline.',
  adminDiagTimeoutSyncTitle: 'Sync round-trip check did not finish',
  adminDiagTimeoutSyncAction: 'Locate where application sync is waiting before diagnosing a server outage.',
  adminDiagTimeoutSyncHistory:
    'Review sync activity and recovery state in the app, then compare transport history with the server logs.',
  adminDiagTimeoutSyncOtherProbes:
    'Run the control-plane and file-transfer checks to test those paths independently. Use the sync activity to see whether this operation left the app queue.',
  adminDiagTimeoutSyncRetry:
    'Rerun the check after the pending operation settles. A sync already sent can still complete after a diagnostic is cancelled or times out.',
  adminDiagTimeoutSyncEvidence:
    'The app’s sync check exceeded its deadline. Network dispatch and server acceptance are unconfirmed.',
  adminDiagIdentityMarkerUnavailable: 'the marker could not be read',
  adminDiagIdentityMarkerUnavailableDetail:
    'The request for /.well-known/srn-deployment.json did not return a deployment marker.',
  adminDiagIdentityMarkerUnknown: 'no usable build identity in the marker',
  adminDiagIdentityMarkerUnstamped: 'The build was created without SRN_DEPLOY_REVISION.',
  adminDiagIdentityMarkerInvalid: 'The deployment marker is missing a valid revision.',
  adminDiagIdentityRevision: 'revision {{revision}}',
  adminDiagIdentityMarkerLive: 'The marker identifies the build currently served by the web server.',
  adminDiagIdentityShellNoMarker: 'The server publishes no usable build identity. Check the deployment marker result.',
  adminDiagIdentityShellUnstamped: 'this tab’s code carries no build revision',
  adminDiagIdentityShellUnstampedDetail:
    'Set SRN_DEPLOY_REVISION when building the web image to make comparisons possible.',
  adminDiagIdentityShellMatches: 'this tab runs the build the server serves',
  adminDiagIdentitySameRevision: 'Both report revision {{revision}}.',
  adminDiagIdentityShellStale: 'stale: this tab runs {{tab}} and the server serves {{served}}',
  adminDiagIdentityShellStaleDetail:
    'The tab may predate the deployment or have loaded an older build from the browser cache.',
  adminDiagIdentityNoWorker: 'This tab has yet to start a sync worker.',
  adminDiagIdentityNoWorkerComparison: 'The page needs a recorded revision before it can be compared with its worker.',
  adminDiagIdentityWorkerStarting: 'the sync worker has only just started',
  adminDiagIdentityWorkerStartingDetail: 'The worker reports its build when it starts.',
  adminDiagIdentityWorkerSilent: 'the page is build {{page}} and its sync worker did not say which build it is',
  adminDiagIdentityWorkerSilentDetail: 'The worker has been silent for {{seconds}} s. It may be from an older build.',
  adminDiagIdentityWorkerMatches: 'the sync worker is the same build as this page',
  adminDiagIdentityWorkerUnstamped: 'the page is build {{page}} and its sync worker carries no build revision',
  adminDiagIdentityWorkerUnstampedDetail:
    'The worker reported no usable build revision. The check cannot match it to the page.',
  adminDiagIdentityWorkerMismatch: 'the page is build {{page}} but its sync worker is build {{worker}}',
  adminDiagIdentityWorkerMismatchDetail:
    'The worker handles live sync and file transfers. This tab is running the worker code from the revision shown above.',
  adminDiagIdentityServerUnstamped: 'the server names no build',
  adminDiagIdentityServerHttp: 'readiness answered HTTP {{status}} and named no build',
  adminDiagIdentityServerUnstampedDetail:
    'The readiness response had no usable revision. Build the server image with SRN_DEPLOY_REVISION to publish one.',
  adminDiagIdentityServerNoWeb:
    'The API server reports its revision. Check the deployment marker result for the missing web build identity.',
  adminDiagIdentityServerMatches: 'same build',
  adminDiagIdentityServerMismatch: 'different builds: web app {{web}} · server {{server}}',
  adminDiagIdentityServerMismatchDetail: 'The web app and API server report different revisions.',
  adminDiagSyncObservationNeverProbed:
    'Check the WebSocket startup conditions for a gateway that did not attach. Refresh diagnostics after the gateway starts to read the recorded readiness result.',
  adminDiagSyncObservationProbeFailed:
    'Check Database & internal comms for a failed readiness check, then check the gateway logs for the startup probe error.',
  adminDiagSyncObservationGateMissing:
    'Use the live socket check to see which operations this tab negotiated. If this server build lacks startup diagnostics, update it to a build that reports them.',
  adminDiagSyncProbeNotRun: 'No readiness check recorded (NEVER_PROBED)',
  adminDiagSyncProbeReady: 'Ready (READY)',
  adminDiagSyncProbeNotReady: 'Readiness check returned not ready (NOT_READY)',
  adminDiagSyncProbeNoLane: 'WebSocket lane unavailable (NO_LANE)',
  adminDiagSyncProbeFailed: 'Readiness check failed to complete (PROBE_FAILED)',
  adminDiagSyncRemedyReadySummary:
    'The durable command port is bound and FAILED the readiness check the handshake makes, so the socket will not offer note syncing. Two variables decide that check. Restart only — no rebuild.',
  adminDiagSyncRemedyReadyStepAuth:
    'Set AUTH_JWT_SECRET to the same value the auth server uses. Every socket command revalidates the session behind it before it runs, so a secret that DISAGREES with the one the auth server holds fails the readiness check without any gRPC involvement at all. An EMPTY one is a different failure and not this one: the gateway requires this variable non-optionally at boot, so an empty value is a fatal startup and a restart loop rather than a withheld operation — there would be no gateway left to serve this page.',
  adminDiagSyncRemedyReadyStepGrpc:
    'For the gRPC durable port, set SYNCING_SERVER_INTERNAL_GRPC_AUTH_SECRET to at least 32 bytes and to the IDENTICAL value on the syncing server. Below 32 bytes the adapter counts it as unconfigured; two valid secrets that disagree fail exactly like one short secret.',
  adminDiagSyncRemedyReadyStepConditions:
    'Do not read the empty condition list as a clean bill of health. This is the one cause that leaves it empty — the port IS bound, so nothing is unmet — and it is the reason this pane once reported the deployment fully available.',
  adminDiagSyncRemedyReadyStepRestart:
    'Restart, then re-read this pane. The Environment & setup section reports which of the two variables is set, and the readiness check itself reports a single boolean, so it cannot say which of them failed: check both.',
  adminDiagSyncRemedyReadyEvidenceResult:
    'The gate read the handshake’s own readiness predicate and it answered NOT ready, over a durable command port that is bound.',
  adminDiagSyncRemedyReadyEvidenceHttp:
    'Notes sync over HTTP while this holds, and collaboration, API RPC, invite events and files stay realtime on the same socket — which is why every other panel on this screen looks healthy.',
  adminDiagSyncRemedyPreconditionSummary:
    'The socket lane itself did not come up, so SYNC_ITEMS was never on offer. The unmet boot conditions are the finding; this is their consequence.',
  adminDiagSyncRemedyPreconditionStepConditions:
    'Work through the unmet conditions ranked in this report. Each carries the fix for THIS deployment’s topology, which is not always the fix the condition’s own name suggests.',
  adminDiagSyncRemedyPreconditionStepBackend:
    'Do not change anything about the durable backend on account of this row. The lane is the blocker and the backend is not reached until it is up.',
  adminDiagSyncRemedyPreconditionEvidenceResult:
    'The gate reported at least one unmet lane precondition, which outranks every later reading.',
  adminDiagSyncRemedyNotBuiltSummary:
    'The sync lane was not built when this process started, so nothing on the socket offers note syncing. The boot gate says which condition stopped it.',
  adminDiagSyncRemedyNotBuiltStepConditions:
    'Read the boot-gate block in this section and act on the conditions ranked in this report.',
  adminDiagSyncRemedyNotBuiltStepSwitch:
    'Check the realtime sync switch in Environment & setup. A lane switched off by configuration reports exactly this, and that is a correct refusal rather than a fault.',
  adminDiagSyncRemedyNotBuiltEvidenceResult:
    'The gate recorded that the lane was not built, which is a decision taken once at boot.',
  adminDiagSyncRemedyUnboundSummary:
    'No durable command port is bound, so the handshake has nothing to carry note-syncing commands to. The condition that binds it is in the boot gate and is ranked in this report. Restart only — no rebuild.',
  adminDiagSyncRemedyUnboundStepProxy:
    'Act on the unmet boot condition ranked in this report, not on this row. On a multi-container stack the switch is SERVICE_PROXY_TYPE rather than the URL, because the gateway reads the URL only inside the gRPC branch.',
  adminDiagSyncRemedyUnboundStepSecret:
    'Do not set SYNCING_SERVER_INTERNAL_GRPC_AUTH_SECRET expecting this to clear. That secret is what the readiness check tests once a port IS bound; with nothing bound there is no connection for it to authenticate.',
  adminDiagSyncRemedyUnboundStepHttp:
    'Expect notes to keep syncing over HTTP throughout. The socket stays up and keeps carrying collaboration, API RPC, invite events and files, which is why every other block here looks healthy.',
  adminDiagSyncRemedyUnboundEvidenceResult:
    'The gate reported the durable command port unbound, which is a different state from a bound port that failed its readiness check.',
  adminDiagSyncRemedyUnboundEvidenceImpact:
    'Note syncing falls back to HTTP transparently, so no user-visible error accompanies this.',
  adminDiagLedgerCredentials401Title: 'The socket’s control-plane lane refused reads outright',
  adminDiagLedgerCredentials498Title: 'The socket’s control-plane lane refused reads while its credential was stale',
  adminDiagLedgerCredentials401Detail:
    'At least one 401 refusal outlived the refresh window or an attempt to refresh the credential. Those reads were served over HTTP. Note sync stayed available.',
  adminDiagLedgerCredentials498Detail:
    'The socket returned 498 for credentials that were stale inside the refresh window. The worker can update the credential on the existing socket and retry a read when safe.',
  adminDiagLedgerCredentials401Advice:
    'The socket returned 401 and the affected reads used HTTP. Reload the page to obtain a new ticket with the current credential.',
  adminDiagLedgerCredentials498Advice:
    'The socket returned 498 for an expired credential that can be refreshed on the existing connection. Recovery is automatic.',
  adminDiagLedgerCredentialsReload:
    'Reload the page or sign out and back in to obtain a new ticket with the current session credential.',
  adminDiagLedgerCredentialsHttp:
    'The affected administrative reads use HTTP. Note syncing, collaboration, and invites are unaffected.',
  adminDiagLedgerCredentialsCheckAccount:
    'If the 401 count rises again after reconnecting, check the sign-in status and administrator role in Account, space & requirements.',
  adminDiagLedgerCredentialsWait: 'Give the worker time to refresh the credential. It retries the read when safe.',
  adminDiagLedgerCredentialsWatch401: 'Watch the 401 count for refusals that persist after refresh.',
  adminDiagLedgerCredentialsObserved:
    'The client recorded refused control-plane reads. The count reveals events that may have left no visible error in the app.',
  adminDiagLedgerCredentials401Evidence:
    'A 401 shows that the credential could not authenticate after the refresh window closed or an attempted refresh failed.',
  adminDiagLedgerCredentials498Evidence:
    'Only 498 was recorded. This code identifies a stale credential eligible for refresh.',
  adminDiagLedgerDegradationByReason: 'Degradations with cause {{reason}}',
  adminDiagLedgerDegradationOther: 'Degradations with cause other (unrecognised)',
  adminDiagLedgerOtherReasonNote:
    'A reason outside this version’s known set. These events are grouped under a single count.',
  adminDiagLedgerRequestsSentToHttp: 'Single requests sent to HTTP on a live socket',
  adminDiagLedgerRequestsSentToHttpNote:
    'These requests used HTTP while the WebSocket remained open and the transport stayed READY. For example, a collaboration request may use HTTP while the worker is busy syncing.',
  adminDiagLedgerRequestByReason: 'Single requests sent to HTTP, cause {{reason}}',
  adminDiagLedgerRequestOther: 'Single requests sent to HTTP, cause other (unrecognised)',
  adminDiagLedgerHeading: 'Lane degradation ledger',
  adminDiagLedgerDescription:
    'What this client has watched the socket lane do, recorded as it happened. The only place a refused control-plane read appears at all: the lane degrades those to HTTP silently, note syncing stays healthy throughout, and without these counters a stranded socket and a working one are the same screen. Kept in memory for the life of this page — a reload starts it over, which is why it reports its own age.',
  adminDiagLedgerEmpty:
    'This client build records no lane-degradation ledger, so a control-plane read the socket refused leaves no trace anywhere. That is an absence of evidence, not evidence of none: the refusals this would count are invisible by construction, which is the whole reason the ledger exists.',
  adminDiagLedgerRecordingAge: 'This ledger has been recording for',
  adminDiagLedgerRecordingAgeNote:
    'How long this page has been watching. Read every count below against it: the ledger lives in memory and starts over on a reload, so zero transitions on a ledger seconds old establishes nothing at all, while zero on one that has been recording for an hour is a genuinely stable lane. It is deliberately not persisted — the ages here are offsets from this ledger’s own start, a reload is itself the remedy for the stranded lane these counters exist to catch, and neither survives being written to disk and read back.',
  adminDiagLedgerRefusals: 'Control-plane reads the lane refused',
  adminDiagLedgerRefusalsNote:
    'Reads this client made over the socket’s control-plane lane that came back refused and were then served over HTTP with no error reaching the screen. A count of zero is informational rather than healthy — a client that has made no control-plane read produces the same zero — and any non-zero count is the one signal that separates a stranded socket from a healthy one.',
  adminDiagLedgerRefusals401: 'Control-plane reads refused with 401',
  adminDiagLedgerRefusals401Note:
    'The lane answering that the credential it holds does not authenticate at all. This is the STRANDED case: it survives the refresh window, and a read counted here was served over HTTP after an in-place credential refresh either failed or could not be attempted safely. A reconnect — a reload is enough — re-mints the ticket and clears it.',
  adminDiagLedgerRefusals498: 'Control-plane reads refused with 498',
  adminDiagLedgerRefusals498Note:
    'The lane answering that its credential is stale and refreshable. The recoverable half: the worker presents a fresh credential on the socket it already holds through a REAUTH frame and replays the parked read where replaying it is safe, so a count here is history rather than a fault to act on.',
  adminDiagLedgerRefusalsUnknown: 'Refusals on a status this build cannot name',
  adminDiagLedgerRefusalsUnknownNote:
    'The total above, less the two statuses this build has rows for. It exists so the two named buckets cannot become a flattering denominator: a producer counting a third refusal status would otherwise leave those refusals in the total with nothing on screen accounting for them. A negative remainder is impossible from a correct producer — the named buckets are subsets of the total — so it is reported as "not reported" rather than as a number, because at that point the counters disagree and neither is worth printing.',
  adminDiagLedgerTransitions: 'Transport transitions recorded',
  adminDiagLedgerTransitionsNote:
    'How many lane transitions this client has watched, deduplicated by state, cause and whether the socket survived — a fallback re-asserts the same state on every sync round and counting those repeats would report a stable lane as one that flaps. The answer to "it was working a minute ago": a handful over a session is ordinary reconnection, and a ring that keeps filling is a lane that flaps.',
  adminDiagLedgerTransitionsDropped: 'Transitions dropped from the ring',
  adminDiagLedgerTransitionsDroppedNote:
    'Transitions that fell off the end of the bounded ring. The ring is the only thing here that elides — the counters above and below are keyed by closed sets and are bounded by construction, so what overflowing costs is the ORDER of the oldest transitions and never the fact that they happened. The ring is sized for ordinary reconnection, so filling it means the lane changed state many times: once it is back on the socket that is history — one long outage does it — and while it is still off the socket it is part of what is wrong.',
  adminDiagLedgerTransitionsUnknown: 'Transitions this build cannot name',
  adminDiagLedgerTransitionsUnknownNote:
    'Recorded transitions whose transport state is not one this build knows. Expected to be zero and worth a row anyway: the derived counts beneath cannot classify such a transition as a degradation or a recovery, so a non-zero count here is why "Where the lane ended up" refuses to answer rather than guessing from a partial reading.',
  adminDiagLedgerConnections: 'Connections established',
  adminDiagLedgerConnectionsNote:
    'How many times this lane arrived on the socket, the first connect of this page included. Read with the two rows below: connections less recoveries is how many times it connected without having been on HTTP first.',
  adminDiagLedgerDegradations: 'Degradations recorded',
  adminDiagLedgerDegradationsNote:
    'Transitions onto HTTP — HTTP_ONLY, DEGRADED or HTTP_FALLBACK. Counted from the recorded transitions, so a degradation that fell off the ring is NOT counted here; the per-reason counters below are the ones that survive elision. A count here is history once the lane has come back: it carries a verdict only while the lane is still on HTTP.',
  adminDiagLedgerRecoveries: 'Recoveries recorded',
  adminDiagLedgerRecoveriesNote:
    'Returns to the socket AFTER a degradation. The first connect of a page is not one — it recovered from nothing — so this can never exceed the degradations above it. A ledger that counted only failures could not tell a lane that degraded once and came straight back from one that went down and stayed down, which is the question an operator actually has. Dials in progress — CONNECTING, AUTHENTICATING, HALF_OPEN — are counted as neither.',
  adminDiagLedgerOutcome: 'Where the lane ended up',
  adminDiagLedgerOutcomeNote:
    'The whole ledger in one word, read from the last transition recorded. "never-degraded" means nothing moved the lane off the socket while this page has been open — which is only as strong as the recording time at the top of this block. "recovered" means it fell back and came back. "still-degraded" means it fell back and has not. "standing-by" means this tab is on HTTP because another tab of the account holds the socket, which is by design and not a fault — the tabs block below says whether that tab answered. "reconnecting" means a dial is in progress and the answer is not settled yet. With no transitions at all, or with a transition this build cannot name, no answer is given rather than a guess.',
  adminDiagLedgerCauses: 'Distinct degradation causes recorded',
  adminDiagLedgerCausesNote:
    'How many different causes sent this lane to HTTP. One cause recurring is a condition; several is usually a lane that cannot hold a connection at all. These counters are keyed by a closed set of reasons and so are bounded without eliding anything — unlike the transition ring, a cause that happened is still counted here after its transition has been dropped.',
  adminDiagGatewayOriginDeniedTitle: 'This browser’s origin would not be admitted onto the socket',
  adminDiagGatewayOriginDeniedDetail:
    'The gateway declined the origin of this admin request. A connection from this page would close before authentication. Clients from allowed origins can still connect.',
  adminDiagGatewayOriginEmpty: 'No origin is permitted. Update the origin configuration and restart the gateway.',
  adminDiagGatewayOriginOmitted:
    'The gateway permits other origins and this client’s origin is not among them. Update the origin configuration and restart the gateway.',
  adminDiagGatewayOriginUnknown:
    'The gateway refused this client’s origin. Check the origin configuration before restarting the gateway.',
  adminDiagGatewayOriginAdd:
    'Include the app’s origin in WEBSOCKET_SYNC_ALLOWED_ORIGINS. Match the scheme, host and effective port. HTTPS uses port 443 by default.',
  adminDiagGatewayOriginProxy: 'If you use a reverse proxy, use the public origin that the browser sees.',
  adminDiagGatewayOriginPublicUrl: 'Set PUBLIC_URL to derive the same-origin rule automatically.',
  adminDiagGatewayOriginEmptyEvidence:
    'The gateway reports zero origin rules. The live refusal reason for this condition is no-allowed-origins.',
  adminDiagGatewayOriginOmittedEvidence: 'The gateway declined this origin and reported a positive rule count.',
  adminDiagGatewayOriginUnknownEvidence: 'The gateway declined this origin. The number of origin rules is unknown.',
  adminDiagGatewayOriginPrivacyEvidence:
    'This panel and the copied report show only whether the origin was admitted and how many rules the gateway reported.',
  adminDiagGatewayHandshakeHistoryTitle: 'The gateway recorded rejected handshakes since startup',
  adminDiagGatewayHandshakeHistoryDetail:
    'The totals include tickets issued and handshakes rejected on this gateway. They leave the timing, client and cause undetermined. Passing live checks remain valid.',
  adminDiagGatewayHandshakeAdvice:
    'Use live checks to establish whether the fault persists. If the socket and sync round-trip checks pass, no configuration change is indicated.',
  adminDiagGatewayHandshakeCheck:
    'Run the live socket and sync round-trip checks. Refresh diagnostics later to see whether the rejection count increases.',
  adminDiagGatewayHandshakeLogs:
    'If new refusals coincide with connection failures, check the gateway logs for the cause. The gateway may refuse expired or reused tickets during reconnects.',
  adminDiagGatewayHandshakeSignature:
    'For invalid signature errors, check that WEB_SOCKET_CONNECTION_TOKEN_SECRET matches across ticket issuers and redeemers. For expiry errors, check their clocks.',
  adminDiagGatewayHandshakeRestart: 'Restart affected processes after correcting a confirmed configuration problem.',
  adminDiagGatewayHandshakeLifetime:
    'The totals accumulate across the gateway from startup and can include other clients.',
  adminDiagGatewayHandshakeCauseUnknown:
    'The counters leave the rejection reason and the link between issued and rejected tickets unknown.',
  adminDiagGatewayAdmissionHeading: 'Gateway admission and traffic',
  adminDiagGatewayAdmissionDescription:
    'Whether clients arrive, and whether they are being turned away. Counters and one boolean about this client’s own origin — never the allowlist, and never an address.',
  adminDiagGatewayAdmissionDescriptionCounts:
    'Whether clients arrive, and whether they are being turned away. Counters and one boolean about this client’s own origin — never the allowlist, and never an address. A row reads "not reported" rather than zero for any counter this server did not send.',
  adminDiagGatewayAdmissionNoGateway:
    'No gateway is attached, so there are no sockets, tickets or refusals to count and the server omits this block entirely rather than sending ten zeroes. That is the complete answer rather than a gap: a zero here would say "measured none" about a process that is not running. WHY no gateway is attached is the boot-gate block above, which carries the finding and the fix; nothing in this block is broken by it, and every row returns the moment a gateway attaches.',
  adminDiagGatewayAdmissionNoCounters:
    'This server reported no admission counters at all — origins admitted and permitted, same-origin admission, sockets held, tickets issued and refused, handshakes rejected, and the three connection-refusal counts. They are published as one block, all or nothing, so a build older than that block sends none of them and this is what that looks like. Every row here appears the moment the block arrives. Until then this block claims nothing rather than rendering ten rows that each say "not reported".',
  adminDiagGatewayOrigin: 'This client’s origin admitted',
  adminDiagGatewayOriginNote:
    'Whether this browser would be let onto the socket at all — the question whose only other evidence is a 1008 close that no screen reads. PER REQUEST: it is the gateway\'s own upgrade predicate run against the origin THIS admin request arrived from, neither a counter nor a snapshot. Admission is necessary and nowhere near sufficient, so a yes is reported as undetermined; a no is conclusive, and it is a different fault from an empty allowlist. "Not reported" here is a request that named no origin at all — a non-browser caller, or a referrer policy that strips both headers — and is NOT a no. The origin itself is never carried into this panel or the copyable report.',
  adminDiagGatewayRules: 'Origin rules the gateway admits on',
  adminDiagGatewayRulesNote:
    'A cardinality, never the list, and it counts RULES rather than allowlist entries: every explicit entry, PLUS one for the same-origin rule when that is on. The difference is what makes the zero mean something. The same-origin rule is DERIVED rather than listed, so a deployment serving its own page admits clients with an empty explicit list — counting entries would read zero there and call a correct single container broken. Zero RULES is the lane\'s own "no allowed origins" condition and refuses every client; a non-empty set that omits one origin refuses one browser while the rest connect, which is a different fix and the row above is where it shows. CONFIGURATION, not a counter.',
  adminDiagGatewaySameOrigin: 'Same-origin requests permitted',
  adminDiagGatewaySameOriginNote:
    'Whether the same-origin rule was derived, which is what PUBLIC_URL does when the explicit allowlist is not maintained by hand. It is the rule counted as one in the row above, and it is why that count can exceed an empty list. CONFIGURATION, not a counter. Informational: a deployment can legitimately permit only named origins.',
  adminDiagGatewayLive: 'Sockets the gateway holds now',
  adminDiagGatewayLiveNote:
    'WINDOWED — a gauge at the instant of capture, not a total since attach like every counter below it. Reading it as a total is the mistake this row is worded to prevent: a deployment that has served a thousand sockets and holds none right now reads zero here and a thousand there, and both are correct. Zero on a deployment with users is the signature of clients that never arrive, which the rejection counts below separate from clients that arrive and are turned away.',
  adminDiagGatewayTickets: 'Tickets issued since attach',
  adminDiagGatewayTicketsNote:
    'Tickets minted over the HTTP leg. MONOTONIC SINCE THIS GATEWAY ATTACHED, and it resets on every restart — so a small number on a busy deployment means the gateway restarted recently, not that nobody asked. Read against the two rows below: tickets issued with no sockets held, or with handshakes rejected, are three different faults that look identical from every other panel.',
  adminDiagGatewayTicketsRefused: 'Tickets refused since attach',
  adminDiagGatewayTicketsRefusedNote:
    'Mint requests that reached the gateway\'s issuer and produced no ticket. MONOTONIC SINCE THIS GATEWAY ATTACHED. *** A ZERO HERE IS NOT "NOBODY WAS REFUSED". *** A lane that advertises no capability at all refuses the mint BEFORE it reaches this issuer, so a structurally down lane holds this counter at zero while every client is being turned away with a 503 — the one reading this number cannot see, and the reason it must not be read as reassurance on its own. The live refusal reasons above name that case explicitly; this row is only meaningful once they are empty, and non-zero there means the refusal is live rather than structural.',
  adminDiagGatewayHandshakes: 'Handshakes rejected since attach',
  adminDiagGatewayHandshakesNote:
    'MONOTONIC SINCE THIS GATEWAY ATTACHED. Cumulative gateway-wide rejected handshakes since startup. Historical refusals can include expired or replayed tickets and other clients. This total does not establish an ongoing failure or a ticket-secret mismatch; use the live checks and rejection logs.',
  adminDiagGatewayRejectedOrigin: 'Connections refused since attach: origin not allowed',
  adminDiagGatewayRejectedOriginNote:
    'Clients that reached the socket and were turned away at the allowlist. MONOTONIC SINCE THIS GATEWAY ATTACHED. It also counts a refusal on a lane that was never COMPOSED, and that is deliberate rather than a mislabel: the client in that case receives the same 1008 close under the same cause, so counting it anywhere else would make this row disagree with what the browser was actually told. Non-zero with a non-empty rule set means some origin is connecting that nobody added — read it with the admission row above, which answers the same question for THIS browser.',
  adminDiagGatewayRejectedQuery: 'Connections refused since attach: query string not permitted',
  adminDiagGatewayRejectedQueryNote:
    'The ticket travels in a header, never in the URL, and a connection that carries a query string is refused rather than read. MONOTONIC SINCE THIS GATEWAY ATTACHED. Non-zero means something between the client and the gateway is rewriting the URL — or an older client is still presenting its ticket the old way.',
  adminDiagGatewayRejectedUnavailable: 'Connections refused since attach: lane unavailable',
  adminDiagGatewayRejectedUnavailableNote:
    'Clients refused because the lane itself was not serving. MONOTONIC SINCE THIS GATEWAY ATTACHED. A consequence of the boot gate and the live refusals above rather than an independent fault, and it is here so that "nobody connects" can be told apart from "everybody is turned away".',
  adminDiagSocketTransportHeading: 'This client’s transport',
  adminDiagSocketTransportDescription:
    'What this browser is actually on, read from its own transport rather than reported by the server. The only direct observation in this section, and the one row that still stands when the diagnostics endpoint cannot be read at all.',
  adminDiagSocketTransportCurrent: 'Transport in use right now',
  adminDiagSocketTransportReason: 'Reported fallback reason',
  adminDiagSocketTransportDisposition: 'What that reason is worth',
  adminDiagSocketTransportOperations: 'Operations negotiated on this socket',
  adminDiagSocketRoundSocket: 'Sync rounds carried by the socket',
  adminDiagSocketRoundSocketNote:
    'Sync rounds this tab completed over the socket’s durable lane since the page loaded: the gateway accepted the command, the syncing server committed it, and the answer came back on the socket. Any count above zero is the lane working end to end, which no negotiated operation and no probe establishes.',
  adminDiagSocketRoundHttp: 'Sync rounds carried by HTTP',
  adminDiagSocketRoundHttpNote:
    'Sync rounds the HTTP sync endpoint served. The first round of a page usually is one — it starts before the socket is up — and so is any round too large for a socket frame. A tab whose socket carries sync and whose rounds ALL land here is one whose lane is not doing its job; the Sync round trip check says so when it sees it.',
  adminDiagSocketRoundFailed: 'Sync rounds that failed',
  adminDiagSocketRoundFailedNote:
    'Sync rounds that completed on no lane: the socket did not commit them and the HTTP endpoint refused or did not answer. History once a later round has succeeded; a fault while the most recent round is one of them.',
  adminDiagSocketRoundLast: 'Most recent sync round',
  adminDiagSocketRoundLastNote:
    'What carried the last sync round this tab settled, and how long ago. A duration, never a clock reading.',
  adminDiagSocketRoundNoneEvidence:
    'This tab’s transport counts sync rounds and has counted none since the page loaded.',
  adminDiagUiTitle: 'Capability diagnostics',
  adminDiagUiCancel: 'Cancel diagnostics',
  adminDiagUiRefreshing: 'Refreshing {{section}}: {{done}} of {{total}}',
  adminDiagUiRunAll: 'Run all checks',
  adminDiagUiRunning: 'Running {{current}} of {{total}}…',
  adminDiagUiRefresh: 'Refresh',
  adminDiagUiNowRunning: 'Now running: {{check}}',
  adminDiagUiRunEffects: 'Run all checks {{writes}}. Nothing of yours is read, changed or removed.',
  adminDiagUiConsent: 'What “Run all checks” does — {{writes}} of the {{total}} checks it runs write something',
  adminDiagUiTransport: 'Transport: {{label}}. {{detail}}',
  adminDiagUiBuild: 'Build: {{identity}} · captured {{captured}}',
  adminDiagUiSectionNoFindingOk: 'Everything this section read is working.',
  adminDiagUiSectionNoFindingDegraded: 'At least one row in this section is degraded.',
  adminDiagUiSectionNoFindingBroken: 'At least one row in this section reads as not working.',
  adminDiagUiSectionNoFindingUnknown:
    'At least one reading in this section did not arrive, so no verdict is claimed for it. That is NOT the same as everything being fine.',
  adminDiagUiSectionNoFindingUntested:
    'Nothing read here is wrong; at least one check in this section has not been run.',
  adminDiagUiSectionNoFindingNa: 'Nothing in this section applies here.',
  adminDiagUiSectionNoFindingInfo: 'This section carries context only — nothing in it is a verdict.',
  adminDiagUiSectionReasonRow: '{{status}}: {{row}}',
  adminDiagUiSectionReasonRowsMore: '{{status}}: {{row}}, and {{more}} more',
  adminDiagUiIdentityUnstamped: 'unstamped (not stamped)',
  adminDiagUiIdentityVersion: '{{revision}} (version {{version}})',
  adminDiagUiSections: 'Diagnostics sections',
  adminDiagUiOverview: 'Overview',
  adminDiagUiEnvironment: 'Environment & setup',
  adminDiagUiBackend: 'Database & internal comms',
  adminDiagUiAccount: 'Account, space & requirements',
  adminDiagUiBrowser: 'Browser',
  adminDiagUiChecks: 'Checks',
  adminDiagUiReport: 'Copyable report',
  adminDiagUiAttention: 'What needs attention',
  adminDiagUiSource: 'Seen in: {{sources}}',
  adminDiagUiContext: 'Context: {{count}} finding(s) that are not faults',
  adminDiagUiDiagnosis: 'Realtime lane diagnosis',
  adminDiagSocketTabsRemedy:
    'Nothing to do if this clears within a few seconds. If it stays, another tab of the app is open on an older build, or was closed without letting go: close the other tabs of this app, or reload this one.',
  adminDiagSocketTabsWait:
    'Wait a quarter of a minute and press Refresh. A tab that was closed gives the socket up within about fifteen seconds, and this tab then takes it.',
  adminDiagSocketTabsOlderTab:
    'If it persists, look for another tab or window of this app in this browser profile. One running a build from before the census existed cannot answer it — and is itself the stale app shell the Environment section warns about. Reload it.',
  adminDiagSocketTabsOwnerEvidence:
    'This tab is on HTTP because another tab of the account is recorded as holding the socket.',
  adminDiagSocketTabsSilentEvidence:
    'No other tab of this app answered when asked, so that holder is closed, frozen, or running a build that does not answer.',
  adminDiagSocketTabsNoChannelEvidence:
    'This browser has no BroadcastChannel, which is how one tab asks the others where they stand. The other tabs cannot be counted from here.',
  adminDiagSocketTabsStandingNote:
    'Where this tab stands. One tab per account holds the realtime socket; any other tab of the same account stands by and syncs over HTTP, which costs it live updates arriving a little later and nothing else. The verdict on the transport itself is the first block of this section — this row is which of the two ordinary places this tab is in.',
  adminDiagSocketTabsRespondersNote:
    'How many other tabs or windows of this app, in this browser profile, answered when this tab asked. A floor rather than an exact count: a tab running a build older than this question cannot answer it, and a tab the browser has frozen in the background may not answer in time.',
  adminDiagSocketTabsSocketCountNote:
    'Of the tabs that answered, how many say they are on a socket. One, beside a tab that is standing by, is the lane held exactly as designed. More than one is not a fault by itself: two different accounts signed in to two tabs each hold their own.',
  adminDiagSocketTabsNoOwnerEvidence:
    'This tab is not on HTTP on account of another tab, so there is no holder to look for.',
  adminDiagSocketTabsHolderNote:
    'Whether the tab that holds the socket is one that answered. "a tab that answered" is the ordinary second tab. "no tab that answered" is this tab waiting on a holder that is closed, frozen, or on a build too old to answer — the finding below says what to do, and it clears by itself within about fifteen seconds when the holder really is gone.',
  adminDiagSocketTabsSilentDetail:
    'Another tab of this account is recorded as holding the realtime socket, and no other open tab of the app said it does. This tab keeps working over HTTP in the meantime. Context rather than a fault: it is what the fifteen seconds after closing the other tab look like, and it is also what a tab left open on an older build looks like.',
  adminDiagSocketTabsDescription:
    'Which tab holds the realtime socket and how many tabs of the app are open, as the tabs themselves answered. Counts only — no tab is identified.',
  adminDiagSocketTabsStanding: 'This tab on the socket lane',
  adminDiagSocketTabsResponders: 'Other tabs of this app that answered',
  adminDiagSocketTabsSockets: 'Other tabs holding a socket',
  adminDiagSocketTabsHolder: 'The tab this one is standing by for',
  adminDiagSocketTabsSilentTitle: 'This tab is standing by for a tab that did not answer',
  adminDiagSocketTabsHeading: 'Tabs of this app in this browser',
  adminDiagSocketTabsHolds: 'holds the socket',
  adminDiagSocketTabsWaiting: 'standing by for another tab',
  adminDiagSocketTabsHttp: 'on HTTP',
  adminDiagSocketTabsConnecting: 'connecting',
  adminDiagSocketTabsAnswered: 'a tab that answered',
  adminDiagSocketTabsUnanswered: 'no tab that answered',
  adminDiagSocketConnectAllAttempts:
    'This tab has tried the socket {{attempts}} times since the page loaded and has not once arrived on it.',
  adminDiagSocketConnectRecentAttempts:
    'In the last transitions this tab recorded it tried the socket {{attempts}} times and did not once arrive on it.',
  adminDiagSocketConnectHttpEvidence:
    'Every check that does not need the socket passes: the server is answering over plain HTTP from this same browser.',
  adminDiagSocketConnectSummary:
    'The realtime socket is not connecting, and the app is working over HTTP in the meantime. The per-cause counters in the ledger below name why each attempt ended; start with the commonest one.',
  adminDiagSocketConnectCounters:
    'Read "Degradations with cause …" in the Lane degradation ledger. Each cause carries its own explanation, and the one with the highest count is the one to act on.',
  adminDiagSocketConnectStartupChecks:
    'Read the boot-gate and admission blocks above it: a socket the server never offered, or an origin it does not admit, fails here every time and is named there.',
  adminDiagSocketConnectFallback:
    'Nothing is lost but immediacy. Saves are one HTTP request each, and changes made elsewhere arrive on the next sync instead of at once.',
  adminDiagSocketConnectProxySummary:
    'Make whatever sits in front of this server pass the WebSocket upgrade. The socket is refused or cut before it authenticates on every attempt while plain HTTP gets through, which is what a reverse proxy that does not upgrade looks like.',
  adminDiagSocketConnectNginx:
    'On nginx, the location that proxies this server needs three lines: proxy_http_version 1.1; proxy_set_header Upgrade $http_upgrade; proxy_set_header Connection "upgrade". Without them the handshake arrives as an ordinary GET and is never switched to a socket.',
  adminDiagSocketConnectOtherProxies:
    'Caddy and Traefik upgrade by default. Apache needs mod_proxy_wstunnel. A CDN, tunnel or corporate proxy may have WebSockets switched off as a setting of its own.',
  adminDiagSocketConnectRecheck:
    'Reload this page after changing the proxy, then run the checks again: "This tab’s live socket" is the row that turns.',
  adminDiagSocketConnectProxyFallback:
    'Nothing is lost but immediacy in the meantime. Saves are one HTTP request each, and changes made elsewhere arrive on the next sync instead of at once.',
  adminDiagSocketConnectProxyEvidence:
    'The cause the transport gave was proxy-failed: the socket was refused or cut before it authenticated.',
  adminDiagSocketConnectDetail:
    'This tab keeps trying the socket and has not arrived on it. The app is working — every read and every save goes over HTTP instead — so nothing on this pane is red for it, and at any one instant the transport row may read "reconnecting" rather than a failure. What is lost is immediacy: live updates, collaboration and pushed invitations wait for the next sync.',
  adminDiagSocketConnectFlappingDetail:
    'Several recent fallback/recovery cycles were observed. This is a finding about the last five minutes, not the lifetime incident count. Read the per-cause counters and transition ages: rate limiting and queue pressure call for different checks from socket closures or timeouts. Expected deferred transitions are excluded.',
  adminDiagSocketConnectProxyTitle: 'The realtime socket is refused before it connects, while plain HTTP gets through',
  adminDiagSocketConnectTitle: 'The realtime socket is not connecting',
  adminDiagSocketConnectFlappingTitle: 'The socket lane has repeatedly fallen back in the last five minutes',
  adminDiagFilesRemedyInitSummary:
    'The files transport itself could not be constructed, which is not a missing variable — the configuration was present and the construction failed. The server log for this boot is the only place that says why.',
  adminDiagFilesRemedyInitLog:
    'Read the gateway log from the boot that produced this gate. The construction failure is logged there and nowhere else; no row on this screen narrows it.',
  adminDiagFilesRemedyInitVariables:
    'Do not set the three files variables again. The sub-gate reports them separately, and it named construction rather than any of them.',
  adminDiagFilesRemedyInitRestart: 'Restart after fixing whatever the log names, then re-read this pane.',
  adminDiagFilesRemedyInitEvidence:
    'The sub-gate named transport construction rather than one of the three presence conditions, so the configuration it needs was there.',
  adminDiagFilesRemedyUnknownSummary:
    'The gate named a condition outside the closed set this build knows, so neither it nor the server’s advice for it is reproduced. A client update restores the explanation; the condition itself is unaffected by one.',
  adminDiagFilesRemedyUnknownUpdate:
    'Update the client. That is what restores the sentence — it does not clear the condition, and reading it as a fix for the deployment would be the wrong conclusion.',
  adminDiagFilesRemedyUnknownLog:
    'Read the gateway log for this boot in the meantime. The condition and the server’s own advice for it are both there.',
  adminDiagFilesRemedyUnknownFallback:
    'Expect attachments to keep working over HTTP. The realtime file transport is what was waived.',
  adminDiagFilesRemedyUnknownEvidence:
    'The condition is a string the server chose and is outside this build’s closed set, so it is counted and never reproduced: this screen and the report it generates are written to be pasted in public.',
  adminDiagSocketFlappingRemedySummary:
    'The lane fell back at least three times and recovered at least twice in the last five minutes. Read the causes before changing any proxy or server setting.',
  adminDiagSocketFlappingRemedyCounters:
    'Read the per-cause counters above this finding. They say whether the socket was closed from the far end, timed out, or stood down for a cause the lane classifies as deferred — and a deferred cause, such as another tab of this account holding the lane, is expected and is not this.',
  adminDiagSocketFlappingRemedyFlowControl:
    'For rate-limited or backpressure causes, inspect the gateway traffic and queue limits in Admin Abuse. These are flow-control refusals, not evidence of an IP ban or a broken proxy.',
  adminDiagSocketFlappingRemedyProxy:
    'For repeated socket closures or timeouts, check the TLS proxy’s idle/read timeout against the socket keepalive.',
  adminDiagSocketFlappingRemedyGateway:
    'Check whether the gateway process itself is restarting. The uptime row in Environment & setup is the one that answers it: a process whose uptime keeps resetting takes every socket with it on each restart.',
  adminDiagSocketFlappingRemedyFallback:
    'Expect no user-visible error. Saves become one HTTP request each while the lane is off, collaboration rooms are rebuilt and the invite stream re-subscribes from its checkpoint.',
  adminDiagSocketFlappingRemedyWindow:
    'Only transitions in the last five minutes contribute to this finding. Older incidents stay visible in the history and counters, but do not keep a recovered session degraded indefinitely.',
  adminDiagSocketFlappingRemedyEvidence:
    'Nothing else in this pane can report it. Each reading is taken at an instant and the lane is healthy at almost every instant.',
  adminDiagFilesRemedyUrlSummary:
    'No INTERNAL files service URL is configured, so the socket waived the realtime file transport at boot. Configure it and restart — no rebuild.',
  adminDiagFilesRemedyUrlSet:
    'Set the internal files service URL this gateway dials. On the bundled compose stack the entrypoint projects it; on a split stack it is yours to set, and it must be the address reachable from THIS container rather than the public one.',
  adminDiagFilesRemedyUrlRestart:
    'Restart the container. The sub-gate is evaluated once when the lane is composed, so a value that arrives afterwards is not read.',
  adminDiagFilesRemedyUrlFallback:
    'Expect attachments to keep working throughout. File transfers fall back to ordinary HTTP requests; what is lost is the realtime transport, not the feature.',
  adminDiagFilesRemedyUrlEvidence:
    'The sub-gate named the internal files URL as the condition it could not satisfy, which is a presence check taken at composition time.',
  adminDiagFilesRemedyAuthSummary:
    'AUTH_JWT_SECRET is not usable here, so the files lane cannot revalidate the session behind a transfer and was waived. Set it to the same value the auth server holds, and restart — no rebuild.',
  adminDiagFilesRemedyAuthSet:
    'Set AUTH_JWT_SECRET to the value the auth server uses. A secret that DISAGREES fails exactly like an absent one, and this sub-gate cannot tell you which of the two it hit.',
  adminDiagFilesRemedyAuthShare:
    'Use one value across the whole stack. On the images this repo ships the entrypoint exports it once, unprefixed, before supervisord starts, so every co-resident service reads the same key; a split stack has to be kept in step by hand.',
  adminDiagFilesRemedyAuthRestart:
    'Restart, then re-read this pane. Attachments keep working over HTTP in the meantime.',
  adminDiagFilesRemedyAuthEvidence:
    'The sub-gate named the session signing key as its unmet condition, and the files lane revalidates the session behind every transfer before it runs.',
  adminDiagFilesRemedyValetSummary:
    'VALET_TOKEN_SECRET is not usable here, so no upload or download token can be minted for the realtime lane and it was waived. Set it — the same value on auth and on the files service — and restart.',
  adminDiagFilesRemedyValetSet:
    'Set VALET_TOKEN_SECRET to one value shared by the auth service that mints the token and the files service that accepts it. Two non-empty values that disagree satisfy every presence check on this screen and refuse every transfer.',
  adminDiagFilesRemedyValetVerify:
    'Restart, then confirm with a real upload and read-back rather than by re-reading this row. The row reports the sub-gate; the transfer is what you are checking.',
  adminDiagFilesRemedyValetFallback:
    'Expect attachments to keep working over HTTP while this holds. The realtime transport is what was waived.',
  adminDiagFilesRemedyValetEvidence:
    'The sub-gate named the valet token secret as its unmet condition, and that key is what authorizes a transfer at all.',
  adminDiagRealtimeHeading: 'Realtime health',
  adminDiagRealtimeDescription:
    'What the attached gateway says about itself. Informational by design: readiness is deliberately not gated on any of it, because a container that restarts itself on a Redis blip turns ten seconds of degradation into an outage. This block makes the degradation visible; it does not act on it.',
  adminDiagRealtimeEmpty:
    'This server reported no realtime health snapshot. Either no websocket gateway is attached to the process that answered — in which case nothing is delivered over the socket, whatever the boot gate says — or this build predates the snapshot. The boot gate block above distinguishes the two, and no verdict is claimed from the silence.',
  adminDiagRealtimeGateway: 'Attached gateway',
  adminDiagRealtimeQueue: 'Realtime queue consumer',
  adminDiagRealtimeRelay: 'Collaboration relay',
  adminDiagRealtimeAdmission: 'Gateway would admit a client now',
  adminDiagRealtimeDelivery: 'Pushes dispatched since attach',
  adminDiagRealtimeMissingNote:
    'This server did not report the field, so this row is not a reading — it is the absence of one, and nothing here should be acted on. An older server build omits fields a newer one sends; the Boot gate section and the Capabilities section are measurements that do not depend on this snapshot.',
  adminDiagRealtimeGatewayUpNote:
    'A websocket gateway is attached to this process, so sockets can be accepted and tokens minted.',
  adminDiagRealtimeGatewayDownNote:
    'No gateway is attached to the process that answered. Nothing reaches a client over a socket, regardless of what the boot gate decided.',
  adminDiagRealtimeQueueRunningNote: 'The realtime queue consumer loop is running and draining websocket events.',
  adminDiagRealtimeQueueIdleNote:
    'No queue consumer is running. Expected where pushes are delivered through the bridge alone; on a stack that provisions the websocket queue this means those events are not being drained.',
  adminDiagRealtimeQueueTopologyNote:
    'Whether an idle loop is a fault depends on whether there is a queue at all, which is why this row reads the queue\'s presence boolean as well as the loop. With events fanned out in process there is nothing to drain and "not running" is the only correct reading, so it is reported as not applicable here rather than as an absence — true either way, and one of them reads as a defect. Where a queue IS configured the same idle loop means its events are not being drained, and that IS reported as a degradation. With no presence block to read, no claim is made in either direction.',
  adminDiagRealtimeRelayUpNote:
    'Room traffic is relayed fleet-wide, so collaborators served by different replicas see each other.',
  adminDiagRealtimeRelayDownNote:
    'The relay subscription is not established. Collaboration still works between clients on the SAME replica, which is why this fails quietly on a multi-replica deployment.',
  adminDiagRealtimeAdmissionUpNote: 'The gateway would admit a client on /sockets/sync right now.',
  adminDiagRealtimeAdmissionDownNote:
    'The gateway would refuse a client on /sockets/sync right now. The live refusal reasons above say why.',
  adminDiagRealtimeDeliveryObservedNote:
    'Push messages handed to local sockets since this gateway attached. It resets on every restart; a count that stays at zero on a busy deployment is the signature of a delivery path that never fires.',
  adminDiagRealtimeGatewayMissingNote:
    'This server did not report the field, so this row is not a reading — it is the absence of one, and nothing here should be acted on. An older server build omits fields a newer one sends; the Boot gate section and the Capabilities section are measurements that do not depend on this snapshot. In particular this is NOT the "no gateway is attached" reading — that one is reported, and it is the worst row on this screen to guess at.',
  adminDiagRealtimeDeliveryMissingNote:
    'This server did not report the field, so this row is not a reading — it is the absence of one, and nothing here should be acted on. An older server build omits fields a newer one sends; the Boot gate section and the Capabilities section are measurements that do not depend on this snapshot. This row used to print 0 in that case, which reads as the one value that means a delivery path never fires — the opposite of making no claim.',
  adminDiagRealtimeDeliveryCounterNote:
    'Reported as "not reported" when the server sent no counter at all, rather than as a zero: a count that stays at zero on a busy deployment is the signature of a delivery path that never fires, and that reading is only worth anything if a silent server cannot produce it. A zero is NOT that signature on its own and carries no verdict here: a quiet account, a gateway restarted a moment ago, and an account whose only live socket is in another tab of this browser all dispatch nothing and are all correct. It is the counter staying at zero WHILE two devices are visibly saving that means something.',
  adminDiagRealtimeRunning: 'running',
  adminDiagRealtimeIdle: 'not running',
  adminDiagRealtimeNoQueue: 'not applicable (no queue configured)',
  adminDiagRealtimeHealthy: 'healthy',
  adminDiagRealtimeUnhealthy: 'unhealthy',
  adminDiagRealtimeUp: 'up',
  adminDiagRealtimeDown: 'down',
  adminDiagPushBridgeSummary:
    'This process was asked for a Redis-backed push plane and has no reachable Redis, so nothing carries change notifications to connected clients. Point it at a reachable Redis, or let it use its in-process plane. Restart only — no rebuild.',
  adminDiagPushBridgeSetRedis:
    'Set REDIS_URL to a Redis this container can actually reach, and check CACHE_TYPE is not selecting the memory cache — that suppresses the binding entirely. The Shared state rows in Environment & setup report which of the two is set.',
  adminDiagPushBridgeSingleContainer:
    'On a single container, having no Redis at all is a correct configuration: it reports an in-process bridge and is healthy. Only "none" is a fault, and it means a Redis plane was requested and not obtained.',
  adminDiagPushBridgeUpgrade:
    'If the configuration is right, the other way to reach this state is a server build older than the in-process plane. That is an upgrade rather than a setting.',
  adminDiagPushBridgeVerifyDelivery:
    'Restart, then confirm by saving on one device and watching the change arrive on another. The row reports the bridge; delivery is what you are checking.',
  adminDiagPushBridgeEvidenceNone:
    'The attached gateway reported a push bridge of "none" while accepting clients, which is a request for a Redis plane that was not satisfied.',
  adminDiagPushBridgeEvidenceDelay:
    'Clients stay connected and sync on their own schedule, so this presents as "changes are slow to appear" and never as an error.',
  adminDiagPushBridgeLabel: 'Push bridge',
  adminDiagPushBridgeMissingNote:
    'This server did not report the field, so this row is not a reading — it is the absence of one, and nothing here should be acted on. An older server build omits fields a newer one sends; the Boot gate section and the Capabilities section are measurements that do not depend on this snapshot. Nothing here says there is no push bridge — "none" is a reading this row makes only when the server sends it.',
  adminDiagPushBridgeUnboundNote:
    'Nothing carries server-side change notifications, so a change saved on one device is never pushed to another. This is a misconfiguration rather than a topology: a process asked for a Redis-backed plane with no reachable Redis host. A deployment that simply has no Redis reports an in-process bridge instead and is healthy, and a multi-container one reports redis. A server build older than the in-process plane also lands here, and needs an upgrade rather than a setting.',
  adminDiagPushBridgeUnknownReadinessNote:
    'The bridge is bound, and its readiness was not reported. This server did not report the field, so this row is not a reading — it is the absence of one, and nothing here should be acted on. An older server build omits fields a newer one sends; the Boot gate section and the Capabilities section are measurements that do not depend on this snapshot.',
  adminDiagPushBridgeReconnectNote:
    'The bridge is bound but its client is not ready — a reconnect window. It recovers on its own; nothing here needs a restart.',
  adminDiagPushBridgeLocalNote:
    'Pushes are delivered in-process, to the sockets this process holds, so no Redis is needed for them. Correct for a single process serving every socket; a second replica would need the Redis plane to reach sockets it does not hold itself.',
  adminDiagPushBridgeRedisNote:
    'The push subscriber is connected, so changes committed elsewhere — including on another replica — are delivered to live sockets.',
  adminDiagPushBridgeReadyValue: '{{bridge}} (ready)',
  adminDiagPushBridgeWaitingValue: '{{bridge}} (not ready)',
  adminDiagPushBridgeUnknownReadinessValue: '{{bridge}} (readiness not reported)',
  adminDiagPushBridgeNoneValue: 'none',
  adminDiagClientRemedyGeneric:
    'No server configuration enables the operations this client build cannot consume — this client build has no handler for it.',
  adminDiagClientRemedyCountedAbove:
    'No server configuration enables the operations counted in the row above — this client build has no handler for it.',
  adminDiagClientRemedyNamed:
    'No server configuration enables {{operations}} — this client build has no handler for it.',
  adminDiagClientRemedyOne:
    'No server configuration enables {{count}} operation this build does not recognise — this client build has no handler for it.',
  adminDiagClientRemedyMany:
    'No server configuration enables {{count}} operations this build does not recognise — this client build has no handler for it.',
  adminDiagClientRemedyMixedOne:
    'No server configuration enables {{operations}} and {{count}} operation this build does not recognise — this client build has no handler for it.',
  adminDiagClientRemedyMixedMany:
    'No server configuration enables {{operations}} and {{count}} operations this build does not recognise — this client build has no handler for it.',
  adminDiagClientRemedyUpdate: 'Update the client. Nothing on the server changes this.',
  adminDiagClientRemedyMismatch:
    'The server advertises the operation and the client does not implement it, so the two lists disagree in the direction only a client release can close.',
  adminDiagClientRemedyKnownSet:
    "An operation outside this build's own set is counted and never named: the name arrives over the wire and this screen is written to be pasted in public. This build declares {{operations}}, so the gap is in the names outside that list.",
  adminDiagClientRemedyUnconsumed:
    'This client tolerates the operation at the handshake and has no handler for it, so its traffic stays on HTTP while the socket looks healthy. Only a client release closes it; no server setting does.',
  adminDiagClientRemedyUnconsumedUpdate:
    'Update the client. The operation is negotiated and then dropped on this side, so nothing on the server changes the outcome.',
  adminDiagClientRemedyUnconsumedHandshake:
    'Do not read the healthy handshake as the lane working. This is the single row most often misread that way: the operation appears in the negotiated set and carries nothing.',
  adminDiagClientRemedyUnconsumedFallback:
    'Expect no user-visible error in the meantime. The traffic falls back to HTTP, which is slower and correct.',
  adminDiagClientRemedyUnconsumedEvidence:
    'The operation is in the negotiated set and this build declares no consumer for it, which is a disagreement only a client release can close.',
  adminDiagStartupRemedyUnknownOne:
    'The gate reports {{count}} unmet condition outside the closed set this build knows. Updating the client is what restores the explanation — it does not itself clear the condition, and this build cannot say which setting does.',
  adminDiagStartupRemedyUnknownMany:
    'The gate reports {{count}} unmet conditions outside the closed set this build knows. Updating the client is what restores the explanation — it does not itself clear the condition, and this build cannot say which setting does.',
  adminDiagStartupRemedyUpdate:
    'Update the client. A newer build carries the condition in its own closed set, and with it the deployment-conditional advice for it.',
  adminDiagStartupRemedyReadLog:
    'Until then, read the condition off the server’s own boot log, which names it. Nothing on this screen will.',
  adminDiagStartupRemedyKnownCodes:
    'This build knows {{codes}}. A condition outside that list is one a newer server added, so the two lists disagree in the direction only a client release closes.',
  adminDiagStartupRemedyPublicReport:
    'The code and the server’s advice for it are counted and never echoed: both are strings the server chose, and this screen is written to be pasted into an issue. A denylist was the previous defence on this exact path and a value with no address shape went straight through it.',
  adminDiagStartupRemedyUnstamped:
    'The running image was built without a revision. This one genuinely cannot be fixed without rebuilding — setting the variable on the running container will not help.',
  adminDiagStartupRemedyRebuild:
    'Rebuild AND restart with the revision in the environment for the whole command: SRN_DEPLOY_REVISION=$(git rev-parse HEAD) docker compose up -d --build. It must be exactly 40 lowercase hexadecimal characters, and the build will fail loudly if it is not.',
  adminDiagStartupRemedyComposeEnvironment:
    'Set it for the command, not as a --build-arg. Compose feeds the same variable to the build arguments AND to the service environment, and the revision is needed in both: a --build-arg alone bakes a correct marker and then starts a container with nothing to compare it against, which publishes no identity at all. Putting it in your .env works too, for the same reason.',
  adminDiagStartupRemedyBuildContext:
    'The build context excludes .git on purpose, so the build cannot work the revision out for itself — it has to be supplied.',
  adminDiagStartupRemedyRunningContainer:
    'Setting SRN_DEPLOY_REVISION on the running container does NOT stamp it: the identity is only published when the runtime value matches the marker baked into the image, so on an unstamped image it stays unpublished.',
  adminDiagStartupRemedyUnstampedMarker:
    'The marker reports the explicit "unstamped" sentinel, which is what a build with no revision argument records.',
  adminDiagStartupRemedyMatchingRevision:
    'The published identity is the AGREEMENT of the baked marker and the runtime variable, so supplying either one alone leaves it unpublished.',
  adminDiagBootEvidenceUnknownOne: 'The gate reports {{count}} unmet condition this client build does not recognise',
  adminDiagBootEvidenceUnknownMany: 'The gate reports {{count}} unmet conditions this client build does not recognise',
  adminDiagBootEvidenceLaneTitle: 'A condition the socket lane itself requires is unmet',
  adminDiagBootEvidenceSyncTitle: 'A condition that withholds note syncing is unmet',
  adminDiagBootEvidenceUnknownDetail:
    'The server is newer than this client and named a condition outside the closed set this build knows, so the panel will not map it onto one it does know and claims no verdict from it. Neither the code nor the server’s own advice for it is echoed — both are strings the server chose, and the remedy was measured going through the redactor intact on this exact path — so they are counted instead. Updating the client restores the explanation; the server’s boot log names the condition meanwhile. This build knows {{codes}}.',
  adminDiagBootEvidenceLaneDetail:
    'An unmet lane condition closes the socket outright: no ticket is redeemed, nothing is negotiated, and every request — sync, collaboration, API RPC, invites and files — is an HTTP request. The fix below is the one written for THIS deployment’s topology, which is not always the fix the condition’s own name suggests.',
  adminDiagBootEvidenceSyncDetail:
    'This condition withholds SYNC_ITEMS only. The socket stays up and keeps carrying collaboration, API RPC, invite events and files while notes sync over HTTP, which is why the lane can be perfectly healthy with this condition unmet.',
  adminDiagBootEvidenceUnknownObserved:
    'that the gate reported a condition code outside the closed set this build knows',
  adminDiagBootEvidenceUnknownClaim: 'which part of the socket lane that condition closes',
  adminDiagBootEvidenceBuiltObserved: 'that the boot gate decided to build the socket lane',
  adminDiagBootEvidenceBuiltClaim: 'that a client is being admitted onto it now',
  adminDiagBootEvidenceAttachObserved: 'that the composition root recorded a successful gateway attach',
  adminDiagBootEvidenceAttachClaim: 'that the gateway is still serving sockets now',
  adminDiagBootEvidenceUnmetObserved: 'that the gate listed no unmet condition',
  adminDiagBootEvidenceUnmetClaim: 'that every socket operation is actually offered',
  adminDiagSocketBootRecorded: 'Boot gate recorded',
  adminDiagSocketBootRecordedNote:
    'Whether the gateway has written down its boot decision at all. Until it has, nothing else in this block can be read — a request that lands during startup, or a build whose recorder was never wired, reports exactly this. An unrecorded gate is reported as "could not determine", never as a gate that failed.',
  adminDiagSocketBootBuilt: 'Socket lane built at boot',
  adminDiagSocketBootBuiltNote:
    'The gate records a DECISION, taken once when the process started. Building the lane is necessary for a client to get onto it and is nowhere near sufficient — which is why a positive reading here is reported as undetermined and the transport row above, measured on this client’s own socket, is the one that can say the lane works. A negative reading is conclusive: an unbuilt lane admits nobody.',
  adminDiagSocketBootAttached: 'Gateway attached to this process',
  adminDiagSocketBootAttachedNote:
    'The gate records a decision; the composition root records the attach OUTCOME. They come from different places and can disagree, and showing only the decision is how this pane came to report a working lane over a gateway that was never there.',
  adminDiagSocketBootTickets: 'Ticket minting right now',
  adminDiagSocketBootTicketsNote:
    'The gateway’s own answer, asked at the moment the diagnostics were captured rather than at boot: would it mint a socket ticket for a client right now. A refusal closes the lane for everybody and the live refusal reasons below say why.',
  adminDiagSocketBootUnmet: 'Unmet boot conditions',
  adminDiagSocketBootUnmetNote:
    'How many conditions the gate itself reports unmet — a fact about the LIST, never a verdict about the lane. A count of zero is reported as undetermined on purpose: the one cause an operator can fix, a durable command port that is bound and fails the handshake’s readiness check, leaves this list EMPTY because nothing is unmet. An empty list read as health is how this pane once reported a deployment fully available over a socket that refused note syncing.',
  adminDiagSocketBootUnknown: 'Unmet conditions this build cannot name',
  adminDiagSocketBootUnknownNote:
    'How many of the conditions above the gate named outside the closed set this build knows. They are counted and never echoed, because a condition code is a string the server chose and this screen is written to be pasted into an issue — the row that used to print such a code did it through a denylist, and a value with no address shape was measured going straight through. A non-zero reading says the server is newer than this client: a client update restores the explanation, and the server’s boot log names the condition meanwhile.',
  adminDiagSocketBootNoGatewayTitle: 'The lane was built and no attached gateway was recorded',
  adminDiagSocketBootNoGatewayDetail:
    'The boot gate built the sync lane and the host recorded no successful attach. On a current server build that combination means the host declined to attach AFTER the gate passed — an invalid WEBSOCKET_REDIS_NAMESPACE does exactly this, closing the push bridge rather than publishing on a sibling stack’s channels — so tickets mint while nothing is ever delivered. On a server older than the attach-outcome record the field is simply never set, and then this says only that it was not reported.',
  adminDiagSocketBootHeading: 'Socket lane and boot gate',
  adminDiagSocketBootDescription:
    'The conditions the gateway checks at boot, and what it decided. THREE of them gate the socket lane itself — the connection-token secret, shared Redis state and the WEBSOCKET_SYNC_ENABLED kill switch — and an unmet one closes the lane outright. The fourth, the durable gRPC backend, withholds SYNC_ITEMS only: the socket stays up and keeps carrying collaboration, API RPC, invite events and files while note syncing falls back to HTTP.',
  adminDiagSocketBootStateBuilt: 'built',
  adminDiagSocketBootStateNotBuilt: 'not built',
  adminDiagSocketBootStateAttached: 'attached',
  adminDiagSocketBootStateNotAttached: 'not attached',
  adminDiagSocketBootStateIssuing: 'issuing',
  adminDiagSocketBootStateRefusing: 'refusing',
  adminDiagGrpcSetupSummary:
    'SERVICE_PROXY_TYPE is not "grpc", so the gateway never constructs a gRPC proxy and never reads SYNCING_SERVER_GRPC_URL. Set the proxy type, not the URL. Restart only — no rebuild.',
  adminDiagGrpcSetupSetMode:
    'Set SERVICE_PROXY_TYPE=grpc. This is the switch that decides whether the gRPC branch runs at all; without it every other gRPC variable is dead configuration.',
  adminDiagGrpcSetupKeepSyncUrl:
    'Leave SYNCING_SERVER_GRPC_URL as it is — it is already set, and is currently being ignored rather than missing.',
  adminDiagGrpcSetupSetSyncUrl:
    'Set SYNCING_SERVER_GRPC_URL to the address the gateway can reach the syncing server gRPC listener on.',
  adminDiagGrpcSetupKeepAuthUrl:
    'AUTH_SERVER_GRPC_URL is already set. Keep it — the gRPC branch reads it with no default, so removing it would stop the gateway from starting.',
  adminDiagGrpcSetupSetAuthUrl:
    'Set AUTH_SERVER_GRPC_URL as well. The gRPC branch reads it WITHOUT a default, so turning on SERVICE_PROXY_TYPE=grpc while it is unset makes the gateway fail to start.',
  adminDiagGrpcSetupCheckSecret:
    'Confirm SYNCING_SERVER_INTERNAL_GRPC_AUTH_SECRET is at least 32 bytes and identical on the syncing server. Shorter than 32 bytes counts as unconfigured, and the durable adapter then never reports ready — the lane stays closed even with the proxy bound.',
  adminDiagGrpcSetupSetSecret:
    'Set SYNCING_SERVER_INTERNAL_GRPC_AUTH_SECRET, at least 32 bytes, to the same value on the gateway and the syncing server. Below 32 bytes it counts as unconfigured and the durable adapter never reports ready, which closes the lane even once the proxy is bound.',
  adminDiagGrpcSetupCompose:
    'On the bundled compose stack, set SERVICE_PROXY_TYPE=grpc in your .env. Compose forwards it to the server as API_GATEWAY_SERVICE_PROXY_TYPE, and the entrypoint already exports API_GATEWAY_SYNCING_SERVER_GRPC_URL and API_GATEWAY_AUTH_SERVER_GRPC_URL and regenerates the gateway dotenv on every start — so docker compose up -d picks this up and the image does not have to be rebuilt.',
  adminDiagGrpcSetupModeHttp:
    'SERVICE_PROXY_TYPE is set to "http" on this deployment — a deliberate pin to the HTTP proxies, not a typo. SYNC_ITEMS stays closed for exactly as long as it says that.',
  adminDiagGrpcSetupModeAuto:
    'SERVICE_PROXY_TYPE is "auto" on this deployment, so the server container decided for itself and chose the HTTP proxies — it only chooses gRPC when both halves are co-located, the durable-command secret is usable and both gRPC listeners answer. Check the resolver decision on this screen before overriding it: forcing "grpc" removes the HTTP fallback that decision was protecting.',
  adminDiagGrpcSetupModeOther: 'SERVICE_PROXY_TYPE is not set to "grpc" on this deployment.',
  adminDiagGrpcSetupBoundProxy: 'The bound service proxy is "{{proxy}}".',
  adminDiagGrpcSetupProxyUnknown: 'The bound service proxy is "unknown".',
  adminDiagGrpcSetupProxyUnrecognised: 'The bound service proxy is "unrecognised".',
  adminDiagGrpcSetupSyncUrlPresent:
    'SYNCING_SERVER_GRPC_URL IS set — which is why the stock advice to "configure SYNCING_SERVER_GRPC_URL" would have led nowhere.',
  adminDiagGrpcSetupSyncUrlMissing: 'SYNCING_SERVER_GRPC_URL is not set.',
  adminDiagGrpcRemedyHomeSummary:
    'Not applicable on a single-container (home-server) deployment: the durable backend is called in-process, so there is no gRPC proxy to bind. Do not set SYNCING_SERVER_GRPC_URL — it will never be read.',
  adminDiagGrpcRemedyHomeProxy:
    'MODE is home-server — the single container — so the gateway binds the in-process direct-call service proxy.',
  adminDiagGrpcRemedyHomeBranch:
    'The block that constructs a gRPC syncing proxy is the other branch of that same check, so it cannot run in this mode.',
  adminDiagGrpcRemedyHomeUrlIgnored: 'SYNCING_SERVER_GRPC_URL is already set on this deployment, and is being ignored.',
  adminDiagGrpcRemedyHomeUrlMissing: 'SYNCING_SERVER_GRPC_URL is not set, and setting it would change nothing.',
  adminDiagGrpcRemedyHomeBoot:
    'The bundled home-server boot path reports this condition as satisfied by construction, because its durable backend is in-process. Seeing it unmet means the gate was recorded by the standalone api-gateway boot file.',
  adminDiagGrpcRemedyConsequence:
    'This withholds SYNC_ITEMS only. The socket still carries collaboration, API RPC, invite events and files, and note syncing transparently falls back to HTTP.',
  adminDiagGrpcRemedyWaitingSummary:
    'SERVICE_PROXY_TYPE is "grpc" and the branch that binds the proxy should have run, but the gate did not observe a bound proxy. Do not change configuration on this alone.',
  adminDiagGrpcRemedyWaitingReachable: 'SERVICE_PROXY_TYPE is "grpc", so the construction block is reachable.',
  adminDiagGrpcRemedyWaitingLog:
    'The gate observation may predate the binding, or the container may still be starting. Refresh this page; if it persists, the gateway log records the construction failure.',
  adminDiagRedisBindingRemedyMemorySummary:
    'CACHE_TYPE is "memory", which suppresses the Redis binding entirely. REDIS_URL is not read while it is set that way. Restart only — no rebuild.',
  adminDiagRedisBindingRemedySetCache: 'Unset CACHE_TYPE, or set CACHE_TYPE=redis.',
  adminDiagRedisBindingRemedyKeepUrl: 'Leave REDIS_URL as it is — it is already set, and is currently not being read.',
  adminDiagRedisBindingRemedyRequiredUrl:
    'Set REDIS_URL. Once CACHE_TYPE stops selecting the memory cache, this variable is read with no default, so the gateway will not start without it.',
  adminDiagRedisBindingRemedyMemoryObserved:
    'CACHE_TYPE=memory was observed, and the Redis client is bound only when it is anything else.',
  adminDiagRedisBindingRemedyUrlUnread: 'REDIS_URL is set and unread.',
  adminDiagRedisBindingRemedyUrlMissing: 'REDIS_URL is not set.',
  adminDiagRedisBindingRemedyMemoryCannotShare:
    'Realtime sync needs fleet-shared ticket, lease and socket-budget state, which an in-process cache cannot provide.',
  adminDiagRedisBindingRemedySetUrlSummary: 'Set REDIS_URL. Restart only — no rebuild.',
  adminDiagRedisBindingRemedyClusterUrl:
    'Set REDIS_URL to the Redis this gateway should use. A comma-separated list selects cluster mode.',
  adminDiagRedisBindingRemedyHostIgnored:
    'REDIS_HOST is set, but in this mode the gateway binds Redis from REDIS_URL only — REDIS_HOST alone will not satisfy this condition.',
  adminDiagRedisBindingRemedyHostInsteadOfUrl:
    'REDIS_HOST is set and REDIS_URL is not, which is the most common way to hit this condition without realising it.',
  adminDiagRedisBindingRemedyUrlMissingAtBoot: 'REDIS_URL was not present when the container was configured.',
  adminDiagRedisBindingRemedySharedState: 'Realtime sync needs fleet-shared ticket, lease and socket-budget state.',
  adminDiagRedisBindingRemedyHomeSummary:
    'A single container needs no Redis for realtime: it keeps that state in the one process holding the sockets. Seeing this condition here means the server predates that, or its gate recorded no plane at all. Upgrade the image, or set REDIS_HOST (and REDIS_PORT if it is not 6379) as a workaround. Restart only — no rebuild.',
  adminDiagRedisBindingRemedyHomeUpgrade:
    'Upgrade to a server build that attaches the in-process realtime plane. The realtime health row then reads "in-process", and this condition disappears.',
  adminDiagRedisBindingRemedyHomeHostSet:
    'On an older build: REDIS_HOST is set but the gate did not see it at boot — confirm the value reached the process, then restart.',
  adminDiagRedisBindingRemedyHomeSetHost:
    'On an older build: set REDIS_HOST to the Redis this deployment should use, and REDIS_PORT if it is not 6379.',
  adminDiagRedisBindingRemedyHomeState:
    'MODE is home-server: one process holds every socket, so the ticket, lease, socket-budget and room state a fleet would share has nowhere else it needs to be. Redis is for running SEVERAL gateway replicas.',
  adminDiagRedisBindingRemedyHomeCache:
    'Do not try to fix this with CACHE_TYPE: home-server forces CACHE_TYPE=memory for the gateway container, and that is deliberate — it is a separate cache from the shared state the realtime lane needs.',
  adminDiagRemedyWithoutTopologyToken:
    'Set WEB_SOCKET_CONNECTION_TOKEN_SECRET to a strong random value — the same value on every gateway replica that shares ticket state — and restart. The gateway refuses to sign socket tickets with an empty key.',
  adminDiagRemedyWithoutTopologyDisabled:
    'Realtime sync is switched off by configuration. Unset WEBSOCKET_SYNC_ENABLED, or set it to exactly "true", and restart. Only the exact string "false" disables the lane.',
  adminDiagRemedyWithoutTopologyRedis:
    'Bind the shared Redis state the realtime lane needs — REDIS_URL on a multi-container deployment — and check that CACHE_TYPE is not selecting the memory cache, which suppresses the binding entirely. A single container needs no Redis for realtime and reports an in-process plane instead.',
  adminDiagRemedyWithoutTopologyGrpc:
    'Which setting fixes this depends on the deployment, and this server build did not report which one it is. On a single container the condition is not applicable at all — the durable backend is called in-process — and on a multi-container stack the switch is SERVICE_PROXY_TYPE rather than the URL, because the gateway reads the URL only inside the gRPC branch. Do not set SYNCING_SERVER_GRPC_URL on its own.',
  adminDiagRemedyWithoutTopologyNamespace:
    'Fix WEBSOCKET_REDIS_NAMESPACE — lowercase letters, digits, colon, underscore or hyphen, 1 to 64 characters, with no leading or trailing colon — or unset it entirely, which is the default. Use the same value on every process in the stack, and restart.',
  adminDiagRemedyWithoutTopologyEvidence:
    'This server build did not report its deployment topology, so the advice above is derived from the condition alone and not from this deployment. It may not apply here — check it before acting on it.',
  adminDiagRemedyWithoutTopologyPublicReport:
    'The server sends a sentence of its own for this condition and it is deliberately not reproduced: it is prose the server chose, and this screen and the copyable report it generates are written to be pasted in public. What is printed instead is this build’s own copy for a condition this build recognises.',
  adminDiagRedisNamespaceRemedySummary:
    'WEBSOCKET_REDIS_NAMESPACE is set to a value the gateway will not use, so it attached nothing. Fix or unset it. Restart only — no rebuild.',
  adminDiagRedisNamespaceRemedyFormat:
    'Set WEBSOCKET_REDIS_NAMESPACE to lowercase letters, digits, colon, underscore or hyphen, 1 to 64 characters, with no leading or trailing colon — or unset it entirely, which is the default and keeps today’s channel and key names.',
  adminDiagRedisNamespaceRemedyDedicated:
    'Unsetting it is safe on a Redis this deployment does not share. The namespace exists to keep two stacks on one Redis from reading each other’s channels; with a single stack there is nothing to separate.',
  adminDiagRedisNamespaceRemedyMatch:
    'Use the SAME value on every process in the stack. A gateway and a home server that disagree publish and subscribe on different channels and deliver nothing to each other, with no error on either side.',
  adminDiagRedisNamespaceRemedyIsolation:
    'The host refused to attach rather than fall back to the un-namespaced names, because that fallback would publish this stack’s events onto a sibling stack’s channels.',
  adminDiagRedisNamespaceRemedyBoot:
    'This is why the lane can read as configured while nothing is delivered: the gate’s four conditions were all met, and the host declined afterwards.',
  adminDiagConnectionTokenRemedySummary:
    'Set WEB_SOCKET_CONNECTION_TOKEN_SECRET to a strong random value. Restart only — no rebuild.',
  adminDiagConnectionTokenRemedySetSecret:
    'Set WEB_SOCKET_CONNECTION_TOKEN_SECRET to a strong random value. The gateway refuses to sign socket tickets with an empty key.',
  adminDiagConnectionTokenRemedyMatchReplicas:
    'Use the SAME value on every gateway replica that shares ticket state, or a ticket minted by one will not verify on another.',
  adminDiagConnectionTokenRemedyPresentAfterBoot:
    'The variable is set now but was not present when the container was configured — the value arrived after boot, so a restart is what applies it.',
  adminDiagConnectionTokenRemedyMissing: 'The variable is not set.',
  adminDiagTicketRemedyOrigins:
    'No request origin is permitted, so the handshake is refused before it starts. Restart only — no rebuild.',
  adminDiagTicketRemedyOriginsStep1:
    'Set WEBSOCKET_SYNC_ALLOWED_ORIGINS to the exact origins clients connect from, or set PUBLIC_URL and let the same-origin entry be derived from it.',
  adminDiagTicketRemedyOriginsStep2:
    'An explicit list is strict: one unsafe member fails startup rather than being skipped.',
  adminDiagTicketRemedyOriginsStep3: 'Restart the container, then re-run the checks on this page.',
  adminDiagTicketRemedyOriginsReason1:
    'WEBSOCKET_SYNC_ALLOWED_ORIGINS is set, so the list is present but resolved to nothing usable.',
  adminDiagTicketRemedyOriginsReason2: 'WEBSOCKET_SYNC_ALLOWED_ORIGINS is not set.',
  adminDiagTicketRemedyOriginsReason3:
    'PUBLIC_URL is set, so a same-origin entry should have been derived — a malformed or non-network URL yields an empty list instead of an error.',
  adminDiagTicketRemedyOriginsReason4: 'PUBLIC_URL is not set, so nothing could be derived from it either.',
  adminDiagTicketRemedyOriginsReason5: 'The deployment topology was not reported, so only the generic advice applies.',
  adminDiagTicketRemedyRedis:
    'Redis is bound but not answering. This is an infrastructure fault, not a missing setting — nothing in the gateway configuration fixes it.',
  adminDiagTicketRemedyRedisStep1:
    'Check that the Redis this gateway points at is up and reachable from the gateway container.',
  adminDiagTicketRemedyRedisStep2:
    'The gateway retries on its own with a bounded backoff, so this clears without a restart once Redis answers.',
  adminDiagTicketRemedyRedisReason1: 'The gate passed, so Redis is configured; the store itself is not responding.',
  adminDiagTicketRemedyAuth:
    'The session-revalidation adapter is not ready. On this gateway that means AUTH_JWT_SECRET is empty. Restart only — no rebuild.',
  adminDiagTicketRemedyAuthStep1:
    'Set AUTH_JWT_SECRET, and set it to the SAME value the auth server uses. A session token signed by one and verified by the other must agree on the key.',
  adminDiagTicketRemedyAuthStep2:
    'This is not the durable backend and not the connection-token secret: those are separate variables with separate conditions. Every socket capability rests on this one, because each command revalidates the session before it runs.',
  adminDiagTicketRemedyAuthReason1:
    'AUTH_JWT_SECRET is set now but the adapter still reports the session plane unready — confirm the value reached this process, and that it is not whitespace.',
  adminDiagTicketRemedyAuthReason2: 'AUTH_JWT_SECRET is not set on this deployment.',
  adminDiagTicketRemedyAuthReason3:
    'This is independent of the durable backend: an unbound gRPC proxy withholds SYNC_ITEMS only, whereas this closes the lane outright.',
  adminDiagTicketRemedyInvites:
    'The durable invite-event store is not answering. This withholds INVITE_EVENTS only; the socket and every other capability stay up.',
  adminDiagTicketRemedyInvitesStep2:
    'Do not restart on this alone. It clears by itself when Redis answers, and a restart costs every live socket for a condition that no longer closes the lane.',
  adminDiagTicketRemedyInvitesStep3:
    'While it persists, invitations are delivered by the ordinary HTTP polling path instead of being pushed.',
  adminDiagTicketRemedyInvitesReason1:
    'The gate passed, so Redis is configured; the invite store itself is not responding.',
  adminDiagTicketRemedyInvitesReason2:
    'This reason was removed from the lane conjunction precisely because gating the whole socket on it turned a brief reconnect into an HTTP-only session.',
  adminDiagTicketRemedyBackend:
    'The durable syncing backend is configured but not reachable. Check the backend, not the gateway.',
  adminDiagTicketRemedyBackendStep1:
    'Check that the syncing server is up and that its gRPC listener is reachable from the gateway.',
  adminDiagTicketRemedyBackendStep2:
    'If the gateway and the syncing server disagree on SYNCING_SERVER_INTERNAL_GRPC_AUTH_SECRET, or either side has one shorter than 32 bytes, the backend never reports ready even while the connection succeeds.',
  adminDiagTicketRemedyBackendReason1: 'The boot gate passed, so a proxy is bound; readiness is what is failing.',
  adminDiagTicketRemedyStoppingReason1: 'This clears by itself once the process finishes restarting.',
  adminDiagTicketRemedyBoot:
    'The lane was never composed at boot. The unmet boot-gate conditions are the real finding.',
  adminDiagTicketRemedyBootStep1:
    'Work through the Boot gate section — this reason is a consequence of those, not a separate problem.',
  adminDiagTicketRemedyBootReason1: 'A live refusal on top of an unmet gate restates the gate.',
  adminDiagTicketRemedySwitch:
    'Realtime sync is switched off by configuration. Remove the switch. Restart only — no rebuild.',
  adminDiagTicketRemedySwitchStep:
    'Unset WEBSOCKET_SYNC_ENABLED, or set it to exactly "true". Only the exact string "false" disables the lane; any other value makes the gateway refuse to start, so it cannot be the cause here.',
  adminDiagTicketRemedySwitchReason:
    'WEBSOCKET_SYNC_ENABLED is set to "false". This is a deliberate kill switch, not a misconfiguration — someone turned the lane off.',
  adminDiagTicketRemedySwitchChanged:
    'WEBSOCKET_SYNC_ENABLED currently reads as "{{setting}}", which does not match the boot-time observation. The value changed after the container started; the restart is what will apply it.',
  adminDiagSocketDescCount: 'Capability entries advertised',
  adminDiagSocketDescCountNote:
    'What the capability descriptor offers. An EMPTY list is conclusive in the bad direction: the transport reads this before it will attempt a socket at all, so an empty list means no client on this deployment ever tries, and the fallback reason above reads capability-unavailable. A non-empty list is necessary and not sufficient, which is why it is reported as undetermined.',
  adminDiagSocketDescId: 'Socket capability id',
  adminDiagSocketDescIdNote:
    'The id the transport looks for. Admitted against the one value this build knows, so an entry a newer gateway adds is refused rather than printed.',
  adminDiagSocketDescVersion: 'Protocol version advertised',
  adminDiagSocketDescVersionNote:
    'The version in the descriptor. Read against the protocol version the server reports in the block above: a disagreement between the two is a gateway and an api-gateway from different builds.',
  adminDiagSocketDescEndpoint: 'Socket endpoint advertised',
  adminDiagSocketDescEndpointNote:
    'A compile-time constant of the gateway, not a configured address, which is why it can be printed at all. Admitted against this build’s own value: an endpoint the descriptor reported that does not match is refused rather than echoed.',
  adminDiagSocketDescriptorHeading: 'Advertised socket capability',
  adminDiagSocketDescriptorDescription:
    'The descriptor a client reads before it attempts a socket. It is in the diagnostics payload and was rendered nowhere until now, which left "the client never tried" looking exactly like "the socket failed".',
  adminDiagSocketDescriptorObserved: 'that the gateway advertises at least one capability entry',
  adminDiagSocketDescriptorClaim: 'that a client can open and authenticate a socket',
  adminDiagSocketRefusalCount: 'Live refusal reasons reported',
  adminDiagSocketRefusalCountNote:
    'How many reasons the gateway gives for refusing a ticket at the moment the diagnostics were captured. Zero is informational rather than healthy: a gateway with nothing to refuse and a gateway nobody asked look identical from here, and the ticket-minting row above is the one that carries that verdict.',
  adminDiagSocketRefusalHeading: 'Live refusals',
  adminDiagSocketRefusalDescription1:
    'What the gateway says when asked for a ticket right now. The lane itself did not come up on this deployment, so any live reason restates the boot gate above rather than adding to it, and none is reported here.',
  adminDiagSocketRefusalDescription2:
    'What the gateway says when asked for a ticket right now. These are reported only because the lane DID come up, which makes each one an independent fault rather than an echo of a condition already named above.',
  adminDiagSocketRefusalObserved: 'that the gateway named a refusal reason outside the closed set this build knows',
  adminDiagSocketRefusalClaim: 'what that reason refuses, or for how long',
  adminDiagSocketRefusalUnknownTitle: 'The gateway reported a refusal reason this client build does not recognise',
  adminDiagSocketRefusalKnownTitle: 'The gateway is refusing tickets, and named why',
  adminDiagSocketRefusalUnknownDetail:
    'The reason is outside the closed set this build knows, so it is refused rather than paraphrased and no verdict is claimed from it. The reason itself is not echoed; a client update restores the explanation.',
  adminDiagSocketRefusalKnownDetail:
    'The boot gate passed and the gateway is still refusing. That makes this an independent fault rather than a restatement of the gate, which is why it is reported at all — a live reason printed on top of an unmet gate is the same problem twice.',
  adminDiagSocketFilesAdvert: 'FILES_V1 at the boot gate',
  adminDiagSocketFilesAdvertNote:
    'A sub-gate of its own: the file transport can be waived at boot while every other operation is offered. Withheld, file uploads and downloads use ordinary HTTP requests — slower, and no other symptom — which is why this is a degradation rather than an outage. What this client actually negotiated is the FILES_V1 row in the capabilities block.',
  adminDiagSocketFilesCondition: 'FILES_V1 unmet condition',
  adminDiagSocketFilesConditionNote:
    'Which precondition the composition found missing. FILES_INTERNAL_URL covers the whole internal-URL group, because any one of them satisfies the requirement; TRANSPORT_CONSTRUCTION is the residual case where every value was present and the adapter still threw, and its thrown message stays in the boot log because it can embed the resolved files-service address.',
  adminDiagSocketFilesHeading: 'FILES_V1 sub-gate',
  adminDiagSocketFilesDescription:
    'The file transport has its own boot condition, so it can be withheld while the rest of the socket is healthy. Kept as its own block because its causes are different variables from the lane’s and from note syncing’s.',
  adminDiagSocketFilesObserved: 'that the boot gate advertised the realtime file transport',
  adminDiagSocketFilesClaim: 'that this client’s socket negotiated FILES_V1',
  adminDiagSocketFilesAdvertised: 'Advertised',
  adminDiagSocketFilesWithheld: 'Withheld',
  adminDiagSocketFilesNoCondition:
    'The sub-gate reports FILES_V1 as advertised, so there is no unmet condition for it to name.',
  adminDiagCapabilitySync: 'SYNC_ITEMS — note syncing',
  adminDiagCapabilityLiveEditing: 'AUTHORIZE_COLLABORATION — live editing',
  adminDiagCapabilityControlPlane: 'API_RPC — control-plane reads',
  adminDiagCapabilityAssistant: 'STREAM_ASSISTANT — assistant streaming',
  adminDiagCapabilityInvitations: 'INVITE_EVENTS — pushed invitations',
  adminDiagCapabilityFiles: 'FILES_V1 — file transfers',
  adminDiagCapabilityStateActive: 'Active',
  adminDiagCapabilityStateNotNegotiated: 'Not negotiated',
  adminDiagCapabilityStateClientGap: 'Unavailable in this client',
  adminDiagCapabilityStateRecognizedOnly: 'Recognized only',
  adminDiagCapabilityStateUnknown: 'Unknown',
  adminDiagCapabilityNoteRecognizedNegotiated:
    'Negotiated, but this client only tolerates it at the handshake — it has no handler, so the lane carries nothing and its traffic stays on HTTP. Recognising it is what stops the advertisement dropping the whole socket.',
  adminDiagCapabilityNoteRecognizedIdle:
    'This client tolerates this operation at the handshake but has no handler for it, so it carries nothing. Not a misconfiguration — it needs a client change.',
  adminDiagCapabilityNoteActive: 'Negotiated on the live socket and carrying traffic.',
  adminDiagCapabilityNoteClientGap:
    'The server build supports this operation but this client build does not implement it, so it will never be used no matter how the server is configured. This is a client gap, not a misconfiguration.',
  adminDiagCapabilityNoteNotOffered:
    'This client implements the operation but the server build does not advertise it. The server is likely older than the client.',
  adminDiagCapabilityNoteNoSocket:
    'Both sides support this operation, but no socket is negotiated right now so it cannot be confirmed. It falls back to HTTP.',
  adminDiagCapabilityNoteNotNegotiated:
    'Both sides support this operation and a socket IS live, but it was not offered at authentication — the adapter behind it did not compose at boot.',
  adminDiagCapabilityServerCannotOffer:
    'The gateway reports that it could not advertise this operation at all, which is the server-side half of the same fact: the adapter behind it did not compose at boot, and the boot gate block says which condition declined it.',
  adminDiagCapabilityServerCanOffer:
    'The gateway reports that it CAN advertise this operation, so the gap is in this socket’s own handshake rather than in the server’s composition — a client that connected before the adapter was ready keeps the handshake it was given until it reconnects.',
  adminDiagCapabilityStandby:
    'This tab is standing by for another tab of the account, so it has no socket of its own and negotiated no operation. The tab that holds the socket is the one this row can be read in.',
  adminDiagCapabilityStandbyNote:
    'Whether this operation was negotiated is a fact about a handshake, and this tab made none.',
  adminDiagCapabilityNotReadNote:
    'Neither this client’s handshake nor the server’s operation list was read, so nothing is known about this operation. Not negotiated, and not reported, are different answers.',
  adminDiagCapabilityProtocolVersion: 'Protocol version the server reports',
  adminDiagCapabilityProtocolVersionNote:
    'The handshake protocol version this server build speaks. Context for a client and server that disagree about an operation; it is not a verdict on its own.',
  adminDiagCapabilityServerCount: 'Operations this server advertises',
  adminDiagCapabilityServerCountNote:
    'How many operations the server build knows how to negotiate, which is a property of the BUILD and not of its configuration. An operation missing from this list is never fixed by a setting.',
  adminDiagCapabilityUnknownCount: 'Operations this build does not recognise',
  adminDiagCapabilityUnknownCountNote:
    'Operations either side named that this client build has no handler for. COUNTED here AND counted in the finding below — the names are never printed anywhere on this screen. This row used to say they were named below, on the grounds that a remedy is screen-only and already redacted, and a live probe falsified both halves: the redaction is a denylist, so it withheld an address-shaped operation name and printed an opaque one verbatim, and the remedy is not screen-only either — it reaches the copyable report, which exists to be pasted into an issue. An operation name is a string the SERVER chose; the only ones this pane prints are the ones this build itself declares, and the finding lists those beside the count so you can tell which side the gap is on. Recognising an operation at the handshake is what stops its advertisement dropping the WHOLE socket, so this count is worth watching even while each individual lane is merely absent.',
  adminDiagCapabilityGapTitle: 'The server can negotiate operations this client build cannot consume',
  adminDiagCapabilityGapDetail:
    'The server advertises them and this client has no handler, so they will never be used however the server is configured. Nothing on the server fixes this — it needs a client release. The remedy below COUNTS them rather than naming them, and lists the operations this build does declare instead: an operation name is a string the server chose, and this screen — remedy included — is written to be pasted into an issue. Read the two together and the count tells you which side the gap is on, which the bare name of a lane you have never heard of does not.',
  adminDiagCapabilityUnconsumedTitle: 'An operation is negotiated and carries nothing',
  adminDiagCapabilityUnconsumedDetail:
    'This client tolerates the operation at the handshake, which is what stops its advertisement costing the entire socket, but it has no handler for it — so the lane appears in a healthy handshake and its traffic stays on HTTP. It is the single row an operator is most likely to misread as working, and it needs a client change rather than configuration.',
  adminDiagCapabilityHeading: 'Negotiated capabilities',
  adminDiagCapabilityDescription:
    'Every operation either side knows about, and what happened to it on THIS client’s socket. The one direct measurement of the gate’s decisions: a server that intended to offer an operation and a socket that actually carries it are different facts, and this block holds the second.',
  adminDiagSyncItemsUnknownCauseNote:
    'The server named a cause outside the closed set this build knows, so it is refused rather than paraphrased as one this build does know. The state above is the server’s own verdict and still stands.',
  adminDiagSyncItemsObserved: 'that the gate read the handshake’s own readiness predicate and it answered ready',
  adminDiagSyncItemsClaim: 'that this client’s socket negotiated SYNC_ITEMS',
  adminDiagSyncItemsLaneUnmetTitle: 'SYNC_ITEMS is withheld because the socket lane itself did not come up',
  adminDiagSyncItemsLaneUnmetDetail:
    'Nothing is negotiated over a socket that never opens, so this is a consequence of the unmet boot conditions on this screen rather than an independent problem — fix those and it clears with them. Note syncing is on HTTP in the meantime, and so is everything else.',
  adminDiagSyncItemsLaneMissingTitle: 'A gateway is attached but it was given no sync lane',
  adminDiagSyncItemsLaneMissingDetail:
    'The socket accepts clients and then negotiates nothing at all — not note syncing, not collaboration, not API RPC — because the lane object the handshake reads its operations from was never built. Tickets still mint, so this looks healthy from every other panel. The unmet conditions in this report name why the lane was not built.',
  adminDiagSyncItemsBackendUnboundTitle: 'SYNC_ITEMS is withheld because no durable command port is bound',
  adminDiagSyncItemsBackendUnboundDetail:
    'The handshake offers note syncing only when a durable backend exists to carry the commands, and this deployment bound none. This is NOT the under-length-secret case: nothing here is about SYNCING_SERVER_INTERNAL_GRPC_AUTH_SECRET, because there is no bound port for a secret to authenticate. The condition is named in the list on this screen, and the fix printed beside it there is the one written for THIS deployment’s topology — which is not always the fix the condition’s own name suggests. The socket stays up and keeps carrying everything else.',
  adminDiagSyncItemsBackendNotReadyTitle:
    'SYNC_ITEMS is withheld: the durable command port FAILED the handshake’s readiness check',
  adminDiagSyncItemsBackendNotReadyDetail:
    'This is the state no condition list can show you. A port is bound, so nothing reads as unmet, and the socket still refuses to offer note syncing — notes sync over HTTP while collaboration, API RPC, invite events and files stay realtime, which is exactly why every other panel looks healthy. A deployment with no durable port at all reports a different cause with a different fix, so this one is about a port that exists and refuses: for the gRPC port the check needs SYNCING_SERVER_INTERNAL_GRPC_AUTH_SECRET at least 32 bytes long and identical on the syncing server, and a bound proxy is not evidence of that. The gate reports only the single boolean the handshake computes, so it names the term you can act on rather than guessing which one failed.',
  adminDiagSyncItemsNeverProbedTitle: 'This server recorded no reading of the handshake predicate',
  adminDiagSyncItemsNeverProbedDetail:
    'The gate cannot say whether SYNC_ITEMS is offered, so this screen does not guess: it is neither a healthy lane nor a withheld operation. Two things report exactly this: a host built before the gate took its own reading, and a current host whose realtime gateway FAILED TO ATTACH — the reading is taken after the attach returns, so a gateway that threw leaves it unread. Check the realtime rows on this screen for which of the two you are looking at. Either way the Capabilities section is the measurement to use: what this client actually negotiated is observed here and needs no server call.',
  adminDiagSyncItemsProbeFailedTitle: 'The readiness check threw while the gate was reading it',
  adminDiagSyncItemsProbeFailedDetail:
    'The server asked the durable backend whether it was ready and the question itself failed, so the answer is unknown rather than no. The thrown message is deliberately not sent here because it can embed a resolved service address; the gateway’s boot log carries it. Meanwhile the Capabilities section — what this client negotiated — is a direct measurement that does not depend on this reading.',
  adminDiagSyncItemsGateUnrecordedTitle:
    'The boot gate has not been recorded, so there is no lane to read the verdict from',
  adminDiagSyncItemsGateUnrecordedDetail:
    'The server answered while it was still starting, or this build never wired the recorder. Nothing about SYNC_ITEMS can be confirmed yet; reload in a moment. If it persists well past startup then the recorder is not wired in this build, which an upgrade fixes rather than any setting.',
  adminDiagSyncItemsNotReadTitle: 'The SYNC_ITEMS verdict was not read from the server',
  adminDiagSyncItemsNotReadDetail:
    'No diagnostics answer has been read, so there is no verdict to show. This is not a finding about note syncing: the transport verdict on this screen is measured by this client and still stands.',
  adminDiagSyncItemsNotReportedTitle: 'This server build does not report the SYNC_ITEMS verdict',
  adminDiagSyncItemsNotReportedDetail:
    'The running server predates the three-state verdict and sends only a single boolean. That boolean was derived on those builds from whether a proxy OBJECT had been constructed, not from the predicate the handshake asks — a deployment with the proxy bound and a short or missing internal secret got a green claim over a socket that withheld the operation — so this panel will not repeat it. Nothing here says note syncing is broken; it says this build cannot tell you. The Capabilities section measures what this client actually negotiated and needs no server call, and a server upgrade restores the verdict.',
  adminDiagSyncItemsUnknownStateTitle: 'The server reported a SYNC_ITEMS state this client build does not recognise',
  adminDiagSyncItemsUnknownStateDetail:
    'The server is newer than this client and named a state outside the closed set this build knows, so the panel will not map it onto one of the three it does know. Update the client to read this server’s verdict; until then the Capabilities section is the measurement that does not depend on it.',
  adminDiagSyncItemsUnknownCauseTitle: 'The server named a SYNC_ITEMS cause this client build does not recognise',
  adminDiagSyncItemsUnknownCauseDetail:
    'The state above is the server’s own verdict and stands. The reason it gave is outside the closed set this build knows, so the panel will not paraphrase it as one it does know; any server-reported fix below is printed as sent, with addresses redacted. Updating the client restores the explanation.',
  adminDiagSyncItemsMissingCauseTitle: 'The server reported this SYNC_ITEMS state without naming a cause',
  adminDiagSyncItemsMissingCauseDetail:
    'The state above is the server’s own verdict and stands, but it arrived with no reason attached, so this build cannot say why. The gate’s condition list and the Capabilities section are what is left to narrow it.',
  adminDiagSyncItemsReadyTitle: 'SYNC_ITEMS is advertised on the socket',
  adminDiagSyncItemsReadyDetail:
    'The gate read the handshake’s own predicate on the lane the gateway was handed, and it answered ready — so note syncing is offered over the socket rather than falling back to HTTP.',
  adminDiagSyncItemsHeading: 'SYNC_ITEMS — note syncing over the socket',
  adminDiagSyncItemsBlockDetail:
    'Its own block because it is its own decision: the socket can be perfectly healthy and carrying collaboration, API RPC, invite events and files while note syncing falls back to HTTP. The verdict is read whole from the gate — three states, a closed cause and the raw predicate reading — and never derived from the older advertised boolean, which reported a constructed proxy object rather than a ready backend.',
  adminDiagSyncItemsSocketLabel: 'SYNC_ITEMS on the socket',
  adminDiagSyncItemsCauseLabel: 'Why, as the gate names it',
  adminDiagSyncItemsNoWithholding:
    'The gate reports SYNC_ITEMS as ADVERTISED, so there is no withholding for it to give a cause for.',
  adminDiagSyncItemsProbeLabel: 'Handshake predicate reading',
  adminDiagSyncItemsProbeNote:
    'The raw reading the gate took of the predicate the handshake itself asks, which is what lets "unknown" be told apart from "no". NEVER_PROBED is a host that took no reading; PROBE_FAILED is the question itself throwing, and the thrown message is deliberately not sent here because it can embed a resolved service address. Neither is a withheld operation.',
  adminDiagSyncItemsStructuredLabel: 'Server reports the structured verdict',
  adminDiagSyncItemsStructuredNote:
    'Whether the running server sends the three-state verdict at all. A server that does not sends only a single boolean, and this panel will NOT fall back to it: that boolean was derived from whether a proxy object had been constructed, not from the predicate the handshake asks, so it read green over sockets that withheld the operation. The capability rows below measure what this client actually negotiated and need no server call.',
  adminDiagSyncItemsServerReports: 'The server reports: {{remedy}}',
  adminDiagLaneConditionSecret:
    'WEB_SOCKET_CONNECTION_TOKEN_SECRET was not set when the container was configured, so the gateway signs no socket tickets and the lane is closed outright — every request is an HTTP request. It must be the same value on every replica that shares ticket state.',
  adminDiagLaneConditionDisabled:
    'WEBSOCKET_SYNC_ENABLED reads the exact string "false", which is the only value that disables the lane. This is a kill switch somebody set rather than a misconfiguration.',
  adminDiagLaneConditionRedis:
    'No shared Redis state was bound — REDIS_URL is what binds it on a multi-container deployment, and CACHE_TYPE=memory suppresses the binding whatever REDIS_URL says — so the ticket, lease and socket-budget state several gateway replicas would share has nowhere to live and the lane is closed. A single container needs none of it and reports an in-process plane instead.',
  adminDiagLaneConditionGrpc:
    'No durable gRPC syncing backend is bound, which withholds SYNC_ITEMS only: the socket stays up and keeps carrying collaboration, API RPC, invite events and files while notes sync over HTTP. The switch is SERVICE_PROXY_TYPE rather than SYNCING_SERVER_GRPC_URL — the gateway reads that URL only inside the gRPC branch — and on a single container the condition does not apply at all. The WebSocket section carries the fix for this deployment.',
  adminDiagLaneConditionNamespace:
    'WEBSOCKET_REDIS_NAMESPACE is set to a value the gateway will not use, so the host refused to attach rather than publish this stack’s events onto a sibling stack’s un-namespaced channels. Tickets can mint while nothing is ever delivered.',
  adminDiagLaneConditionInternalUrl:
    'No internal files-service URL was configured. FILES_INTERNAL_URL covers that whole group of variables, because any one of them satisfies the requirement. File uploads and downloads use ordinary HTTP requests instead — slower, with no other symptom.',
  adminDiagLaneConditionJwt:
    'AUTH_JWT_SECRET was absent when the file transport was composed, so the transport was waived and file transfers use ordinary HTTP requests. That same key gates every other socket capability as well, so read the lane conditions with this.',
  adminDiagLaneConditionValet:
    'VALET_TOKEN_SECRET was absent, so the file transport had nothing to sign valet tokens with and was waived. File transfers use ordinary HTTP requests.',
  adminDiagLaneConditionAdapter:
    'Every value was present and the adapter still threw, so file transfers use ordinary HTTP requests. The thrown message stays in the boot log on purpose — it can embed the resolved files-service address — so the log is where that one is read.',
  adminDiagLaneConditionFilesTitle: 'FILES_V1 not advertised ({{condition}})',
  adminDiagLaneConditionFilesUnknown: 'a condition this build does not recognise',
  adminDiagLaneConditionFilesSectionTitle: 'The realtime file transport was waived at boot',
  adminDiagLaneConditionFilesUnknownDetail:
    "File transfers use ordinary HTTP requests. The condition the gate named is outside the closed set this build knows, so it is not echoed and neither is the server's advice for it: both are text the server chose, and this screen is written to be pasted into an issue. A client update restores the explanation. This build knows {{codes}}.",
  adminDiagLaneConditionBootUnknownOne: 'The gate reports {{total}} unmet condition this build cannot explain',
  adminDiagLaneConditionBootUnknownMany: 'The gate reports {{total}} unmet conditions this build cannot explain',
  adminDiagLaneConditionBootUnknownDetail:
    "The server named a condition outside the closed set this build knows, so it is counted and never echoed — neither the code nor the server's own advice for it, because both are text the server chose and this screen is written to be pasted into an issue. There IS something unmet, and it is this client that cannot explain it rather than the deployment that failed to say: a client update restores the explanation, and the server's boot log names the condition in the meantime. This build knows {{codes}}.",
  adminDiagLaneConditionRefusalUnknownOne: 'The gateway reports {{total}} refusal reason this build cannot explain',
  adminDiagLaneConditionRefusalUnknownMany: 'The gateway reports {{total}} refusal reasons this build cannot explain',
  adminDiagLaneConditionRefusalUnknownDetail:
    'The gateway is refusing tickets for a reason outside the closed set this build knows, so it is counted and never echoed: the reason is text the server chose, and this screen is written to be pasted into an issue. A client update restores the explanation. This build knows {{codes}}.',
  adminDiagLaneFindingUnconfigured: 'The sync lane was never composed at boot — see the gate conditions above.',
  adminDiagLaneFindingStopping: 'The gateway is shutting down and is refusing new tickets. Expected during a restart.',
  adminDiagLaneFindingDisabled: 'WEBSOCKET_SYNC_ENABLED is set to the exact string "false".',
  adminDiagLaneFindingOrigins:
    'No request origin is permitted. Set WEBSOCKET_SYNC_ALLOWED_ORIGINS, or PUBLIC_URL so same-origin is derived.',
  adminDiagLaneFindingTickets: 'The shared ticket store is not answering. Redis is bound but unhealthy.',
  adminDiagLaneFindingLeases: 'The shared command-lease store is not answering. Redis is bound but unhealthy.',
  adminDiagLaneFindingBudget: 'The shared socket-budget store is not answering. Redis is bound but unhealthy.',
  adminDiagLaneFindingAuthorization: 'The collaboration authorization adapter is not ready.',
  adminDiagLaneFindingBackend: 'The durable syncing backend is not reachable over gRPC.',
  adminDiagLaneFindingInvites: 'The durable invite-event store is not answering. Redis is bound but unhealthy.',
  adminDiagLaneFindingBootMissingTitle: 'The boot gate has not been recorded',
  adminDiagLaneFindingBootMissingDetail:
    'The server answered but has no record of the sync gate decision — it is still starting, or this build does not record it. The conditions below cannot be trusted yet; reload in a moment.',
  adminDiagLaneFindingGatewayMissingTitle: 'The lane is enabled but no attached gateway was recorded',
  adminDiagLaneFindingGatewayMissingDetail:
    'The boot gate built the sync lane and the host recorded no successful gateway attach. On a current server build that combination means the host declined to attach AFTER the gate passed — an invalid WEBSOCKET_REDIS_NAMESPACE does exactly this, closing the push bridge rather than publishing on a sibling stack’s channels — so tickets mint while nothing is ever delivered. On a server older than the attach-outcome record the field is never set and this line only means it was not reported.',
  adminDiagLaneFindingPushMissingTitle: 'The socket is attached with no push bridge',
  adminDiagLaneFindingPushMissingDetail:
    'The lane accepts clients, but nothing carries server-side change notifications to them, so a save on one device never reaches another until that device syncs on its own. This is a misconfiguration rather than a topology: a process that was asked for a Redis-backed plane without a reachable Redis host. A deployment that simply has no Redis reports an in-process bridge instead and is healthy, and a multi-container one reports redis — only "none" is a fault. The other way to reach it is a server build older than the in-process plane, which an upgrade fixes rather than any setting.',
  adminDiagLaneFindingClientGapTitle:
    'This client does not implement {{missing}} of the {{total}} operations this server advertises',
  adminDiagLaneFindingClientGapDetail:
    'The server build can negotiate them and this client build has no handler, so they will never be used however the server is configured. Nothing on the server fixes this — it needs a client change. They are counted rather than named on purpose: an operation name arrives over the wire and this screen is written to be pasted into an issue, so the only names printed anywhere on it are the ones this build itself declares — {{operations}}. Read the two together: an operation missing from that list and present in the count is a client gap, and the count is how many.',
  adminDiagLaneFindingRecognizedOnlyTitle: '{{operations}} is advertised but carries nothing',
  adminDiagLaneFindingRecognizedOnlyDetail:
    'This client recognises the operation at the handshake so the advertisement does not cost the socket, but it has no handler, so that traffic stays on HTTP. It needs a client change, not server configuration.',
  adminDiagLaneReadAuthTitle: 'The diagnostics request was not authenticated (401)',
  adminDiagLaneReadAuthDetail:
    'The server rejected the request before it reached any role check, so this is NOT an admin-role problem — this endpoint answers 403 for that, and it answered 401. Reload the page; if that does not clear it, sign out and back in. One mechanism worth knowing on this deployment: an admin request can travel over the websocket API_RPC lane, and that lane carries a session credential captured once when the socket ticket was minted and never refreshed afterwards, so a session renewed since the socket connected can be refused there while plain HTTP requests still succeed. Reconnecting the socket, or a reload, re-mints it.',
  adminDiagLaneReadForbiddenTitle: 'The diagnostics request was refused (403)',
  adminDiagLaneReadForbiddenDetail:
    'The request WAS authenticated and was then refused on authorization: this endpoint requires the admin role and this session does not carry it. Grant the role to the account, then sign out and back in so a new session picks it up — an existing session keeps the roles it was issued with.',
  adminDiagLaneReadMissingTitle: 'This server build has no diagnostics endpoint (404)',
  adminDiagLaneReadMissingDetail:
    'The running build predates /v1/admin/sync-diagnostics. No configuration change reaches this one; deploy a build that includes the endpoint. The deployment identity on this screen says which build is actually live.',
  adminDiagLaneReadStatusTitle: 'The diagnostics endpoint answered {{status}}',
  adminDiagLaneReadStatusDetail:
    'The request reached the server and came back without a diagnosis, so none of the server-reported sections could be filled in. That is a fault in answering this request; it is not a report about the socket lane. The gateway log for the request is the next place to look.',
  adminDiagLaneReadUnreachableTitle: 'The diagnostics endpoint could not be reached',
  adminDiagLaneReadUnreachableDetail:
    'The request never completed, so none of the server-reported sections could be filled in. That is a reachability problem between this client and the server — an offline client, a proxy in the way, or a server that is not running — and it says nothing about the socket lane.',
  adminDiagLaneReadError:
    'Diagnostics could not be READ from the server, so nothing the server reports is known here. This is not a finding about the socket: the transport verdict on this screen ({{transport}}) is measured by this client, needs no server call, and still stands.',
  adminDiagLaneUnread: 'Diagnostics have not been read from the server yet.',
  adminDiagLaneReady: 'The realtime sync lane is fully configured and available.',
  adminDiagLaneConfigured: 'The server built the realtime sync lane with nothing unmet.',
  adminDiagLaneStandby: 'This tab is standing by on HTTP for the tab of this account that holds the socket.',
  adminDiagLaneConnecting: 'This tab is connecting to it and is not on it yet.',
  adminDiagLaneOffSocket: 'This tab is not on it: the WebSocket section says what stops the socket.',
  adminDiagLaneWithheld:
    'The realtime lane is up, but SYNC_ITEMS is not advertised — note syncing is on HTTP while everything else uses the socket.',
  adminDiagLaneHttp: 'Everything is running over HTTP because the realtime sync lane is unavailable.',
  adminDiagLaneUnavailable: 'The realtime sync lane is unavailable on the server.',
  adminDiagLaneGaps: 'The realtime sync lane is available, with gaps.',
  adminDiagUiRefreshReadings: 'Refresh section readings',
  adminDiagUiRunSection: 'Run section checks',
  adminDiagUiWrites: 'writes',
  adminDiagUiLive: 'live',
  adminDiagUiReadOnly: 'read-only',
  adminDiagUiCancelCheck: 'Cancel this check',
  adminDiagUiRunningCheck: 'Running…',
  adminDiagUiRunCheck: 'Run this check',
  adminDiagUiRerunCheck: 'Re-run this check',
  adminDiagUiWhatItDoes: 'What it does: {{detail}}',
  adminDiagUiCopySummary: 'Copy summary',
  adminDiagUiSummaryCopied: 'Summary copied',
  adminDiagUiCopyReport: 'Copy whole report',
  adminDiagUiReportCopied: 'Report copied',
  adminDiagUiSummaryLabel: 'Diagnostics summary',
  adminDiagUiReportLabel: 'Diagnostics report',
  adminDiagUiStatusOk: 'OK',
  adminDiagUiStatusDegraded: 'Degraded',
  adminDiagUiStatusBroken: 'Not working',
  adminDiagUiStatusUnknown: 'Unknown',
  adminDiagUiStatusUntested: 'Not tested',
  adminDiagUiStatusNa: 'N/A',
  adminDiagUiStatusInfo: 'Info',
  adminDiagUiTransportConnecting: 'Connecting',
  adminDiagUiTransportAuthenticating: 'Authenticating',
  adminDiagUiTransportDegraded: 'WebSocket (degraded)',
  adminDiagUiTransportFallback: 'HTTP (fell back)',
  adminDiagUiTransportReconnecting: 'Reconnecting',
  adminDiagUiTransportStandby: 'HTTP (standing by)',
  adminDiagUiTransportReason: 'Reported reason: {{reason}}.',
  adminDiagUiReadingsRefreshed: 'Section readings refreshed.',
  adminDiagUiReadingsTimedOut: 'Section readings timed out. Unfinished results were discarded.',
  adminDiagUiMissingEndpoint: 'This server build does not have the sync diagnostics endpoint yet.',
  adminDiagUiEndpointStatus: 'The server answered {{status}} for the diagnostics endpoint.',
  adminDiagUiEndpointUnreachable: 'Could not reach the sync diagnostics endpoint.',
  adminDiagUiGenericAdvice: 'Generic advice',
  adminDiagUiFullSteps: 'Why, and the full steps',
  adminDiagUiStatusLegend: 'What the statuses mean',
  adminDiagUiEvidenceAbsent:
    'Nothing was reported for this, so no verdict is claimed. An unreported field is not a negative answer.',
  adminDiagUiEvidenceUntested: 'Not tested yet: {{how}}.',
  adminDiagUiEvidenceUnknown:
    'This reads {{observed}}, which does not establish {{claim}}. Reported as undetermined rather than claiming it.',
  adminDiagUiEvidenceNecessary:
    'Indirect: this reads {{observed}}, a condition {{claim}} requires. Its failure is conclusive; its success would not have been.',
  adminDiagUiEvidenceCorrelated:
    'Indirect: this reads {{observed}}, which travels with {{claim}} without being required by it. Neither its success nor its failure establishes {{claim}}, so no verdict is claimed from it.',
  adminDiagUiEvidenceConfirmed:
    'Confirmed directly: {{what}}. On its own this row reads {{observed}}, which is necessary and would not have been enough.',
  adminDiagUiEvidenceRefuted:
    'This reads {{observed}}, and yet {{what}} did NOT hold. So the condition here is met and the fault lies past it — the row that reports that observation carries the verdict; this one claims none.',
  adminDiagUiEvidenceWitnessUntested:
    'This reads {{observed}}, which is necessary for {{claim}} and does not establish it. Not tested yet: {{how}}.',
  adminDiagUiEvidenceWitnessUnavailable:
    'This reads {{observed}}. Whether {{claim}} cannot be confirmed from here: {{how}}. No verdict is claimed, and that is not a fault.',
  adminDiagUiEvidenceRunChecks: 'run the checks on this pane',
  adminDiagUiEvidenceNoDirectReading: 'no direct observation is available',
  adminDiagBrowserObservedCrypto: 'whether crypto.subtle exists as an object on this page',
  adminDiagBrowserObservedConstructor: 'whether the {{api}} constructor exists on this page',
  adminDiagBrowserObservedIndexedDb: 'whether the indexedDB accessor exists on this page',
  adminDiagBrowserObservedTransport: 'that at least one of the Worker, WebSocket and IndexedDB constructors is absent',
  adminDiagBrowserObservedFlag: 'the browser’s own {{api}} flag',
  adminDiagBrowserObservedClipboard: 'whether navigator.clipboard.writeText exists on this page',
  adminDiagBrowserClaimCrypto: 'a cryptographic operation actually succeeding here',
  adminDiagBrowserClaimWebSocket: 'this client’s socket actually connecting',
  adminDiagBrowserClaimWorker: 'a worker actually starting',
  adminDiagBrowserClaimIndexedDb: 'a database actually opening',
  adminDiagBrowserClaimTransport: 'the socket lane being built by this client’s transport',
  adminDiagBrowserClaimNetwork: 'this deployment actually being reachable',
  adminDiagBrowserClaimCookies: 'this origin’s session cookie being stored and sent back',
  adminDiagBrowserClaimClipboard:
    'a clipboard write actually succeeding, which also needs a user gesture and permission',
  adminDiagBrowserWitnessNegotiation: 'this tab’s own socket is up and authenticated',
  adminDiagBrowserWitnessAdminRead: 'the server answered this pane’s own authenticated admin read',
  adminDiagBrowserWitnessCrypto: 'this browser hashed and round-tripped an encryption with Web Crypto just now',
  adminDiagBrowserWitnessLocalDatabase: 'this app opened and read its own local database in this browser profile',
  adminDiagBrowserRunNegotiation: 'run “This tab’s live socket” on the Checks tab, or Run all checks',
  adminDiagBrowserWitnessDeferred:
    'Another tab of this account owns the socket lane, so this tab sends over HTTP by design while that one holds the lease. Expected, and not a fault: there is no socket in THIS tab to test.',
  adminDiagBrowserEvidenceMemory:
    'This browser has no navigator.deviceMemory, so there is no figure to read. It is context only, and nothing depends on it.',
  adminDiagBrowserEvidenceReducedMotion: 'This browser has no matchMedia to ask whether reduced motion is requested.',
  adminDiagBrowserEvidenceShellWaiting:
    'This page has no service worker registration, so there is no app shell held by one and none waiting. A page served over plain HTTP from anywhere but this machine never registers one.',
  adminDiagBrowserEvidenceShellCaches:
    'This page cannot read Cache Storage — it is not a secure context, or the browser withholds it — so no app shell is cached here at all.',
  adminDiagBrowserEvidenceShellCacheBuild:
    'There is no shell cache to read here, or the code of this page was built without a revision, so whose build a cache belongs to cannot be asked.',
  adminDiagBrowserEvidenceFormFactor:
    'This browser does not implement navigator.userAgentData, which is the only place the form factor is reported. It is not inferred from a screen size.',
  adminDiagBrowserAssistantSaveFailures: 'Assistant chat save failures in this tab',
  adminDiagBrowserAssistantSaveRecoveries: 'Assistant chat save recoveries in this tab',
  adminDiagBrowserAssistantSaveUnresolved: 'Assistant chat save failure remains unresolved',
  adminDiagBrowserAssistantRecentSaveFailure: 'Most recent Assistant chat save failure',
  adminDiagBrowserAssistantRecentSaveStage: 'Most recent Assistant chat save failure stage',
  adminDiagBrowserAssistantRecentSaveCause: 'Most recent Assistant save exception category',
  adminDiagBrowserAssistantHistoryScope: 'Current account in this browser tab; closed diagnostic values only.',
  adminDiagBrowserAssistantActiveChats: 'Assistant active chats',
  adminDiagBrowserAssistantActiveChatsDetail: 'Chats currently available in history.',
  adminDiagBrowserAssistantTrashedChats: 'Assistant trashed chats',
  adminDiagBrowserAssistantTrashedChatsDetail:
    'Chats moved to Trash retain history until expiry, but do not consume active-chat budgets.',
  adminDiagBrowserAssistantDeletedMarkers: 'Assistant deleted chat markers',
  adminDiagBrowserAssistantDeletedMarkersDetail: 'Deletion markers prevent old devices from restoring deleted chats.',
  adminDiagBrowserAssistantDeletedResiduals: 'Assistant deleted residual records',
  adminDiagBrowserAssistantDeletedResidualsDetail:
    'Writer and lifecycle records remaining behind deletion markers; cleanup can reclaim these without dropping deletion protection.',
  adminDiagBrowserAssistantWriterRecords: 'Assistant writer records',
  adminDiagBrowserAssistantWriterRecordsDetail:
    'All retained per-writer records, including Trash and deleted residuals. Compare active writer records, not this total, with the active cap.',
  adminDiagBrowserAssistantLifecycleRecords: 'Assistant lifecycle records',
  adminDiagBrowserAssistantLifecycleRecordsDetail:
    'Trash and deletion lifecycle records are separate from writer records.',
  adminDiagBrowserAssistantInvalidRecords: 'Assistant invalid records',
  adminDiagBrowserAssistantInvalidRecordsDetail:
    'Authorized records that could not be parsed; no contents are exported.',
  adminDiagBrowserAssistantSerializedUnits: 'Assistant serialized storage units',
  adminDiagBrowserAssistantSerializedUnitsDetail:
    'UTF-16 code units in validated serialized records, including lifecycle and deletion markers; invalid records are counted separately. Not disk bytes.',
  adminDiagBrowserAssistantActiveWriterRecords: 'Assistant active writer records',
  adminDiagBrowserAssistantActiveWriterRecordsDetail:
    'Only records in active chats count toward the writer-record cap.',
  adminDiagBrowserAssistantActiveSerializedUnits: 'Assistant active serialized storage units',
  adminDiagBrowserAssistantActiveSerializedUnitsDetail:
    'Validated active catalog units used for admission; excludes entire trashed and deleted groups.',
  adminDiagBrowserAssistantTrashedSerializedUnits: 'Assistant trashed serialized storage units',
  adminDiagBrowserAssistantTrashedSerializedUnitsDetail: 'Retained trash history, excluded from active budgets.',
  adminDiagBrowserAssistantDeletedSerializedUnits: 'Assistant deleted serialized storage units',
  adminDiagBrowserAssistantDeletedSerializedUnitsDetail:
    'Deletion markers and any residual records, excluded from active budgets.',
  adminDiagBrowserAssistantTrashRetentionDays: 'Assistant trash retention days',
  adminDiagBrowserAssistantTrashRetentionDaysDetail:
    'Trash is eligible for permanent cleanup after this many days. Deletion markers remain to prevent resurrection.',
  adminDiagBrowserAssistantChatCountLimit: 'Assistant chat count limit',
  adminDiagBrowserAssistantChatCountLimitDetail:
    'Application active-chat count cap; Trash and permanently deleted chats are exempt.',
  adminDiagBrowserAssistantWritersPerChatLimit: 'Assistant writers per chat limit',
  adminDiagBrowserAssistantWritersPerChatLimitDetail: 'Configured per-chat writer cap.',
  adminDiagBrowserAssistantWriterRecordLimit: 'Assistant writer record limit',
  adminDiagBrowserAssistantWriterRecordLimitDetail:
    'Active writer-record cap; entire trashed and permanently deleted groups are exempt.',
  adminDiagBrowserAssistantSerializedUnitLimit: 'Assistant serialized storage unit limit',
  adminDiagBrowserAssistantSerializedUnitLimitDetail:
    'Active catalog cap in UTF-16 code units; excludes Trash and deleted groups and is distinct from browser disk quota.',
  adminDiagBrowserAssistantIndividualRecordLimit: 'Assistant individual record unit limit',
  adminDiagBrowserAssistantIndividualRecordLimitDetail: 'Maximum serialized size of one record in UTF-16 code units.',
  adminDiagBrowserAssistantHistoryDescription:
    'Observed saves for the current account in this tab only. No chat contents, identifiers, or exception text are reported. No recorded failure does not establish that a save was attempted.',
  adminDiagBrowserCspRefusalCount: 'Content-Security-Policy refusals since this page loaded',
  adminDiagBrowserCspRefusalCountDetail:
    'How many times this page’s Content-Security-Policy refused something, counted by the page itself from the moment it started. A refusal is silent everywhere but the console: the page carries on without a script that never ran, a style that never applied or a request that never left. Zero is "none observed while listening", which the row below puts a duration on — a refusal that stopped the page starting at all could not have been counted by it.',
  adminDiagBrowserCspEnforcedCount: 'Of those, enforced',
  adminDiagBrowserCspEnforcedCountDetail:
    'Refusals that actually blocked something. The rest were raised by a report-only policy, which blocks nothing and exists to preview a stricter one.',
  adminDiagBrowserCspDirective: 'Refusals under {{directive}}',
  adminDiagBrowserCspUnknownDirective: 'Refusals under other (unrecognised)',
  adminDiagBrowserCspDirectiveDetail:
    'The directive that refused, from this build’s own closed list — the part of the policy to read. What was blocked, and where it came from, is deliberately not recorded: it is an address or a fragment of code. A directive this build has no name for is counted as unrecognised and never printed.',
  adminDiagBrowserCspObservationDuration: 'This page has been counting refusals for',
  adminDiagBrowserCspObservationDurationDetail:
    'How long the count above covers. It starts when the page’s code starts and is lost on a reload, so a zero on a page loaded seconds ago establishes little, and a zero over an hour of use is a policy that fits the app.',
  adminDiagBrowserReducedMotion: 'Reduced motion requested',
  adminDiagBrowserReducedMotionDetail:
    'Whether this browser reports prefers-reduced-motion. A fact, not a fault — and worth having on the screen because it changes how the app behaves: with it on, every animation and transition is cut to nothing, so a panel that "does not slide" or a spinner that "does not spin" is the app honouring the setting. It comes from the operating system’s animation setting, and some browsers report it on for privacy reasons regardless.',
  adminDiagBrowserShellWaiting: 'An updated app shell is waiting to take over',
  adminDiagBrowserShellWaitingDetail:
    'Whether a newer service worker is installed and has not taken control. The worker is built to take over at once, so "yes" means that did not happen: this tab is still being served the previous app shell. Reloading every open tab of the app lets the new one in.',
  adminDiagBrowserShellCaches: 'App shell caches held by this browser',
  adminDiagBrowserShellCachesDetail:
    'How many of this app’s shell caches this browser holds. One per build, and the previous build’s is deleted when a new worker takes over — so one is the ordinary reading, none is a page that has not been cached yet, and more than one is an older shell that was not cleared. A count only: a cache’s name is read to recognise it and is never shown.',
  adminDiagBrowserShellCacheBuild: 'The service worker’s shell cache is this page’s build',
  adminDiagBrowserShellCacheBuildDetail:
    'Whose build the app shell cached by the service worker belongs to. "this-build" is the ordinary reading. "another-build" means the service worker in control of this page was installed by a different build and this build’s has not taken over: reload every open tab of the app, and if it reads the same afterwards use “Reload app and clear cached files” in General preferences, which clears program files only. "this-build-and-older" is an older cache that has not been cleared yet, and "none" is a page that has not been cached.',
  adminDiagBrowserPolicyDescription:
    'What this browser has refused to run or load on this page, and which copy of the app it is holding. Facts about this page that the server cannot know.',
  adminDiagBrowserBrowserEngine: 'Engine',
  adminDiagBrowserBrowserEngineDetail:
    'Derived from client hints where the browser offers them and from the user-agent string otherwise, with the iOS wrappers resolved to webkit — Chrome and Firefox on iOS are WebKit underneath, and calling either chromium would send a reader after a bug it cannot have.',
  adminDiagBrowserBrowserPlatform: 'Platform',
  adminDiagBrowserBrowserPlatformDetail:
    'A closed bucket, not the platform string. It is here because several of the rows above behave differently per platform — notably iOS, where storage eviction is far more aggressive than anywhere else.',
  adminDiagBrowserMobileFormFactor: 'Mobile form factor',
  adminDiagBrowserMobileFormFactorDetail:
    "The browser's own answer, reported only where client hints exist. Not inferred from a screen size, which would be a guess dressed up as an observation.",
  adminDiagBrowserClientHints: 'Client hints available',
  adminDiagBrowserClientHintsDetail:
    'Whether navigator.userAgentData answered. When it does not, the two buckets above come from the user-agent string instead, which is weaker — worth knowing before trusting them.',
  adminDiagBrowserIdentityDescription:
    'Enough to tell which engine this is. The user-agent string is read to derive these buckets and then discarded: it is fingerprinting material, the copyable report is written to be pasted in public, and the bucket answers every question the report needs to answer.',
  adminDiagBrowserClockOffset: 'Offset from the server clock',
  adminDiagBrowserClockOffsetDetail:
    'Measured against the instant the server stamped its own diagnostics, compared with the local clock at the moment that payload arrived rather than at render time — so this is an offset between two clocks, not the age of a cached payload. It includes one response\'s travel time, which is immaterial at this threshold. A skewed clock expires sessions and socket tickets early and otherwise presents as unexplained re-authentication. No request is made to fill this row: when the payload has not been read, it reads "not reported".',
  adminDiagBrowserClockDescription:
    'A client clock is the one browser fact that breaks authentication while every other row reads healthy. This block is filled from a timestamp the pane already has; nothing extra is requested to populate it.',
  adminDiagValueShellThisBuild: 'this-build',
  adminDiagValueShellAnotherBuild: 'another-build',
  adminDiagValueShellThisAndOlder: 'this-build-and-older',
  adminDiagValueNone: 'none',
  adminDiagValueUnknown: 'unknown',
  adminDiagBrowserClockAhead: '{{duration}} ahead of the server',
  adminDiagBrowserClockBehind: '{{duration}} behind the server',
  adminDiagBrowserClockAligned: '{{duration}} aligned',
  adminDiagBrowserWasmPresent: 'WebAssembly present',
  adminDiagBrowserWasmPresentDetail:
    'Context only, and claimed as nothing more: the row below it actually validated a module. Key derivation prefers a WebAssembly build and falls back to a slower pure-JavaScript one, so an absence here costs time rather than correctness.',
  adminDiagBrowserWasmValidate: 'WebAssembly module validation',
  adminDiagBrowserWasmValidateDetail:
    'A minimal, valid module was handed to WebAssembly.validate. A failure means key derivation takes the pure-JavaScript path: sign-in and vault unlock get noticeably slower, and nothing breaks.',
  adminDiagBrowserServiceWorkerApi: 'Service worker API',
  adminDiagBrowserServiceWorkerApiDetail:
    'Offline app shell only. Deliberately NOT a requirement for sync, and stated that way so that an operator with a broken socket does not spend an evening on this row. Registration additionally requires a secure context.',
  adminDiagBrowserServiceWorkerController: 'Service worker controlling this page',
  adminDiagBrowserServiceWorkerControllerDetail:
    'Whether this page load is being served through a worker. "not controlling" on a first load is normal. It matters when a stale worker is serving an old bundle, which presents as a client that keeps behaving like a version you no longer have deployed.',
  adminDiagBrowserServiceWorkerRegistrations: 'Service worker registrations',
  adminDiagBrowserServiceWorkerRegistrationsDetail:
    'How many registrations this origin holds. More than one is the signature of an older deployment path left behind at a different scope, which is worth knowing when a stale bundle is the complaint.',
  adminDiagBrowserNotificationPermission: 'Notification permission',
  adminDiagBrowserNotificationPermissionDetail:
    'The permission state only. Nothing in sync depends on it; it explains why a notification-based feature is silent, and "denied" cannot be undone from the page — only from the browser\'s own site settings.',
  adminDiagBrowserNetworkFlag: 'Network flag',
  adminDiagBrowserNetworkFlagDetail:
    'Asymmetric on purpose, and the clearest small example of why this pane derives verdicts from evidence. A true reading proves nothing — a captive portal and a dead server both read online — so it is reported as undetermined. A false reading means the browser has no usable interface at all, which is conclusive.',
  adminDiagBrowserPageVisibility: 'Page visibility',
  adminDiagBrowserPageVisibilityDetail:
    'Whether this tab was in the foreground when the panel read it. A hidden tab has its timers throttled, which is the ordinary explanation for sync that looks stalled in a background tab and recovers the moment it is focused.',
  adminDiagBrowserCookiesEnabled: 'Cookies enabled',
  adminDiagBrowserCookiesEnabledDetail:
    'Every web sign-in on this fork is cookie-based, so a false reading is a sign-in failure rather than a missing feature. The honest limitation, stated rather than hidden: the flag does not reflect per-site or third-party blocking, and a page cannot test that about itself — so a true reading is reported as undetermined.',
  adminDiagBrowserClipboardWrite: 'Clipboard write',
  adminDiagBrowserClipboardWriteDetail:
    "This pane's own Copy report button depends on it, and that button swallows its failure — it silently reports nothing copied. A diagnostics panel that cannot report its own broken button is the exact failure class this pane exists to end, which is why a convenience gets a verdict here.",
  adminDiagBrowserCpuCores: 'Logical CPU cores',
  adminDiagBrowserCpuCoresDetail:
    'Sizes the decryption worker pool. Context for "why is this machine slow to open a large vault", never a fault.',
  adminDiagBrowserDeviceMemory: 'Device memory, GB',
  adminDiagBrowserDeviceMemoryDetail:
    'The browser reports this only as one of six coarse values, and only some browsers report it at all. Admitted against exactly those six so an unexpected figure is refused rather than printed.',
  adminDiagBrowserSupportingDescription:
    'Capabilities that shape how well the app works rather than whether it works. Each row says what breaks without it, including the ones that break nothing — a row that cannot name a consequence is a row an operator will waste an evening on.',
  adminDiagBrowserPresenceOnly:
    'Presence only: this pane does not exercise it, because doing so would act on your device, so no verdict is claimed from it being there.',
  adminDiagValueControlling: 'controlling',
  adminDiagValueNotControlling: 'not controlling',
  adminDiagValuePermissionDefault: 'default',
  adminDiagValuePermissionDenied: 'denied',
  adminDiagValueOnline: 'online',
  adminDiagValueOffline: 'offline',
  adminDiagValueVisible: 'visible',
  adminDiagValueHidden: 'hidden',
  adminDiagValuePrerender: 'prerender',
  adminDiagValueUnloaded: 'unloaded',
  adminDiagBrowserLocalStorageAccess: 'localStorage accessor',
  adminDiagBrowserLocalStorageAccessDetail:
    'Whether reading the property itself worked. "threw" is a real state and the reason every access in this module is wrapped: under "block all site data", and in a Firefox private window, the accessor raises rather than returning an empty store.',
  adminDiagBrowserLocalStorageWrite: 'localStorage write round trip',
  adminDiagBrowserLocalStorageWriteDetail:
    'A throwaway key was written, read back, compared and deleted. Preferences and local settings live here, so a failure means settings silently stop persisting between loads.',
  adminDiagBrowserSessionStorageAccess: 'sessionStorage accessor',
  adminDiagBrowserSessionStorageAccessDetail:
    'The same probe against per-tab storage. Less load-bearing than localStorage, and useful mainly as a second data point: both throwing points at a site-data block rather than at one quirky store.',
  adminDiagBrowserSessionStorageWrite: 'sessionStorage write round trip',
  adminDiagBrowserSessionStorageWriteDetail:
    'A throwaway key written and removed again. A failure costs per-tab state only, which is why it is degraded rather than broken.',
  adminDiagBrowserStorageManager: 'Storage manager present',
  adminDiagBrowserStorageManagerDetail:
    'navigator.storage, which is where the quota figures and the eviction grant below come from. Without it those rows cannot be filled and the app cannot ask to be protected from eviction.',
  adminDiagBrowserStorageEstimate: 'Storage estimate call',
  adminDiagBrowserStorageEstimateDetail:
    'navigator.storage.estimate() was actually called. It is here so that a blank quota row below reads as "the call did not answer" rather than as "this origin has no quota" — and so a call that hangs, which happens in private windows, is reported as a timeout instead of waiting.',
  adminDiagBrowserOriginStorageUsed: 'Origin storage used',
  adminDiagBrowserOriginStorageUsedDetail:
    'The share of this origin\'s quota in use, as a bucket. A bucket rather than a byte count on purpose: this is the first genuinely user-specific figure in the pane and the report is written to be pasted in public, so the question "is this origin about to be evicted?" is answered without disclosing the size of anyone\'s vault.',
  adminDiagBrowserOriginStorageQuota: 'Origin quota, whole GB',
  adminDiagBrowserOriginStorageQuotaDetail:
    'What the browser currently offers this origin, rounded down, so 0 means under one gigabyte. It is a share of free disk rather than a fixed allowance, which is why it moves when the device fills up.',
  adminDiagBrowserPersistentStorage: 'Persistent storage',
  adminDiagBrowserPersistentStorageDetail:
    'Whether this origin is exempt from eviction under storage pressure. Not granted is normal and not a fault on its own — browsers grant it on engagement — but combined with a nearly-full origin it is the difference between a refused write and a silently emptied local database.',
  adminDiagBrowserStorageDescription:
    'Whether this browser will actually hold data for this origin. Every row here attempted a real operation rather than detecting a feature, because the stores that fail do so on use, not on inspection. Opening the local database itself is deliberately not done from a render path: that check is operator-triggered on the Checks sub-tab.',
  adminDiagValueProbeOk: 'ok',
  adminDiagValueProbeMismatch: 'mismatch',
  adminDiagValueProbeThrew: 'threw',
  adminDiagValueProbeTimedOut: 'timed-out',
  adminDiagValueProbeUnavailable: 'unavailable',
  adminDiagValueProbeReachable: 'reachable',
  adminDiagValueProbeAbsent: 'absent',
  adminDiagValueStorageGranted: 'granted',
  adminDiagValueStorageNotGranted: 'not granted',
  adminDiagBrowserRemedyTransportStep1:
    'Expect the WebSocket section to report the lane as unavailable with the reason unsupported-browser. That is this row restated, not a second fault, and the fix for both is here.',
  adminDiagBrowserRemedyTransportStep2:
    'Leave private browsing, or allow site data for this origin: a private window is the usual reason IndexedDB disappears from an otherwise capable browser.',
  adminDiagBrowserRemedyTransportStep3:
    'Update the browser if the Worker or WebSocket constructor is the missing one; both have been universal for a decade and their absence means something is stripping them.',
  adminDiagBrowserRemedyTransportReason1:
    'The transport builds its lane only when all three of Worker, WebSocket and IndexedDB are present, and at least one of them is not.',
  adminDiagBrowserRemedyTransportReason2:
    'Note syncing itself keeps working over HTTP, which is why this is easy to miss: the symptom is latency and missing live updates, not an error.',
  adminDiagBrowserRemedyStorageWriteStep1:
    'Allow site data (cookies and storage) for this origin in the browser settings. A "block all cookies" setting makes the localStorage accessor itself throw, which is what this row observed.',
  adminDiagBrowserRemedyStorageWriteStep2:
    'Leave the private window. Firefox private windows and some locked-down profiles present storage that refuses every write.',
  adminDiagBrowserRemedyStorageWriteStep3:
    'On a managed device, check the enterprise policy: a site-data block applied by policy cannot be overridden from the settings UI.',
  adminDiagBrowserRemedyStorageWriteReason1:
    'A write-read-delete round trip under a throwaway key was attempted against this origin and did not complete, so this is an observed refusal rather than a feature detect.',
  adminDiagBrowserRemedyStorageQuotaStep1:
    'Free space on the device. A browser quota is a share of free disk, so the quota itself grows again once the disk does.',
  adminDiagBrowserRemedyStorageQuotaStep2:
    'Delete large attachments from the vault, or move them to a server with a larger file quota. Attachments dominate origin storage on any vault that has them.',
  adminDiagBrowserRemedyStorageQuotaStep3Persistent:
    'Persistent storage IS granted for this origin, so the browser will not evict the local database to reclaim space — it will refuse writes instead. That is the safer of the two failures.',
  adminDiagBrowserRemedyStorageQuotaStep3:
    'Persistent storage is NOT granted for this origin, so the browser may evict the local database under pressure rather than refuse a write. On a large vault that is data loss, and it is the reason this row is worth acting on rather than watching.',
  adminDiagBrowserRemedyStorageQuotaReason1:
    'navigator.storage.estimate() was called and reported usage at or above the near-full share of quota this build warns at.',
  adminDiagBrowserRemedyClockStep1: 'Turn on automatic date and time (network time) on this device and let it resync.',
  adminDiagBrowserRemedyClockStep2:
    'In a container or VM, check the host clock as well: a suspended host resumes with a clock that is behind by exactly the time it slept.',
  adminDiagBrowserRemedyClockStep3:
    'Re-read this pane afterwards. Sessions and socket tickets issued while the clock was wrong may still be rejected until they are reissued.',
  adminDiagBrowserRemedyClockReason1:
    "The offset between this browser's clock and the instant the server captured its diagnostics exceeds the threshold this build warns at.",
  adminDiagBrowserRemedyClockReason2:
    'A skewed client clock expires sessions and socket tickets early and otherwise presents as random, unexplained re-authentication.',
  adminDiagBrowserRemedyCookiesStep1: 'Allow cookies for this origin, at minimum as a per-site exception.',
  adminDiagBrowserRemedyCookiesStep2: 'Leave the private window, or allow site data within it.',
  adminDiagBrowserRemedyCookiesStep3:
    'On a managed device, check the enterprise policy before changing anything locally: a policy block reapplies itself.',
  adminDiagBrowserRemedyCookiesReason1:
    "navigator.cookieEnabled reads false, which is the browser's own report that it will not store a cookie for this page.",
  adminDiagBrowserRemedyClipboardStep1:
    'Use the Copyable report sub-tab and select the text directly. Nothing is lost: the textarea holds exactly what the button would have copied.',
  adminDiagBrowserRemedyClipboardStep2:
    'If the page is not a secure context, fix that first — the Clipboard API is one of the things withheld outside one, so this row may clear on its own.',
  adminDiagBrowserRemedyClipboardReason1:
    'navigator.clipboard.writeText is absent, and the pane swallows a failed copy rather than reporting it, so without this row the button would appear to do nothing for no reason.',
  adminDiagBrowserRemedyOfflineReason1:
    'navigator.onLine reads false. The flag is only a hint when it reads true, but a false reading means the browser has no network interface it is willing to use.',
  adminDiagBrowserRemedyCspStep1:
    'Reload the page with the console open, then repeat whatever was not working. A refusal names the directive and the thing it blocked, which this pane deliberately does not record.',
  adminDiagBrowserRemedyCspStep2:
    'If what was blocked is part of this app — its own script, style or request — the policy the web server sends is out of step with the build it serves. Redeploy both from one revision; the two build checks in Environment & setup say whether they already are.',
  adminDiagBrowserRemedyCspStep3:
    'If what was blocked came from a browser extension, the policy is doing its job and nothing on the server needs to change.',
  adminDiagBrowserRemedyCspReason1:
    'The browser raised a securitypolicyviolation event on this page, and this page counted it.',
  adminDiagBrowserRemedyCspReason2:
    'Only the directive and whether it was enforced are kept. What was blocked, and from where, is never read.',
  adminDiagBrowserRemedyAssistantStep1:
    'Read the failure code and stage above. QUOTA_EXCEEDED means browser/device space; SYNC_FAILED means the sync checkpoint failed.',
  adminDiagBrowserRemedyAssistantStep2:
    'CHAT_LIMIT is the chat count cap; WRITER_LIMIT is per-chat writers; STORAGE_RECORD_LIMIT is total writer records; STORAGE_SIZE_LIMIT is serialized catalog size; RECORD_SIZE_LIMIT is one oversized record. Compare the usage and limits above. Trash and deleted groups are exempt from active budgets. Retained physical storage is reported separately; permanent cleanup removes writer bodies while retaining small deletion markers.',
  adminDiagBrowserRemedyAssistantStep3:
    'Keep the affected tab open while recovering. Its unsaved messages may exist only in memory. Retry saving after addressing the reported cause.',
  adminDiagBrowserRemedyAssistantReason1:
    'The chat checkpoint rejected. A successful save in another chat does not clear this failure.',
  adminDiagBrowserRemedyInsecure:
    'Serve this app over HTTPS, or open it on localhost. Almost everything this section reports as missing is missing for this one reason, and no browser setting overrides it.',
  adminDiagBrowserRemedyCryptoInsecure:
    'Web Crypto is withheld because this page is not a secure context. Fix the context and this returns; nothing in the browser itself needs changing.',
  adminDiagBrowserRemedyCryptoMissing:
    'This browser exposes no crypto.subtle in a context that should have it. The app cannot encrypt or decrypt anything without it, so this browser cannot open a vault until it is updated or whatever replaced window.crypto is removed.',
  adminDiagBrowserRemedyCryptoFailed:
    'crypto.subtle is present and a real operation against it did not produce the right answer. This is worse than an absent API, because everything that feature-detects it will believe it works.',
  adminDiagBrowserRemedyTransport:
    'The realtime sync lane needs Worker, WebSocket and IndexedDB, and this browser is missing {{missing}}. The transport refuses to build the lane and syncs over HTTP instead.',
  adminDiagBrowserRemedyStorageWrite:
    'This origin cannot write to localStorage, so preferences and local settings cannot persist. The usual cause is blocked site data, not a missing feature.',
  adminDiagBrowserRemedyStorageQuota:
    'This origin is close to the storage quota the browser gives it. Writes start failing mid-load at the ceiling, and on a large vault that looks like corruption rather than a full disk.',
  adminDiagBrowserRemedyClock:
    "This device's clock disagrees with the server's by enough to break token and ticket expiry. Fix the clock on this device and the symptom goes with it.",
  adminDiagBrowserRemedyCookies:
    'Cookies are disabled in this browser. Every web sign-in on this fork is cookie-based, so the session cannot be held at all — this is a sign-in failure, not a missing convenience.',
  adminDiagBrowserRemedyClipboard:
    'The Copy report button cannot work in this browser, and it fails silently when it cannot. Select the report text instead — the textarea on the Copyable report sub-tab is always rendered.',
  adminDiagBrowserRemedyOffline:
    'The browser reports no network connection. Nothing else in this pane can be trusted until that clears, because every server-sourced row was read over the connection that is missing.',
  adminDiagBrowserRemedyCsp:
    'Open this browser’s console on this page: each refusal is listed there with what was blocked. The directive rows say which part of the policy refused it; the policy itself is a header set by the web server that serves this page.',
  adminDiagBrowserRemedyAssistant: 'Open the affected chat and follow its save warning before retrying.',
  adminDiagBrowserRemedyInsecureStep1:
    'Put TLS in front of the container — a reverse proxy with a real certificate is the usual answer — and reach the app over https://.',
  adminDiagBrowserRemedyInsecureStep2:
    'For a local trial, open the app on http://localhost or http://127.0.0.1 instead of a LAN address: loopback origins are treated as secure contexts over plain HTTP, which is why the same build works there and not here.',
  adminDiagBrowserRemedyInsecureStep3:
    'A LAN hostname needs a certificate the browser actually trusts. A self-signed certificate that the browser only warns about does NOT restore the secure context, so clicking through the warning will not fix these rows.',
  adminDiagBrowserRemedyInsecureReason1:
    'This page reports window.isSecureContext as false, which is the browser itself refusing the powerful APIs rather than any of them being absent.',
  adminDiagBrowserRemedyInsecureReason2Loopback:
    'The origin is a loopback host, so a false secure context here is unusual and worth checking against a proxy or extension that is rewriting the page.',
  adminDiagBrowserRemedyInsecureReason2:
    'The origin is not a loopback host, so plain HTTP cannot be a secure context no matter how the browser is configured.',
  adminDiagBrowserRemedyCryptoInsecureStep1:
    'Serve the app over HTTPS, or open it on localhost. See the insecure-context finding above, which is the same cause.',
  adminDiagBrowserRemedyCryptoInsecureReason1:
    'crypto.subtle is absent AND window.isSecureContext is false. Browsers remove crypto.subtle outside a secure context, so the context is the cause and the missing object is the symptom.',
  adminDiagBrowserRemedyCryptoMissingStep1:
    'Update the browser. Web Crypto has shipped everywhere for years, so an absence in a secure context usually means a browser or WebView old enough that other things will break too.',
  adminDiagBrowserRemedyCryptoMissingStep2:
    'Try a clean profile with extensions disabled. A content blocker or hardening extension that replaces window.crypto is the other common cause.',
  adminDiagBrowserRemedyCryptoMissingStep3:
    'On an embedded WebView, check the host application: some expose a cut-down crypto object.',
  adminDiagBrowserRemedyCryptoMissingReason1:
    'crypto.subtle is absent while the page reports a secure context, so the usual cause — an insecure origin — is ruled out.',
  adminDiagBrowserRemedyCryptoFailedStep1:
    'Try a clean profile with every extension disabled. A shim that stands in for window.crypto is the most common cause of a present-but-wrong implementation.',
  adminDiagBrowserRemedyCryptoFailedStep2:
    'Update the browser, then re-run this pane: the row says which operation failed and whether it threw, timed out or returned the wrong bytes.',
  adminDiagBrowserRemedyCryptoFailedStep3:
    'If this is an embedded WebView, report it to whoever ships the host application — a partial Web Crypto is a defect in the host, not in this app.',
  adminDiagBrowserRemedyCryptoFailedReason1:
    'A fixed-input SHA-256 digest, an AES-GCM round trip, or secure random generation was attempted against this browser and did not return the expected result. These are the primitives the app encrypts items with.',
  adminDiagBrowserFindingInsecureContextTitle: 'This page is not a secure context',
  adminDiagBrowserFindingInsecureContextDetail:
    'The browser is withholding its powerful APIs from this origin. Expect Web Crypto, service workers, passkeys, the clipboard and persistent storage to be missing together, and fix this before chasing any of them individually.',
  adminDiagBrowserFindingWebCryptoUnavailableTitle: 'Web Crypto is not available in this browser',
  adminDiagBrowserFindingWebCryptoUnavailableDetail:
    'The app encrypts and decrypts every item with Web Crypto. Without it this browser cannot open an existing vault or write to one, so this is a hard stop rather than a degraded feature.',
  adminDiagBrowserFindingWebCryptoFailedTitle: 'Web Crypto is present but a real operation failed',
  adminDiagBrowserFindingWebCryptoFailedDetail:
    'The API exists and an attempted operation against it did not return the expected result. This is the state every feature detect in every library will read as working, which is what makes it worth a finding of its own.',
  adminDiagBrowserFindingRealtimeUnavailableTitle: 'This browser cannot carry the realtime sync lane',
  adminDiagBrowserFindingRealtimeUnavailableDetail:
    'The transport requires Worker, WebSocket and IndexedDB together and at least one is missing, so the lane is never built. Note syncing continues over HTTP, which is why this presents as missing live updates rather than as an error.',
  adminDiagBrowserFindingStorageUnwritableTitle: 'This origin cannot write to localStorage',
  adminDiagBrowserFindingStorageUnwritableDetail:
    'An attempted write did not survive a read back. Preferences and local settings cannot persist, so the app will appear to forget every choice between loads.',
  adminDiagBrowserFindingStorageQuotaTitle: 'This origin is close to its storage quota',
  adminDiagBrowserFindingStorageQuotaDetail:
    'Writes will start failing at the ceiling, and because persistent storage is not granted the browser may instead evict this origin entirely. On a large vault that is data loss, not a slowdown.',
  adminDiagBrowserFindingStorageQuotaPersistentDetail:
    'Writes will start failing at the ceiling. Persistent storage is granted, so the browser will refuse writes rather than evict the local database — the safer of the two failures, and still worth clearing before a large sync.',
  adminDiagBrowserFindingCookiesDisabledTitle: 'Cookies are disabled in this browser',
  adminDiagBrowserFindingCookiesDisabledDetail:
    'Sign-in on this fork is cookie-based, so a session cannot be held at all. Expect sign-in to appear to succeed and then immediately drop back, with nothing wrong on the server.',
  adminDiagBrowserFindingClipboardUnavailableTitle: 'The Copy report button cannot work here',
  adminDiagBrowserFindingClipboardUnavailableDetail:
    'navigator.clipboard.writeText is absent, and the copy handler reports nothing when it fails. The report text itself is unaffected and can be selected directly.',
  adminDiagBrowserFindingOfflineTitle: 'The browser reports no network connection',
  adminDiagBrowserFindingOfflineDetail:
    'Read the rest of this pane with that in mind: every server-sourced section was filled over the connection this row says is missing, so their verdicts describe a failed read rather than a broken server.',
  adminDiagBrowserFindingCspBlockedTitle: 'This page’s Content-Security-Policy has blocked something',
  adminDiagBrowserFindingCspBlockedDetail:
    'The browser refused at least one script, style or request on this page and the page carried on without it. Nothing else on this screen can see that: the server did not serve an error and the app did not throw one. The directive rows say which part of the policy refused.',
  adminDiagBrowserFindingClockSkewTitle: "This device's clock disagrees with the server's",
  adminDiagBrowserFindingClockSkewDetail:
    'Tokens and socket tickets are validated against expiry instants, so a clock this far out rejects credentials that are actually valid — or accepts ones that are not. It is invisible from every other screen in this pane.',
  adminDiagBrowserFindingAssistantSaveFailedTitle: 'An Assistant chat could not be saved',
  adminDiagBrowserFindingAssistantSaveFailedDetail:
    'A chat checkpoint failed and this tab has not observed a successful retry for that conversation.',
  adminDiagValueNotReported: 'not reported',
  adminDiagValueNotPublished: 'no endpoint publishes this',
  adminDiagValueUnrecognised: 'other (unrecognised)',
  adminDiagValueWithheld: 'withheld (unrecognised format)',
  adminDiagValueYes: 'yes',
  adminDiagValueNo: 'no',
  adminDiagValueSet: 'set',
  adminDiagValueUnset: 'not set',
  adminDiagValueSecure: 'secure',
  adminDiagValueInsecure: 'not secure',
  adminDiagValueEnabled: 'enabled',
  adminDiagValueDisabled: 'disabled',
  adminDiagValueQualified: '{{status}} ({{reason}})',
  adminDiagValuePercentRange: '{{min}}-{{max}}%',
  adminDiagValuePercentAbove: 'over {{max}}%',
  adminDiagReasonSocketUp: 'the socket is up',
  adminDiagReasonNothingWithheld: 'nothing is withheld',
  adminDiagReasonSocketInOtherTab: 'another tab holds the socket lane',
  adminDiagReasonConditionsMet: 'no condition is unmet',
  adminDiagReasonNoSyncRound: 'no sync round has settled yet',
  adminDiagReasonNoTabSocket: 'this tab is not on a socket',
  adminDiagReasonNoTabBroadcast: 'this browser cannot ask its other tabs',
  adminDiagReasonTabNotWaiting: 'this tab is not standing by',
  adminDiagReasonBrowserHidesValue: 'this browser does not expose it',
  adminDiagReasonBrowserCannotQuery: 'this browser cannot be asked',
  adminDiagReasonNoServiceWorker: 'no service worker is registered for this page',
  adminDiagReasonNoCacheStorage: 'this page has no Cache Storage',
  adminDiagReasonNoComparablePageBuild: 'this page carries no build revision to compare with',
  adminDiagReasonNoClientHints: 'this browser has no client hints',
  adminDiagReasonRunCheckHere: 'run it from this pane',
  adminDiagReasonNoCheck: 'nothing to test here',
  adminDiagReasonNoComparableServerBuild: 'the server names no build to compare with',
  adminDiagReasonNoSyncWorker: 'this tab has started no sync worker',
  adminDiagReasonNoPageBuild: 'this page carries no build revision',
  adminDiagReasonNoComparableWebBuild: 'the web app names no build to compare with',
  adminDiagReasonNoAccountNote: 'this account has no note to ask about',
  adminDiagReasonReadAnswered: 'the read answered',
  adminDiagReasonNoDatabasePool: 'this database driver keeps no pool',
  adminDiagReasonInProcessProbe: 'runs inside this process; there is nothing to probe',
  adminDiagReasonNoQueueConsumer: 'events fan out in-process; no queue is consumed',
  adminDiagReasonInProcessBackend: 'the durable backend runs in this process',
  adminDiagReasonNoGrpcFailure: 'no gRPC failure recorded',
  adminDiagReasonRoleNamesHidden: 'no client surface exposes the role names',
  adminDiagReasonIncludedPlan: 'an included plan does not expire',
  adminDiagBrowserSecureContext: 'Secure context',
  adminDiagBrowserSecureContextDetail:
    'The single highest-value row here. Outside a secure context the browser withholds Web Crypto, service workers, passkeys, the Clipboard API and persistent storage all at once, so one cause produces a screen full of unrelated-looking failures. Plain HTTP on a LAN address is the common way to land here; loopback addresses count as secure even over HTTP.',
  adminDiagBrowserPageScheme: 'Page scheme',
  adminDiagBrowserPageSchemeDetail:
    'How this page was loaded. Context, not a verdict: http: is perfectly fine on a loopback address and fatal on anything else, which is why the secure-context row above is the one to read first.',
  adminDiagBrowserLoopbackOrigin: 'Loopback origin',
  adminDiagBrowserLoopbackOriginDetail:
    'Whether this page was loaded from localhost, 127.0.0.1 or [::1]. Those origins are treated as secure contexts over plain HTTP, so http there needs no fixing. The host name itself is never read into this panel or the report.',
  adminDiagBrowserWebCrypto: 'Web Crypto present',
  adminDiagBrowserWebCryptoDetail:
    'Presence only. This row is capped on purpose: the rows below it ran real operations, and they are the ones that establish Web Crypto works. A shimmed or cut-down implementation passes this row and fails those.',
  adminDiagBrowserSha256: 'SHA-256 digest of a fixed input',
  adminDiagBrowserSha256Detail:
    'A real SHA-256 was computed over 16 constant bytes and compared against a constant digest. "mismatch" means the call resolved with the wrong answer, which is a replaced or broken implementation rather than a missing one — the dangerous case, because everything that feature-detects Web Crypto will believe it works.',
  adminDiagBrowserAesGcm: 'AES-GCM import, encrypt and decrypt',
  adminDiagBrowserAesGcmDetail:
    'The exact primitive the app encrypts items with: a raw 256-bit key imported as AES-GCM, used to seal 16 bytes and open them again. A failure here means this browser cannot read or write your notes at all, whatever the server reports.',
  adminDiagBrowserSecureRandom: 'Secure random generation',
  adminDiagBrowserSecureRandomDetail:
    'crypto.getRandomValues was called over a 16-byte buffer and the result checked for any non-zero byte. Key generation, nonces and item identifiers all rest on it.',
  adminDiagBrowserWebSocket: 'WebSocket constructor',
  adminDiagBrowserWebSocketDetail:
    'The browser-capability half only. Whether the socket is connected, and why it is not, belongs to the WebSocket section and is not restated here — one defect reported twice in different words is how an operator stops believing a panel.',
  adminDiagBrowserWorker: 'Worker constructor',
  adminDiagBrowserWorkerDetail:
    'The sync transport runs in a worker and the decryption pool is sized from this too. Without it the realtime lane is never built and decryption falls back to the main thread, which a large vault feels immediately.',
  adminDiagBrowserIndexedDb: 'IndexedDB present',
  adminDiagBrowserIndexedDbDetail:
    'Presence is explicitly NOT the test here: Firefox private windows and locked-down profiles expose indexedDB and then reject open(), which the transport reports as outbox-unavailable and which closes the lane. What establishes that a database opens is one that DID: this app’s own local database, which it opens and reads before it shows a single note. No throwaway database is created to prove it — a render path must not create databases, and the real one is better evidence.',
  adminDiagBrowserHeadingRequirements: 'Hard requirements',
  adminDiagBrowserHeadingStorage: 'Storage',
  adminDiagBrowserHeadingSupporting: 'Supporting capabilities',
  adminDiagBrowserHeadingPolicy: 'Page policy and app shell',
  adminDiagBrowserHeadingIdentity: 'Browser identity',
  adminDiagBrowserHeadingClock: 'Clock',
  adminDiagBrowserHeadingAssistant: 'Assistant chat persistence',
  adminDiagBrowserRequirementsDescription:
    'What this browser must provide for the app to work at all. Rows that ran a real operation carry a verdict; rows that could only be feature-detected say so and are reported as undetermined rather than claiming more than was tested.',
  adminDiagUiMeaningOk: 'working',
  adminDiagUiMeaningDegraded: 'working, with something lost',
  adminDiagUiMeaningBroken: 'not working',
  adminDiagUiMeaningUnknown: 'could not be checked — a reading that should have arrived did not',
  adminDiagUiMeaningUntested: 'not tested yet — a check establishes it and has not been run',
  adminDiagUiMeaningNa: 'not applicable here — nothing to judge',
  adminDiagUiMeaningInfo: 'context only, no verdict',
  adminDiagUiReadingNoAnswer: 'no answer',
  adminDiagUiReadingNoAnswerDetail: 'this build asked and nothing came back',
  adminDiagUiReadingUntested: 'not tested',
  adminDiagUiReadingUntestedDetail: 'a check establishes this and it has not been run yet',
  adminDiagUiReadingNothing: 'nothing to report',
  adminDiagUiReadingNothingDetail: 'the row describes something that did not happen, so there is nothing to say',
  adminDiagUiReadingUnavailable: 'not available here',
  adminDiagUiReadingUnavailableDetail:
    'nothing here can produce the value — no endpoint, client surface or browser API offers it',
  adminDiagUiReadingAnswered: 'A value in the value column means a value arrived.',
  adminDiagUiCollapsedBlocks: 'Blocks that need attention are open. Expand any other block to read its rows.',
  adminDiagUiCountByStatus: '{{count}} {{status}}',
  adminDiagUiNoRows: 'no rows',
  adminDiagUiFindingCount: 'Findings: {{count}}',
  adminDiagUiEmptyBlock: 'Nothing was reported for this block, so no verdict is claimed.',
  adminDiagUiEmptySection: 'No readings were available for this section, so no verdict is claimed.',
  adminDiagUiCoverage:
    'Covers: the realtime socket as THIS tab experienced it; the server’s own report of its configuration, database, cache, queues and internal services; this account’s access and space; this browser’s requirements; and the checks listed under Checks. Does not cover: other accounts, other browsers or devices, e-mail delivery, or backups.',
  adminDiagUiOverallOk: 'Everything this pane read is working, and every check it ran passed.',
  adminDiagUiOverallDegraded:
    'It is working, with something lost. The first entry under “What needs attention” says what.',
  adminDiagUiOverallBroken:
    'At least one thing is not working. The first entry under “What needs attention” says what.',
  adminDiagUiOverallUnknown:
    'At least one reading that should have arrived did not, so this is NOT a pass. Nothing is known to be broken either.',
  adminDiagUiOverallUntested:
    'Nothing read so far is wrong, and at least one check has not been run. Run all checks to turn this into an answer.',
  adminDiagUiOverallContext: 'Nothing in this pane carried a verdict either way.',
  adminDiagUiConsentHelp:
    'It runs every check on the Checks tab, one at a time. The read-only ones already ran when this pane opened. None of them reads, changes or deletes a note or a file of yours. The ones that write anything are:',
  adminDiagUiNoActionsWithRows:
    'No finding needs action. What keeps the headline off OK is a row rather than a finding: the summary above names it, section by section.',
  adminDiagUiNoActions: 'Nothing. No section raised a finding that is not working, degraded, untested or unknown.',
  adminDiagUiAttentionHelp:
    'Worst first, one entry per fact however many sections saw it. Each says what is wrong and ONE thing to do; the steps and the reasoning are folded under it.',
  adminDiagUiChecksHelp:
    'What this pane tests, as opposed to what it is told. Each check says what running it does BEFORE it runs. The ones marked “read-only” ran when the pane opened; the ones marked “writes” run only from here or from Run all checks. None of them reads, changes or deletes a note or a file of yours.',
  adminDiagUiReportHelp:
    'The whole diagnosis as markdown, for pasting into an issue or a support conversation — the summary table, what needs attention, the gate, the capability matrix, configuration presence, the checks, and all five sections with a status on every row. It is written on the assumption that it becomes public: it carries variable NAMES, booleans, closed codes, bounded counts and durations, and contains no URL, host, port, token or key — not truncated and not hashed.',
  adminDiagUiCancelled:
    'Cancelled. Later checks were not started. Requests already sent may finish; temporary file cleanup continues.',
  adminDiagUiEndpointTimeout:
    'The sync diagnostics endpoint did not answer within {{seconds}} seconds. The server accepted the request and never replied.',
  adminDiagUiTransportHttpOnly:
    'The socket lane was never entered. Every sync, invite and collaboration call goes over plain HTTP requests.',
  adminDiagUiTransportConnectingHelp: 'Opening the socket. Requests are on HTTP until it is authenticated.',
  adminDiagUiTransportAuthenticatingHelp:
    'The socket is open and presenting its ticket. No operations are negotiated yet.',
  adminDiagUiTransportReadyHelp: 'The socket lane is live and carrying the negotiated operations below.',
  adminDiagUiTransportDegradedHelp:
    'The socket is up but is not carrying everything it should. Individual operations fall back to HTTP.',
  adminDiagUiTransportFallbackHelp:
    'The socket lane was attempted and abandoned. Everything is on HTTP until the next attempt.',
  adminDiagUiTransportReconnectingHelp:
    'The socket is being re-established after a failure. Requests are on HTTP in the meantime.',
  adminDiagUiTransportStandbyHelp:
    'Another tab of this account holds the realtime socket, so this tab syncs over HTTP by design and takes the socket over when that tab closes. Expected, and not a fault.',
  adminDiagUiTransportUnavailableHelp:
    'No realtime transport is installed in this client at all, so there is nothing to fall back FROM — every request is an HTTP request.',
  adminDiagUiTransportUnknownHelp: 'Unrecognised transport state.',
  ...adminAccountDiagnostics,
  ...adminDiagnosticsExport,
} as const

export const englishDiagnosticText = (
  key: keyof typeof adminDiagnosticsUi,
  values?: Record<string, string | number>,
): string =>
  adminDiagnosticsUi[key].replace(/\{\{(\w+)\}\}/g, (original, name: string) => String(values?.[name] ?? original))

export default adminDiagnosticsUi
