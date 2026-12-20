import type { IconType } from '@standardrednotes/snjs'

export const CanvasEditorIdentifier = 'org.standardnotes.canvas'
export const BaseEditorIdentifier = 'org.standardnotes.base'
export const JsSandboxEditorIdentifier = 'org.standardnotes.js-sandbox'
export const WebSandboxEditorIdentifier = 'org.standardnotes.web-sandbox'
export const CalendarEditorIdentifier = 'org.standardnotes.calendar'
export const KanbanEditorIdentifier = 'org.standardnotes.kanban-board'
export const TimelineEditorIdentifier = 'org.standardnotes.timeline'
export const FlashcardsEditorIdentifier = 'org.standardnotes.flashcards'
export const MapEditorIdentifier = 'org.standardnotes.map'

export const structuredNoteEditors = [
  {
    identifier: CanvasEditorIdentifier,
    label: 'Canvas',
    icon: 'editor',
    description: 'An infinite board for arranging cards and connecting them with edges.',
  },
  {
    identifier: BaseEditorIdentifier,
    label: 'Base',
    icon: 'hashtag',
    description: 'A database/table view over your notes with columns, filters, and sorting.',
  },
  {
    identifier: JsSandboxEditorIdentifier,
    label: 'JS Sandbox',
    icon: 'code',
    description: 'A jsfiddle-like JavaScript playground with a captured console, run in an isolated sandbox.',
  },
  {
    identifier: WebSandboxEditorIdentifier,
    label: 'Web App Sandbox',
    icon: 'code',
    description: 'A codepen-like HTML/CSS/JS playground with a live rendered preview, run in an isolated sandbox.',
  },
  {
    identifier: CalendarEditorIdentifier,
    label: 'Calendar',
    icon: 'clock',
    description: 'A month calendar for scheduling and tracking dated events.',
  },
  {
    identifier: KanbanEditorIdentifier,
    label: 'Kanban Board',
    icon: 'dashboard',
    description: 'A board of columns and cards for tracking work, with drag and move-between-columns.',
  },
  {
    identifier: TimelineEditorIdentifier,
    label: 'Timeline',
    icon: 'history',
    description: 'A Gantt-like waterfall of items plotted by their start and end dates.',
  },
  {
    identifier: FlashcardsEditorIdentifier,
    label: 'Flashcards',
    icon: 'copy',
    description: 'A deck of front/back cards with an edit mode and a spaced-repetition-lite study mode.',
  },
  {
    identifier: MapEditorIdentifier,
    label: 'Map',
    icon: 'share',
    description: 'A node-graph canvas for family trees, mind maps, and diagrams with draggable linked nodes.',
  },
] as const satisfies readonly { identifier: string; label: string; icon: IconType; description: string }[]

export type StructuredNoteEditorIdentifier = (typeof structuredNoteEditors)[number]['identifier']

export const isStructuredNoteEditor = (identifier?: string): boolean =>
  structuredNoteEditors.some((editor) => editor.identifier === identifier)
