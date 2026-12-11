import { useTranslation } from 'react-i18next'
import { useCallback, useMemo } from 'react'
import englishDiagnosticsUi, { englishDiagnosticText } from '@/Internationalization/Resources/en/adminDiagnosticsUi'
import {
  NOTHING_TO_REPORT,
  NOT_AVAILABLE_HERE,
  NOT_PUBLISHED,
  NOT_TESTED,
  PERCENT_BUCKETS,
  UNRECOGNISED,
  VERDICT_SEVERITY,
  VERDICTS,
  type DiagnosticFinding,
  type DiagnosticRow,
  type RowReading,
  type SafeValue,
  type SectionId,
  type Verdict,
} from './diagnosticsSections'
import { NOT_REPORTED, WITHHELD } from './reportAllowlist'

export type DiagnosticUiKey = keyof typeof englishDiagnosticsUi
type DiagnosticUiValues = Record<string, string | number>
export type DiagnosticUiCopy = (key: DiagnosticUiKey, values?: DiagnosticUiValues) => string
export type DiagnosticUiMessage<Value extends string | number = string | number> = {
  key: DiagnosticUiKey
  values?: Record<string, Value>
}

export function diagnosticRowLabel(row: DiagnosticRow, copy: DiagnosticUiCopy): string {
  return row.ui?.label ? copy(row.ui.label, row.ui.labelValues) : row.label
}

export function diagnosticRowValue(
  row: DiagnosticRow,
  copy: DiagnosticUiCopy,
  ui: NonNullable<DiagnosticRow['check']>['valueUi'] = row.ui,
): string {
  const parts = ui?.valueParts
  if (parts) {
    return parts
      .map((part) => (typeof part === 'string' ? diagnosticReadingValue(part, copy) : copy(part.key, part.values)))
      .join(' ')
  }

  const message = ui?.value
  if (!message) {
    return diagnosticReadingValue(row.value, copy)
  }
  const { key, values, duration } = message
  return copy(key, duration ? { ...values, duration: copy(duration.key, duration.values) } : values)
}

export function diagnosticCheckDetail(
  detail: string,
  messages: readonly DiagnosticUiMessage[] | undefined,
  copy: DiagnosticUiCopy,
): string {
  return messages ? messages.map(({ key, values }) => copy(key, values)).join(' ') : detail
}

export function diagnosticFindingTitle(finding: DiagnosticFinding, copy: DiagnosticUiCopy): string {
  return finding.ui ? copy(finding.ui.title, finding.ui.titleValues) : finding.title
}

export { englishDiagnosticText }

export const useDiagnosticUiCopy = () => {
  const { t, i18n } = useTranslation(['settings', 'common'])
  const locale = i18n.resolvedLanguage ?? i18n.language
  const numberFormat = useMemo(() => new Intl.NumberFormat(locale), [locale])
  const copy = useCallback<DiagnosticUiCopy>(
    (key, values) => {
      const localizedValues =
        values &&
        Object.fromEntries(
          Object.entries(values).map(([name, value]) => [
            name,
            typeof value === 'number' ? numberFormat.format(value) : value,
          ]),
        )
      return t(key, { ...localizedValues, defaultValue: englishDiagnosticText(key, localizedValues) })
    },
    [numberFormat, t],
  )
  return { copy, t, locale }
}

const sectionKeys = {
  websocket: null,
  environment: 'adminDiagUiEnvironment',
  backend: 'adminDiagUiBackend',
  account: 'adminDiagUiAccount',
  browser: 'adminDiagUiBrowser',
} as const satisfies Record<SectionId, DiagnosticUiKey | null>

export const diagnosticSectionTitle = (id: SectionId, copy: DiagnosticUiCopy): string => {
  const key = sectionKeys[id]
  return key ? copy(key) : 'WebSocket'
}

export const diagnosticOverallKeys = {
  healthy: 'adminDiagUiOverallOk',
  degraded: 'adminDiagUiOverallDegraded',
  broken: 'adminDiagUiOverallBroken',
  undetermined: 'adminDiagUiOverallUnknown',
  untested: 'adminDiagUiOverallUntested',
  'not-applicable': 'adminDiagUiOverallContext',
  informational: 'adminDiagUiOverallContext',
} as const satisfies Record<Verdict, DiagnosticUiKey>

