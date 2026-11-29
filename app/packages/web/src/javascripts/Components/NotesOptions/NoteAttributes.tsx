import { useTranslation } from 'react-i18next'
import { useMemo, FunctionComponent } from 'react'
import { SNNote, classNames } from '@standardnotes/snjs'
import { formatDateForContextMenu } from '@/Utils/DateUtils'
import { calculateReadTime } from './Utils/calculateReadTime'
import { countNoteAttributes } from './Utils/countNoteAttributes'
import { WebApplicationInterface } from '@standardnotes/ui-services'
import { formatSizeToReadableString } from '@standardnotes/filepicker'
import NoteLastEditor from '../NoteView/NoteLastEditor'

export const useNoteAttributes = (application: WebApplicationInterface, note: SNNote) => {
  const { t, i18n } = useTranslation('notes')
  const { words, characters, paragraphs } = useMemo(() => countNoteAttributes(note.text), [note.text])

  const readTime = calculateReadTime(typeof words === 'number' ? words : 0, t)

  const userModifiedDate = useMemo(
    () => formatDateForContextMenu(note.userModifiedDate, i18n.resolvedLanguage),
    [note.userModifiedDate, i18n.resolvedLanguage],
  )
  const serverUpdatedAt = useMemo(
    () => formatDateForContextMenu(note.serverUpdatedAt, i18n.resolvedLanguage),
    [note.serverUpdatedAt, i18n.resolvedLanguage],
  )

  const dateCreated = useMemo(
    () => formatDateForContextMenu(note.created_at, i18n.resolvedLanguage),
    [note.created_at, i18n.resolvedLanguage],
  )

  const size = useMemo(() => new Blob([note.text]).size, [note.text])

  const editor = application.componentManager.editorForNote(note)
  const format = editor.fileType

  return {
    size,
    words,
    characters,
    paragraphs,
    readTime,
    userModifiedDate,
    serverUpdatedAt,
    dateCreated,
    format,
  }
}

export const NoteAttributes: FunctionComponent<{
  application: WebApplicationInterface
  note: SNNote
  className?: string
}> = ({ application, note, className }) => {
  const { t } = useTranslation('notes')
  const { size, words, characters, paragraphs, readTime, userModifiedDate, dateCreated, format } = useNoteAttributes(
    application,
    note,
  )

  const canShowWordCount = typeof words === 'number' && (format === 'txt' || format === 'md')

  return (
    <div className={classNames('text-neutral px-3 py-1.5 text-sm font-medium select-text lg:text-xs', className)}>
      {canShowWordCount ? (
        <>
          <div className="mb-1">
            {t('wordCount', { count: words })} · {t('characterCount', { count: characters })} ·{' '}
            {t('paragraphCount', { count: paragraphs })}
          </div>
          <div className="mb-1">
            <span className="font-semibold">{t('readTimeLabel')}</span> {readTime}
          </div>
        </>
      ) : null}
      <div className="mb-1">
        <span className="font-semibold">{t('files:lastModified')}</span> {userModifiedDate}
        <NoteLastEditor note={note} />
      </div>
      <div className="mb-1">
        <span className="font-semibold">{t('files:created')}</span> {dateCreated}
      </div>
      <div className="mb-1">
        <span className="font-semibold">{t('noteIdLabel')}</span> {note.uuid}
      </div>
      <div>
        <span className="font-semibold">{t('sizeLabel')}</span> {formatSizeToReadableString(size)}
      </div>
    </div>
  )
}
