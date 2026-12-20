import { forwardRef, ReactNode, useCallback, useEffect, useId, useMemo, useState } from 'react'
import { observer } from 'mobx-react-lite'
import { Trans, useTranslation } from 'react-i18next'
import { ApplicationEvent, ContentType, SNNote, VectorIconNameOrEmoji } from '@standardrednotes/snjs'
import { classNames } from '@standardrednotes/utils'
import { WebApplication } from '@/Application/WebApplication'
import Icon from '@/Components/Icon/Icon'
import IconPicker from '@/Components/Icon/IconPicker'
import TagColorPicker from '@/Components/Tags/TagColorPicker'
import { useResponsiveAppPane } from '../Panes/ResponsivePaneProvider'
import { AppPaneId } from '../Panes/AppPaneMetadata'
import { AggregatedBookmark, DEFAULT_BOOKMARK_ICON, collectAllBookmarks, filterBookmarks } from '@/Bookmarks/bookmarks'
import { jumpToBookmarkSpot } from '@/Bookmarks/jumpToBookmarkSpot'
import { getLocaleDescriptor } from '@/Internationalization/Locales'

type Props = {
  application: WebApplication
  className?: string
  id: string
  children?: ReactNode
}

const RECOMPUTE_THROTTLE_MS = 1500

/**
 * Standard Red Notes: the Bookmarks (note markers) aggregate pane (forum #3733).
 *
 * Lists every bookmark from every note's appData (derived in-memory, throttled —
 * no server polling, exactly like the Research/Dashboard views). Each row shows
 * the bookmark's icon + color + nickname and its source note title. The list is
 * searchable. Clicking a bookmark opens its note and jumps to the marked spot.
 * Per-bookmark: rename, set icon (IconPicker), set color (TagColorPicker), delete
 * — reusing the same affordances tags use.
 */
