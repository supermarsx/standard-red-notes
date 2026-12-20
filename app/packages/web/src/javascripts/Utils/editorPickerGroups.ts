import { NoteType } from '@standardrednotes/features'
import {
  BaseEditorIdentifier,
  CalendarEditorIdentifier,
  CanvasEditorIdentifier,
  FlashcardsEditorIdentifier,
  JsSandboxEditorIdentifier,
  KanbanEditorIdentifier,
  MapEditorIdentifier,
  TimelineEditorIdentifier,
  WebSandboxEditorIdentifier,
} from '@/Constants/StructuredNoteEditors'

export const editorPickerGroups = [
  { id: 'writing', labelKey: 'noteTypeGroupWriting' },
  { id: 'planning', labelKey: 'noteTypeGroupPlanning' },
  { id: 'tables', labelKey: 'noteTypeGroupTables' },
  { id: 'visual', labelKey: 'noteTypeGroupVisual' },
  { id: 'study', labelKey: 'noteTypeGroupStudy' },
  { id: 'development', labelKey: 'noteTypeGroupDevelopment' },
  { id: 'security', labelKey: 'noteTypeGroupSecurity' },
  { id: 'installed', labelKey: 'noteTypeGroupInstalled' },
] as const

export type EditorPickerGroupId = (typeof editorPickerGroups)[number]['id']
export type EditorPickerGroup<T> = (typeof editorPickerGroups)[number] & { items: T[] }

const structuredEditorGroups = new Map<string, EditorPickerGroupId>([
  [CalendarEditorIdentifier, 'planning'],
  [KanbanEditorIdentifier, 'planning'],
  [TimelineEditorIdentifier, 'planning'],
  [BaseEditorIdentifier, 'tables'],
  [CanvasEditorIdentifier, 'visual'],
  [MapEditorIdentifier, 'visual'],
  [FlashcardsEditorIdentifier, 'study'],
  [JsSandboxEditorIdentifier, 'development'],
  [WebSandboxEditorIdentifier, 'development'],
])

export function getEditorPickerGroupId(
  identifier: string,
  noteType?: NoteType,
  thirdParty = false,
): EditorPickerGroupId {
  const structured = structuredEditorGroups.get(identifier)
  if (structured) {
    return structured
  }
  if (thirdParty) {
    return 'installed'
  }

  switch (noteType) {
    case NoteType.Task:
      return 'planning'
    case NoteType.Spreadsheet:
      return 'tables'
    case NoteType.Code:
      return 'development'
    case NoteType.Authentication:
      return 'security'
    case NoteType.Unknown:
      return 'installed'
    default:
      return 'writing'
  }
}

export function groupEditorChoices<T>(
  items: readonly T[],
  getGroupId: (item: T) => EditorPickerGroupId,
): EditorPickerGroup<T>[] {
  const byGroup = new Map<EditorPickerGroupId, T[]>()
  for (const item of items) {
    const groupId = getGroupId(item)
    const group = byGroup.get(groupId)
    if (group) {
      group.push(item)
    } else {
      byGroup.set(groupId, [item])
    }
  }
  return editorPickerGroups.flatMap((group) => {
    const grouped = byGroup.get(group.id)
    return grouped ? [{ ...group, items: grouped }] : []
  })
}
