import { buildEnvironmentPresence, describeTopology, ENVIRONMENT_RELEVANCE_KEYS } from './diagnosticEnvironment'
import englishExport from '@/Internationalization/Resources/en/adminDiagnosticsExport'
import {
  diagnosticOverallKeys,
  diagnosticReadingCount,
  diagnosticReadingKeys,
  diagnosticReadingValue,
  diagnosticRowLabel,
  diagnosticRowValue,
  diagnosticSectionTitle,
  diagnosticVerdictKeys,
  diagnosticVerdictMeaningKeys,
  type DiagnosticUiCopy,
} from './diagnosticsUiCopy'
import { admitToken, DEPLOY_REVISION, NOT_REPORTED, VERSION_TOKEN, WITHHELD } from './reportAllowlist'
import { CHECK_STATE_VERDICT, summarizeChecks, type CheckId, type CheckReading } from './diagnosticChecks'
import {
  ROW_READINGS,
  isBlockEmpty,
  readingCensus,
  READING_MEANING,
  READING_TAG,
  safeConstant,
  SECTION_IDS,
  SECTION_TITLE,
  BLOCKS_OK,
  STATUS_TAG,
  VERDICT_MEANING,
  VERDICT_SEVERITY,
  VERDICTS,
  type SectionId,
  type SectionModel,
  type Verdict,
} from './diagnosticsSections'
import {
  ACTION_SEVERITY_WORD,
  actionLines,
  actionSourceLine,
  COVERAGE_SENTENCE,
  describeFindingCounts,
  describeRowCensus,
  noRemedyLine,
  OVERALL_SENTENCE,
  overallWord,
  remedyLines,
  SOURCE_JOIN,
  triage,
  type ActionReportText,
  type ActionSource,
} from './diagnosticsTriage'
import {
  EFFORT_LABEL,
  remedyForClientGap,
  remedyForLiveReason,
  remedyForPrecondition,
  remedyForUnrecognisedPreconditions,
  remedyForUnstampedDeployment,
  TOPOLOGY_ENUM_MEMBERS,
  type ClientGapSubject,
  type DeploymentTopology,
  type RemedyEffort,
} from './diagnosticRemedies'
import {
  admitMembers,
  buildCapabilityRows,
  CAPABILITY_STATUS_KEYS,
  describeDeployment,
  describeDiagnosticsReadFailure,
  describeSyncItems,
  describeTransport,
  diagnose,
  DIAGNOSIS_LABEL,
  isKnownFilesUnmetCondition,
  KNOWN_LIVE_REFUSAL_REASONS,
  KNOWN_PRECONDITION_CODES,
  SYNC_ITEMS_STATE_REPORT,
  UNRECOGNISED_FILES_CONDITION,
  UNRECOGNISED_OPERATION,
  type DiagnosticsReadFailure,
  type KnownLiveRefusalReason,
  type KnownPreconditionCode,
  type SyncDiagnosticsPayload,
  type TransportStatusInput,
} from './syncDiagnostics'

/**
 * Standard Red Notes: the whole diagnosis as one block of markdown, for pasting
 * into an issue or a support conversation.
 *
 * *** THIS OUTPUT IS ASSUMED TO BECOME PUBLIC. ***
 *
 * It carries the same secrecy discipline as the panel, held the same structural
 * way rather than by sanitising on the way out:
 *
 *   - Presence, never values. Every configuration line is a variable NAME and a
 *     yes/no. Variable names are public — they are in the compose files.
 *   - No URL, host, port, token or key. Not truncated, not hashed, not partial.
 *     A hashed host is still a host to anyone holding a candidate list.
 *   - A check contributes its `result`, a `SafeValue`, never its `detail`, which
 *     may embed a thrown message carrying the URL that failed. It used to
 *     contribute a free `string` described as constant copy, and one check built
 *     that string from the deployment marker's revision: see `diagnosticChecks.ts`.
 *   - Operation names are NAMED only where this build declares them and COUNTED
 *     otherwise. They are server-chosen strings; the table used to print them
 *     through the redactor, which withheld an address-shaped one and printed
 *     an opaque one, with no address shape to match, verbatim.
 *   - The same rule for configuration-presence KEYS, which are chosen by the
 *     server for the same reason: an object's keys are as much its content as
 *     its values. `## Configuration presence` printed them through that same
 *     redactor, and a probe over the live payload measured it — address-shaped
 *     withheld, opaque printed intact. Only `KnownEnvKey` reaches a row now; the
 *     rest are a count.
 *   - The same rule again for the BOOT GATE's own strings — a precondition code,
 *     a live refusal reason, the FILES_V1 sub-gate's condition, and the remedy
 *     sentence the server sends with each. Those are the server's enums and its
 *     prose, and this block printed all four through that same redactor. Measured
 *     on the live stack over its real payload: a marker-built value with no
 *     address shape printed intact, and so did one shaped exactly like a
 *     legitimate upper snake case condition code. Only a member of
 *     `KNOWN_PRECONDITION_CODES`, `KNOWN_LIVE_REFUSAL_REASONS` or
 *     `KNOWN_FILES_UNMET_CONDITIONS` reaches a line now; the rest are a count,
 *     and the remedy is this build's own copy for the admitted member.
 *   - The deployment revision IS included. It is already public at
 *     /.well-known/srn-deployment.json, and "which commit is live" is the first
 *     question anyone reading the report will ask.
 *
 * When adding a field, ask whether it is a name, a boolean, a closed enum or a
 * constant. If it is none of those, it does not belong here.
 */

