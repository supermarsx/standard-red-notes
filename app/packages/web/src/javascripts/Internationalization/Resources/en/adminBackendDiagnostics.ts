const adminBackendDiagnostics = {
  adminDiagBackendReadHeading: 'Status endpoint read',
  adminDiagBackendReadDescription:
    'Whether this section has any data at all, and why not when it does not. This section takes no measurement of its own: it reads the probes the admin status endpoint has already run, so that opening a diagnostics pane cannot add six readiness probes to a deployment that is struggling.',
  adminDiagBackendEndpointLabel: 'Admin status endpoint',
  adminDiagBackendEndpointNote:
    'Whether the payload every other row in this section reads actually arrived. It is the first row on purpose: a section full of "not reported" means one of two completely different things, and this is the row that says which. No read at all is reported as undetermined, never as a failure.',
  adminDiagBackendEndpointValue401: 'answered with 401; status data unavailable',
  adminDiagBackendEndpointValue403: 'answered with 403; status data unavailable',
  adminDiagBackendEndpointValue502: 'proxy answered HTTP 502; app or backend may be down',
  adminDiagBackendValueAnswered: 'answered',
  adminDiagBackendValueDidNotAnswer: 'did not answer',
  adminDiagBackendFailureLabel: 'Why the read failed',
  adminDiagBackendFailureNote:
    'One of five closed codes, classified by the same function the Server pane copyable report uses, so the two cannot disagree about why a read failed. The error TEXT is never shown and never entered in the report: it interpolates whatever the fetch threw, which is where an address reaches a diagnostic. A 401 or a 403 is reported as informational rather than as a fault — the services are not implicated by a permission answer.',
  adminDiagBackendFailureNothingEvidence:
    'The status endpoint answered, so there is no failure for this row to give a reason for.',
  adminDiagBackendUnreadableTitle: 'The admin status endpoint could not be read',
  adminDiagBackendUnreadableDetail:
    'Every row below reads "not reported" as a consequence. That is the panel saying it does not know — not that the database, the cache or any service answered badly. Those are materially different claims, and conflating them is how one 401 once produced a report that appeared to say the server had refused every capability.',
  adminDiagBackendReadSummaryBadGateway:
    'The proxy answered HTTP 502 (Bad Gateway). The app or backend may be down, restarting, or unreachable from the reverse proxy. A wrong upstream host or port can cause the same response; this does not establish that the database is down.',
  adminDiagBackendReadSummaryUnauthorized:
    'The status endpoint answered 401. This session is not authenticated to it, so this whole section has no data — which is NOT a report that the services are down.',
  adminDiagBackendReadSummaryForbidden:
    'The status endpoint answered 403. It requires the admin role and this account does not hold it, so this whole section has no data — which is NOT a report that the services are down.',
  adminDiagBackendReadSummaryNotFound:
    'This gateway build has no admin status endpoint, so none of this section can be read. Upgrading the server image is the only thing that changes it.',
  adminDiagBackendReadSummaryUnreachable:
    'The status endpoint could not be reached at all. The gateway that serves it is the thing to look at, and until it answers nothing in this section is known either way.',
  adminDiagBackendReadSummaryOther:
    'The status read failed for a reason this build does not classify. Nothing in this section is known; re-read before changing anything.',
  adminDiagBackendReadStepBadGatewayContainers:
    'Check whether the app and server containers are running or restarting, then read their startup logs.',
  adminDiagBackendReadStepBadGatewayProxy:
    'Check the reverse proxy error log and confirm its upstream host and port point to the running deployment. Connection refused means that upstream listener was unavailable.',
  adminDiagBackendReadStepBadGatewayRefresh:
    'Refresh diagnostics after the upstream answers again. HTTP 502 is a proxy response, not a request timeout.',
  adminDiagBackendReadStepNotFoundUpgrade:
    'Upgrade the server image. The endpoint is server-side, so no client setting reaches it.',
  adminDiagBackendReadStepNotFoundIdentity:
    'Read the Environment & setup section meanwhile. The deployment identity block there says which build is live, which is the first thing to check against this.',
  adminDiagBackendReadStepUnreachableGateway:
    'Check the gateway is running and reachable from this browser. Every other section that needs a server read will be empty for the same reason.',
  adminDiagBackendReadStepUnreachableRows:
    'Do not read the empty rows below as negative answers. They report "not reported" precisely so this failure cannot be mistaken for an outage of the services themselves.',
  adminDiagBackendReadStepOtherReread:
    'Re-read the pane. A single failed read is usually transient, and this section takes no measurement of its own to retry.',
  adminDiagBackendReadStepOtherLogs:
    'If it persists, the gateway logs for the status endpoint are the next place to look. The error text itself is deliberately not shown here or put in the report: it is the field a failed fetch puts an address into.',
  adminDiagBackendReadBecauseNoPayload:
    'The admin status endpoint did not return a payload, and the failure was reduced to one of five closed codes.',
  adminDiagBackendReadBecauseNoErrorText:
    'The error message itself is never stored, printed or put in the copyable report. It interpolates whatever the fetch threw, which is the most address-shaped input this section receives.',
  adminDiagBackendStorageHeading: 'Durable storage',
  adminDiagBackendStorageDescription:
    'The server\'s own database: one readiness query taken by the auth service, plus the connection state, write probe, schema, pool and round trips reported by the service that OWNS the handle. Those six arrive together through the auth runtime route and are collapsed into a single named row when that route did not answer, because six rows each reading "not reported" is read as six failures and is in fact one absent input; they are never filled in from the probes either, since a probe that says a service answers says nothing at all about the state of its connection, its schema or its pool. ABSENT IS NOT ZERO in any of them, and each absence has its own wording: an unreadable schema, a driver that keeps no pool, a probe that did not complete. No connection string, host, port or database name is read or reported anywhere in this section. A count of dead outbox rows is deliberately NOT shown as an empty row: there is still no producer for it, and an empty count invites the reading that it is zero.',
  adminDiagBackendValueAnswering: 'answering',
  adminDiagBackendValueNotAnswering: 'not answering',
  adminDiagBackendAuthDbLabel: 'Auth database round trip',
  adminDiagBackendAuthDbNote:
    'The auth service own readiness check, which is a real query over the connection it holds. Direct evidence, and narrow: it establishes that the database answers, and nothing about migration state, pool headroom or write capability. It is also the only database signal any endpoint this pane can read — the syncing server, revisions and files databases have no equivalent here.',
  adminDiagBackendAuthReadinessLabel: 'Auth readiness round trip',
  adminDiagBackendAuthReadinessNote:
    'How long the whole auth readiness probe took: an internal network hop plus the database query plus the cache ping. It is reported as context rather than as a database measurement, because a slow answer here does not say which of the three was slow. Durations are bucketed to whole seconds, so "under 1s" is the healthy reading and anything printed in seconds is already most of the probe budget.',
  adminDiagBackendDatastoreSilentLabel: 'Connection, schema, pool and round trips',
  adminDiagBackendDatastoreSilentNote:
    "Six fields, named here rather than rendered as six empty rows: the data source's connection state, what a real write statement established, whether the live schema matches the build, connections checked out against the pool maximum, and the read and write round trips. They are reported by the service that OWNS the connection and reach this pane through the auth runtime route, so they are absent together and for one reason — a server older than the block, or an auth process that could not be probed, which the Environment & setup section's auth-runtime row states. They are deliberately NOT filled in from the readiness probes above: a probe that says a service answers says nothing about the state of its connection, its schema or its pool. Each appears as its own row the moment that route answers, and this block stays undetermined meanwhile because two answered facts out of eight is not a healthy database.",
  adminDiagBackendConnectionStateLabel: 'Database connection state',
  adminDiagBackendConnectionStateNote:
    'Whether the durable service holds a CONNECTED data source or merely a handle, reported by the service that owns it. Not an academic row: this repo shipped a getter that rebuilt an unconnected data source on every read, so consumers wired after the connected one was built received a dead object and every durable command failed — on every topology, with the container reporting ready throughout. "handle-only" is exactly that state and is the member no readiness probe can see. "other" is the SERVER collapsing a token its own build could not name, which says nothing about the handle either way and carries no verdict; "other (unrecognised)" instead means this client is behind its server.',
  adminDiagBackendWriteProbeLabel: 'Database write probe',
  adminDiagBackendWriteProbeNote:
    'What a REAL write statement established, which no read can. The probe is a self-assignment under an impossible predicate, so it matches no row, takes no row lock and writes no undo record — and a read-only server, a read-only replica and a revoked UPDATE grant all refuse it while every read on this screen, including the auth readiness query above, still passes. "accepted" is reported as undetermined on purpose: a statement that changes nothing being accepted is necessary for a write to work and does not establish it, because a full volume, a constraint or a trigger refuses the real one. "refused" is conclusive and keeps its verdict. "not-attempted" is a deployment where the probe was not run rather than one that failed it.',
  adminDiagBackendWriteProbeObserved:
    'that a statement which changes no row was accepted or refused by the service that owns the connection',
  adminDiagBackendWriteProbeCannotConfirm: 'that a real write, with rows to change, would succeed',
  adminDiagBackendMigrationsLabel: 'Schema migrations',
  adminDiagBackendMigrationsNote:
    'Whether the live schema matches the build. A schema one migration behind answers readiness, serves most routes and fails exactly the ones that touch the new columns, which presents as a single broken feature rather than as a database problem. A count is reported and no schema, table or column name is. AN ABSENT COUNT IS NOT ZERO: the migration table could not be read, so nothing is known about how far behind the schema is — reporting that as "none pending" would be the panel inventing the most reassuring reading available.',
  adminDiagBackendValueSchemaUnreadable: 'schema not readable',
  adminDiagBackendValueCountUnreported: '(count not reported)',
  adminDiagBackendValuePending: 'pending',
  adminDiagBackendPoolLabel: 'Connection pool in use',
  adminDiagBackendPoolNote:
    'Connections checked out against the pool maximum. Exhaustion presents as latency rather than as an error — every query waits for a free connection and then succeeds — which is the symptom this pane is least able to attribute from a readiness probe alone. Two counts, never a connection string. NO FIGURES IS NOT AN EMPTY POOL: a driver that keeps no pool reports neither, which is the complete and correct answer on the SQLite the bundled single container runs, and there is nothing to exhaust there.',
  adminDiagBackendPoolNoneEvidence:
    'The service reported its database block with no pool figure of either kind, which is a driver that keeps no pool — SQLite. There is nothing to saturate, so there is nothing to judge.',
  adminDiagBackendValueOf: 'of',
  adminDiagBackendReadRoundTripLabel: 'Database read round trip',
  adminDiagBackendReadRoundTripNote:
    'A read measured by the service that owns the connection, with no network hop or HTTP framing in it — the number the auth readiness duration above is a poor stand-in for, because that one also contains an internal hop and a cache ping. Absent means that probe did not complete, which is not a round trip of zero.',
  adminDiagBackendWriteRoundTripLabel: 'Database write round trip',
  adminDiagBackendWriteRoundTripNote:
    'Reported separately from the read on purpose: a read-only replica, a full volume and a long lock wait all pass a read and fail a write. WHETHER the write was accepted at all is the probe row above — this is only how long it took — and absent here means the attempt did not complete rather than that it was instant.',
  adminDiagBackendAuthDbDownTitle: "The auth service's database is not answering",
  adminDiagBackendAuthDbDownDetail:
    'Sign-in, session validation and every socket command that revalidates its session fail while this holds, because all of them read the auth database. The database service itself is what has to be repaired; nothing on this screen is a setting that changes the outcome.',
  adminDiagBackendAuthDbDownObserved: "that the auth service's own readiness check reports its database not answering",
  adminDiagBackendAuthDbDownCannotConfirm: 'which operations are already failing for users',
  adminDiagBackendHandleTitle: 'A durable service holds a data source that was never connected',
  adminDiagBackendHandleDetail:
    'The connected instance was replaced by a fresh, unconnected one, so consumers wired after boot received a dead object. Readiness passes and the process looks healthy; every durable command against that handle fails. This is a code defect and no configuration reaches it.',
  adminDiagBackendWritesRefusedTitle: 'The database refused a statement that changes nothing',
  adminDiagBackendWritesRefusedDetail:
    'The probe is a self-assignment under an impossible predicate: it matches no row, takes no lock and writes no undo record, so a store that refuses it refuses every real write too. Three deployments land here and all three pass every read on this screen — a server opened read-only, a read-only replica being written to, and a database user whose UPDATE grant was revoked. The symptom is that sign-in, sync and sharing all read fine and nothing can be saved.',
  adminDiagBackendWritesRefusedObserved:
    'that the service owning the connection had a zero-row write statement refused',
  adminDiagBackendWritesRefusedCannotConfirm: 'which of the three causes applies on this deployment',
  adminDiagBackendMigrationsPendingTitle: 'The live schema is behind the build',
  adminDiagBackendMigrationsPendingDetail:
    'A partially migrated schema is the failure that looks like a feature bug: readiness passes, most routes work, and the routes touching the new columns answer 500. The count beside this says how far behind, which is the only part of a schema this pane will report.',
  adminDiagBackendAuthDbRemedySummary:
    "The auth service's own readiness check reports its database not answering. Sign-in, session validation and every socket command that revalidates a session fail while this holds. The fix is on the database service, not in any setting on this screen.",
  adminDiagBackendAuthDbRemedyStepRunning:
    'Check the database service is running and accepting connections. On the bundled compose stack that is the db service; on the single container it is the bundled database under supervisord.',
  adminDiagBackendAuthDbRemedyStepDisk:
    'Check the database has disk. A full volume answers connections and fails writes, which presents as this check passing intermittently rather than failing outright.',
  adminDiagBackendAuthDbRemedyStepSettings:
    'Do not change the auth database settings first. This check is a round trip over the connection the auth service ALREADY built at boot, so it failing means the far end stopped answering — a changed setting would not be read until a restart anyway.',
  adminDiagBackendAuthDbRemedyStepReread:
    'Re-read this pane once the database answers. Nothing here needs restarting for the check to recover.',
  adminDiagBackendAuthDbRemedyBecauseCheck:
    "The auth service's readiness endpoint ran its database check and reported it failing. That is a real round trip, taken by the service that owns the connection.",
  adminDiagBackendAuthDbRemedyBecauseNecessary:
    'A failing database check is a necessary condition of sign-in failing, which is why the finding above keeps its verdict rather than capping it.',
  adminDiagBackendAuthDbRemedyBecauseNoAddress:
    'No address, port or database name is read or reported by this pane, so this remedy cannot tell you WHICH database — only that the one the auth service holds is not answering.',
  adminDiagBackendHandleRemedySummary:
    'A durable service reports holding a database handle that was never connected. This is a code defect, not a setting: the handle is rebuilt on every read, so the connected one is discarded and consumers wired after boot get a dead object.',
  adminDiagBackendHandleRemedyStepUpgrade:
    'Upgrade to a build whose data-source getter caches the instance it connected. No environment variable reaches this — the defect is in the accessor, and configuration cannot change which object it returns.',
  adminDiagBackendHandleRemedyStepSymptom:
    'Expect the symptom to be total and silent while it holds: the process starts, readiness passes, and every durable command fails on a connection that was never opened.',
  adminDiagBackendHandleRemedyStepOthers:
    'Check the services that still carry the uncached shape rather than only the one reporting it. The revisions and websockets packages have the same accessor, latent only while nothing reads the getter twice.',
  adminDiagBackendHandleRemedyBecauseState:
    'The service reported a handle in the "handle-only" state: an instance exists and it was never initialized.',
  adminDiagBackendHandleRemedyBecauseHistory:
    'This repo has shipped exactly this defect once, in the syncing server, and it broke every durable sync command on every topology while the container reported ready.',
  adminDiagBackendWritesRemedySummary:
    "The database accepted a read and refused a statement that changes nothing, so it will refuse every real write. The fix is on the database or on the grant, not on this deployment's configuration.",
  adminDiagBackendWritesRemedyStepReadOnly:
    'Check whether the server is open read-only, or whether the address this service was given points at a READ REPLICA. A replica answers every read on this screen perfectly and refuses all DML, which is exactly this reading.',
  adminDiagBackendWritesRemedyStepGrant:
    'Check the UPDATE grant on the database user this service connects as. A revoked write grant produces the same outcome with the server fully writable.',
  adminDiagBackendWritesRemedyStepVolume:
    'Check for a full volume on the database host. A store with no room left refuses writes while reads keep being served from what is already there.',
  adminDiagBackendWritesRemedyStepNoRestart:
    'Do not restart this app to clear it. The probe is re-run on every read of this pane, so the row answers again the moment the store accepts a write.',
  adminDiagBackendWritesRemedyBecauseRefused:
    'The service that owns the connection reported that a zero-row write statement was REFUSED. It matches no row, takes no lock and writes no undo record, so nothing about the statement itself can be the cause.',
  adminDiagBackendWritesRemedyBecauseReads:
    'Every read-based check on this screen — including the auth readiness query — passes in this state, which is why it is worth a row of its own rather than being inferred from latency.',
  adminDiagBackendMigrationsRemedySummaryUnknown:
    'The live schema is behind the build. Run the migrations and restart — no rebuild.',
  adminDiagBackendMigrationsRemedySummaryOne:
    'The live schema is one migration behind the build. Run them and restart — no rebuild.',
  adminDiagBackendMigrationsRemedySummaryMany:
    'The live schema is {{pending}} migrations behind the build. Run them and restart — no rebuild.',
  adminDiagBackendMigrationsRemedyStepRun:
    'Let the service run its own migrations on start, or run them explicitly, depending on how this deployment is configured to migrate.',
  adminDiagBackendMigrationsRemedyStepPartial:
    'Do not read a partially migrated schema as a healthy one. It answers readiness, serves most routes, and fails exactly the routes that touch the new columns — which presents as one broken feature rather than as a database problem.',
  adminDiagBackendMigrationsRemedyStepRestart: 'Restart the service after migrating, then re-read this pane.',
  adminDiagBackendMigrationsRemedyBecauseApplied:
    'The service reported that not every migration this build ships has been applied.',
  adminDiagBackendMigrationsRemedyBecauseCount:
    'A count is reported and no schema, table or column name is: the diagnostic fact is how far behind, and the names are a fact about your data.',
  adminDiagBackendCacheHeading: 'Shared cache',
  adminDiagBackendCacheDescription:
    'The two cache clients this deployment holds, reported as the independent facts they are. Both rows are a real round trip rather than a configuration reading — whether a connection variable is set, and whether this topology even reads it, belongs to Environment & setup and is not repeated here.',
  adminDiagBackendValueNoClientBound: 'no client bound',
  adminDiagBackendGatewayCacheLabel: 'Gateway cache ping',
  adminDiagBackendGatewayCacheNote:
    'A real ping on the client this gateway holds, taken fresh on every status read. Four states and not two: "no client bound" is a reported fact and is CORRECT on the single container, where the realtime shared state lives in the one process holding the sockets — so it is informational, not a fault. A client that exists and does not answer is the broken one.',
  adminDiagBackendAuthCacheLabel: 'Auth cache ping',
  adminDiagBackendAuthCacheNote:
    'A DIFFERENT client, in a different process, from the row above. The two fail independently and have different fixes, which is why they are two rows: the auth service uses its cache for session and rate-limit state, and the gateway uses its own for realtime tickets, leases and socket budgets.',
  adminDiagBackendCacheNeededLabel: 'Shared cache needed here',
  adminDiagBackendCacheNeededNote:
    'Derived from the reported deployment shape, and the row that decides whether "no client bound" above is a problem or the intended configuration. It carries no verdict of its own. The SETTINGS behind it — CACHE_TYPE, the connection variables, and whether this topology reads them at all — are the Environment & setup section to report, and are not restated here.',
  adminDiagBackendCacheDownTitle: 'The gateway holds a cache client that is not answering',
  adminDiagBackendCacheDownDetail:
    'A client bound at boot that now fails its ping is a far-end failure. On a topology that needs shared state this closes the realtime lane: tickets cannot be minted, command leases cannot be taken, and the per-user socket budget cannot be read.',
  adminDiagBackendCacheDownObserved: 'that the cache client this gateway holds did not answer its ping',
  adminDiagBackendCacheDownCannotConfirm: 'that the realtime lane is failing as a result',
  adminDiagBackendCacheAbsentTitle: 'This deployment shape needs shared cache state and has none',
  adminDiagBackendCacheAbsentDetail:
    'The reported shape is the bundled compose stack, where more than one process has to agree about tickets, command leases and socket budgets. One process cannot hold that state for a fleet, so the realtime lane cannot work here until a cache client is bound.',
  adminDiagBackendCacheDownRemedySummary:
    'This gateway has a Redis client and the ping did not answer. The cache service is the thing to repair; no variable on this deployment changes the outcome while it is down.',
  adminDiagBackendCacheDownRemedyStepRunning:
    'Check the cache service is running and reachable from the gateway. A client that was bound at boot and now times out is a far-end failure, not a configuration one.',
  adminDiagBackendCacheDownRemedyStepRequired:
    'Treat this as load-bearing on this topology: the realtime lane keeps its tickets, command leases and per-user socket budget in shared state, so while the cache is down new sockets are refused and the lane cannot be re-established.',
  adminDiagBackendCacheDownRemedyStepNotRequired:
    'Read the requirement row beside this one before acting. If this topology does not need shared state, a cache that was configured anyway is worth fixing or removing, but it is not what is breaking the lane.',
  adminDiagBackendCacheDownRemedyStepNoMemory:
    'Do not switch CACHE_TYPE to memory to make this row go green. That silences the symptom and removes the shared state a multi-process deployment needs; the configuration rows for it live in the Environment & setup section.',
  adminDiagBackendCacheDownRemedyStepReread:
    'Re-read this pane once the cache answers. The ping is taken fresh on every status read.',
  adminDiagBackendCacheDownRemedyBecausePing:
    'The gateway reported that it holds a Redis client and that its ping did not succeed within the status endpoint timeout.',
  adminDiagBackendCacheDownRemedyBecauseRequired:
    'The reported deployment shape is the bundled compose stack, where shared cache state is required rather than optional.',
  adminDiagBackendCacheDownRemedyBecauseUnknown:
    'The deployment shape was not reported, so whether this cache is required here could not be established — the finding above caps its claim accordingly.',
  adminDiagBackendCacheAbsentRemedySummary:
    'This deployment shape needs shared cache state and this gateway has no Redis client at all. Configure one and restart — no rebuild.',
  adminDiagBackendCacheAbsentRemedyStepRows:
    'Open the Environment & setup section and read the CACHE_TYPE and REDIS_URL rows. Those are the two settings that decide whether a client is bound, and that section is where their presence and relevance are reported; this one only reports that the client is missing.',
  adminDiagBackendCacheAbsentRemedyStepConfigure:
    'Set the cache type and the connection for the cache service, then restart the gateway. The binding is made once, when the container is configured — a value that arrives afterwards is not read.',
  adminDiagBackendCacheAbsentRemedyStepLane:
    'Do not expect the realtime lane to work in the meantime. Tickets, command leases and the per-user socket budget are the shared state this client holds, and one process cannot hold them for a fleet.',
  adminDiagBackendCacheAbsentRemedyBecauseNoClient:
    'The gateway reported no Redis client, and the reported deployment shape is the bundled compose stack rather than the single container.',
  adminDiagBackendCacheAbsentRemedyBecauseSingle:
    'On the single container this would be correct and expected — the one process holding the sockets also holds that state — which is why this finding is raised only on a shape that needs it.',
  adminDiagBackendCommsHeading: 'Internal service communication',
  adminDiagBackendCommsDescription:
    'Whether this gateway reaches the other services, with what latency and in what failure class. Every row states what was MEASURED — a readiness probe outcome — rather than a verdict about the service, because the probe resolves its own base address and that address can differ from the one real calls use; the findings carry that inference separately and cap it. Which TRANSPORT the gateway uses to reach auth and the syncing server, and the per-call counters for it, are Environment & setup to report and are not restated here. Per-service failure detail is read by nothing in this module: it is free-form server text and is exactly where a probe failure puts the address it could not reach.',
  adminDiagBackendServiceLabelApiGateway: 'This gateway, self-reported',
  adminDiagBackendServiceLabelAuth: 'Auth service probe',
  adminDiagBackendServiceLabelSyncingServer: 'Syncing server probe',
  adminDiagBackendServiceLabelFiles: 'Files service probe',
  adminDiagBackendServiceLabelRevisions: 'Revisions service probe',
  adminDiagBackendServiceLabelWebsocketGateway: 'WebSocket gateway probe',
  adminDiagBackendValueAnsweringNotReady: 'answering, not ready',
  adminDiagBackendValueAnsweringRefusing: 'answering, refusing',
  adminDiagBackendValueDidNotConnect: 'did not connect',
  adminDiagBackendValueNotConfigured: 'not configured',
  adminDiagBackendServiceNoteApiGateway:
    'Not a probe. The process that answered this request adds itself to the list as reachable, unconditionally, so this row is a constant and is reported as undetermined rather than green. It is kept because its absence would be meaningful: a payload with no self-entry is not a payload this build understands.',
  adminDiagBackendServiceNoteAuth:
    'The one probe with a dependency check behind it: the auth readiness route runs a database query and a cache ping before answering, so this row failing and the storage rows failing are the same event seen twice. Every authenticated request on this deployment passes through this service.',
  adminDiagBackendServiceNoteSyncingServer:
    'The durable backend for notes. This probe failing is the clearest internal-communication cause of note syncing falling back to HTTP — but it is not proof of it: the probe resolves its own base address, which can differ from the one this gateway makes real calls on.',
  adminDiagBackendServiceNoteFiles:
    'The files lane only. This probe failing leaves notes syncing normally while uploads and downloads fail, which is why it is its own row rather than part of a single backend verdict.',
  adminDiagBackendServiceNoteRevisions:
    'Note history. A failure here is invisible until someone opens a revision list, so it is the probe most likely to be red for days without a complaint.',
  adminDiagBackendServiceNoteWebsocketGateway:
    'Expected to read "not configured" on the single container, where the gateway is composed in-process and there is no separate service to probe. Do not set a probe address to make this row go green: it would turn an accurate "not configured" into an inaccurate "unreachable" and change nothing about the realtime lane.',
  adminDiagBackendFilesTargetConfigured:
    'FILES_SERVER_PROBE_URL is set, so the probe dialled the internal address this deployment configured for the files service.',
  adminDiagBackendFilesTargetColocated:
    'FILES_SERVER_PROBE_URL is not set, so the probe fell back to loopback on the files port — and on every topology this repo ships that IS the files process: both the bundled compose stack and the single container run it beside the gateway, so no address needed configuring. The one arrangement that would defeat it is a files service running in a container of its own without this variable set, and that cannot be told apart from here; set FILES_SERVER_PROBE_URL if that is your deployment. Either way the address is not the open question — the credential is.',
  adminDiagBackendFilesTargetUnknown:
    'Whether a probe address was configured could not be established: this deployment reported no presence entry for FILES_SERVER_PROBE_URL. On the shipped topologies the fallback reaches the files process anyway, so nothing is claimed either way.',
  adminDiagBackendInProcessEvidence:
    'On a single container the gateway calls this service in-process, so its readiness route has no listener for the probe to dial. A probe that did not connect therefore says nothing about the service. The check that exercises it — a sync, a revision read, a file round trip — is what reports on it.',
  adminDiagBackendSelfReportObserved: 'that the gateway which answered this request listed itself as reachable',
  adminDiagBackendSelfReportCannotConfirm: 'that this gateway is healthy in any respect it did not test',
  adminDiagBackendProbeObserved:
    'that {{service}} answered an unauthenticated readiness route at the address this gateway probes it on',
  adminDiagBackendProbeCannotConfirm:
    'that an AUTHORIZED request to this service succeeds — the probe is unauthenticated, so a credential the far end refuses is invisible to it, and no probe completes a ranged read',
  adminDiagBackendCallPathObserved: 'that the readiness probe this gateway took for that service did not answer',
  adminDiagBackendCallPathCannotConfirm: 'that the address this gateway makes its application calls on is failing too',
  adminDiagBackendSlowestLabel: 'Slowest internal probe',
  adminDiagBackendSlowestNote:
    'The slowest answer any probed service gave, with how much of its allowed time it used. The fraction is the actionable half: a probe at four fifths of its deadline has not failed, and is one slow response away from being reported as unreachable — which is what an operator sees as a service that "flaps". The deadline is a constant of this build, so no configuration is read to derive it.',
  adminDiagBackendValueOfDeadline: 'of its deadline',
  adminDiagBackendNearestLabel: 'Service nearest its deadline',
  adminDiagBackendNearestNote:
    "Which probe the duration beside this belongs to. Named from this build's own closed list of services; a name reported by a newer gateway is counted in the row below and never printed.",
  adminDiagBackendReportedLabel: 'Services reported',
  adminDiagBackendReportedNote:
    'How many entries the payload carried. A count rather than a list, because the rows above are built from this build own closed names: a service a newer gateway reports is counted here and is never turned into a row label.',
  adminDiagBackendUnrecognisedLabel: 'Unrecognised services reported',
  adminDiagBackendUnrecognisedNote:
    'Entries whose name this build has no row for. They are not dropped silently — an unknown-but-reported service is still evidence — and they are not named either, because a name off the wire is the one field in this payload with an address-shaped future.',
  adminDiagBackendFileTransferTitle: 'File transfer has not been tested',
  adminDiagBackendFileTransferDetail:
    'The files probe is worth more than nothing: its readiness route answers 200 only when the files service\'s storage check passed and, where Redis is configured for it, Redis answered — so a green probe rules out the process being down and its storage or Redis being unreachable. What no row here does is exercise the authorized path a real transfer takes: mint a valet token at auth, present it to the files service, have the files service accept it, and complete a ranged read. A credential the far end refuses is invisible to an unauthenticated probe, and so is a stalled range request. One topology note, so this does not send you after a mechanism that cannot apply: two services holding non-empty VALET_TOKEN_SECRET or AUTH_JWT_SECRET values that DISAGREE would satisfy every row here and refuse every transfer — but on the images this repo ships that cannot happen, because the entrypoint exports both keys once, unprefixed, before supervisord starts, with no per-program environment, and auth and files read that same key from that same process environment. It is a live hypothesis only where the services are configured separately. Read the files rows as "nothing visible is misconfigured", never as "file transfers work": if attachments are failing, this screen has not cleared the files lane, and the field that would is named in this section’s header.',
  adminDiagBackendProbeDepthTitle: 'How deep these probes went cannot be established on an unidentified build',
  adminDiagBackendProbeDepthDetail:
    'Each probe asks a readiness route first and falls back to a plain liveness route when that answers 404 — and it reports the shallow result as "ok", with the distinction in a free-form field this pane does not read because it can carry an address. On a current image that fallback cannot fire for the files service: its readiness route has no middleware and answers only 200 or 503. But this build recorded no revision, so nothing here establishes that the running image is current, and the two unknowns compound: an unverifiable probe depth on an unidentifiable build. Stamp the build (SRN_DEPLOY_REVISION at image build time) and this resolves itself — the Environment & setup section carries that row. Until then, read every "answering" on this screen as "answered something", and see this section’s header for the one field that would report probe depth directly.',
  adminDiagBackendProbeDepthObserved: 'that this build recorded no revision, and that the probe reports no depth',
  adminDiagBackendProbeDepthCannotConfirm: 'whether any given probe verified readiness or only liveness',
  adminDiagBackendProbeFailedTitleOne: 'An internal readiness probe is failing',
  adminDiagBackendProbeFailedTitleMany: 'Several internal readiness probes are failing',
  adminDiagBackendProbeFailedDetail:
    'The rows above name which ones and in what way. The inference that this gateway application calls to those services are failing too is NOT claimed: the probe resolves its own base address and it can differ from the one real calls use, so the probe travels with the call path without being required by it.',
  adminDiagBackendWsNotProbedTitle: 'No websocket gateway is probed on this deployment',
  adminDiagBackendWsNotProbedDetail:
    'Stated as a finding rather than left as a quiet row because the obvious action on it is the wrong one. On the single container the gateway is composed in-process and there is nothing to probe, so this is the expected reading and setting a probe address would make the row worse, not better.',
  adminDiagBackendNearDeadlineTitle: 'An internal probe is close to its deadline',
  adminDiagBackendNearDeadlineDetail:
    'Nothing has failed. This is the state that precedes a service appearing to flap between answering and unreachable, and it is the only warning available before the first timeout — a probe is either inside its deadline or it is a failure, with nothing in between.',
  adminDiagBackendFileTransferRemedySummary:
    'Run “File transfer round trip”. Nothing here is misconfigured as far as this screen can see, and nothing here establishes that a transfer works either: one real upload and read-back settles it.',
  adminDiagBackendFileTransferRemedyStepRun:
    'Press Run all checks, or run “File transfer round trip” on the Checks tab. It uploads one throwaway object of random bytes, reads it back, compares it and deletes it; it creates no file in your account and touches none of yours. Attaching a small file to a note and opening it again establishes the same thing by hand. That exercises the whole authorized path — a valet token minted at auth, presented to the files service, accepted, and a ranged read completed — which is the part no probe on this screen touches.',
  adminDiagBackendFileTransferRemedyStepRows:
    'If that fails, read the files rows above as "the process is up and its storage answered" and nothing more. A credential the far end refuses and a stalled range request are both invisible to an unauthenticated readiness probe.',
  adminDiagBackendFileTransferRemedyStepSecrets:
    'Check VALET_TOKEN_SECRET and AUTH_JWT_SECRET agree across auth and the files service only where those services are configured SEPARATELY. On the images this repo ships the entrypoint exports both keys once, unprefixed, before supervisord starts, so a disagreement cannot arise there and chasing one is a dead end.',
  adminDiagBackendFileTransferRemedyBecauseProbe:
    'The files readiness route answered, which rules out the process being down and its storage or Redis being unreachable — and establishes nothing about an authorized transfer.',
  adminDiagBackendFileTransferRemedyBecauseAlways:
    'This finding is raised whenever the files probe is reported at all, including when it reads perfectly. It is the absence of a stronger test, not a symptom.',
  adminDiagBackendProbeDepthRemedySummary:
    'Stamp the image with its revision and this resolves itself. It cannot be fixed on the running container: the identity is only published when the baked marker and the runtime value agree, so setting the variable now changes nothing.',
  adminDiagBackendProbeDepthRemedyStepRebuild:
    'Rebuild AND restart with the revision in the environment for the whole command: SRN_DEPLOY_REVISION=$(git rev-parse HEAD) docker compose up -d --build. The Environment & setup section carries the same instruction against the identity row it belongs to, and this finding clears with it.',
  adminDiagBackendProbeDepthRemedyStepRead:
    'Until then, read every "answering" on this screen as "answered something". A service whose readiness route 404s is re-probed for liveness and still reports ok, with the distinction in a free-form field this pane refuses to read because it can carry an address.',
  adminDiagBackendProbeDepthRemedyStepNotFault:
    'Do not treat this as a service fault. Nothing is reported down by it: it is the pane saying it cannot establish how deep its own probes went.',
  adminDiagBackendProbeDepthRemedyBecauseRevision:
    'This build recorded no revision, so nothing here establishes that the running image is new enough for the shallow probe path to be impossible.',
  adminDiagBackendProbeDepthRemedyBecauseCompound:
    'The two unknowns compound: an unverifiable probe depth on an unidentifiable build. Either one alone would be reportable; together they are not.',
  adminDiagBackendProbeFailedRemedySummaryOne:
    'A readiness probe this gateway takes is failing: {{services}}. The services they probe are what has to be repaired; nothing on this screen is a setting that changes the outcome.',
  adminDiagBackendProbeFailedRemedySummaryMany:
    '{{failed}} readiness probes this gateway takes are failing: {{services}}. The services they probe are what has to be repaired; nothing on this screen is a setting that changes the outcome.',
  adminDiagBackendProbeFailedRemedyStepUnreachable:
    'Check that each service listed is running. A probe that does not connect is either a stopped service or a network path that does not exist, and both are on the other end.',
  adminDiagBackendProbeFailedRemedyStepAlive:
    'Check the logs of each service listed. They answered the probe, so the processes are alive and something they depend on is not — most often their own database or cache.',
  adminDiagBackendProbeFailedRemedyStepLatency:
    'Read the latency row beside them. A probe that failed slowly was waiting for its deadline; one that failed instantly was refused outright, which is a different far end and a different fix.',
  adminDiagBackendProbeFailedRemedyStepNotProof:
    'Do not treat a failed probe as proof that application calls are failing. The probe resolves its own base address, which can differ from the one this gateway makes real calls on — that is exactly why the finding above reports as undetermined instead of claiming an outage.',
  adminDiagBackendProbeFailedRemedyStepReread:
    'Re-read this pane after repairing the service. Every probe is taken fresh on each status read; nothing is cached, and nothing here needs a restart.',
  adminDiagBackendProbeFailedRemedyBecauseUnreachable:
    'At least one probe reported the service unreachable: the connection itself did not complete.',
  adminDiagBackendProbeFailedRemedyBecauseReachable:
    'Every failing probe reported the service reachable: it answered, and the answer was not a ready one.',
  adminDiagBackendProbeFailedRemedyBecauseNoAddress:
    'This pane never reports which address was probed. The services are named from this build own closed list, and no address, port or path is read from the payload at all.',
  adminDiagBackendWsNotProbedRemedySummary:
    'No websocket gateway is probed on this deployment, and on the single container that is correct: the gateway is composed in-process, so there is no separate service to probe. Do not set WEB_SOCKET_SERVER_URL to make this row go green.',
  adminDiagBackendWsNotProbedRemedyBecauseUnset:
    'The probe reported this service as not configured, which is the one branch that never had an address to dial.',
  adminDiagBackendWsNotProbedRemedyBecauseWorse:
    'Setting a probe address for a service that does not run would turn an accurate "not configured" into an inaccurate "unreachable", and change nothing about whether the realtime lane works.',
  adminDiagBackendWsNotProbedRemedyBecauseSection:
    'What the realtime lane is actually doing is the WebSocket section to report, and it does not depend on this row.',
  adminDiagBackendNearDeadlineRemedySummary:
    'An internal readiness probe took most of the time it is allowed. It has not failed, and at this latency it is one slow response away from being reported unreachable.',
  adminDiagBackendNearDeadlineRemedyStepService:
    'Look at the service named in the row above rather than at this gateway. The probe is a single readiness request; a slow answer is the far end being slow.',
  adminDiagBackendNearDeadlineRemedyStepDeps:
    'Check the database and cache that service depends on first. Pool exhaustion and lock waits present as latency, which is the symptom this pane is least able to attribute on its own.',
  adminDiagBackendNearDeadlineRemedyStepFlap:
    'Expect the row beside this one to flip between "answering" and "unreachable" while this holds. That alternation is this latency, not two different faults.',
  adminDiagBackendNearDeadlineRemedyBecauseFraction:
    'The slowest reported probe used at least three quarters of the deadline this gateway gives it.',
  adminDiagBackendNearDeadlineRemedyBecauseConstant:
    'The deadline is a constant of this build, mirrored from the gateway own probe timeouts, so the fraction is derived without reading any configuration.',
  adminDiagBackendQueueHeading: 'Event delivery and queues',
  adminDiagBackendQueueDescription:
    'Which queue the halves of this deployment are pointed at. Whether the consumer loop is actually turning, whether a push bridge is attached and how many pushes have been dispatched are the WebSocket section to report, and are not restated here. Nothing in this block reads or reports a queue address, an endpoint or a credential: a separation STATE answers the diagnostic question, and an address would answer nothing this block asks.',
  adminDiagBackendFanOutLabel: 'Event fan-out',
  adminDiagBackendFanOutNote:
    'How domain events and realtime pushes leave this process: over a queue, or in-process. Derived from whether a queue is configured at all, which is a presence boolean — no queue address is read, and none could be. Both modes are correct configurations, so this row carries no verdict; it is the context the separation row below is read against.',
  adminDiagBackendTopicLabel: 'Event topic configured',
  adminDiagBackendTopicNote:
    'Whether a publish topic is configured alongside the queue. Presence only. Absent is a supported configuration on a single-node deployment, which fans events out in-process instead, so this is never a fault on its own.',
  adminDiagBackendPrefixLabel: 'Gateway event queue prefix',
  adminDiagBackendPrefixNoteUnknown:
    'Whether this gateway has a queue of its OWN, derived from two presence booleans: the prefixed `API_GATEWAY_SQS_QUEUE_URL` and the bare `SQS_QUEUE_URL`. Not derivable here — the prefixed name was not reported, or it is absent while the bare name was not reported either, and that pair is consistent both with an inherited queue and with no queue at all. No address is read in any case. This row carries no verdict: it reports a configuration, and the separation row below is where the question it half-answers lives.',
  adminDiagBackendPrefixNoteOwn:
    "This gateway has a queue of its own: the prefixed variable is set, and the container writes the gateway's dotenv from that prefix. That is the fix for the measured defect below being IN PLACE. It is not proof of separation — presence cannot compare two addresses, and nothing here reads one — but its absence is how the defect happens.",
  adminDiagBackendPrefixNoteNotOwn:
    'A queue is configured and this gateway has none of its own, so it is reading whatever the bare name points at. CORRECT on a deployment with no other consumer, and the exact configuration of the measured defect on one with workers: a queue delivers each message once, so two consumers split the traffic instead of each seeing it. Which of those this is cannot be derived from presence, and the row below says so rather than guessing.',
  adminDiagBackendPrefixNoteNone:
    'Neither name is set, so there is no queue for the halves of this deployment to share. Events fan out in-process, which is a supported configuration and is the single-node default.',
  adminDiagBackendPrefixNotePresenceOnly:
    'Presence only — no queue address, endpoint or credential is read, and none could be. This row carries no verdict of its own, because the same two booleans are produced by a deployment where this is correct and by one where it is the fault.',
  adminDiagBackendConsumersLabel: 'Co-resident queue consumers',
  adminDiagBackendConsumersNote:
    'How many queue consumers live in THIS process group: the gateway, when a queue is configured for it, plus one for each supervisord worker beside it. A cardinality, never an address, and SUPPORTING EVIDENCE rather than a verdict — which is why it carries no tone whatever it reads. A ONE DOES NOT MEAN "NO COLLISION": it means "the only consumer I can see", which is exactly what a deployment whose workers run in another container reports. ABSENT DOES NOT MEAN ZERO OR ONE either: nothing at all means the control channel did not answer, so no census was taken. The verdict this feeds is the row below, which the server derives from this count and the queue presence pair together, once, so the two cannot disagree.',
  adminDiagBackendConsumersNothingEvidence:
    'The server reported that this deployment fans events out in-process, with no queue configured. There are no queue consumers to count.',
  adminDiagBackendSeparationLabel: 'Queue separation',
  adminDiagBackendValueUnclassifiable: 'not classifiable from here',
  adminDiagBackendSeparationNote:
    'Whether the halves of this deployment consume SEPARATE queues or one between them — the highest-value fact in this block, and a measured defect of this repo rather than a hypothetical: workers once inherited the gateway queue address, both halves consumed from one queue, and roughly four in five realtime pushes plus revision and e-mail events went to whichever consumer won the race and were then deleted, with nothing logged, because both consumers succeeded on different messages. The verdict is derived ONCE, on the server, from the queue presence pair and the consumer census above, so this row and that count cannot drift apart.',
  adminDiagBackendSeparationNoteOld: 'Nothing was reported here: a server older than this block.',
  adminDiagBackendSeparationNoteWithheld:
    'THE SERVER LOOKED AND WITHHELD A VERDICT, which is a different answer from not looking and is the only form this fact has for saying so. It happens on a deployment reading a bare queue with no second co-resident consumer to compare against, or where no census could be taken at all — and a second consumer may still exist in another container, which this process cannot see. So no verdict, rather than the reassuring one.',
  adminDiagBackendSeparationNoteVerdicts:
    'Only "inherited-shared-queue" carries a verdict here, and it is the proven one: a bare queue with a second co-resident consumer draining it. "none" is deliberately left without one — the server reaches it from the deployment MODE alone, and a compose deployment running no workers fans events out in-process perfectly well, so a tone there would be a judgement about which services are running made from a field that does not say. "in-process-fan-out" is the single container, where the fan-out is a function call and is correct rather than missing.',
  adminDiagBackendQueueSharedTitle: 'Two consumers are reading one event queue',
  adminDiagBackendQueueSharedDetail:
    'Each message is delivered to whichever consumer takes it first and is then deleted, so the other half of the deployment never sees it. The visible symptom is intermittent: most realtime pushes do not arrive, revision and e-mail events go missing, and every individual component looks healthy because each one is processing the messages it did win.',
  adminDiagBackendQueueSharedRemedySummary:
    'Give the in-process gateway its own queue instead of the one the workers consume. On the bundled compose stack that is the API_GATEWAY_SQS_* prefix, which the entrypoint projects separately. Restart only — no rebuild.',
  adminDiagBackendQueueSharedRemedyStepSet:
    'Set the API_GATEWAY_SQS_* variables so the in-process gateway has its own queue, endpoint and credentials rather than inheriting the bare SQS_QUEUE_URL the workers read.',
  adminDiagBackendQueueSharedRemedyStepSplit:
    'Do not point both halves at one queue and expect fan-out. A queue delivers each message once; two consumers on it is a split of the traffic, not a copy of it.',
  adminDiagBackendQueueSharedRemedyStepConfirm:
    'Restart, then confirm by watching pushes arrive on a second device rather than by re-reading this row — the row reports configuration separation, and delivery is what you are actually checking.',
  adminDiagBackendQueueSharedRemedyBecauseInherited:
    'The deployment reported that the in-process gateway consumes a queue it did not configure for itself.',
  adminDiagBackendQueueSharedRemedyBecauseMeasured:
    'This exact state was measured live on the bundled compose stack and cost roughly four in five realtime pushes. It is recorded here because nothing in the system logs it: both consumers succeed, on different messages.',
} as const

export default adminBackendDiagnostics
