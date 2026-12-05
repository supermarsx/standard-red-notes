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
}

export default adminDiagnosticsUi