const BookmarksView = forwardRef<HTMLDivElement, Props>(({ application, className, id, children }, ref) => {
  const { presentPane } = useResponsiveAppPane()
  const { t, i18n } = useTranslation(['settings', 'common', 'editor'])
  const locale = getLocaleDescriptor(i18n.language).code
  const untitledNote = t('recentNotesUntitled')
  const numberFormat = useMemo(() => new Intl.NumberFormat(locale), [locale])

  const readNotes = useCallback(() => application.items.getItems<SNNote>(ContentType.TYPES.Note), [application])

  const [bookmarks, setBookmarks] = useState<AggregatedBookmark[]>(() => collectAllBookmarks(readNotes()))
  const [query, setQuery] = useState('')
  const [selectedId, setSelectedId] = useState<string | undefined>(undefined)
  const [renameValue, setRenameValue] = useState('')
  const [error, setError] = useState<'editor:viewBookmarkSaveError' | 'bookmarkAggregateDeleteFailed'>()

  // Throttled recompute from local item state — no server polling. Driven by item
  // streams + sync completion, exactly like the Research / Reminders views.
  useEffect(() => {
    let throttleTimeout: ReturnType<typeof setTimeout> | undefined
    let pending = false

    const recompute = () => {
      pending = false
      setBookmarks(collectAllBookmarks(readNotes()))
    }

    const scheduleRecompute = () => {
      if (throttleTimeout) {
        pending = true
        return
      }
      recompute()
      throttleTimeout = setTimeout(() => {
        throttleTimeout = undefined
        if (pending) {
          recompute()
        }
      }, RECOMPUTE_THROTTLE_MS)
    }

    const removeItemObserver = application.items.streamItems([ContentType.TYPES.Note], () => scheduleRecompute())
    const removeSyncObserver = application.addEventObserver(async () => {
      scheduleRecompute()
    }, ApplicationEvent.CompletedFullSync)

    return () => {
      removeItemObserver()
      removeSyncObserver()
      if (throttleTimeout) {
        clearTimeout(throttleTimeout)
      }
    }
  }, [application, readNotes])

  const filtered = useMemo(
    () => filterBookmarks(bookmarks, query, untitledNote, locale),
    [bookmarks, query, untitledNote, locale],
  )

  const selected = useMemo(() => bookmarks.find((entry) => entry.bookmark.id === selectedId), [bookmarks, selectedId])

  useEffect(() => {
    setRenameValue(selected?.bookmark.label ?? '')
  }, [selected?.bookmark.id, selected?.bookmark.label])

  /**
   * Open a bookmark's note and jump to the marked spot.
   *
   * The jump itself is {@link jumpToBookmarkSpot}, which resolves the editor inside the
   * ONE mounted NoteView showing this note — every editor id is duplicated across open
   * tabs, so a document-wide lookup would scroll (and, for a plaintext note, move the
   * caret in) whichever note happens to be first.
   */
  const openAndJump = useCallback(
    (entry: AggregatedBookmark) => {
      const note = application.items.findItem<SNNote>(entry.note.uuid)
      if (!note) {
        return
      }
      application.itemListController.keepActiveItemOpenForSystemView(note.uuid)
      void application.itemListController.selectItemUsingInstance(note, true)
      presentPane(AppPaneId.Editor)

      jumpToBookmarkSpot(note.uuid, entry.bookmark.anchor, note.text ?? '')
    },
    [application, presentPane],
  )

  const updateField = useCallback(
    (entry: AggregatedBookmark, patch: { label?: string; color?: string | null; icon?: string | null }) => {
      const note = application.items.findItem<SNNote>(entry.note.uuid)
      if (!note) {
        return
      }
      setError(undefined)
      void application.notesController
        .updateNoteBookmark(note, entry.bookmark.id, patch)
        .then(() => setBookmarks(collectAllBookmarks(readNotes())))
        .catch(() => setError('editor:viewBookmarkSaveError'))
    },
    [application, readNotes],
  )

  const deleteBookmark = useCallback(
    (entry: AggregatedBookmark) => {
      const note = application.items.findItem<SNNote>(entry.note.uuid)
      if (!note) {
        return
      }
      setError(undefined)
      void application.notesController
        .removeNoteBookmark(note, entry.bookmark.id)
        .then(() => {
          setBookmarks(collectAllBookmarks(readNotes()))
          setSelectedId((current) => (current === entry.bookmark.id ? undefined : current))
        })
        .catch(() => setError('bookmarkAggregateDeleteFailed'))
    },
    [application, readNotes],
  )

  const commitRename = useCallback(() => {
    if (selected && renameValue.trim().length > 0 && renameValue !== selected.bookmark.label) {
      updateField(selected, { label: renameValue })
    }
  }, [selected, renameValue, updateField])

  return (
    <div
      id={id}
      ref={ref}
      className={classNames(className, 'border-border bg-default flex h-full flex-col overflow-hidden border-s')}
    >
      <div className="border-border bg-contrast flex items-center justify-between border-b px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <Icon type="pin" className="text-info flex-shrink-0" />
          <span className="text-base font-bold">{t('bookmarks')}</span>
          <span className="text-passive-1 text-xs">({numberFormat.format(bookmarks.length)})</span>
        </div>
        <button
          className="hover:bg-default rounded p-1"
          onClick={() => application.paneController.closeViewTab(AppPaneId.Bookmarks)}
          aria-label={t('bookmarkAggregateClose')}
          title={t('bookmarkAggregateClose')}
        >
          <Icon type="close" />
        </button>
      </div>

      {error && (
        <p role="alert" className="border-border text-danger border-b px-4 py-2 text-sm">
          {t(error)}
        </p>
      )}
      <div className="flex min-h-0 flex-grow overflow-hidden">
        {/* List column */}
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <div className="border-border flex items-center gap-2 border-b px-4 py-2">
            <div className="relative flex min-w-[160px] flex-1 items-center">
              <Icon type="search" size="small" className="text-neutral pointer-events-none absolute start-2" />
              <input
                className="border-border bg-default text-text focus:border-info w-full rounded border px-2 py-1 ps-7 text-sm focus:outline-none"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label={t('bookmarkAggregateSearch')}
                placeholder={t('bookmarkAggregateSearch')}
              />
            </div>
            {query && (
              <button className="text-neutral hover:bg-contrast rounded px-2 py-1 text-xs" onClick={() => setQuery('')}>
                {t('common:clear')}
              </button>
            )}
          </div>

          <div className="min-h-0 flex-grow overflow-y-auto">
            {bookmarks.length === 0 ? (
              <div className="text-passive-1 px-4 py-10 text-center text-sm">{t('bookmarkAggregateEmpty')}</div>
            ) : filtered.length === 0 ? (
              <div className="text-passive-1 px-4 py-10 text-center text-sm">{t('bookmarkAggregateNoResults')}</div>
            ) : (
              <ul>
                {filtered.map((entry) => (
                  <li key={entry.bookmark.id}>
                    <button
                      className={classNames(
                        'border-border hover:bg-contrast flex w-full items-center gap-3 border-b px-4 py-2 text-start',
                        entry.bookmark.id === selectedId && 'bg-contrast',
                      )}
                      onClick={() => setSelectedId(entry.bookmark.id)}
                      onDoubleClick={() => openAndJump(entry)}
                      aria-pressed={entry.bookmark.id === selectedId}
                      title={t('bookmarkAggregateManageTooltip')}
                    >
                      <span
                        className="flex-shrink-0"
                        style={entry.bookmark.color ? { color: entry.bookmark.color } : undefined}
                      >
                        <Icon
                          type={(entry.bookmark.icon as VectorIconNameOrEmoji) || DEFAULT_BOOKMARK_ICON}
                          className={entry.bookmark.color ? 'fill-current' : undefined}
                        />
                      </span>
                      <span className="flex min-w-0 flex-col">
                        <bdi className="text-text truncate text-sm font-semibold">{entry.bookmark.label}</bdi>
                        <bdi className="text-passive-1 truncate text-xs">
                          {entry.note.title?.trim() || untitledNote}
                        </bdi>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {/* Detail / edit column */}
        <div className="border-border hidden w-[320px] flex-shrink-0 flex-col overflow-y-auto border-s p-4 md:flex">
          {selected ? (
            <BookmarkDetail
              key={selected.bookmark.id}
              entry={selected}
              platform={application.platform}
              renameValue={renameValue}
              setRenameValue={setRenameValue}
              commitRename={commitRename}
              onOpen={() => openAndJump(selected)}
              onIconChange={(icon) => updateField(selected, { icon: icon ?? null })}
              onColorChange={(color) => updateField(selected, { color: color ?? null })}
              onDelete={() => deleteBookmark(selected)}
            />
          ) : (
            <div className="text-passive-1 flex h-full items-center justify-center text-center text-sm">
              {t('bookmarkAggregateSelect')}
            </div>
          )}
        </div>
      </div>
      {children}
    </div>
  )
})

const BookmarkDetail = ({
  entry,
  platform,
  renameValue,
  setRenameValue,
  commitRename,
  onOpen,
  onIconChange,
  onColorChange,
  onDelete,
}: {
  entry: AggregatedBookmark
  platform: WebApplication['platform']
  renameValue: string
  setRenameValue: (value: string) => void
  commitRename: () => void
  onOpen: () => void
  onIconChange: (icon?: string) => void
  onColorChange: (color?: string) => void
  onDelete: () => void
}) => {
  const { t, i18n } = useTranslation(['settings', 'editor', 'notes'])
  const locale = getLocaleDescriptor(i18n.language).code
  const dateFormat = useMemo(() => new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }), [locale])
  const renameId = useId()
  const { bookmark, note } = entry
  const noteTitle = note.title?.trim() || t('recentNotesUntitled')
  const createdAt = Date.parse(bookmark.createdAt)
  const driftCaveat = t(
    bookmark.anchor.kind === 'plain' ? 'bookmarkAggregatePlainPosition' : 'bookmarkAggregateAnchoredPosition',
  )

  return (
    <div>
      <div className="mb-3 flex items-center gap-2">
        <span style={bookmark.color ? { color: bookmark.color } : undefined}>
          <Icon
            type={(bookmark.icon as VectorIconNameOrEmoji) || DEFAULT_BOOKMARK_ICON}
            className={bookmark.color ? 'fill-current' : undefined}
          />
        </span>
        <h3 className="text-text truncate text-base font-bold">
          <bdi>{bookmark.label}</bdi>
        </h3>
      </div>
      <p className="text-passive-1 mb-3 truncate text-xs" title={noteTitle}>
        <Trans t={t} i18nKey="bookmarkAggregateSource" values={{ title: noteTitle }} components={{ note: <bdi /> }} />
      </p>
      {createdAt !== 0 && (
        <p className="text-passive-1 mb-3 flex flex-wrap gap-1 text-xs">
          <span>{t('bookmarkAggregateCreated')}</span>
          <time dateTime={bookmark.createdAt}>{dateFormat.format(createdAt)}</time>
        </p>
      )}

      <label htmlFor={renameId} className="text-neutral mb-1 block text-xs font-semibold tracking-wide uppercase">
        {t('editor:viewBookmarkName')}
      </label>
      <input
        id={renameId}
        dir="auto"
        className="border-border bg-default text-text focus:border-info mb-3 w-full rounded border px-2 py-1 text-sm focus:outline-none"
        value={renameValue}
        onChange={(e) => setRenameValue(e.target.value)}
        onBlur={commitRename}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            ;(e.target as HTMLInputElement).blur()
          }
        }}
      />

      <div className="mb-3">
        <TagColorPicker selectedColor={bookmark.color} onChange={(color) => onColorChange(color)} />
      </div>

      <div className="mb-3">
        <div className="mb-1.5 text-sm font-semibold">{t('notes:iconLabel')}</div>
        <IconPicker
          selectedValue={(bookmark.icon as VectorIconNameOrEmoji) || DEFAULT_BOOKMARK_ICON}
          onIconChange={(value) => onIconChange(value as string | undefined)}
          platform={platform}
          useIconGrid
        />
      </div>

      <p className="text-passive-1 mb-3 text-xs">{driftCaveat}</p>

      <div className="flex flex-wrap items-center gap-2">
        <button
          className="bg-info text-info-contrast flex items-center gap-1 rounded px-3 py-1 text-sm font-semibold hover:brightness-110"
          onClick={onOpen}
        >
          <Icon type="open-in" size="small" />
          {t('bookmarkAggregateOpenJump')}
        </button>
        <button
          className="text-danger hover:bg-contrast flex items-center gap-1 rounded px-3 py-1 text-sm"
          onClick={onDelete}
        >
          <Icon type="trash" size="small" />
          {t('editor:viewDeleteBookmark')}
        </button>
      </div>
    </div>
  )
}

BookmarksView.displayName = 'BookmarksView'

export default observer(BookmarksView)
