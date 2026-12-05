import { classNames, sanitizeHtmlString, SNNote } from '@standardnotes/snjs'
import { FunctionComponent, useMemo } from 'react'
import { observer } from 'mobx-react-lite'
import { useApplication } from '@/Components/ApplicationProvider'
import { useTranslation } from 'react-i18next'
import { FlashcardsEditorIdentifier } from '@/Constants/StructuredNoteEditors'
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

  const flashcards =
    item.editorIdentifier === FlashcardsEditorIdentifier && item.preview_plain
      ? readFlashcardsPreview(item.preview_plain)
      : undefined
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
        <div className={`leading-1.3 line-clamp-${lineLimit} mt-0.5 overflow-hidden`}>
          {flashcards ? <FlashcardsPreview {...flashcards} /> : item.preview_plain}
        </div>
      )}
    </div>
  )
}

export default observer(ListItemNotePreviewText)
