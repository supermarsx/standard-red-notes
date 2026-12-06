const adminDiagnosticsUi = {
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
} as const

export default adminDiagnosticsUi