export type DiagnosticsReportInput = {
  payload: SyncDiagnosticsPayload | undefined
  transport: TransportStatusInput | undefined
  deploymentMarker: unknown
  /**
   * Every REGISTERED check, run or not. The whole registry rather than the
   * outcomes that exist, so the report can say how many were never run — "5 of 5
   * passed" over a registry of nine is the flattering denominator.
   */
  checks: readonly CheckReading[]
  loadError: string | null
  /**
   * The read failure behind `loadError`, when there was one. Carried separately
   * so the report's Diagnosis line gets the SAME status-branched guidance the
   * panel shows, rather than re-deriving a cause from the sentence — and so an
   * unread diagnostics endpoint is never reported as a verdict about the socket.
   */
  readFailure?: DiagnosticsReadFailure
  /**
   * The five section models, as a COMPLETE `Record` over `SectionId`.
   *
   * Typed as a record rather than a list so a section cannot be left out by
   * forgetting it: the compiler requires every member, and this builder iterates
   * `SECTION_IDS` rather than whatever order a caller happened to assemble. The
   * user asked for a pasteable report early in this project and it has to keep
   * covering the whole pane — a report that silently omits a section is worse
   * than no report, because the reader cannot tell an omitted section from a
   * section that had nothing to say.
   *
   * Optional only so the many call sites that predate the sections keep working.
   * When it is absent the report SAYS SO, in words, rather than quietly ending
   * four sections early.
   *
   * Nothing here needs sanitising on the way out. Every line of a section's
   * `reportLines` is a `SafeValue`, obtainable only from the constructors in
   * `diagnosticsSections.ts` — a name, a boolean, a closed enum, a bounded count,
   * a duration, a bucket or a literal from this build.
   */
  sections?: Readonly<Record<SectionId, SectionModel>>
  /** Injected so the report is deterministic under test. */
  generatedAt?: string
  copy?: DiagnosticUiCopy
  locale?: string
  effortLabel?: (effort: RemedyEffort) => string
  checkTitle?: (id: CheckId) => string
}

function yesNo(value: boolean | undefined, copy?: DiagnosticUiCopy): string {
  if (value === true) {
    return copy?.('adminDiagValueYes') ?? 'yes'
  }
  if (value === false) {
    return copy?.('adminDiagValueNo') ?? 'no'
  }
  return copy?.('adminDiagValueUnknown') ?? 'unknown'
}

/**
 * `capturedAt` is the ONE free-form string the server sends, and echoing it
 * verbatim is a hole: nothing structurally stops a future field, a proxy or a
 * misbehaving build putting something else in it, and the report is pasted in
 * public. So it is admitted only when it is literally an ISO-8601 instant, and
 * reported as malformed otherwise rather than reprinted.
 */
const ISO_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?Z$/

/** Admit the timestamp before displaying it in the pane or export. */
export function describeCaptureInstant(value: string | undefined, copy?: DiagnosticUiCopy): string {
  if (value === undefined) {
    return copy?.('adminDiagValueNotReported') ?? 'not reported'
  }

  return ISO_INSTANT.test(value)
    ? value
    : (copy?.('adminDiagValueWithheld') ?? 'reported in an unrecognised format, withheld')
}

/**
 * Everything a `describeTopology` fact can legitimately say: the members of the
 * closed-union topology fields, plus the four literals that helper writes itself
 * (`'unknown'` for an absent field, `'yes'`/`'no'` for the two booleans, and
 * `'not reported'` for an unrecorded topology).
 */
const TOPOLOGY_FACT_VALUES: readonly string[] = [...TOPOLOGY_ENUM_MEMBERS, 'unknown', 'yes', 'no', 'not reported']

/**
 * Refused rather than repaired, the same way an unrecognised deployment marker is
 * — this document is written to be pasted in public, and a topology field is an
 * enum with a known member list, so nothing outside it needs printing at all.
 */
const admitTopologyValue = (value: string): string => {
  return TOPOLOGY_FACT_VALUES.includes(value) ? value : 'withheld (unrecognised)'
}

function reportTopologyValue(value: string, copy?: DiagnosticUiCopy): string {
  const admitted = admitTopologyValue(value)
  if (!copy) {
    return admitted
  }
  switch (admitted) {
    case 'yes':
      return copy('adminDiagValueYes')
    case 'no':
      return copy('adminDiagValueNo')
    case 'unknown':
      return copy('adminDiagValueUnknown')
    case 'not reported':
      return copy('adminDiagValueNotReported')
    case 'withheld (unrecognised)':
      return copy('adminDiagValueWithheld')
    default:
      return admitted
  }
}

/**
 * A collapsible region, so the detail is reachable without burying the answer.
 *
 * *** COLLAPSED, NEVER DROPPED. *** The operator pastes this document to reason
 * about their deployment and several of the quietest rows in it are themselves
 * diagnostic — a row reading "nothing publishes this" is the answer to a question
 * that would otherwise be asked of the pane. So nothing is removed: every line is
 * still in the text, and a reader pasting it somewhere that renders no HTML sees
 * the whole thing exactly as before, with two extra tags.
 *
 * `summary` is composed here from literals of this build, bounded counts and
 * `SafeValue`s, and nothing else may be interpolated into it: it is the one part
 * of a collapsed region a reader sees without opening it.
 */
const collapsible = (summary: string, body: readonly string[]): readonly string[] => [
  '<details>',
  `<summary>${summary}</summary>`,
  '',
  ...body,
  '</details>',
  '',
]

/* -------------------------------------------------------------------------- */
/* The parts both the summary and the whole report are built from              */
/* -------------------------------------------------------------------------- */

const SOURCE_BOOT_GATE = safeConstant('Boot gate')
const SOURCE_DEPLOYMENT = safeConstant('Deployment')
const SOURCE_CAPABILITIES = safeConstant('Capabilities')

/**
 * The statuses a section can report, worst first, as the summary table's columns.
 *
 * Derived from `VERDICTS` and `VERDICT_SEVERITY` rather than written out, so a
 * verdict added to the contract becomes a column without anything here changing —
 * and cannot be left out of the one table that says how the pane is doing.
 */
const SUMMARY_COLUMNS: readonly Verdict[] = [...VERDICTS].sort(
  (left, right) => VERDICT_SEVERITY[right] - VERDICT_SEVERITY[left],
)

/**
 * The whole pane in one small table: a line per section, the status word, and how
 * many rows carry each status.
 *
 * *** THIS IS THE FIRST THING IN THE DOCUMENT ON PURPOSE. *** The report opened
 * with a verdict paragraph and reached its first per-section status 175 lines
 * down, behind five collapsed regions. A reader handed the paste could not tell
 * which section to open without opening all of them. Every cell is a section
 * title (a `SafeValue`), a status tag or a count.
 */
function summaryTable(
  sections: Readonly<Record<SectionId, SectionModel>>,
  copy?: DiagnosticUiCopy,
  locale?: string,
): readonly string[] {
  const numberFormat = new Intl.NumberFormat(locale ?? 'en-US', { useGrouping: Boolean(locale) })
  const status = (verdict: Verdict) => copy?.(diagnosticVerdictKeys[verdict]) ?? STATUS_TAG[verdict]
  const lines = [
    `| ${copy?.('adminDiagExportSection') ?? 'Section'} | ${copy?.('adminDiagExportStatus') ?? 'Status'} | ${SUMMARY_COLUMNS.map(status).join(' | ')} |`,
    `| --- | --- | ${SUMMARY_COLUMNS.map(() => '---:').join(' | ')} |`,
  ]
  for (const id of SECTION_IDS) {
    const model = sections[id]
    lines.push(
      `| ${copy ? diagnosticSectionTitle(id, copy) : SECTION_TITLE[id]} | ${status(model.worstVerdict)} | ${SUMMARY_COLUMNS.map(
        (verdict) => numberFormat.format(model.counts[verdict]),
      ).join(' | ')} |`,
    )
  }

  return lines
}

