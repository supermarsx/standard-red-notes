import { useTranslation } from 'react-i18next'
import type { MermaidFlowDiagnostic } from './MermaidOracle'

export function MermaidFlowDiagnosticMessage({
  diagnostic,
  alert,
}: {
  diagnostic: MermaidFlowDiagnostic
  alert?: boolean
}) {
  const { t } = useTranslation('editor')
  const reason = diagnostic.copyKey === undefined ? diagnostic.reason : t(diagnostic.copyKey, { ...diagnostic.values })

  return (
    <>
      <p role={alert ? 'alert' : undefined} data-mermaid-blockers={alert ? undefined : 'true'}>
        {diagnostic.line === undefined ? reason : t('mermaidFlowErrorAtLine', { line: diagnostic.line + 1, reason })}
      </p>
      {diagnostic.details.length > 0 && (
        <details className="mt-1">
          <summary className="cursor-pointer">{t('diagramTechnicalDetails')}</summary>
          <pre dir="ltr" className="mt-1 break-words whitespace-pre-wrap">
            {diagnostic.details.join('\n')}
          </pre>
        </details>
      )}
    </>
  )
}
