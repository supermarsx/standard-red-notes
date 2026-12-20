import { NativeFeatureIdentifier } from '@standardrednotes/features'
import type { SNTag } from '@standardrednotes/models'
import type { WebApplication } from '@/Application/WebApplication'
import { legacyNoteTypesVisible } from '@/View/editorBehavior'

const types = NativeFeatureIdentifier.TYPES
const legacyEditors = new Set<string>([
  types.DeprecatedMarkdownProEditor,
  types.DeprecatedMarkdownBasicEditor,
  types.DeprecatedMarkdownMinimistEditor,
  types.DeprecatedMarkdownMathEditor,
  types.DeprecatedMarkdownVisualEditor,
  types.DeprecatedTaskEditor,
  types.AdvancedChecklistEditor,
  types.DeprecatedCodeEditor,
])

export const isLegacyNoteEditor = (identifier?: string): boolean =>
  identifier !== undefined && legacyEditors.has(identifier)

export function visibleDefaultEditor(
  application: WebApplication,
  tag?: SNTag,
  tagOverride?: string,
  showLegacy = legacyNoteTypesVisible(application),
): string {
  const saved = tagOverride ?? application.componentManager.getDefaultEditorIdentifier(tag)
  if (!isLegacyNoteEditor(saved) || showLegacy) {
    return saved
  }
  const global = application.componentManager.getDefaultEditorIdentifier()
  return isLegacyNoteEditor(global) ? types.SuperEditor : global
}