export const diagnosticVerdictKeys = {
  healthy: 'adminDiagUiStatusOk',
  degraded: 'adminDiagUiStatusDegraded',
  broken: 'adminDiagUiStatusBroken',
  undetermined: 'adminDiagUiStatusUnknown',
  untested: 'adminDiagUiStatusUntested',
  'not-applicable': 'adminDiagUiStatusNa',
  informational: 'adminDiagUiStatusInfo',
} as const satisfies Record<Verdict, DiagnosticUiKey>

export const diagnosticVerdictMeaningKeys = {
  healthy: 'adminDiagUiMeaningOk',
  degraded: 'adminDiagUiMeaningDegraded',
  broken: 'adminDiagUiMeaningBroken',
  undetermined: 'adminDiagUiMeaningUnknown',
  untested: 'adminDiagUiMeaningUntested',
  'not-applicable': 'adminDiagUiMeaningNa',
  informational: 'adminDiagUiMeaningInfo',
} as const satisfies Record<Verdict, DiagnosticUiKey>

export const diagnosticReadingKeys = {
  unanswered: { label: 'adminDiagUiReadingNoAnswer', detail: 'adminDiagUiReadingNoAnswerDetail' },
  untested: { label: 'adminDiagUiReadingUntested', detail: 'adminDiagUiReadingUntestedDetail' },
  'not-applicable': { label: 'adminDiagUiReadingNothing', detail: 'adminDiagUiReadingNothingDetail' },
  unavailable: { label: 'adminDiagUiReadingUnavailable', detail: 'adminDiagUiReadingUnavailableDetail' },
} as const satisfies Record<Exclude<RowReading, 'answered'>, { label: DiagnosticUiKey; detail: DiagnosticUiKey }>

export function diagnosticReadingCount(reading: RowReading, count: number, copy: DiagnosticUiCopy): string {
  const label = reading === 'answered' ? 'adminDiagExportAnswered' : diagnosticReadingKeys[reading].label
  return copy('adminDiagUiCountByStatus', { count, status: copy(label) })
}

const qualifiedReadingLabels = new Map<string, DiagnosticUiKey>([
  [NOTHING_TO_REPORT, diagnosticReadingKeys['not-applicable'].label],
  [NOT_AVAILABLE_HERE, diagnosticReadingKeys.unavailable.label],
  [NOT_TESTED, diagnosticReadingKeys.untested.label],
])

const readingLabels = new Map<string, DiagnosticUiKey>([
  ...qualifiedReadingLabels,
  [NOT_REPORTED, 'adminDiagValueNotReported'],
  [String(NOT_PUBLISHED), 'adminDiagValueNotPublished'],
  [UNRECOGNISED, 'adminDiagValueUnrecognised'],
  [WITHHELD, 'adminDiagValueWithheld'],
  ['yes', 'adminDiagValueYes'],
  ['no', 'adminDiagValueNo'],
  ['set', 'adminDiagValueSet'],
  ['not set', 'adminDiagValueUnset'],
  ['secure', 'adminDiagValueSecure'],
  ['not secure', 'adminDiagValueInsecure'],
  ['enabled', 'adminDiagValueEnabled'],
  ['disabled', 'adminDiagValueDisabled'],
  ['ok', 'adminDiagValueProbeOk'],
  ['mismatch', 'adminDiagValueProbeMismatch'],
  ['threw', 'adminDiagValueProbeThrew'],
  ['timed-out', 'adminDiagValueProbeTimedOut'],
  ['unavailable', 'adminDiagValueProbeUnavailable'],
  ['reachable', 'adminDiagValueProbeReachable'],
  ['absent', 'adminDiagValueProbeAbsent'],
  ['granted', 'adminDiagValueStorageGranted'],
  ['not granted', 'adminDiagValueStorageNotGranted'],
  ['controlling', 'adminDiagValueControlling'],
  ['not controlling', 'adminDiagValueNotControlling'],
  ['default', 'adminDiagValuePermissionDefault'],
  ['denied', 'adminDiagValuePermissionDenied'],
  ['online', 'adminDiagValueOnline'],
  ['offline', 'adminDiagValueOffline'],
  ['visible', 'adminDiagValueVisible'],
  ['hidden', 'adminDiagValueHidden'],
  ['prerender', 'adminDiagValuePrerender'],
  ['unloaded', 'adminDiagValueUnloaded'],
  ['this-build', 'adminDiagValueShellThisBuild'],
  ['another-build', 'adminDiagValueShellAnotherBuild'],
  ['this-build-and-older', 'adminDiagValueShellThisAndOlder'],
  ['none', 'adminDiagValueNone'],
  ['unknown', 'adminDiagValueUnknown'],
])

