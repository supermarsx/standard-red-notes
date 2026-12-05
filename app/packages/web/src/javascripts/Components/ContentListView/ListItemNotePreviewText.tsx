import { classNames, sanitizeHtmlString, SNNote } from '@standardnotes/snjs'
import { FunctionComponent, useMemo } from 'react'
import { observer } from 'mobx-react-lite'
import { useApplication } from '@/Components/ApplicationProvider'
import { useTranslation } from 'react-i18next'
import { BaseEditorIdentifier, FlashcardsEditorIdentifier } from '@/Constants/StructuredNoteEditors'
import { readBasePreview } from '../NoteView/BaseEditor/BaseDocument'
import { readFlashcardsPreview } from '../NoteView/FlashcardsEditor/FlashcardsDocument'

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
