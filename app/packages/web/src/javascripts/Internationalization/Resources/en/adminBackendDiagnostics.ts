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
} as const

export default adminBackendDiagnostics
