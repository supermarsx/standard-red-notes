export default {
  adminDiagExportGenerated: 'Generated',
  adminDiagExportCaptured: 'Server captured',
  adminDiagExportBuild: 'Build: revision {{revision}}, version {{version}}, stamped {{stamped}}',
  adminDiagExportTransport: 'Transport in use',
  adminDiagExportSection: 'Section',
  adminDiagExportStatus: 'Status',
  adminDiagExportDeployment: 'Deployment',
  adminDiagExportTopology: 'Topology',
  adminDiagExportBoot: 'Boot gate',
  adminDiagExportCapabilities: 'Capabilities',
  adminDiagExportPresence: 'Configuration presence',
  adminDiagExportChecksPassed: '{{passed}} of {{total}} checks passed',
  adminDiagExportChecksNotRun: '{{count}} not run yet',
  adminDiagExportChecksFailed: '{{count}} did not pass',
  adminDiagExportChecksSkipped: '{{count}} had nothing to test here',
  adminDiagExportSummaryOnly:
    'This is the SUMMARY only. The full report adds the deployment marker, the topology, the boot gate, the capability matrix, configuration presence, the operator checks and all five topic sections, each behind a collapsed region.',
  adminDiagExportAction: 'Do ({{effort}}): {{summary}}',
  adminDiagExportBecause: 'Because: {{fact}}',
  adminDiagExportNoFix:
    'This client build has no fix recorded for this finding. The section named above has the full explanation.',
  adminDiagExportFirst: 'Do first: {{code}}, reported by {{sources}}. It is the first entry under “{{heading}}”.',
  adminDiagExportFirstNone: 'No finding requires immediate action.',
  adminDiagExportContext: 'Context — findings that are not faults: {{count}}',
  adminDiagExportActionIntro:
    'Findings are listed by severity. Each entry gives the status, where it was seen, and one action. Open the entry for steps and reasoning.',
  adminDiagExportNoSections:
    'The supplied data contained no actionable findings. The five topic sections are missing, so their status is unknown.',
  adminDiagCheckResultSyncUnobserved: 'the round could not be observed',
  adminDiagCheckResultSyncSocket: 'completed over the socket',
  adminDiagCheckResultSyncFallback: 'completed over HTTP, although this socket negotiated SYNC_ITEMS',
  adminDiagCheckResultSyncHttp: 'completed over HTTP',
  adminDiagCheckResultSyncFailed: 'the sync did not complete',
  adminDiagCheckResultSyncNever: 'no sync has completed since this page loaded',
  adminDiagCheckResultSyncLastFailed: 'the last sync failed, and this one did not finish',
  adminDiagCheckResultSyncUnsettled: 'no sync round settled',
  adminDiagCheckResultTicketRefused: 'refused with HTTP {{status}}',
  adminDiagExportVersion: 'Version',
  adminDiagExportStamped: 'Build identifier recorded',
  adminDiagExportNote: 'Note',
  adminDiagExportRanked: 'See {{code}} under “{{heading}}” for the recommended action.',
  adminDiagExportTopologyCount: '{{heading}} — facts: {{count}}',
  adminDiagExportPresenceCount: '{{heading}} — variables: {{total}}, unrecognised: {{unknown}}',
  adminDiagExportGrpcBound: 'gRPC syncing proxy bound',
  adminDiagExportGrpcUnavailable:
    'This deployment mode cannot bind the gRPC syncing proxy through an environment setting.',
  adminDiagExportGrpcBindingCondition: 'The gRPC syncing proxy binds only when SERVICE_PROXY_TYPE is exactly "grpc".',
  adminDiagExportMarkerUnstamped:
    'This build did not record SRN_DEPLOY_REVISION. The report cannot establish whether the running build is current.',
  adminDiagExportMarkerBlank: 'The marker is blank. The build revision is unknown.',
  adminDiagExportSyncEnabled: 'Sync lane enabled',
  adminDiagExportMeaning: 'What that means',
  adminDiagExportBootCounts: '{{heading}} — unmet conditions: {{conditions}}, live refusal reasons: {{refusals}}',
  adminDiagExportRefusalsUnknown: 'Refusal reasons this build does not recognise',
  adminDiagExportConditionsRanked: 'See “{{heading}}” for the recommended actions for this deployment.',
  adminDiagExportOperation: 'Operation',
  adminDiagExportServer: 'Server',
  adminDiagExportClient: 'Client',
  adminDiagExportNegotiated: 'Negotiated',
  adminDiagExportCapabilityCount: '{{heading}} — named: {{named}}, unrecognised: {{unknown}}',
  adminDiagExportAnswered: 'answered',
  adminDiagExportRows: 'Rows: {{count}} ({{readings}})',
  adminDiagExportFinding: 'Finding',
  adminDiagExportNoChecks: 'The report generator did not supply the check readings.',
  adminDiagExportSectionsMissing: 'The report generator did not supply the five topic sections.',
  adminDiagExportSectionGuide:
    'Each topic section shows its overall status and tags each row with its own status. Values are limited to variable names, booleans, known codes, bounded counts, durations and predefined categories.',
  adminDiagExportLegendStatuses:
    'Statuses, most severe first, apply to every row, finding, section and the overall result: {{statuses}}. {{unknown}} and {{untested}} prevent an overall status of {{healthy}}. {{notApplicable}} and {{info}} do not affect it.',
  adminDiagExportLegendMissing: 'A row without a value indicates why it is missing: {{readings}}.',
  adminDiagExportLegendCollapsed:
    'Collapsed sections contain all their details, even when pasted into a plain-text app.',
  adminDiagExportLegendPresence:
    'The report records whether configuration variables are set. It omits URLs, hosts, ports, tokens and keys. Readings are variable names, booleans, known status codes, bounded counts, durations or predefined categories. Sizes are shown as whole megabytes or ranges.',
  adminDiagExportFootnoteOrigins:
    'Allowed origin list: never collected; only whether this client’s own origin is admitted, and how many entries exist',
  adminDiagExportFootnoteCredential:
    'Socket session credential: never reported; a refusal appears only as a count against a closed status',
  adminDiagExportFootnoteSyncVerdict:
    'SYNC_ITEMS verdict source: the gate’s structured verdict; the older advertised boolean is never read',
  adminDiagExportFootnoteUserAgent: 'User agent string: withheld from this report on purpose',
  adminDiagExportFootnoteDatabaseOpen:
    'Local database open test: none is run; the IndexedDB row is confirmed by this app’s own database having loaded',
  adminDiagExportFootnoteConfiguredValues:
    'Configured values: never collected; this section carries names, booleans and closed codes only',
  adminDiagExportFootnoteSecretLengths: 'Secret lengths: never reported; a secret appears as a threshold state only',
  adminDiagExportFootnoteBuildVersion:
    'Build version: reported under the Deployment heading of this report, admitted by shape; the revision is a row in this section, admitted by the same rule',
  adminDiagExportFootnoteAccountIdentifiers:
    'Account identifiers: never collected by this section: e-mail address, account id, session id, device id, client IP address and subscription id',
  adminDiagExportFootnoteByteFigures:
    'Byte figures: reduced to closed buckets and whole megabytes before they are reported',
  adminDiagExportFootnoteAccountFlags:
    'Per-account feature flags: read for the requesting session from the admin feature-flags endpoint, as EFFECTIVE booleans; the endpoint is admin-gated, so a non-admin session reads them as unavailable rather than as off',
  adminDiagExportFootnoteUploadedFiles:
    'Uploaded files: reported as present, none or not loaded; never counted and never named',
  adminDiagExportFootnoteStoredItems:
    'Stored items: reported as whole megabytes and a completeness boolean; never counted and never named',
  adminDiagExportFootnoteBackendAddresses:
    'Addresses: never collected; this section carries reachability states, closed status codes, counts, durations and buckets only',
  adminDiagExportFootnoteServiceFailure:
    'Per-service failure detail: read by nothing here; it is free-form server text and is where a probe failure puts an address',
  adminDiagExportFootnoteStatusReadError:
    'Status-read error text: never stored or printed; reduced to one of five closed codes before anything is built from it',
  adminDiagExportFootnoteServiceNames:
    "Service names: only this build's own closed list; a service a newer server reports is counted, never named",
  adminDiagExportFootnoteQueueIdentity:
    'Queue identity: reported as a separation state only; no queue address, endpoint or credential is read',
  adminDiagExportFootnoteDeadOutbox:
    'Dead outbox rows: no endpoint this pane can read reports a count, and no row is shown for it; there is also no requeue path for the rows it would describe',
  adminDiagExportActionCensus: 'Findings needing action: {{count}} ({{breakdown}})',
  adminDiagExportEvidence: 'Evidence below',
  adminDiagExportWithoutFix: 'Ranked findings with no fix in this build: {{count}}',
  adminDiagExportEndpoint: 'Diagnostics endpoint',
  adminDiagExportIncompleteCoverage: 'Coverage: The report generator did not receive the five topic sections.',
} as const