function reportCheckLine(reading: CheckReading, input: DiagnosticsReportInput): string {
  const { copy, checkTitle } = input
  const { definition, outcome } = reading
  const verdict = outcome ? CHECK_STATE_VERDICT[outcome.state] : 'untested'
  const status = copy?.(diagnosticVerdictKeys[verdict]) ?? STATUS_TAG[verdict]
  const title = copy && checkTitle ? checkTitle(definition.id) : definition.title
  if (!outcome) {
    return `- [${status}] ${title}: ${copy?.('adminDiagUiReadingUntested') ?? 'not run'}`
  }
  const result = copy
    ? (outcome.reportResult
        ?.map((part) => (typeof part === 'string' ? diagnosticReadingValue(part, copy) : copy(part.key, part.values)))
        .join(' ') ?? diagnosticReadingValue(outcome.result, copy))
    : outcome.result
  return `- [${status}] ${title}: ${result}`
}

/**
 * The report's OWN contributions to the ranked action list.
 *
 * *** WHY THESE ARE NOT ALREADY FINDINGS. *** The boot gate, the deployment
 * marker and the capability matrix are built in this file straight off the
 * payload, not by a section builder, so their remedies have no `DiagnosticFinding`
 * to hang on — and they used to be printed inline, under the fact they answered,
 * which put three of the most actionable instructions in the pane at lines 20, 48
 * and 108 of a 445-line document, in no particular order, and twice over wherever
 * a section raised the same thing.
 *
 * Handed to `triage` as observations instead. De-duplication is by CODE, and the
 * codes here are deliberately the same literals the sections use
 * (`DEPLOYMENT_UNSTAMPED`, `CLIENT_GAP`, the precondition code, the refusal
 * reason), so one fact produces one entry naming both places it was seen rather
 * than two entries carrying the same advice.
 *
 * Each verdict is the WEAKER of what this file could claim and what the section
 * claims, because `rankActions` folds to the worst and an overstated claim here
 * would raise a section's own capped verdict. `DEPLOYMENT_UNSTAMPED` is the case:
 * Environment & setup caps it to `undetermined` on correlated evidence (two
 * causes, indistinguishable from here), so this does not assert `degraded`.
 */
function reportActionSources(input: {
  topology: DeploymentTopology | undefined
  unstamped: boolean
  unmetNamed: readonly KnownPreconditionCode[]
  unmetUnnameable: number
  liveNamed: readonly KnownLiveRefusalReason[]
  clientGaps: readonly ClientGapSubject[]
}): readonly ActionSource[] {
  const sources: ActionSource[] = []

  if (input.unstamped) {
    sources.push({
      code: safeConstant('DEPLOYMENT_UNSTAMPED'),
      verdict: 'undetermined',
      source: SOURCE_DEPLOYMENT,
      remedy: remedyForUnstampedDeployment(),
    })
  }

  for (const code of input.unmetNamed) {
    sources.push({
      code: safeConstant(code),
      verdict: 'degraded',
      source: SOURCE_BOOT_GATE,
      remedy: remedyForPrecondition(code, input.topology),
    })
  }

  if (input.unmetUnnameable > 0) {
    sources.push({
      code: safeConstant('UNRECOGNISED_BOOT_CONDITIONS'),
      verdict: 'undetermined',
      source: SOURCE_BOOT_GATE,
      remedy: remedyForUnrecognisedPreconditions(input.unmetUnnameable),
    })
  }

  for (const reason of input.liveNamed) {
    const remedy = remedyForLiveReason(reason, input.topology)
    sources.push({
      code: safeConstant(reason),
      verdict: 'broken',
      source: SOURCE_BOOT_GATE,
      ...(remedy === undefined ? {} : { remedy }),
    })
  }

  if (input.clientGaps.length > 0) {
    sources.push({
      code: safeConstant('CLIENT_GAP'),
      verdict: 'degraded',
      source: SOURCE_CAPABILITIES,
      remedy: remedyForClientGap(input.clientGaps),
    })
  }

  return sources
}

/**
 * Everything derived once, so the summary and the whole report cannot disagree.
 *
 * The `Copy summary` button exists because an 18 KB report is not what somebody
 * wants pasted into a chat message, and the one thing worse than a long report is
 * a short one that contradicts it. So there is one derivation and two renderers
 * over it, rather than two readers of the same payload.
 */
type ReportParts = {
  readonly header: readonly string[]
  readonly verdictBlock: readonly string[]
  readonly actionBlock: readonly string[]
  readonly legendBlock: readonly string[]
  readonly detail: readonly string[]
}

