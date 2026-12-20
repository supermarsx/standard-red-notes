import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { $nodesOfType } from 'lexical'
import { ContentType, type SNNote, type VectorIconNameOrEmoji } from '@standardrednotes/snjs'
import { useApplication } from '@/Components/ApplicationProvider'
import { DEFAULT_BOOKMARK_ICON, generateBookmarkId, getNoteBookmarks, type Bookmark } from '@/Bookmarks/bookmarks'
import { jumpToBookmarkSpot } from '@/Bookmarks/jumpToBookmarkSpot'
import Icon from '@/Components/Icon/Icon'
import IconPicker from '@/Components/Icon/IconPicker'
import Popover from '../Plugins/ToolbarPlugin/RibbonPopover'
import TagColorPicker from '@/Components/Tags/TagColorPicker'
import { BookmarkAnchorNode } from '../Lexical/Nodes/BookmarkAnchorNode'
import { loadNoteLayout } from '../Layout/layoutSettings'
import { INSERT_BOOKMARK_ANCHOR_COMMAND } from '../Plugins/BookmarkPlugin/BookmarkPlugin'
import { RibbonGroup } from '../Plugins/ToolbarPlugin/RibbonGroup'

const action = 'border-border hover:bg-contrast rounded border px-2 py-1 text-sm disabled:opacity-50'
type BookmarkError = 'viewBookmarkSaveError' | 'viewBookmarkNeedsCursor' | 'settings:bookmarkAggregateDeleteFailed'

