import type { IconType } from '@standardnotes/snjs'

export const CanvasEditorIdentifier = 'org.standardnotes.canvas'
export const BaseEditorIdentifier = 'org.standardnotes.base'
export const JsSandboxEditorIdentifier = 'org.standardnotes.js-sandbox'
export const WebSandboxEditorIdentifier = 'org.standardnotes.web-sandbox'
export const CalendarEditorIdentifier = 'org.standardnotes.calendar'
export const KanbanEditorIdentifier = 'org.standardnotes.kanban-board'
export const TimelineEditorIdentifier = 'org.standardnotes.timeline'
export const FlashcardsEditorIdentifier = 'org.standardnotes.flashcards'
export const MapEditorIdentifier = 'org.standardnotes.map'

export const structuredNoteEditors: readonly { identifier: string; label: string; icon: IconType }[] = [
  { identifier: CanvasEditorIdentifier, label: 'Canvas', icon: 'editor' },
  { identifier: BaseEditorIdentifier, label: 'Base', icon: 'hashtag' },
  { identifier: JsSandboxEditorIdentifier, label: 'JS Sandbox', icon: 'code' },
  { identifier: WebSandboxEditorIdentifier, label: 'Web App Sandbox', icon: 'code' },
  { identifier: CalendarEditorIdentifier, label: 'Calendar', icon: 'clock' },
  { identifier: KanbanEditorIdentifier, label: 'Kanban Board', icon: 'dashboard' },
  { identifier: TimelineEditorIdentifier, label: 'Timeline', icon: 'history' },
  { identifier: FlashcardsEditorIdentifier, label: 'Flashcards', icon: 'copy' },
  { identifier: MapEditorIdentifier, label: 'Map', icon: 'share' },
]

export const isStructuredNoteEditor = (identifier?: string): boolean =>
  structuredNoteEditors.some((editor) => editor.identifier === identifier)
