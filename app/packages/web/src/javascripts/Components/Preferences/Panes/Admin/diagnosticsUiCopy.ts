import { useTranslation } from 'react-i18next'
import { useCallback } from 'react'
import englishDiagnosticsUi from '@/Internationalization/Resources/en/adminDiagnosticsUi'
import type { SectionId, Verdict } from './diagnosticsSections'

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