function buildParts(input: DiagnosticsReportInput): ReportParts {
  const { payload, transport, deploymentMarker, checks, loadError, readFailure, copy, locale } = input
  const topology: DeploymentTopology | undefined = payload?.deployment
  const verdict = describeTransport(transport, copy)
  const diagnosis = diagnose(payload, transport, readFailure, copy)
  const syncItems = describeSyncItems(payload)
  const marker = describeDeployment(deploymentMarker)
  const rows = buildCapabilityRows(
    payload?.protocol?.serverOperations ?? [],
    transport?.operations ?? [],
    transport?.state === 'READY' || transport?.state === 'DEGRADED',
  )

  // *** THE CONDITIONS NAME ONLY WHAT THIS BUILD DECLARES. ***
  //
  // Both halves of an unmet precondition were server-chosen strings printed here
  // through `sanitizeServerCopy` — the code on its own line, the remedy through
  // `remedyForPrecondition`'s generic branch — and a probe over the live payload
  // measured the result: a marker-built value with no address shape in either
  // field printed intact into this block, as did one shaped exactly like a
  // legitimate condition code. `admitMembers` returns the members beside the
  // count of what it refused, so the names and the number cannot be separated.
  const unmet = admitMembers(
    (payload?.gate?.unmetPreconditions ?? []).map((precondition) => precondition.code),
    KNOWN_PRECONDITION_CODES,
  )
  // The same rule for the refusal reasons, measured the same way.
  const liveReasons = admitMembers(payload?.live?.unavailabilityReasons ?? [], KNOWN_LIVE_REFUSAL_REASONS)

  // *** THE TABLE NAMES ONLY WHAT THIS BUILD DECLARES. ***
  //
  // An operation name is a SERVER-chosen string, and this matrix printed it
  // through `sanitizeServerCopy` — a denylist, which withheld an address-shaped
  // name from this very table and printed an opaque one into it verbatim. Rows
  // for operations this build cannot name are therefore counted instead:
  // `buildCapabilityRows` already reduces each of them to `UNRECOGNISED_OPERATION`,
  // so what is dropped is only N identical rows, and the count is the fact they
  // carried.
  const named = rows.filter((row) => row.operation !== UNRECOGNISED_OPERATION)
  const unnameable = rows.length - named.length
  const clientGaps = rows.filter((row) => row.status === 'client-gap').map((row) => row.operation)

  const extra = reportActionSources({
    topology,
    unstamped: marker.unstamped,
    unmetNamed: unmet.named,
    unmetUnnameable: unmet.unnameable,
    liveNamed: liveReasons.named,
    clientGaps,
  })
  const triaged = triage({ ...(input.sections === undefined ? {} : { sections: input.sections }), extra })
  const overall = copy?.(diagnosticVerdictKeys[triaged.sectionWorst]) ?? overallWord(triaged)
  const checksHeading = copy?.('adminDiagUiChecks') ?? 'Checks'
  const checkSummary = summarizeChecks(checks, copy, locale)
  const attentionHeading = copy?.('adminDiagUiAttention') ?? 'What needs attention'
  const sourceLabels = copy
    ? new Map<string, string>([
        ...SECTION_IDS.map((id): [string, string] => [SECTION_TITLE[id], diagnosticSectionTitle(id, copy)]),
        [SOURCE_BOOT_GATE, copy('adminDiagExportBoot')],
        [SOURCE_DEPLOYMENT, copy('adminDiagExportDeployment')],
        [SOURCE_CAPABILITIES, copy('adminDiagExportCapabilities')],
      ])
    : undefined
  const actionText: ActionReportText | undefined = copy
    ? {
        copy,
        effort: input.effortLabel ?? ((effort) => EFFORT_LABEL[effort]),
        sources: (sources) => sources.map((source) => sourceLabels?.get(source) ?? source).join(SOURCE_JOIN),
        number: new Intl.NumberFormat(locale).format,
      }
    : undefined

  /* ------------------------------------------------------------------------ */
  /* Header — the facts a reader must not lose when a paste is trimmed        */
  /* ------------------------------------------------------------------------ */

  const buildValues = {
    revision: marker.unstamped
      ? marker.revision
      : admitToken((deploymentMarker as { revision?: unknown } | undefined)?.revision, DEPLOY_REVISION),
    version:
      marker.unstamped && (marker.version === 'unstamped' || marker.version === '—')
        ? marker.version
        : admitToken((deploymentMarker as { version?: unknown } | undefined)?.version, VERSION_TOKEN),
    stamped: marker.unstamped ? (copy?.('adminDiagValueNo') ?? 'no') : (copy?.('adminDiagValueYes') ?? 'yes'),
  }
  const markerStateKey = marker.revision === 'unstamped' ? 'adminDiagEnvIdentityUnstamped' : 'adminDiagEnvIdentityNone'
  const displayMarkerValue = (value: string) => {
    if (!copy) {
      return value
    }
    if (value === 'unstamped' || value === '—') {
      return copy(markerStateKey)
    }
    if (value === WITHHELD || value === NOT_REPORTED) {
      return copy(value === WITHHELD ? 'adminDiagValueWithheld' : 'adminDiagValueNotReported')
    }
    return value
  }
  const revision = displayMarkerValue(buildValues.revision)
  const version = displayMarkerValue(buildValues.version)
  const header: string[] = [
    copy ? `# Standard Red Notes — ${copy('adminDiagUiTitle')}` : '# Standard Red Notes — capability diagnostics',
    '',
    `${copy?.('adminDiagExportGenerated') ?? 'Generated'}: ${input.generatedAt ?? new Date().toISOString()}`,
    `${copy?.('adminDiagExportCaptured') ?? 'Server captured'}: ${describeCaptureInstant(payload?.capturedAt, copy)}`,
    // *** BUILD IDENTITY AT THE TOP, AND DELIBERATELY TWICE. *** It is also a row
    // under `## Deployment`, a hundred-odd lines down and behind a collapsed
    // region. "Which commit is live" is the first question anyone reading this
    // asks, and a paste that gets trimmed is trimmed from the bottom.
    copy?.('adminDiagExportBuild', { ...buildValues, revision, version }) ??
      `Build: revision ${buildValues.revision}, version ${buildValues.version}, stamped ${buildValues.stamped}`,
    `${copy?.('adminDiagExportTransport') ?? 'Transport in use'}: ${verdict.label}`,
    '',
  ]

  /* ------------------------------------------------------------------------ */
  /* Verdict — the answer, before any evidence                               */
  /* ------------------------------------------------------------------------ */

  const verdictBlock: string[] = [`## ${copy?.('adminDiagUiSummaryLabel') ?? 'Summary'}`, '']
  verdictBlock.push(
    `**${overall}** — ${copy?.(diagnosticOverallKeys[triaged.sectionWorst]) ?? OVERALL_SENTENCE[triaged.sectionWorst]}`,
  )
  verdictBlock.push('')
  if (input.sections !== undefined) {
    verdictBlock.push(...summaryTable(input.sections, copy, locale), '')
  }
  // Reuse only built SafeValue rows: the compact export must retain the exact
  // failure and capacity facts needed to distinguish app budgets from disk quota.
  const assistantBlock = input.sections?.browser.blocks.find((block) => block.heading === 'Assistant chat persistence')
  if (assistantBlock) {
    for (const row of assistantBlock.rows) {
      verdictBlock.push(
        copy ? `- ${diagnosticRowLabel(row, copy)}: ${diagnosticRowValue(row, copy)}` : `- ${row.label}: ${row.value}`,
      )
    }
  }
  verdictBlock.push(`- ${checksHeading}: ${checkSummary}`)
  verdictBlock.push(`- ${copy?.('adminDiagUiCoverage') ?? COVERAGE_SENTENCE}`)
  verdictBlock.push(`- ${copy?.('adminDiagUiDiagnosis') ?? DIAGNOSIS_LABEL}: ${diagnosis.headline}`)
  const unresolvedRows = triaged.sectionsSupplied && !triaged.first && BLOCKS_OK[triaged.sectionWorst]
  const reviewRows =
    copy?.('adminDiagUiNoActionsWithRows') ??
    'Review the flagged rows in the section summary. No ranked finding explains the overall status.'
  if (unresolvedRows) {
    verdictBlock.push(`- ${reviewRows}`)
  } else if (triaged.first === undefined) {
    verdictBlock.push(
      `- ${copy?.('adminDiagExportFirstNone') ?? 'Do first: nothing. No finding in this pane needs action.'}`,
    )
  } else {
    const sources = actionText?.sources(triaged.first.sources) ?? triaged.first.sources.join(SOURCE_JOIN)
    verdictBlock.push(
      `- ${
        copy?.('adminDiagExportFirst', { code: triaged.first.code, sources, heading: attentionHeading }) ??
        `Do first: ${triaged.first.code}, reported by ${sources}. It is entry 1 of "What needs attention" below.`
      }`,
    )
  }
  const count = triaged.actions.length
  const breakdown = describeFindingCounts(triaged, copy)
  verdictBlock.push(
    `- ${copy?.('adminDiagExportActionCensus', { count, breakdown }) ?? `Findings needing action: ${count} (${breakdown})`}`,
    `- ${copy?.('adminDiagExportEvidence') ?? 'Evidence below'}: ${describeRowCensus(triaged, copy)}`,
  )
  // Printed at zero as well. "Every ranked finding carries a fix" is a reading
  // about THIS CLIENT, and an absent line is indistinguishable from a report that
  // never counted — the rule every other count in this document follows.
  verdictBlock.push(
    `- ${copy?.('adminDiagExportWithoutFix', { count: triaged.withoutRemedy }) ?? `Ranked findings this build has no fix for: ${triaged.withoutRemedy}`}`,
  )
  if (loadError) {
    verdictBlock.push(`- ${copy?.('adminDiagExportEndpoint') ?? 'Diagnostics endpoint'}: ${loadError}`)
  }
  // The status-branched meaning, included because the most common use of this
  // report is to hand an unread diagnosis to someone else, and the status is the
  // only fact in it that narrows the cause. Constant copy from this build plus a
  // numeric status, so it carries nothing the public-report rule excludes.
  if (readFailure && !payload) {
    const failure = describeDiagnosticsReadFailure(readFailure, copy)
    verdictBlock.push(
      `- ${copy?.('adminDiagExportMeaning') ?? 'What that means'}: ${failure.title} — ${failure.detail}`,
    )
  }
  if (!triaged.sectionsSupplied) {
    verdictBlock.push(
      `- ${copy?.('adminDiagExportIncompleteCoverage') ?? 'Coverage: the five topic sections were not supplied to this report, so the verdict above is derived from the boot gate and the deployment marker alone. That is a caller defect, not a server that reported nothing.'}`,
    )
  }
  verdictBlock.push('')

  /* ------------------------------------------------------------------------ */
  /* What needs attention                                                    */
  /* ------------------------------------------------------------------------ */

  const actionBlock: string[] = [`## ${attentionHeading}`, '']
  actionBlock.push(
    copy?.('adminDiagExportActionIntro') ??
      'Worst first, one entry per FACT however many sections observed it. Each entry is a status, where it was seen and ONE thing to do; the steps and the reasoning are folded beneath it. Every sentence is this build’s own copy for the condition — never the server’s.',
  )
  actionBlock.push('')
  if (triaged.actions.length === 0) {
    actionBlock.push(
      unresolvedRows
        ? reviewRows
        : triaged.sectionsSupplied
          ? (copy?.('adminDiagUiNoActions') ??
            'Nothing needs action. No block in any section raised a finding that is broken, degraded, or that the panel could not establish.')
          : (copy?.('adminDiagExportNoSections') ??
            'Nothing needs action from what this caller supplied — and it supplied no sections, so this is not a clean bill of health. See the Coverage line above.'),
    )
    actionBlock.push('')
  }
  triaged.actions.forEach((item, index) => {
    actionBlock.push(...actionLines(item, index + 1, actionText))
  })
  if (triaged.context.length > 0) {
    actionBlock.push(
      ...collapsible(
        copy?.('adminDiagExportContext', { count: triaged.context.length }) ??
          `Context: ${triaged.context.length} finding(s) that are not faults`,
        triaged.context.flatMap((item) => [
          `### ${copy?.(diagnosticVerdictKeys[item.verdict]) ?? ACTION_SEVERITY_WORD[item.verdict]} — ${item.code}`,
          '',
          actionSourceLine(item, actionText),
          ...(item.remedy === undefined ? [noRemedyLine(actionText)] : remedyLines(item.remedy, actionText)),
          '',
        ]),
      ),
    )
  }

  /* ------------------------------------------------------------------------ */
  /* How to read this                                                        */
  /* ------------------------------------------------------------------------ */

  const legendBlock = reportLegend(copy)

  /* ------------------------------------------------------------------------ */
  /* Detail                                                                  */
  /* ------------------------------------------------------------------------ */

  const detail: string[] = []

  const deploymentBody: string[] = []
  deploymentBody.push(
    `- ${copy?.('adminDiagEnvRevisionLabel') ?? 'Revision'}: ${revision}`,
    `- ${copy?.('adminDiagExportVersion') ?? 'Version'}: ${version}`,
    `- ${copy?.('adminDiagExportStamped') ?? 'Stamped'}: ${buildValues.stamped}`,
  )
  if (marker.note) {
    const noteKey = marker.revision === 'unstamped' ? 'adminDiagExportMarkerUnstamped' : 'adminDiagExportMarkerBlank'
    deploymentBody.push(`- ${copy?.('adminDiagExportNote') ?? 'Note'}: ${copy?.(noteKey) ?? marker.note}`)
  }
  if (marker.unstamped) {
    deploymentBody.push(
      copy
        ? `- ${copy('adminDiagExportRanked', { code: 'DEPLOYMENT_UNSTAMPED', heading: attentionHeading })}`
        : '- Fix: ranked as DEPLOYMENT_UNSTAMPED under "What needs attention".',
    )
  }
  deploymentBody.push('')
  const deploymentHeading = copy?.('adminDiagExportDeployment') ?? 'Deployment'
  const deploymentState = copy?.(marker.unstamped ? markerStateKey : 'adminDiagEnvIdentityPublished')
  detail.push(
    `## ${deploymentHeading}`,
    '',
    ...collapsible(
      `${deploymentHeading} — ${deploymentState ?? (marker.unstamped ? 'no usable build identity' : 'stamped')}`,
      deploymentBody,
    ),
  )

  const topologyFacts = describeTopology(topology)
  const topologyBody: string[] = []
  for (const fact of topologyFacts) {
    // The VALUE is admitted against this build's own member list, and the note is
    // printed only when there is one. `describeTopology` flattens four closed-union
    // topology fields with `topology.mode ?? 'unknown'` and friends — raw — and the
    // whole point of `knownToken` is that those unions are a compile-time claim
    // about JSON cast at the boundary. Measured, not theorised: a topology with an
    // opaque string in all four fields printed all four verbatim into this block,
    // and `modeNote[topology.mode ?? 'unset']` printed the literal "undefined" as
    // the note. This block is the ONLY consumer of that helper, so admitting here
    // closes it; the five sections re-derive their own values through `safeEnum`
    // and never had the hole.
    const label = (fact.labelKey && copy?.(fact.labelKey)) || fact.label
    const note = (fact.noteKey && copy?.(fact.noteKey)) || fact.note
    topologyBody.push(`- ${label}: ${reportTopologyValue(fact.value, copy)}${note ? ` — ${note}` : ''}`)
  }
  topologyBody.push('')
  const topologyHeading = copy?.('adminDiagExportTopology') ?? 'Topology'
  detail.push(
    `## ${topologyHeading}`,
    '',
    ...collapsible(
      copy?.('adminDiagExportTopologyCount', { heading: topologyHeading, count: topologyFacts.length }) ??
        `Topology — ${topologyFacts.length} fact(s)`,
      topologyBody,
    ),
  )

  const bootHeading = copy?.('adminDiagExportBoot') ?? 'Boot gate'
  const gateBody: string[] = []
  gateBody.push(`- ${copy?.('adminDiagSocketBootRecorded') ?? 'Recorded'}: ${yesNo(payload?.gate?.recorded, copy)}`)
  gateBody.push(
    `- ${copy?.('adminDiagExportSyncEnabled') ?? 'Sync lane enabled'}: ${yesNo(payload?.gate?.syncLaneEnabled, copy)}`,
  )
  // Sourced from `syncItems.state`, never from `gate.syncItemsAdvertised`: one
  // source of truth, and the third state has no boolean to read. A server too old
  // to send the verdict reads "could not be determined" here rather than echoing a
  // boolean that build derived from a weaker signal than the handshake's own
  // predicate.
  const syncItemsState = copy
    ? yesNo(syncItems.state === 'NOT_OBSERVED' ? undefined : syncItems.state === 'ADVERTISED', copy)
    : SYNC_ITEMS_STATE_REPORT[syncItems.state]
  gateBody.push(`- ${copy?.('adminDiagSyncItemsSocketLabel') ?? 'SYNC_ITEMS advertised'}: ${syncItemsState}`)
  // The cause is a closed enum this build re-validated against its OWN list, so
  // the code printed here is a literal from this file's build and not server text.
  // `- What that means:` follows the read-failure branch above: constant copy from
  // this build, which is what keeps a pasteable report free of server prose.
  if (syncItems.state !== 'ADVERTISED') {
    if (syncItems.cause) {
      gateBody.push(`- ${copy?.('adminDiagSyncItemsCauseLabel') ?? 'SYNC_ITEMS cause'}: ${syncItems.cause}`)
    }
    // The title and detail are selected from this client's catalogue by the admitted cause.
    gateBody.push(
      `- ${copy?.('adminDiagExportMeaning') ?? 'What that means'}: ${copy?.(syncItems.ui.title) ?? syncItems.title} — ${copy?.(syncItems.ui.detail) ?? syncItems.detail}`,
    )
  }
  gateBody.push(
    `- ${copy?.('adminDiagSocketBootAttached') ?? 'Gateway attached'}: ${yesNo(payload?.gate?.gatewayAttached, copy)}`,
    `- ${copy?.('adminDiagSocketBootTickets') ?? 'Ticket available'}: ${yesNo(payload?.live?.ticketAvailable, copy)}`,
  )
  const conditionsLabel = copy?.('adminDiagSocketBootUnmet') ?? 'Unmet conditions'
  if (unmet.named.length === 0 && unmet.unnameable === 0) {
    gateBody.push(`- ${conditionsLabel}: ${copy?.('adminDiagValueNone') ?? 'none'}`)
  } else {
    gateBody.push(`- ${conditionsLabel}:`)
    for (const code of unmet.named) {
      gateBody.push(`  - ${code}`)
    }
    // Printed at zero as well, exactly as the capability and presence counts are:
    // "every condition the gate named was one this build knows" is a reading, and
    // an absent line is indistinguishable from a report that never asked.
    gateBody.push(
      `  - ${copy?.('adminDiagSocketBootUnknown') ?? 'Conditions this build does not recognise'}: ${actionText?.number(unmet.unnameable) ?? unmet.unnameable}`,
      `  - ${copy?.('adminDiagExportConditionsRanked', { heading: attentionHeading }) ?? 'Every condition above is ranked under "What needs attention", with the fix for THIS topology.'}`,
    )
  }
  if (liveReasons.named.length > 0 || liveReasons.unnameable > 0) {
    gateBody.push(`- ${copy?.('adminDiagSocketRefusalHeading') ?? 'Live refusal reasons'}:`)
    for (const reason of liveReasons.named) {
      gateBody.push(`  - ${reason}`)
    }
    gateBody.push(
      `  - ${copy?.('adminDiagExportRefusalsUnknown') ?? 'Reasons this build does not recognise'}: ${actionText?.number(liveReasons.unnameable) ?? liveReasons.unnameable}`,
    )
  }
  if (payload?.gate?.files) {
    // The sub-gate's condition is one of four literals this build declares, and it
    // is admitted against them rather than redacted: `UNRECOGNISED_FILES_CONDITION`
    // is a constant from `syncDiagnostics.ts`, so this line cannot carry a
    // server-chosen string whatever the server sends.
    const filesCondition = payload.gate.files.unmetCondition
    gateBody.push(
      `- ${copy?.('adminDiagSocketFilesAdvert') ?? 'FILES_V1 advertised'}: ${yesNo(payload.gate.files.advertised, copy)}${
        filesCondition
          ? ` (${isKnownFilesUnmetCondition(filesCondition) ? filesCondition : (copy?.('adminDiagValueWithheld') ?? UNRECOGNISED_FILES_CONDITION)})`
          : ''
      }`,
    )
  }
  gateBody.push('')
  detail.push(
    `## ${bootHeading}`,
    '',
    ...collapsible(
      copy?.('adminDiagExportBootCounts', {
        heading: bootHeading,
        conditions: unmet.named.length + unmet.unnameable,
        refusals: liveReasons.named.length + liveReasons.unnameable,
      }) ??
        `Boot gate — ${unmet.named.length + unmet.unnameable} unmet condition(s), ${
          liveReasons.named.length + liveReasons.unnameable
        } live refusal reason(s)`,
      gateBody,
    ),
  )

  const capabilityHeading = copy?.('adminDiagExportCapabilities') ?? 'Capabilities'
  const capabilityColumns = copy
    ? [
        copy('adminDiagExportOperation'),
        copy('adminDiagExportServer'),
        copy('adminDiagExportClient'),
        copy('adminDiagExportNegotiated'),
        copy('adminDiagExportStatus'),
      ]
    : ['Operation', 'Server', 'Client', 'Negotiated', 'Status']
  const capabilityBody = [`| ${capabilityColumns.join(' | ')} |`, '| --- | --- | --- | --- | --- |']
  for (const row of named) {
    capabilityBody.push(
      `| ${row.operation} | ${yesNo(row.serverSupported, copy)} | ${yesNo(row.clientImplemented, copy)} | ${yesNo(row.negotiated, copy)} | ${copy?.(CAPABILITY_STATUS_KEYS[row.status]) ?? row.status} |`,
    )
  }
  capabilityBody.push('')
  // Printed at zero as well: "none that this build cannot name" is a reading, and
  // an absent line would be indistinguishable from a report that never asked.
  capabilityBody.push(
    `- ${copy?.('adminDiagCapabilityUnknownCount') ?? 'Operations this build does not recognise'}: ${actionText?.number(unnameable) ?? unnameable}`,
  )
  if (clientGaps.length > 0) {
    capabilityBody.push(
      copy
        ? `- ${copy('adminDiagExportRanked', { code: 'CLIENT_GAP', heading: attentionHeading })}`
        : '- Fix: ranked as CLIENT_GAP under "What needs attention".',
    )
  }
  capabilityBody.push('')
  detail.push(
    `## ${capabilityHeading}`,
    '',
    ...collapsible(
      copy?.('adminDiagExportCapabilityCount', {
        heading: capabilityHeading,
        named: named.length,
        unknown: unnameable,
      }) ?? `Capabilities — ${named.length} named, ${unnameable} unrecognised`,
      capabilityBody,
    ),
  )

  // *** THE ROWS NAME ONLY WHAT THIS BUILD DECLARES. ***
  //
  // `row.key` is a `KnownEnvKey`, so every name below is a literal compiled into
  // this build; a server-chosen key cannot reach this line. It could, and did: a
  // key off the wire was put in that field through `sanitizeServerCopy` — a
  // denylist — and a probe over the live payload measured the result. An
  // address-SHAPED key was withheld and two opaque ones printed verbatim into this
  // very block, in a document written to be pasted in public. They are counted
  // instead.
  const presence = buildEnvironmentPresence(topology)
  const presenceHeading = copy?.('adminDiagExportPresence') ?? 'Configuration presence'
  const presenceBody: string[] = []
  if (!presence.reported) {
    presenceBody.push(copy?.('adminDiagEnvPresenceEmpty') ?? 'Not reported by this server build.')
    presenceBody.push('')
  }
  let presenceRows = 0
  for (const group of presence.groups) {
    presenceBody.push(`### ${copy?.(group.headingKey) ?? group.title}`)
    presenceBody.push('')
    for (const row of group.rows) {
      presenceRows += 1
      const state =
        copy?.(row.present ? 'adminDiagValueSet' : 'adminDiagValueUnset') ?? (row.present ? 'set' : 'not set')
      const relevance = copy?.(ENVIRONMENT_RELEVANCE_KEYS[row.relevance]) ?? `(${row.relevance})`
      const note = row.noteKey ? (copy?.(row.noteKey) ?? row.note) : row.note
      presenceBody.push(`- ${row.key}: ${state} ${relevance}${note ? ` — ${note}` : ''}`)
    }
    presenceBody.push('')
  }
  // Printed at zero as well, exactly as the capability count is: "none this build
  // cannot name" is a reading, and an absent line is indistinguishable from a
  // report that never asked.
  if (presence.reported) {
    presenceBody.push(
      `- ${copy?.('adminDiagEnvUnrecognisedLabel') ?? 'Variables reported by a newer server that this build does not recognise'}: ${actionText?.number(presence.unrecognised) ?? presence.unrecognised}`,
    )
    if (presence.unrecognised > 0) {
      presenceBody.push(
        `  - ${copy?.('adminDiagEnvUnrecognisedNote') ?? 'Counted and never named. A presence key is chosen by the server, so it is server-controlled text like any value, and this document is written to be pasted in public. The count is the diagnosis: variables this build has no guidance for put the gap on the client, and a client update is what closes it.'}`,
      )
    }
    presenceBody.push('')
  }
  detail.push(
    `## ${presenceHeading}`,
    '',
    ...collapsible(
      presence.reported
        ? (copy?.('adminDiagExportPresenceCount', {
            heading: presenceHeading,
            total: presenceRows,
            unknown: presence.unrecognised,
          }) ?? `Configuration presence — ${presenceRows} variable(s), ${presence.unrecognised} unrecognised`)
        : `${presenceHeading} — ${copy?.('adminDiagValueNotReported') ?? 'not reported by this server build'}`,
      presenceBody,
    ),
  )

  // *** EVERY LINE BELOW IS A `SafeValue`. *** The section each check belongs to
  // carries the same row with its status tag; this block is the registry in one
  // place, so "which checks exist, and which were never run" has one answer.
  const checksBody: string[] = []
  if (checks.length === 0) {
    checksBody.push(
      copy?.('adminDiagExportNoChecks') ??
        'No checks were supplied to this report. That is a caller defect, not a run with nothing to test.',
    )
  }
  for (const reading of checks) {
    checksBody.push(reportCheckLine(reading, input))
  }
  checksBody.push('')
  detail.push(`## ${checksHeading}`, '', ...collapsible(`${checksHeading} — ${checkSummary}`, checksBody))

  // The five topic sections. Iterated over SECTION_IDS, not over the caller's
  // object, so the order is the pane's order and no section can be skipped.
  if (input.sections === undefined) {
    detail.push(
      copy?.('adminDiagExportSectionsMissing') ??
        'The five topic sections were not supplied to this report, so WebSocket, Environment & setup, Database & internal comms, Account, space & requirements and Browser are missing from it. That is a caller defect, not a server that reported nothing.',
    )
    detail.push('')
  } else {
    detail.push(
      copy?.('adminDiagExportSectionGuide') ??
        'The five topic sections follow, each with the status it derived from its own rows and findings, and every row tagged with its own. Every value in them is a variable name, a boolean, a closed code, a bounded count, a duration or a closed bucket.',
    )
    detail.push('')
    for (const id of SECTION_IDS) {
      const model = input.sections[id]
      detail.push(
        ...collapsible(
          `${copy ? diagnosticSectionTitle(id, copy) : SECTION_TITLE[id]} — ${copy?.(diagnosticVerdictKeys[model.worstVerdict]) ?? ACTION_SEVERITY_WORD[model.worstVerdict]}`,
          [...(copy ? localizedSectionLines(model, copy, input.checkTitle) : model.reportLines), ''],
        ),
      )
    }
  }

  return { header, verdictBlock, actionBlock, legendBlock, detail }
}

