import type { TFunction } from 'i18next'
import { describeMermaidThemeSource, type MermaidEffectiveTheme } from './MermaidConfigCatalog'
import { MERMAID_DIAGRAM_TYPE_LABELS } from './MermaidGraphBuilder'
import type { MermaidConfigRefusal } from './MermaidSourceConfig'

export function mermaidDiagramKind(kind: string, t: TFunction<'editor'>): string {
  return t(`mermaidUiKind_${Object.hasOwn(MERMAID_DIAGRAM_TYPE_LABELS, kind) ? kind : 'unknown'}`)
}

export function mermaidThemeSource(
  effective: MermaidEffectiveTheme,
  t: TFunction<'editor'>,
  locale: string | undefined,
): string {
  if (effective.state === 'app') {
    return t('mermaidUiThemeAppSource')
  }
  if (effective.state === 'unknown') {
    return locale?.startsWith('en') ? describeMermaidThemeSource(effective) : t('mermaidUiThemeUnknown')
  }
  return t(`mermaidUiThemeSource_${effective.from}`, { line: effective.line })
}

export function mermaidRefusalText(refusal: MermaidConfigRefusal, t: TFunction<'editor'>, locale: string): string {
  if (locale.startsWith('en')) {
    return refusal.message
  }
  if (refusal.code === 'directive-sets-key') {
    return t('mermaidUiRefusalDirective', { key: refusal.key, line: refusal.line })
  }
  if (refusal.code === 'invalid-change') {
    return t('mermaidUiUnsupportedControl')
  }
  const reason = t(
    refusal.code === 'yaml-comment'
      ? 'mermaidUiRefusalComment'
      : refusal.key
        ? 'mermaidUiRefusalKey'
        : 'mermaidUiRefusalSource',
    { key: refusal.key },
  )
  return refusal.line === undefined ? reason : t('mermaidFlowErrorAtLine', { line: refusal.line, reason })
}
