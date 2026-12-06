import { useTranslation } from 'react-i18next'
import { useCallback } from 'react'
import englishDiagnosticsUi from '@/Internationalization/Resources/en/adminDiagnosticsUi'
import { VERDICT_SEVERITY, VERDICTS, type RowReading, type SectionId, type Verdict } from './diagnosticsSections'

export type DiagnosticUiKey = keyof typeof englishDiagnosticsUi
type DiagnosticUiValues = Record<string, string>
export type DiagnosticUiCopy = (key: DiagnosticUiKey, values?: DiagnosticUiValues) => string
export type DiagnosticUiMessage = { key: DiagnosticUiKey; values?: DiagnosticUiValues }

export const englishDiagnosticText: DiagnosticUiCopy = (key, values) =>
  englishDiagnosticsUi[key].replace(/\{\{(\w+)\}\}/g, (original, name: string) => values?.[name] ?? original)

export const useDiagnosticUiCopy = () => {
  const { t, i18n } = useTranslation(['settings', 'common'])
  const copy = useCallback<DiagnosticUiCopy>(
    (key, values) => t(key, { ...values, defaultValue: englishDiagnosticText(key, values) }),
    [t],
  )
  return { copy, t, locale: i18n.resolvedLanguage ?? i18n.language }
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
