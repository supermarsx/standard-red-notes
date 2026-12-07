const adminDiagnosticsEnvironment = {
  adminDiagEnvShapeHeading: 'Deployment shape',
  adminDiagEnvShapeDescription:
    'What kind of deployment this is, which decides which remedies even apply. Nothing here is a verdict about whether the deployment works — these rows are the context every other row in this section is read against.',
  adminDiagEnvShapeHomeServer: 'single container (home server)',
  adminDiagEnvShapeSelfHosted: 'bundled compose stack',
  adminDiagEnvShapeUnset: 'started outside the shipped entrypoints',
  adminDiagEnvShapeOther: 'unrecognised MODE, behaves as unset',
  adminDiagEnvShapeUnreportedNote:
    'This server build does not report its topology, so every remedy in this section falls back to generic advice. That is stated rather than hidden: advice chosen against an assumed topology is the confidently wrong answer this pane exists to end.',
  adminDiagEnvModeNoteHomeServer:
    'One process holds everything. The durable command port is bound in-process and unconditionally, so no gRPC variable is read in this shape at all and this pane will not recommend one. Redis is not needed for realtime here either: the ticket, lease and socket-budget state a fleet would share has nowhere else it needs to be.',
  adminDiagEnvModeNoteSelfHosted:
    'The shipped multi-container compose stack. The gRPC branch IS reachable here, but only when SERVICE_PROXY_TYPE resolves to exactly "grpc" — which the supervisor wrapper now decides for itself, with a reason, reported in the next block.',
  adminDiagEnvModeNoteUnset:
    'No MODE at all, which is a process started outside the shipped entrypoints — a bare yarn start, or a test harness — rather than an ordinary deployment. Topology-conditional advice is still derived from the other fields, but this is the one shape whose remedies were never exercised on a real deployment.',
  adminDiagEnvModeNoteOther:
    'MODE is set to something this build does not recognise. The container behaves as if it were unset, and the value itself is refused rather than printed.',
  adminDiagEnvModeRawNote:
    'The raw setting behind the row above, printed because it is what an operator greps their compose file for. An unrecognised value collapses to "other" and is never echoed.',
  adminDiagEnvGrpcAppliesLabel: 'gRPC variables apply here',
  adminDiagEnvGrpcAppliesNote:
    'The single field that stops this pane recommending a variable this deployment never reads. On a single container the gRPC construction block is the other branch of the home-server check, so no environment variable reaches it — and the durable command port is bound in-process regardless, which is why nothing is lost by that.',
  adminDiagEnvProxySettingNote:
    'Only the exact string "grpc" selects the gRPC branch. The other two documented values are deliberate rather than mistakes and are reported as themselves: "http" is an explicit pin to the HTTP proxies, and "auto" is the self-configuring default the setup script writes. Read any of them together with the decision row in the next block: since the lane became self-configuring, neither "auto" nor "unset" here means nobody decided — it means the resolver decided, and recorded why.',
  adminDiagEnvProxyBoundLabel: 'Service proxy in use',
  adminDiagEnvProxyBoundNote:
    'The branch that actually ran when the container was configured, not a re-derivation of the conditions. It is a BOOT-TIME fact and cannot change afterwards, which is exactly why the runtime counters in the next block exist.',
  adminDiagEnvCacheNote:
    '"memory" suppresses the Redis binding entirely, so REDIS_URL is not read while it is set that way. On a single container this is forced to memory on purpose and is not a misconfiguration.',
  adminDiagEnvRedisBoundLabel: 'Redis client bound',
  adminDiagEnvRedisBoundNote:
    'Whether a Redis client exists in this container. Deliberately informational: "no" is expected and correct on a single container, where the realtime shared state lives in the one process holding the sockets, and it only means something on a multi-replica deployment.',
  adminDiagEnvSyncSwitchLabel: 'Realtime sync switch',
  adminDiagEnvSyncSwitchNote:
    'WEBSOCKET_SYNC_ENABLED. Only the exact string "false" is the kill switch, and it is a deliberate one — someone turned the lane off. Any other non-empty value makes the gateway refuse to start, so it cannot be the cause of a running-but-broken lane. What the socket is actually doing is the WebSocket section\'s to report; this row is the setting only.',
  adminDiagEnvUptimeLabel: 'Time since this process started',
  adminDiagEnvUptimeNote:
    'The answer to "I changed the setting and restarted — did it take?", which is the most-asked question in this area. A duration rather than a start instant: the question is whether the restart happened after the edit, and a duration answers it without putting a clock into a public report. This is the GATEWAY process; the auth process has its own row below, because the two differ exactly when one half restarted alone — the state in which a setting took on one container and not the other. Read the row below against this one rather than either alone.',
  adminDiagEnvAuthUptimeLabel: 'Time since the auth process started',
  adminDiagEnvAuthUptimeNote:
    'The same question asked of the other half. A large gap between this and the row above is not a fault in itself — containers do restart independently — but it is the single fact that explains a setting which "did not take": one process re-read the configuration and the other did not. Absent whenever the auth runtime probe did not answer, which the probe row states; on the single container auth has no HTTP listener and this is absent by design.',
  adminDiagEnvAuthProbeLabel: 'Auth runtime read',
  adminDiagEnvAuthProbeNote:
    "Whether the gateway could read the AUTH process's runtime route, which is where the two effective cookie attributes, the legacy-session switch and auth's own uptime come from. It carries NO verdict in any state: on the bundled single container auth runs in-process with no HTTP listener, so a dial that does not complete is correct there, and whether the auth SERVICE is up is the Database & internal comms section's probe rather than this one.",
  adminDiagEnvAuthProbeUnreported:
    'Nothing was reported for it: a server older than this block, which is also why the four rows it gates are absent.',
  adminDiagEnvAuthProbeUnrecognised:
    'The server reported an outcome this build has no name for, and the value itself is refused rather than printed. The gap is on the CLIENT; a client update names it.',
  adminDiagEnvAuthProbeAnswered:
    'The auth process answered its runtime route, so the four auth-owned facts below were read from the process that owns them.',
  adminDiagEnvAuthProbeUnreachable:
    "The dial did not complete. ORDINARY ON THE SINGLE CONTAINER, where auth runs in-process and has no HTTP listener at all — the rows below are absent there by design, not by fault. On a multi-container deployment it means the auth service did not answer on the address this gateway probes, and whether that service is up is the Database & internal comms section's row rather than this one.",
  adminDiagEnvAuthProbeNotConfigured:
    'This gateway has no auth probe address, so nothing was dialled. The four facts below cannot be read on this deployment and their absence is explained rather than left blank.',
  adminDiagEnvAuthProbeUnreadable:
    'Auth answered and the body carried nothing this gateway could admit: an auth older than the route, or something else answering on that port. The gateway reads that body by allowlist, so an unreadable answer yields no fields rather than fields of unknown provenance.',
  adminDiagEnvTransportHeading: 'Durable backend transport',
  adminDiagEnvTransportDescription:
    'How this gateway reaches the durable backend, why that transport was chosen, and whether it is actually being used. The boot-time branch and the runtime counters are both here on purpose: either one alone has been read as healthy over a deployment that was not.',
  adminDiagEnvDecisionLabel: 'Why this transport was chosen',
  adminDiagEnvDecisionNote:
    'The self-configuring lane records WHICH condition declined gRPC, and that reason is the difference between a deployment where HTTP is correct ("not-colocated": there is no co-located syncing server to speak gRPC to) and one where something is wrong ("syncing-grpc-unreachable": a dial target was configured and the port did not answer). It is also the only thing on the wire that carries the resolver\'s measurement of the internal secret: "no-secret" is the resolver declining because that secret fell short, which is what the threshold row below reads.',
  adminDiagEnvDecisionUnreported:
    'Nothing was reported for it here. The field is on the deployment block, so this is a server older than it rather than a fact nobody publishes — and the reason is undetermined, which is not the same as the variable having been unset.',
  adminDiagEnvDecisionUnset:
    'This deployment reports that NO LAUNCHER RECORDED A DECISION, which is a different fact from the reason being undetermined. It is an image older than the export fix, or a gateway started outside the shipped supervisor — a bare start, or a harness — where the resolver does not run at all. Nothing is wrong with the transport on the strength of this row.',
  adminDiagEnvDecisionOther:
    'The launcher recorded a token its own gateway could not name, so the server collapsed it to this sentinel rather than passing the value on. Its boot log names the raw token.',
  adminDiagEnvDecisionUnrecognised:
    "The server reported a decision code this build has no name for, and the value itself is refused rather than printed. The gap is on the CLIENT: a client update is what names it, and the server's boot log names it in the meantime.",
  adminDiagEnvSecretLabel: 'Internal gRPC auth secret',
  adminDiagEnvSecretSufficient: 'at least 32 bytes',
  adminDiagEnvSecretTooShort: 'set, shorter than 32 bytes',
  adminDiagEnvSecretUnmeasured: '(length not established)',
  adminDiagEnvSecretThresholdUnreported: '(threshold not established: no lane decision reported)',
  adminDiagEnvSecretNote:
    'Three states, never a length and never the value. A secret below 32 bytes counts as UNCONFIGURED to the durable adapter, which then never reports ready — so a short secret and an absent one have the same consequence and completely different fixes. "At least 32 bytes" is reported as undetermined on purpose: the length passing is necessary and not sufficient, because the gateway and the syncing server must also hold the SAME secret, and two valid secrets that disagree fail exactly like one short one.',
  adminDiagEnvSecretUnreportedNote:
    'The threshold check did not run here, and this row says so rather than leaving a blank where its answer belongs. What measures this secret against the minimum is the boot-time lane resolver, and the only way its answer reaches this pane is the lane DECISION — a closed enum, one of whose members is the resolver declining because the secret fell short. This deployment reported no decision this row can read, which is one of two things: a server older than the field, or a server reporting that no launcher recorded one at all — a gateway started outside the shipped supervisor, where the resolver never runs. The decision row above says which. The missing fact is an enum member, not a measurement: this pane never reads the secret, never receives it, and could not measure it if it did. Until a decision arrives, presence is all that is observed, and it is reported as the proxy it is.',
  adminDiagEnvSecretUnmeasuredNote:
    'The boot-time lane resolver returned before it reached the length test on this deployment, so presence is all that was observed.',
  adminDiagEnvSecretInProcessEvidence:
    'The server reports its service proxy as direct-call: the gateway calls the durable backend in-process, so no internal gRPC secret is read and there is none to judge.',
  adminDiagEnvSecretObserved: 'that the boot-time lane resolver measured the secret at or above the 32-byte minimum',
  adminDiagEnvSecretClaim: 'that the gateway and the syncing server hold the same secret',
  adminDiagEnvPresenceObserved: 'that {{key}} is set to a non-empty value',
  adminDiagEnvPresenceClaim: 'that its value is one this deployment accepts',
  adminDiagEnvSecretOriginLabel: 'Internal gRPC secret origin',
  adminDiagEnvSecretOriginSupplied:
    'The operator supplied the secret, so it is a value they hold and can rotate in their own configuration rather than one living on a volume. This is the state that survives every restart and every volume reset. It still says nothing about whether the syncing server holds the SAME value, which is the row above.',
  adminDiagEnvSecretOriginPersisted:
    'The secret was read back from the launcher\'s persistence path, so it survives a restart. Worth telling apart from "supplied": rotating it means replacing a file on a volume, not editing a variable, and a volume reset will mint a new one.',
  adminDiagEnvSecretOriginMintedPersisted:
    'The launcher minted the secret and wrote it down, so it survives a restart. This is the ordinary state of a deployment nobody configured by hand, and it is a correct one.',
  adminDiagEnvSecretOriginMintedEphemeral:
    'THE STATE THAT LOOKS LIKE SUCCESS. The launcher minted a secret and could not persist it, so it exists for the life of this process and nowhere else. It is correct right now and stops being correct the moment one half of the deployment restarts without the other: both halves then hold valid secrets that disagree, which fails exactly like one short secret — the connection succeeds and readiness never arrives — and nothing logs the divergence.',
  adminDiagEnvSecretOriginNotColocated:
    'There is no co-located syncing server to share a durable-command secret with, so the launcher prepared none. Correct rather than missing: this is the same deployment shape that makes HTTP the right transport, and no value set here would change it.',
  adminDiagEnvSecretOriginMintFailed:
    'The launcher had no secret supplied, none persisted, and could not mint one. There is nothing for the durable adapter to authenticate with, so the durable command port never reports ready and note syncing is withheld while the socket carries everything else.',
  adminDiagEnvSecretOriginUnset:
    "No launcher recorded a state. That is an image older than the fix that made the launcher EXPORT its decisions — until then the value was set in the launcher's own shell and no child process, the gateway included, could see it — or a gateway started outside the shipped supervisor, where the launcher does not run at all. It is not a statement that no secret was prepared.",
  adminDiagEnvSecretOriginOther:
    'The LAUNCHER recorded a state its own gateway could not name, which is what this token is: the server collapsed it rather than passing the value on. Nothing is known about the secret beyond the row above.',
  adminDiagEnvSecretOriginUnrecognised:
    "The server reported an origin state this build has no name for, and the value itself is refused rather than printed. The gap is on the CLIENT: a newer server knows a state this one does not, so a client update is what explains it, and the server's own boot log names it in the meantime.",
  adminDiagEnvSecretOriginUnreported:
    'How the durable-command secret the socket SYNC_ITEMS lane needs came to be — supplied, read back from a persistence path, minted, or not prepared at all. A state, never the secret and never its length. This server did not report one: either it predates the field, or it predates the fix that made the launcher export its decisions to the gateway process at all.',
  adminDiagEnvGrpcHealthLabel: 'gRPC transport health',
  adminDiagEnvGrpcHealthHttpConfig: 'HTTP by configuration',
  adminDiagEnvGrpcHealthInProcess: 'in-process, no transport',
  adminDiagEnvGrpcHealthNoFallback: 'gRPC, no fallback recorded',
  adminDiagEnvGrpcHealthServingHttp: 'gRPC bound, HTTP serving',
  adminDiagEnvGrpcHealthNote:
    'The row the boot-time topology could not produce. "Service proxy in use" is recorded once, when the container is configured, so a gRPC listener that dies afterwards leaves it reading "grpc" forever while every call is served over HTTP. Read with the per-call counters below, three states separate where there used to be two — and "no fallback recorded" is reported as undetermined because an idle gateway reads identically to a healthy one.',
  adminDiagEnvGrpcHealthObserved: 'that no gRPC call has fallen back to HTTP since this process started',
  adminDiagEnvGrpcHealthClaim: 'that the gRPC lane is carrying calls at all',
  adminDiagEnvDegradedCallsLabel: 'Calls served over HTTP instead of gRPC',
  adminDiagEnvDegradedCallsNote:
    "A gRPC attempt failed in a replay-safe way and the HTTP transport took the call. The request itself was served; what is lost is the operator's belief that they are on gRPC. A count of zero is informational rather than healthy, because an idle gateway produces the same zero.",
  adminDiagEnvRefusedCallsLabel: 'Calls refused rather than retried',
  adminDiagEnvRefusedCallsNote:
    'A gRPC attempt failed and a second delivery over HTTP would not have been safe — a write with nothing to deduplicate it against, on a failure class that cannot prove the write was not already applied. These requests FAILED, and that is the intended outcome: a duplicated write materialises as a conflicted-copy note, which is worse than an error the client retries. The number is here so that a degradation count cannot be read as the gateway having absorbed an outage.',
  adminDiagEnvLastFailureLabel: 'Most recent gRPC failure',
  adminDiagEnvLastFailureNote:
    '"channel-unavailable" is the listener being gone, and is the usual reading. "method-unimplemented" means the two sides disagree about the protocol, which no restart fixes. "application" means the backend deliberately answered that way, and no transport change helps.',
  adminDiagEnvLastLaneLabel: 'Lane of the most recent gRPC failure',
  adminDiagEnvLastLaneNote:
    'Which call path failed. "session-validation" degrades every authenticated request on this gateway; "items-sync" degrades note syncing only. They are kept apart because the first is a whole-deployment symptom and the second is not.',
  adminDiagEnvLastAgeLabel: 'Time since the last gRPC failure',
  adminDiagEnvLastAgeNote:
    'How long ago, not when. A failure ten seconds old is a live outage; one that happened hours ago and has not recurred is history — and the counters beside it do not reset on their own.',
  adminDiagEnvNoFailureEvidence:
    'The gateway reported its gRPC fallback counters and both read zero, so there is no failure for this row to describe.',
  adminDiagEnvSecretTooShortTitle: 'The internal gRPC auth secret is shorter than the minimum',
  adminDiagEnvSecretAbsentTitle: 'The internal gRPC auth secret is not set',
  adminDiagEnvSecretShortDetail:
    "The durable command port counts a secret below 32 bytes as unconfigured and never reports ready, so note syncing is withheld while the socket stays up and carries everything else. This is a configuration fact; what the socket is actually advertising is the WebSocket section's to report, and is not restated here.",
  adminDiagEnvSecretEphemeralTitle: 'The durable-command secret exists only in this process',
  adminDiagEnvSecretMintFailedTitle: 'The launcher could not obtain a durable-command secret',
  adminDiagEnvSecretEphemeralDetail:
    'The launcher minted the secret and could not write it down, so it is correct for exactly as long as this process lives. It stops being correct the moment one half of the deployment restarts without the other: both halves then hold valid secrets that disagree, which fails exactly like one short secret — readiness never arrives — and nothing logs the divergence. This is the state that looks like a working deployment from outside.',
  adminDiagEnvSecretMintFailedDetail:
    'Nothing was supplied, nothing was persisted and minting failed, so the durable adapter has no credential and never reports ready. Note syncing is withheld while the socket stays up and carries collaboration, API RPC, invites and files, which is why every other panel looks healthy.',
  adminDiagEnvListenerTitle: 'A gRPC listener this gateway dials did not answer',
  adminDiagEnvListenerDetail:
    'The lane resolver probed the configured dial target at boot, got no answer, and kept HTTP rather than selecting a transport with no fallback. That is the correct behaviour, and it is also the reason the gRPC variables on this deployment look configured and do nothing.',
  adminDiagEnvServingHttpTitle: 'This gateway bound gRPC and is serving over HTTP',
  adminDiagEnvServingHttpDetail:
    'At least one call has fallen back. The boot-time topology still reports a bound gRPC proxy — correctly, because that is what happened at boot — so this state is invisible everywhere except these counters.',
  adminDiagEnvRefusedTitle: 'Calls failed rather than being retried on HTTP',
  adminDiagEnvRefusedDetail:
    'A second delivery of these calls could have duplicated a write, so the gateway surfaced the failure instead of absorbing it. The requests failed and the clients saw errors. This is the intended trade and it must stay visible, because a degradation count on its own reads as an outage that was handled.',
  adminDiagEnvRemedyRestartBoth: 'Restart both containers, then re-read this pane.',
  adminDiagEnvRemedyShortSummary:
    'The internal gRPC auth secret is not usable, so the durable command port never reports ready. Set it to at least 32 bytes, identically on both sides. Restart only — no rebuild.',
  adminDiagEnvRemedyShortStepSet:
    'Set SYNCING_SERVER_INTERNAL_GRPC_AUTH_SECRET to a strong random value of at least 32 bytes.',
  adminDiagEnvRemedyShortStepSame:
    'Set the SAME value on the syncing server. Two valid secrets that disagree fail exactly like one short secret: the connection succeeds and readiness never arrives.',
  adminDiagEnvRemedyShortStepMinimum:
    'Below 32 bytes the adapter counts the secret as unconfigured. There is no partial credit, and no log line that names the length.',
  adminDiagEnvRemedyShortBecausePresent:
    'The variable IS set, and the boot-time lane resolver measured it below the 32-byte minimum. This is the state the stock advice to "configure the secret" reads as already done.',
  adminDiagEnvRemedyShortBecauseAbsent:
    'The variable is not set, and the boot-time lane resolver recorded that as the reason it declined the gRPC lane.',
  adminDiagEnvRemedyShortBecauseNoLength:
    'No length is reported on this screen or in the copyable report, deliberately: the threshold is the diagnostic fact, the length is a fact about a secret.',
  adminDiagEnvRemedyEphemeralSummary:
    'The durable-command secret was minted for this process only and never written down, so it changes on the next start. Supply it explicitly, or make its persistence path writable. Restart only — no rebuild.',
  adminDiagEnvRemedyMintFailedSummary:
    'The launcher could not obtain or mint a durable-command secret at all, so the durable command port never reports ready. Supply one explicitly. Restart only — no rebuild.',
  adminDiagEnvRemedyDurableStepSet:
    'Set SYNCING_SERVER_INTERNAL_GRPC_AUTH_SECRET to a strong random value of at least 32 bytes, in the place this deployment actually reads — on the bundled compose stack that is the .env compose forwards, not the container environment directly.',
  adminDiagEnvRemedyDurableStepSame:
    'Set the SAME value on the syncing server. A supplied secret is the one state that does not depend on anything surviving a restart.',
  adminDiagEnvRemedyDurableStepVolumeEphemeral:
    'If you would rather the container keep minting it, give the data volume the launcher persists it to a writable mount. An ephemeral mint is not a safe steady state: it is correct until one half restarts without the other, and then both sides hold valid secrets that disagree.',
  adminDiagEnvRemedyDurableStepVolumeFailed:
    'If you would rather the container mint it, give the data volume the launcher persists it to a writable mount. Nothing was minted here, so a read-only or absent mount is the first thing to check.',
  adminDiagEnvRemedyDurableBecauseEphemeral:
    'The launcher recorded that it minted the secret and could not persist it. That is reported as a state and never as a value, and this pane never receives the secret itself.',
  adminDiagEnvRemedyDurableBecauseFailed:
    'The launcher recorded that minting the secret failed. That is reported as a state and never as a value, and this pane never receives the secret itself.',
  adminDiagEnvRemedyDurableBecauseHealthy:
    'This is the failure that presents as healthy from outside: the socket stays up and carries everything except note syncing, which is withheld rather than refused.',
  adminDiagEnvRemedyListenerSummary:
    'A gRPC listener this gateway dials did not answer, so the lane resolver kept HTTP. Nothing on THIS container fixes it — the action is on the service that should be listening, and it clears by itself once that answers.',
  adminDiagEnvRemedyListenerStepAuth:
    'Check that the auth server is up and that its gRPC listener is reachable from the gateway container.',
  adminDiagEnvRemedyListenerStepSyncing:
    'Check that the syncing server is up and that its gRPC listener is reachable from the gateway container.',
  adminDiagEnvRemedyListenerStepNoForce:
    'Do not set SERVICE_PROXY_TYPE=grpc by hand to force it. The resolver declined gRPC precisely because the listener did not answer, and forcing it removes the HTTP fallback that is currently carrying every call.',
  adminDiagEnvRemedyListenerStepReread:
    'Re-read this pane once the listener answers. The resolver runs again on the next container start, and the per-call fallback recovers without one.',
  adminDiagEnvRemedyListenerBecauseDecision:
    'The boot-time lane resolver recorded "{{decision}}", which it sets only after a dial target was configured and the port did not answer.',
  adminDiagEnvRemedyListenerBecauseHttp:
    'HTTP is carrying the calls in the meantime, which is why this presents as latency and a withheld operation rather than as an error.',
  adminDiagEnvRemedyServingSummary:
    'This gateway bound the gRPC proxy and is serving calls over HTTP anyway. The boot-time topology cannot show this — it was recorded before the listener went away — so these counters are the only place it appears.',
  adminDiagEnvRemedyServingStepListener:
    'Check the gRPC listener on the service named in the lane row: a listener that died after this container started leaves the bound-proxy row reading "grpc" forever.',
  adminDiagEnvRemedyServingStepRefused:
    'Read the refused-calls row beside this one. A degraded call was re-delivered over HTTP and then succeeded or failed on its own merits; a REFUSED call failed outright, because a second delivery would have risked duplicating a write.',
  adminDiagEnvRemedyServingStepRestart:
    'Nothing here needs a configuration change. If the listener is healthy and the count is historical, restart the gateway to clear the counters and confirm.',
  adminDiagEnvRemedyServingBecauseTopology:
    'The topology reports a bound gRPC service proxy and the runtime ledger reports at least one call served over HTTP instead.',
  adminDiagEnvRemedyServingBecauseInvisible:
    'Those two facts together are the state that used to be invisible: "HTTP by configuration" and "gRPC healthy" were already distinguishable, and "gRPC bound, HTTP serving" was not.',
  adminDiagEnvRemedyRefusedSummary:
    'Some internal gRPC calls failed and were not retried over HTTP. Inspect the reported lane and failure class; these refused-call counters do not establish that HTTP carried any calls.',
  adminDiagEnvRemedyRefusedStepLogs:
    'Match the reported lane and failure class to the service logs at the failure time. A server fault can be an exception inside a reachable service.',
  adminDiagEnvRemedyRefusedStepSeparate:
    'Keep refused calls separate from calls served over HTTP. The gateway does not replay a call when a second delivery could duplicate its effects.',
  adminDiagEnvRemedyRefusedStepReread:
    'Re-read the counters after repairing the cause. Historical refusals can remain recorded while current checks pass.',
  adminDiagEnvRemedyRefusedBecause: 'The runtime ledger recorded at least one call refused rather than retried.',
  adminDiagEnvSessionHeading: 'Sessions and cookies',
  adminDiagEnvSessionDescription:
    'How a signed-in session is held, which is where a deployment that looks perfect fails at the last step. The two cookie flags are reported as effective values rather than as presence, because both default to ON and a presence reading of them would be backwards.',
  adminDiagEnvFlagOn: 'on',
  adminDiagEnvFlagOff: 'off',
  adminDiagEnvCookieSecureLabel: 'Cookie Secure flag',
  adminDiagEnvCookieSecureNote:
    'The EFFECTIVE value, read off the attributes the auth process actually puts on the session cookie — not whether COOKIE_SECURE is set. The distinction is the whole reason this is asked of the server: the variable defaults to true when unset, so "not set" and "off" are opposite answers and a presence boolean would invert the diagnosis. It is not observable from here either: the session cookie is HttpOnly, and a cookie\'s attributes are never exposed to a page even when the cookie is. Off is legitimate on a plain-HTTP local trial and wrong on anything reachable from elsewhere.',
  adminDiagEnvCookieSecurePlainHttp:
    'THIS page was served over plain HTTP, where "off" is the setting sign-in needs: a browser does not send a Secure cookie over HTTP at all. So it is not counted against this deployment — what it is missing is HTTPS, which the Browser section reports.',
  adminDiagEnvCookiePartitionedLabel: 'Cookie Partitioned flag',
  adminDiagEnvCookiePartitionedNote:
    'CHIPS partitioning, also the EFFECTIVE attribute rather than the variable, and it also defaults to true when unset. The Partitioned attribute REQUIRES Secure: a browser that sees one without the other drops the whole cookie rather than the one attribute, so the session is silently never stored. Nothing logs an error on either side, which is how this broke the quickstart once.',
  adminDiagEnvE2eLabel: 'End-to-end test mode',
  adminDiagEnvE2eNote:
    'E2E_TESTING forces legacy HEADER sessions for every user on this deployment. A real deployment running with it on is in a mode where cookie-session faults cannot occur — which is worth knowing twice over, because it also means a green end-to-end suite proves nothing about cookie sessions.',
  adminDiagEnvSessionFlagsLabel: 'Effective cookie and session-mode flags',
  adminDiagEnvSessionFlagsNoteUnreported:
    'Three flags, named here rather than rendered as three empty rows: the effective Secure and Partitioned attributes on the session cookie, and whether E2E_TESTING is forcing legacy header sessions. All three are read by the AUTH process and arrive through its runtime route, so they are absent together and for one reason — which the "Auth runtime read" row above states. Nothing reported that outcome either, so this is a server older than the whole block. Each appears as its own row the moment the route answers. Presence of the variables would not substitute: both cookie flags default to ON when unset, so "unset" and "off" are opposite answers and a presence reading would invert the diagnosis. They cannot be observed from the browser at all — the session cookie is HttpOnly, and a cookie\'s attributes are never exposed to a page in any case.',
  adminDiagEnvSessionFlagsNoteReported:
    'Three flags, named here rather than rendered as three empty rows: the effective Secure and Partitioned attributes on the session cookie, and whether E2E_TESTING is forcing legacy header sessions. All three are read by the AUTH process and arrive through its runtime route, so they are absent together and for one reason — which the "Auth runtime read" row above states. That outcome is reported above; on the bundled single container, where auth has no HTTP listener, these three are absent by design rather than by fault. Each appears as its own row the moment the route answers. Presence of the variables would not substitute: both cookie flags default to ON when unset, so "unset" and "off" are opposite answers and a presence reading would invert the diagnosis. They cannot be observed from the browser at all — the session cookie is HttpOnly, and a cookie\'s attributes are never exposed to a page in any case.',
  adminDiagEnvPartitionedTitle: 'The session cookie asks for Partitioned without Secure',
  adminDiagEnvPartitionedDetail:
    'No browser will store this cookie. Sign-in appears to succeed and the very next request arrives without a session, with nothing logged anywhere — the browser discards the cookie, and the server only ever sees a request that does not carry one.',
  adminDiagEnvE2eTitle: 'This deployment is running in end-to-end test mode',
  adminDiagEnvE2eDetail:
    'E2E_TESTING binds FORCE_LEGACY_SESSIONS, so every session on this deployment is a legacy header session rather than a cookie one. That is a different authentication mechanism from the one this fork ships, and it is almost certainly not what was intended on a deployment real enough to be reading this pane.',
  adminDiagEnvJwtTitle: 'AUTH_JWT_SECRET is not set',
  adminDiagEnvJwtDetail:
    'This is the second configuration cause of a socket that refuses everything, and the one that had no name on this screen until now: every socket command revalidates the original session token before it runs, so an empty AUTH_JWT_SECRET closes the lane outright rather than withholding one operation. It is a different variable from the internal gRPC secret above and from the connection-token secret, with a different consequence and the shortest fix of the three.',
  adminDiagEnvRemedyRestartAuth: 'Restart the auth service, then sign in again.',
  adminDiagEnvRemedyPartitionedSummary:
    'The session cookie asks for CHIPS partitioning without Secure, which no browser will store. Set COOKIE_SECURE=true, or turn partitioning off. Restart only — no rebuild.',
  adminDiagEnvRemedyPartitionedStepSecure:
    'Set COOKIE_SECURE=true and serve the app over HTTPS. This is the right fix on anything that is not a local trial.',
  adminDiagEnvRemedyPartitionedStepHttp:
    'For a plain-HTTP trial, set COOKIE_PARTITIONED=false instead. Partitioning is only needed where the app is embedded cross-site.',
  adminDiagEnvRemedyPartitionedStepBoth:
    'Do not leave both as they are. The Partitioned attribute REQUIRES Secure, and a browser that sees one without the other drops the whole cookie rather than the one attribute — so sign-in appears to succeed and the session is gone on the next request.',
  adminDiagEnvRemedyPartitionedBecauseFlags:
    'COOKIE_PARTITIONED resolves to true and COOKIE_SECURE resolves to false on this deployment. Both default to TRUE when unset, so an explicit COOKIE_SECURE=false is what produces this pair.',
  adminDiagEnvRemedyPartitionedBecauseQuickstart:
    'This exact combination broke the quickstart once: nothing logs an error, because the browser discards the cookie silently and the server only ever sees a request without one.',
  adminDiagEnvRemedyE2eSummary:
    'E2E_TESTING is enabled, which forces legacy header sessions for every user on this deployment. Unset it. Restart only — no rebuild.',
  adminDiagEnvRemedyE2eStepUnset: 'Unset E2E_TESTING, or set it to anything other than the exact string "true".',
  adminDiagEnvRemedyE2eStepRestart:
    'Restart the auth service, then sign in again — sessions issued in the legacy mode keep behaving that way until they are reissued.',
  adminDiagEnvRemedyE2eStepRead:
    'Read the rest of this pane with that in mind. While this flag is on, the deployment is in a mode where cookie-session faults cannot occur, so a clean bill of health here does not transfer to a deployment without it.',
  adminDiagEnvRemedyE2eBecauseFlag:
    'E2E_TESTING reads "true", which binds FORCE_LEGACY_SESSIONS in the auth container.',
  adminDiagEnvRemedyE2eBecauseHarness:
    'This is a test-harness switch. On a real deployment it changes the session mechanism for everyone, and it is the reason a whole e2e suite can be green about cookie sessions it never exercises.',
  adminDiagEnvIdentityHeading: 'Deployment identity',
  adminDiagEnvIdentityDescription:
    'Which build is actually live. Moved here from the Overview, where it was a header line with no remedy beside it and no room to say that its one piece of advice has a trap in it.',
  adminDiagEnvIdentityPublished: 'published',
  adminDiagEnvIdentityUnstamped: 'explicitly unstamped',
  adminDiagEnvIdentityNone: 'no identity published',
  adminDiagEnvIdentityMalformed: 'marker in an unrecognised format',
  adminDiagEnvIdentityNote:
    'Whether the running build can say which commit it is. "Published" means the runtime values and the marker baked into the image agreed; anything else means "is the running build current?" cannot be answered from here, which is the first question of every incident. The revision itself is the row below; the VERSION is printed in the copyable report under its own Deployment heading, admitted there by shape.',
  adminDiagEnvRevisionLabel: 'Build revision',
  adminDiagEnvRevisionUnstamped: 'unstamped (stated by the build)',
  adminDiagEnvRevisionNone: 'none published',
  adminDiagEnvRevisionNote:
    'The commit this build was stamped with, admitted by SHAPE: exactly the 40 lowercase hex characters app/Dockerfile itself validates, through the same rule the copyable reports admit it with. Anything else is withheld rather than printed — the marker is served by whatever fronts the web bundle, so it is untrusted input, and it has already leaked a secret-shaped revision once. This row carries no verdict of its own; the row above it is where "can this deployment say which commit it is" is answered.',
  adminDiagEnvUnstampedTitle: 'This deployment publishes no usable build identity',
  adminDiagEnvUnstampedCauses:
    'Two different causes produce this and this panel cannot tell them apart: the image may have been built with no revision at all, or a revision may have been supplied while SRN_DEPLOY_VERSION was empty — in which case the build baked a derived version, the runtime computed none, the two disagreed, and the entire identity was discarded.',
  adminDiagEnvUnstampedRevisionSet:
    "SRN_DEPLOY_REVISION IS set in this container's environment, which is consistent with both causes: setting it on a running container never stamps an image, so it neither confirms nor rules out the second.",
  adminDiagEnvUnstampedRevisionUnset:
    "SRN_DEPLOY_REVISION is not set in this container's environment, which again settles nothing — the stamp lives in the image, not in the environment.",
  adminDiagEnvUnstampedRevisionUnreported:
    'Nothing was reported about the runtime variables, so there is no evidence here either way.',
  adminDiagEnvUnstampedVersionUnset:
    'SRN_DEPLOY_VERSION is not set, which is the state the second cause requires — and also the ordinary state of a correctly built image, because the build derives the version when it is not given one.',
  adminDiagEnvUnstampedRebuild:
    'Treat the rebuild instruction below as necessary rather than sufficient: if a revision was already being passed, pass the version too, or confirm the running server derives it.',
  adminDiagEnvUnstampedObserved: 'that this server publishes no verified deployment identity',
  adminDiagEnvUnstampedClaim: 'which of the two causes of an unstamped identity applies here',
  adminDiagEnvGroupRealtime: 'Realtime transport',
  adminDiagEnvGroupRealtimeDescription:
    'Realtime transport — What the socket handshake itself needs before a client can be let on.',
  adminDiagEnvGroupSharedState: 'Shared state',
  adminDiagEnvGroupSharedStateDescription:
    'Shared state — Ticket, command-lease and socket-budget state. Realtime sync cannot run on an in-process cache.',
  adminDiagEnvGroupDurable: 'Durable backend configuration',
  adminDiagEnvGroupDurableDescription:
    'Durable backend — How the gateway reaches the syncing server, and how that hop is authenticated.',
  adminDiagEnvGroupFiles: 'Files lane',
  adminDiagEnvGroupFilesDescription: 'Files lane — What FILES_V1 needs in order to be advertised at all.',
  adminDiagEnvGroupFanOut: 'Event fan-out',
  adminDiagEnvGroupFanOutDescription:
    'Event fan-out — Optional. Absent on single-node deployments, which fan events out in-process instead. Two queue names rather than one: the PREFIXED one is what gives the gateway a queue of its own.',
  adminDiagEnvGroupIdentity: 'Deployment identity variables',
  adminDiagEnvGroupIdentityDescription:
    'Deployment identity — Answers "which build is live". Baked at image build time; see the Deployment section.',
  adminDiagEnvRelevanceRequired: '(required here)',
  adminDiagEnvRelevanceOptional: '(optional)',
  adminDiagEnvRelevanceInert: '(never read here)',
  adminDiagEnvRelevanceUnknown: '(relevance not established)',
  adminDiagEnvConfigRequiredNote:
    'Read on the branch this topology takes. Presence is all that is known, which is why a positive reading is reported as undetermined rather than as healthy.',
  adminDiagEnvConfigInertNote:
    'Not read in this topology. Set and inert is the state worth NAMING — the operator believes it is doing something — and it impairs nothing on its own, so it carries no verdict. The variable this topology does read is a row of its own, and it is the one with a verdict.',
  adminDiagEnvConfigOptionalNote:
    'Absence is a supported configuration here, so this row carries no verdict either way.',
  adminDiagEnvConfigUnknownNote:
    "The variable's presence was reported; whether this topology reads it was not, because the topology itself was not reported. No claim is made about whether it matters.",
  adminDiagEnvKeyGrpcUrlHomeServer:
    'Never read in home-server mode: the durable backend is called in-process, so no gRPC client is constructed.',
  adminDiagEnvKeyGrpcUrlSetUnread:
    'Set, and NOT read: the gRPC branch runs only when SERVICE_PROXY_TYPE is exactly "grpc".',
  adminDiagEnvKeyGrpcUrlUnread: 'Not read here: the gRPC branch runs only when SERVICE_PROXY_TYPE is exactly "grpc".',
  adminDiagEnvKeyGrpcUrlRequired:
    'Read with no default once SERVICE_PROXY_TYPE=grpc — the gateway will not start without it.',
  adminDiagEnvKeySecretUnused: 'Only used by the gRPC durable adapter, which is not constructed here.',
  adminDiagEnvKeySecretRequired:
    'Must be at least 32 bytes and identical on the syncing server. Anything shorter counts as unconfigured and the durable adapter never reports ready.',
  adminDiagEnvKeyRedisUrlHomeServer:
    'Not used in home-server mode: the gateway container is pinned to an in-memory cache, and the realtime lane reads REDIS_HOST instead.',
  adminDiagEnvKeyRedisUrlMemorySet: 'Set, and NOT read: CACHE_TYPE=memory suppresses the Redis binding entirely.',
  adminDiagEnvKeyRedisUrlMemory: 'Not read while CACHE_TYPE=memory suppresses the Redis binding.',
  adminDiagEnvKeyRedisUrlRequired: 'This is the variable that binds Redis in this topology.',
  adminDiagEnvKeyRedisHostHomeSet:
    'Set, so the home-server realtime lane shares its state through this Redis instead of keeping it in the process.',
  adminDiagEnvKeyRedisHostHome:
    'Not needed on a single container: realtime state lives in the one process holding the sockets. Set it only to keep that state in a Redis instead.',
  adminDiagEnvKeyRedisHostSet:
    'Set, but this topology binds Redis from REDIS_URL only — this alone does not satisfy the Redis condition.',
  adminDiagEnvKeyRedisHost: 'Not used for the gateway Redis binding in this topology; REDIS_URL is.',
  adminDiagEnvKeyRedisPort: 'Paired with REDIS_HOST, which this topology does not use for the gateway binding.',
  adminDiagEnvKeyGatewayQueueHomeSet:
    'Set, and nothing on a single container needs it: this shape forces in-process event fan-out, and one process cannot split a queue with itself. Harmless.',
  adminDiagEnvKeyGatewayQueueHome:
    'Not needed on a single container, which forces in-process event fan-out. There is no sibling consumer here to take a queue of its own from.',
  adminDiagEnvKeyGatewayQueueSet:
    'Set, which is the evidence that this gateway has a queue of its own rather than the one the workers consume. Presence only — no address is read — and it cannot show that the two queues are actually different, nor that a second consumer exists.',
  adminDiagEnvKeyGatewayQueue:
    'Not set, so this gateway reads whatever the bare SQS_QUEUE_URL points at. That is correct on a deployment with no other consumer and is the measured defect on one with workers: a queue delivers each message once, so two consumers SPLIT the traffic instead of each seeing it. The Database & internal comms section reads this same pair as a prefix state.',
  adminDiagEnvKeyFilesUrlHomeSet:
    'Set, and a single container does not need it: the socket’s file lane reaches the files service in this same process.',
  adminDiagEnvKeyFilesUrlHome:
    'Not needed on a single container: the socket’s file lane reaches the files service in this same process, with no address to configure.',
  adminDiagEnvUnrecognisedHeading: 'Reported by a newer server',
  adminDiagEnvUnrecognisedDescription:
    'Configuration this server reports that this client build has no guidance for. Counted here, never named.',
  adminDiagEnvUnrecognisedLabel: 'Variables this build does not recognise',
  adminDiagEnvUnrecognisedNote:
    'Variables the server reported that this build has no row for. They are not dropped — an unknown-but-reported variable is still evidence — and they are not named, because the KEYS of a presence map are chosen by the server exactly as its values would be, and this pane feeds a report written to be pasted in public. A non-zero reading here is a statement about the CLIENT: this build is older than the server it is talking to, so it cannot say whether those variables matter in this topology, and a client update is what closes that.',
  adminDiagEnvPresenceHeading: 'Configuration presence',
  adminDiagEnvPresenceDescription:
    'Which variables are set, and which of them this topology actually reads. Nothing was reported for this deployment.',
  adminDiagEnvPresenceEmpty:
    'This server build reports no configuration presence at all, so no variable can be marked required, optional or inert. Upgrade to a build that reports its deployment block; until then the blocks above are all that is knowable.',
  adminDiagEnvVerdictHeading: 'Configuration verdict',
  adminDiagEnvVerdictDescription:
    'What the presence rows above add up to, so the two states worth acting on are not left for the reader to spot across six groups.',
  adminDiagEnvAbsentTitle: 'Variables this topology reads are not set',
  adminDiagEnvAbsentDetail:
    'Each of these is read on the branch this deployment actually takes, so each is a real gap rather than an unused option. The rows above name them and say what reads them.',
  adminDiagEnvAbsentObserved: 'that these variables are not set to a non-empty value',
  adminDiagEnvAbsentClaim: 'which subsystem fails first as a result',
  adminDiagEnvInertTitle: 'Variables are set that this topology never reads',
  adminDiagEnvInertDetail:
    'Dead configuration, and worth naming for one reason: it is why a deployment can look correctly configured and behave as if it were not — the switch that decides whether the branch runs at all is a different variable from the one that was set. On its own it impairs NOTHING, which is why it is reported as a notice and not as a degradation. When being unread actually matters, the variable this topology DOES read is unset, and that is reported separately as REQUIRED_CONFIG_ABSENT from the same presence rows — read the two together: this finding alone is untidiness, the pair is a misconfiguration.',
  adminDiagEnvRemedyAbsentSummaryOne: 'A variable this topology reads is not set: {{keys}}. Restart only — no rebuild.',
  adminDiagEnvRemedyAbsentSummaryMany:
    '{{count}} variables this topology reads are not set: {{keys}}. Restart only — no rebuild.',
  adminDiagEnvRemedyAbsentStepSet:
    'Set each variable listed above. Every row in the configuration blocks carries its own note saying which branch of the bootstrap reads it in THIS topology.',
  adminDiagEnvRemedyAbsentStepWhere:
    'Set them where this deployment actually reads them. On the bundled compose stack that is the .env compose forwards, not the container environment directly.',
  adminDiagEnvRemedyAbsentStepRestart:
    'Restart the container, then re-read this pane. A value that arrives after boot is not read: several conditions on this screen distinguish "set now" from "set when the container was configured".',
  adminDiagEnvRemedyAbsentBecauseTopology:
    'The deployment reported its topology, and each of these keys is read on the branch this topology takes.',
  adminDiagEnvRemedyAbsentBecausePresence:
    'Presence is all that is known. A variable that IS set may still be wrong, which is why the rows above cap a positive reading rather than calling it healthy.',
  adminDiagEnvRemedyInertSummaryOne:
    'A variable is set and never read in this topology: {{keys}}. Nothing is broken by it, and it is why a correct-looking configuration can have no effect.',
  adminDiagEnvRemedyInertSummaryMany:
    '{{count}} variables are set and never read in this topology: {{keys}}. Nothing is broken by it, and it is why a correct-looking configuration can have no effect.',
  adminDiagEnvRemedyInertStepRead:
    'Read each row above. The note says which switch decides whether that branch runs at all, and that switch is what to change if the variable was meant to be doing something.',
  adminDiagEnvRemedyInertStepDont:
    'Do not set these variables again, or more carefully. They are read by a branch this deployment does not take, so a different value changes nothing.',
  adminDiagEnvRemedyInertStepRemove:
    'Remove them, or leave them. They are inert either way; the only cost is that they look configured.',
  adminDiagEnvRemedyInertBecauseExpensive:
    'This is the most expensive failure in this area: a variable that is set, visible in every compose file and printenv, and read by nobody. It is how SYNCING_SERVER_GRPC_URL sat configured on a deployment whose realtime lane was off for days.',
  adminDiagEnvRemedyInertBecauseTopology:
    'The judgement is made against the topology this server reported, not against an assumed one. Without a reported topology no row is marked inert at all.',
} as const

export default adminDiagnosticsEnvironment