/**
 * The ANSWER on its own, for the `Copy summary` button.
 *
 * It is the header, the verdict, the ranked action list and the legend — and
 * deliberately not one row of evidence. The reason it exists is that the whole
 * report is 18 KB and the thing an operator wants to paste into a chat message is
 * the first fifty lines of it; the reason it is built from the same `buildParts`
 * as the report is that a summary which disagreed with the document it summarises
 * would be worse than no summary at all.
 */
export function buildDiagnosticsSummary(input: DiagnosticsReportInput): string {
  const parts = buildParts(input)

  return [
    ...parts.header,
    ...parts.verdictBlock,
    ...parts.actionBlock,
    ...parts.legendBlock,
    input.copy?.('adminDiagExportSummaryOnly') ?? englishExport.adminDiagExportSummaryOnly,
    '',
  ].join('\n')
}

export function buildDiagnosticsReport(input: DiagnosticsReportInput): string {
  const parts = buildParts(input)

  return [...parts.header, ...parts.verdictBlock, ...parts.actionBlock, ...parts.legendBlock, ...parts.detail].join(
    '\n',
  )
}

function reportLegend(copy?: DiagnosticUiCopy): string[] {
  const status = (verdict: Verdict) => copy?.(diagnosticVerdictKeys[verdict]) ?? STATUS_TAG[verdict]
  const statuses = SUMMARY_COLUMNS.map((verdict) => {
    const meaning = copy?.(diagnosticVerdictMeaningKeys[verdict]) ?? VERDICT_MEANING[verdict]
    return `${status(verdict)} (${meaning})`
  }).join(' · ')
  const missing = ROW_READINGS.filter((reading) => reading !== 'answered')
    .map((reading) => {
      const { label, detail } = diagnosticReadingKeys[reading]
      return copy ? `${copy(label)} — ${copy(detail)}` : `"${READING_TAG[reading]}" — ${READING_MEANING[reading]}`
    })
    .join(' · ')
  const statusRule = {
    statuses,
    unknown: status('undetermined'),
    untested: status('untested'),
    healthy: status('healthy'),
    notApplicable: status('not-applicable'),
    info: status('informational'),
  }
  return [
    `## ${copy?.('adminDiagUiStatusLegend') ?? 'How to read this'}`,
    '',
    `- ${copy?.('adminDiagExportLegendStatuses', statusRule) ?? `Status, worst first, on every row, finding, section and the headline: ${statuses}. ${statusRule.unknown} and ${statusRule.untested} both keep the headline off ${statusRule.healthy}; ${statusRule.notApplicable} and ${statusRule.info} never do.`}`,
    `- ${copy?.('adminDiagExportLegendMissing', { readings: missing }) ?? `A row with no value says which kind of silence it is: ${missing}. They are different facts and are never merged.`}`,
    `- ${copy?.('adminDiagExportLegendCollapsed') ?? 'Collapsed regions hold the full detail, unchanged. Nothing is omitted — pasted somewhere that renders no HTML, every line is still here.'}`,
    `- ${copy?.('adminDiagExportLegendPresence') ?? 'Configuration PRESENCE only. This report deliberately contains no URL, host, port, token or key — not truncated and not hashed. Every value is a variable NAME, a boolean, a closed status code, a bounded count, a duration or a closed bucket; byte figures are whole megabytes or buckets.'}`,
    '',
  ]
}