const readingReasons = new Map<string, DiagnosticUiKey>([
  ['the socket is up', 'adminDiagReasonSocketUp'],
  ['nothing is withheld', 'adminDiagReasonNothingWithheld'],
  ['another tab holds the socket lane', 'adminDiagReasonSocketInOtherTab'],
  ['no condition is unmet', 'adminDiagReasonConditionsMet'],
  ['no sync round has settled yet', 'adminDiagReasonNoSyncRound'],
  ['this tab is not on a socket', 'adminDiagReasonNoTabSocket'],
  ['this browser cannot ask its other tabs', 'adminDiagReasonNoTabBroadcast'],
  ['this tab is not standing by', 'adminDiagReasonTabNotWaiting'],
  ['this browser does not expose it', 'adminDiagReasonBrowserHidesValue'],
  ['this browser cannot be asked', 'adminDiagReasonBrowserCannotQuery'],
  ['no service worker is registered for this page', 'adminDiagReasonNoServiceWorker'],
  ['this page has no Cache Storage', 'adminDiagReasonNoCacheStorage'],
  ['this page carries no build revision to compare with', 'adminDiagReasonNoComparablePageBuild'],
  ['this browser has no client hints', 'adminDiagReasonNoClientHints'],
  ['run it from this pane', 'adminDiagReasonRunCheckHere'],
  ['nothing to test here', 'adminDiagReasonNoCheck'],
  ['the server names no build to compare with', 'adminDiagReasonNoComparableServerBuild'],
  ['this tab has started no sync worker', 'adminDiagReasonNoSyncWorker'],
  ['this page carries no build revision', 'adminDiagReasonNoPageBuild'],
  ['the web app names no build to compare with', 'adminDiagReasonNoComparableWebBuild'],
  ['this account has no note to ask about', 'adminDiagReasonNoAccountNote'],
  ['the read answered', 'adminDiagReasonReadAnswered'],
  ['this database driver keeps no pool', 'adminDiagReasonNoDatabasePool'],
  ['runs inside this process; there is nothing to probe', 'adminDiagReasonInProcessProbe'],
  ['events fan out in-process; no queue is consumed', 'adminDiagReasonNoQueueConsumer'],
  ['the durable backend runs in this process', 'adminDiagReasonInProcessBackend'],
  ['no gRPC failure recorded', 'adminDiagReasonNoGrpcFailure'],
  ['no client surface exposes the role names', 'adminDiagReasonRoleNamesHidden'],
  ['an included plan does not expire', 'adminDiagReasonIncludedPlan'],
])

export function diagnosticReadingValue(value: SafeValue, copy: DiagnosticUiCopy): string {
  const text = String(value)
  const label = readingLabels.get(text)
  if (label) {
    return copy(label)
  }

  const bucket = PERCENT_BUCKETS.find((candidate) => text === candidate)
  if (bucket === 'over 100%') {
    return copy('adminDiagValuePercentAbove', { max: 100 })
  }
  if (bucket) {
    const [min, max] = bucket.slice(0, -1).split('-').map(Number)
    return copy('adminDiagValuePercentRange', { min, max })
  }

  // Match only the fixed prefixes used by the qualified reading constructors.
  const reasonStart = text.indexOf(' (')
  if (reasonStart < 0 || !text.endsWith(')')) {
    return text
  }
  const prefix = qualifiedReadingLabels.get(text.slice(0, reasonStart))
  if (!prefix) {
    return text
  }
  const reason = text.slice(reasonStart + 2, -1)
  const reasonKey = readingReasons.get(reason)
  return copy('adminDiagValueQualified', {
    status: copy(prefix),
    reason: reasonKey ? copy(reasonKey) : reason,
  })
}

const verdictsBySeverity = [...VERDICTS].sort((left, right) => VERDICT_SEVERITY[right] - VERDICT_SEVERITY[left])

export function diagnosticVerdictCensus(census: Record<Verdict, number>, copy: DiagnosticUiCopy, locale?: string) {
  const parts = verdictsBySeverity
    .filter((verdict) => census[verdict] > 0)
    .map((verdict) => {
      const label = copy(diagnosticVerdictKeys[verdict])
      return copy('adminDiagUiCountByStatus', {
        count: census[verdict].toLocaleString(locale),
        status: verdict === 'healthy' ? label : label.toLocaleLowerCase(locale),
      })
    })
  return parts.length === 0 ? copy('adminDiagUiNoRows') : parts.join(' · ')
}
