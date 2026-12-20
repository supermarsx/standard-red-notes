import { useTranslation } from 'react-i18next'
import { NativeFeatureIdentifier } from '@standardrednotes/snjs'
import {
  BaseEditorIdentifier,
  CalendarEditorIdentifier,
  CanvasEditorIdentifier,
  FlashcardsEditorIdentifier,
  KanbanEditorIdentifier,
  MapEditorIdentifier,
  TimelineEditorIdentifier,
  JsSandboxEditorIdentifier,
  WebSandboxEditorIdentifier,
} from '@/Constants/StructuredNoteEditors'
import { readBasePreview } from '../NoteView/BaseEditor/BaseDocument'
import { readCalendarPreview } from '../NoteView/CalendarEditor/CalendarDocument'
import { readCanvasPreview } from '../NoteView/CanvasEditor/CanvasDocument'
import { readFlashcardsPreview } from '../NoteView/FlashcardsEditor/FlashcardsDocument'
import { readKanbanPreview } from '../NoteView/KanbanEditor/KanbanDocument'
import { readMapPreview } from '../NoteView/MapEditor/MapDocument'
import { readSandboxPreview, type SandboxMode } from '../NoteView/SandboxEditor/SandboxDocument'
import { readTimelinePreview } from '../NoteView/TimelineEditor/TimelineDocument'

function FlashcardsPreview({ total, known }: { total: number; known: number }) {
  const { t } = useTranslation('notes')
  return t('flashcardsSummary', { total, known })
}

function BasePreview({ columns, filters }: { columns: number; filters: number }) {
  const { t } = useTranslation('editor')
  return t('basePreview', { name: t('notes:noteTypePickerBase'), columns, filters })
}

function CalendarPreview({ count }: { count: number }) {
  const { t } = useTranslation('settings')
  return t('calendarEditorPreview', { count })
}

function CanvasPreview({ cards, connections }: { cards: number; connections: number }) {
  const { t } = useTranslation(['editor', 'notes'])
  return t('canvasNotePreview', {
    name: t('notes:noteTypePickerCanvas'),
    cards: t('canvasNoteCardCount', { count: cards }),
    connections: t('canvasNoteConnectionCount', { count: connections }),
  })
}

function KanbanPreview({ columns, cards }: { columns: number; cards: number }) {
  const { t } = useTranslation(['editor', 'notes'])
  return t('kanbanPreview', {
    label: t('notes:noteTypePickerKanban'),
    columns: t('kanbanColumnCount', { count: columns }),
    cards: t('kanbanCardCount', { count: cards }),
  })
}

function MapPreview({ nodes, links }: { nodes: number; links: number }) {
  const { t } = useTranslation(['editor', 'notes'])
  return t('mapPreview', {
    name: t('notes:noteTypePickerMap'),
    nodes: t('mapNodeCount', { count: nodes }),
    links: t('mapLinkCount', { count: links }),
  })
}

function TimelinePreview({ count }: { count: number }) {
  const { t } = useTranslation(['editor', 'notes'])
  return t('timelineNotePreview', {
    name: t('notes:noteTypePickerTimeline'),
    items: t('timelineNoteItemCount', { count }),
  })
}

function SandboxPreview({ count, mode }: { count: number; mode: SandboxMode }) {
  const { t } = useTranslation('notes')
  const name = t(mode === 'js' ? 'noteTypePickerJsSandbox' : 'noteTypePickerWebSandbox')
  return t(mode === 'js' ? 'sandboxNotePreviewJs' : 'sandboxNotePreviewWeb', { name, count })
}

function SheetsPreview() {
  const { t } = useTranslation('editor')
  return t('sheetsPreview')
}

export default function PlainNotePreview({
  preview,
  editorIdentifier,
}: {
  preview: string
  editorIdentifier?: string
}) {
  let text: React.ReactNode = preview
  if (preview) {
    if (
      editorIdentifier === NativeFeatureIdentifier.TYPES.SheetsEditor &&
      preview === 'Created with Secure Spreadsheets'
    ) {
      text = <SheetsPreview />
    } else if (editorIdentifier === BaseEditorIdentifier) {
      const base = readBasePreview(preview)
      if (base) {
        text = <BasePreview {...base} />
      }
    } else if (editorIdentifier === FlashcardsEditorIdentifier) {
      const flashcards = readFlashcardsPreview(preview)
      if (flashcards) {
        text = <FlashcardsPreview {...flashcards} />
      }
    } else if (editorIdentifier === CalendarEditorIdentifier) {
      const calendar = readCalendarPreview(preview)
      if (calendar) {
        text = <CalendarPreview {...calendar} />
      }
    } else if (editorIdentifier === CanvasEditorIdentifier) {
      const canvas = readCanvasPreview(preview)
      if (canvas) {
        text = <CanvasPreview {...canvas} />
      }
    } else if (editorIdentifier === KanbanEditorIdentifier) {
      const kanban = readKanbanPreview(preview)
      if (kanban) {
        text = <KanbanPreview {...kanban} />
      }
    } else if (editorIdentifier === MapEditorIdentifier) {
      const map = readMapPreview(preview)
      if (map) {
        text = <MapPreview {...map} />
      }
    } else if (editorIdentifier === TimelineEditorIdentifier) {
      const timeline = readTimelinePreview(preview)
      if (timeline) {
        text = <TimelinePreview {...timeline} />
      }
    } else if (editorIdentifier === JsSandboxEditorIdentifier || editorIdentifier === WebSandboxEditorIdentifier) {
      const mode = editorIdentifier === JsSandboxEditorIdentifier ? 'js' : 'web'
      const count = readSandboxPreview(preview, mode)
      if (count !== undefined) {
        text = <SandboxPreview count={count} mode={mode} />
      }
    }
  }
  return text
}