export function ViewBookmarks({ noteUuid, editable }: { noteUuid?: string; editable: boolean }) {
  const { t } = useTranslation('editor')
  const application = useApplication()
  const [editor] = useLexicalComposerContext()
  const anchor = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([])
  const [selectedId, setSelectedId] = useState<string>()
  const [label, setLabel] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<BookmarkError>()
  const selected = bookmarks.find((bookmark) => bookmark.id === selectedId)
  const readNote = () => (noteUuid ? application.items.findItem<SNNote>(noteUuid) : undefined)
  const canEdit = (note?: SNNote) =>
    Boolean(
      note &&
      !note.locked &&
      !note.trashed &&
      editor.isEditable() &&
      !application.sessions?.isCurrentSessionReadOnly?.(),
    )
  const canAdd = () => {
    const layout = loadNoteLayout(noteUuid)
    return !layout.pagedEditing || layout.pageMovement !== 'vertical'
  }

  useEffect(() => {
    setOpen(false)
    setSelectedId(undefined)
    setError(undefined)
  }, [noteUuid])
  useEffect(() => {
    if (!open || !noteUuid) {
      return
    }
    const refresh = () => {
      const note = application.items.findItem<SNNote>(noteUuid)
      setBookmarks(note ? getNoteBookmarks(note) : [])
    }
    refresh()
    return application.items.addObserver?.([ContentType.TYPES.Note], ({ changed, inserted, unerrored, removed }) => {
      if ([...changed, ...inserted, ...unerrored, ...removed].some((note) => note.uuid === noteUuid)) {
        refresh()
      }
    })
  }, [application, noteUuid, open])
  useEffect(() => setLabel(selected?.label ?? ''), [selected?.label, selected?.id])

  const mutate = async (
    operation: (note: SNNote) => Promise<void>,
    failure: BookmarkError = 'viewBookmarkSaveError',
  ) => {
    const note = readNote()
    if (!note || !canEdit(note) || busy) {
      return
    }
    setBusy(true)
    setError(undefined)
    try {
      await operation(note)
      const current = readNote()
      setBookmarks(current ? getNoteBookmarks(current) : [])
    } catch {
      setError(failure)
    } finally {
      setBusy(false)
    }
  }
  const removeAnchor = (id: string) => {
    if (editor.isEditable()) {
      editor.update(() => {
        for (const node of $nodesOfType(BookmarkAnchorNode)) {
          if (node.getBookmarkId() === id && node.isAttached()) {
            node.remove()
          }
        }
      })
    }
  }
  const add = () => {
    if (!canAdd()) {
      return
    }
    void mutate(async (note) => {
      const id = generateBookmarkId()
      const scrollTop = editor.getRootElement()?.scrollTop
      if (!editor.dispatchCommand(INSERT_BOOKMARK_ANCHOR_COMMAND, { bookmarkId: id })) {
        setError('viewBookmarkNeedsCursor')
        return
      }
      try {
        await application.notesController.upsertNoteBookmark(note, {
          id,
          label: t('viewBookmarkDefaultName'),
          icon: DEFAULT_BOOKMARK_ICON,
          createdAt: new Date().toISOString(),
          anchor: { kind: 'super', bookmarkId: id, scrollTop },
        })
        setSelectedId(id)
      } catch (saveError) {
        removeAnchor(id)
        throw saveError
      }
    })
  }
  const jump = (bookmark: Bookmark) => {
    const note = readNote()
    if (note) {
      setOpen(false)
      jumpToBookmarkSpot(note.uuid, bookmark.anchor, note.text ?? '')
    }
  }
  const update = (patch: { label?: string; color?: string | null; icon?: string | null }) => {
    if (selected) {
      void mutate(async (note) => application.notesController.updateNoteBookmark(note, selected.id, patch))
    }
  }

  if (!noteUuid) {
    return null
  }
  return (
    <RibbonGroup label={t('viewBookmarkGroup')}>
      <button
        type="button"
        ref={anchor}
        className={action}
        aria-haspopup="dialog"
        aria-expanded={open}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => setOpen(!open)}
      >
        {t('viewManageBookmarks')}
      </button>
      <Popover
        title={t('viewManageBookmarks')}
        anchorElement={anchor}
        open={open}
        togglePopover={() => setOpen(false)}
        side="bottom"
        align="start"
        portal
      >
        <div className="flex w-[min(23rem,calc(100dvw-2rem))] flex-col gap-3 p-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-semibold">{t('viewBookmarkGroup')}</h3>
            {editable && canAdd() && (
              <button
                type="button"
                className={action}
                disabled={busy}
                onMouseDown={(event) => event.preventDefault()}
                onClick={add}
              >
                {t('viewAddBookmark')}
              </button>
            )}
          </div>
          {bookmarks.length === 0 ? (
            <p className="text-passive-1 text-sm">{t('viewNoBookmarks')}</p>
          ) : (
            <ul className="border-border divide-border max-h-44 divide-y overflow-auto rounded border">
              {bookmarks.map((bookmark) => (
                <li key={bookmark.id} className="flex items-center gap-2 px-2 py-1">
                  <button
                    type="button"
                    className="hover:bg-contrast flex min-w-0 flex-1 items-center gap-2 rounded p-1 text-start"
                    onClick={() => jump(bookmark)}
                  >
                    <span style={{ color: bookmark.color }}>
                      <Icon type={(bookmark.icon as VectorIconNameOrEmoji) || DEFAULT_BOOKMARK_ICON} size="small" />
                    </span>
                    <span className="truncate">{bookmark.label}</span>
                  </button>
                  {editable && (
                    <button
                      type="button"
                      className={action}
                      aria-label={t('settings:bookmarkAggregateEditNamed', { title: bookmark.label })}
                      aria-pressed={selected?.id === bookmark.id}
                      onClick={() => setSelectedId(bookmark.id)}
                    >
                      {t('viewEditBookmark')}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {selected && editable && (
            <fieldset className="border-border flex flex-col gap-2 rounded border p-2" disabled={busy}>
              <form
                className="flex items-end gap-2"
                onSubmit={(event) => {
                  event.preventDefault()
                  update({ label: label.trim() })
                }}
              >
                <label className="min-w-0 flex-1 text-sm">
                  {t('viewBookmarkName')}
                  <input
                    className="border-border bg-default text-text block w-full rounded border px-2 py-1"
                    value={label}
                    onChange={(event) => setLabel(event.target.value)}
                  />
                </label>
                <button type="submit" className={action} disabled={!label.trim() || label.trim() === selected.label}>
                  {t('viewSaveBookmark')}
                </button>
              </form>
              <TagColorPicker selectedColor={selected.color} onChange={(color) => update({ color: color ?? null })} />
              <IconPicker
                selectedValue={(selected.icon as VectorIconNameOrEmoji) || DEFAULT_BOOKMARK_ICON}
                onIconChange={(icon) => update({ icon: (icon as string | undefined) ?? null })}
                platform={application.platform}
                useIconGrid
              />
              <button
                type="button"
                className={`${action} text-danger self-start`}
                onClick={() =>
                  void mutate(async (note) => {
                    await application.notesController.removeNoteBookmark(note, selected.id)
                    if (selected.anchor.kind === 'super') {
                      removeAnchor(selected.anchor.bookmarkId)
                    }
                    setSelectedId(undefined)
                  }, 'settings:bookmarkAggregateDeleteFailed')
                }
              >
                {t('viewDeleteBookmark')}
              </button>
            </fieldset>
          )}
          {error && (
            <p role="alert" className="text-danger text-sm">
              {t(error)}
            </p>
          )}
        </div>
      </Popover>
    </RibbonGroup>
  )
}