function localizedSectionLines(
  model: SectionModel,
  copy: DiagnosticUiCopy,
  checkTitle: DiagnosticsReportInput['checkTitle'],
): string[] {
  const rows = model.blocks.flatMap((block) => block.rows)
  const census = readingCensus(rows)
  const readings = ROW_READINGS.filter((reading) => census[reading] > 0).map((reading) =>
    diagnosticReadingCount(reading, census[reading], copy),
  )
  const lines = [
    `## ${diagnosticSectionTitle(model.id, copy)}`,
    '',
    `- ${copy('adminDiagExportStatus')}: ${copy(diagnosticVerdictKeys[model.worstVerdict])}`,
    `- ${copy('adminDiagExportRows', { count: rows.length, readings: readings.join(' · ') || copy('adminDiagUiNoRows') })}`,
    '',
  ]

  for (const block of model.blocks) {
    lines.push(`### ${block.ui?.heading ? copy(block.ui.heading) : block.heading}`, '')
    if (isBlockEmpty(block)) {
      lines.push(`- ${copy('adminDiagUiEmptyBlock')}`)
    }
    for (const row of block.rows) {
      const label = row.check && checkTitle ? checkTitle(row.check.id) : diagnosticRowLabel(row, copy)
      lines.push(`- [${copy(diagnosticVerdictKeys[row.verdict])}] ${label}: ${diagnosticRowValue(row, copy)}`)
    }
    for (const finding of block.findings) {
      lines.push(`- ${copy('adminDiagExportFinding')}: ${copy(diagnosticVerdictKeys[finding.verdict])} ${finding.code}`)
    }
    lines.push('')
  }
  for (const line of model.extraReportLines) {
    lines.push(typeof line === 'string' ? line : `- ${copy(line.key)}`)
  }
  return lines
}
