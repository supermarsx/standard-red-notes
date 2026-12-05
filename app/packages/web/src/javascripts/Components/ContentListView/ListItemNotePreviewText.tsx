import { classNames, sanitizeHtmlString, SNNote } from '@standardnotes/snjs'
import { FunctionComponent, useMemo } from 'react'
import { observer } from 'mobx-react-lite'
import { useApplication } from '@/Components/ApplicationProvider'
import { useTranslation } from 'react-i18next'
import {
  BaseEditorIdentifier,
  CalendarEditorIdentifier,
  FlashcardsEditorIdentifier,
  KanbanEditorIdentifier,
  MapEditorIdentifier,
  TimelineEditorIdentifier,
} from '@/Constants/StructuredNoteEditors'
import { readBasePreview } from '../NoteView/BaseEditor/BaseDocument'
import { readCalendarPreview } from '../NoteView/CalendarEditor/CalendarDocument'
import { readFlashcardsPreview } from '../NoteView/FlashcardsEditor/FlashcardsDocument'
import { readKanbanPreview } from '../NoteView/KanbanEditor/KanbanDocument'
import { readMapPreview } from '../NoteView/MapEditor/MapDocument'
import { readTimelinePreview } from '../NoteView/TimelineEditor/TimelineDocument'

type Props = {
  item: SNNote
  hidePreview: boolean
  lineLimit?: number
}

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

const ListItemNotePreviewText: FunctionComponent<Props> = ({ item, hidePreview, lineLimit = 1 }) => {
  const application = useApplication()
  const hidden =
    item.hidePreview || item.protected || hidePreview || application.navigationController.requiresNotePasscode(item)

  // sanitizeHtmlString() runs a full DOMPurify pass; memoize it so it only
  // re-runs when the preview HTML actually changes, not on every parent re-render.
  const sanitizedPreviewHtml = useMemo(
    () => (!hidden && item.preview_html ? sanitizeHtmlString(item.preview_html) : undefined),
    [hidden, item.preview_html],
  )

  if (hidden) {
    return null
  }

  let text: React.ReactNode = item.preview_plain
  if (item.preview_plain && !item.preview_html) {
    if (item.editorIdentifier === BaseEditorIdentifier) {
      const base = readBasePreview(item.preview_plain)
      if (base) {
        text = <BasePreview {...base} />
      }
    } else if (item.editorIdentifier === FlashcardsEditorIdentifier) {
      const flashcards = readFlashcardsPreview(item.preview_plain)
      if (flashcards) {
        text = <FlashcardsPreview {...flashcards} />
      }
    } else if (item.editorIdentifier === CalendarEditorIdentifier) {
      const calendar = readCalendarPreview(item.preview_plain)
      if (calendar) {
        text = <CalendarPreview {...calendar} />
      }
    } else if (item.editorIdentifier === KanbanEditorIdentifier) {
      const kanban = readKanbanPreview(item.preview_plain)
      if (kanban) {
        text = <KanbanPreview {...kanban} />
      }
    } else if (item.editorIdentifier === MapEditorIdentifier) {
      const map = readMapPreview(item.preview_plain)
      if (map) {
        text = <MapPreview {...map} />
      }
    } else if (item.editorIdentifier === TimelineEditorIdentifier) {
      const timeline = readTimelinePreview(item.preview_plain)
      if (timeline) {
        text = <TimelinePreview {...timeline} />
      }
    }
  }
  return (
    <div
      dir="auto"
      className={classNames('overflow-hidden text-sm overflow-ellipsis lg:text-xs', item.archived ? 'opacity-60' : '')}
    >
      {item.preview_html && sanitizedPreviewHtml !== undefined && (
        <div
          className="my-0.5"
          dangerouslySetInnerHTML={{
            __html: sanitizedPreviewHtml,
          }}
        ></div>
      )}
      {!item.preview_html && item.preview_plain && (
        <div className={`leading-1.3 line-clamp-${lineLimit} mt-0.5 overflow-hidden`}>{text}</div>
      )}
    </div>
  )
}

export default observer(ListItemNotePreviewText)
