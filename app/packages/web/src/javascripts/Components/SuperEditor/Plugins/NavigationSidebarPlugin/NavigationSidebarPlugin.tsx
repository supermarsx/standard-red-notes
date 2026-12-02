import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { useLexicalEditable } from '@lexical/react/useLexicalEditable'
import { useNoteViewPreferences } from '../../View/useNoteViewPreferences'
import { useOutlineGeometry } from '../../View/useOutlineGeometry'
import { SNNote, VectorIconNameOrEmoji } from '@standardnotes/snjs'
import { classNames } from '@standardnotes/utils'
import Icon from '@/Components/Icon/Icon'
import { useApplication } from '@/Components/ApplicationProvider'
import { useMediaQuery, MutuallyExclusiveMediaQueryBreakpoints } from '@/Hooks/useMediaQuery'
import { DEFAULT_BOOKMARK_ICON, getNoteBookmarks } from '@/Bookmarks/bookmarks'
import { NavigationSettings, loadNoteLayout, saveNoteLayout } from '../../Layout/layoutSettings'
import { bookmarkAnchorDomId } from '../../Lexical/Nodes/BookmarkAnchorNode'
import { scrollDocumentTarget } from '../../Layout/pageViewNavigation'
import { $buildDocumentOutline, DocumentOutline } from './outline'

/**
 * Standard Red Notes: the on-screen navigation sidebar (a Word-style document
 * outline) for the Super editor.
 *
 * Renders a live tree of the note's HEADINGS (indented by level) plus a
 * BOOKMARKS section, docked beside the editor content. Clicking an entry scrolls
 * the editor to it. This is a desktop, on-screen affordance only — it never
 * affects export/print output.
 *
 * Visibility lives in the per-note `NoteLayout.navigation` bag. The Layout popover
 * (ToolbarPlugin) owns the toggle and communicates changes across the Lexical
 * boundary via a DOM CustomEvent on the editor root — mirroring the established
 * `BOOKMARK_INSERT_DOM_EVENT` bridge. The sidebar's own close button does the
 * reverse (persist + dispatch) so the popover checkbox stays in sync.
 */

/** DOM CustomEvent name bridging the Layout popover toggle ↔ this sidebar. */
export const NAVIGATION_LAYOUT_CHANGED_EVENT = 'srn:navigation-layout-changed'

/** The `detail` payload carried by {@link NAVIGATION_LAYOUT_CHANGED_EVENT}. */
export type NavigationLayoutChangedDetail = NavigationSettings

/** How often the outline recomputes while the document changes (throttle window). */
const OUTLINE_THROTTLE_MS = 300

const NavigationSidebar = ({ noteUuid }: { noteUuid?: string }) => {
  const { t } = useTranslation('editor')
  const [editor] = useLexicalComposerContext()
  const application = useApplication()
  const isMobile = useMediaQuery(MutuallyExclusiveMediaQueryBreakpoints.sm)

  const activeNoteUuid = noteUuid ?? application.itemListController?.activeControllerItem?.uuid
  const editable = useLexicalEditable()
  const view = useNoteViewPreferences(activeNoteUuid, editable)
  const updateView = view.update
  const geometry = useOutlineGeometry(view.settings, updateView)
  const navigation = useMemo(
    () => ({ visible: view.settings.tocVisible, showBookmarks: view.settings.bookmarks }),
    [view.settings.tocVisible, view.settings.bookmarks],
  )

  // Visibility / options — seeded from the persisted per-note layout, kept live
  // via the popover's DOM-event bridge and re-read when the active note changes.

  // Live outline of the document (headings + bookmark anchors), throttled so
  // large-doc typing doesn't churn.
  const [outline, setOutline] = useState<DocumentOutline>({ headings: [], bookmarks: [] })
  useEffect(() => {
    if (!navigation.visible) {
      return
    }
    setOutline(editor.getEditorState().read($buildDocumentOutline))

    let timeout: ReturnType<typeof setTimeout> | undefined
    let pending = false
    const recompute = () => {
      pending = false
      setOutline(editor.getEditorState().read($buildDocumentOutline))
    }
    const schedule = () => {
      if (timeout) {
        pending = true
        return
      }
      recompute()
      timeout = setTimeout(() => {
        timeout = undefined
        if (pending) {
          recompute()
        }
      }, OUTLINE_THROTTLE_MS)
    }
    const unregister = editor.registerUpdateListener(({ dirtyElements, dirtyLeaves }) => {
      if (dirtyElements.size > 0 || dirtyLeaves.size > 0) {
        schedule()
      }
    })
    return () => {
      unregister()
      if (timeout) {
        clearTimeout(timeout)
      }
    }
  }, [editor, isMobile, navigation.visible])

  // Listen for the Layout popover's toggle changes (popover → sidebar).
  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<NavigationLayoutChangedDetail>).detail
      if (detail && typeof detail === 'object') {
        updateView({ tocVisible: detail.visible === true, bookmarks: detail.showBookmarks !== false })
      }
    }
    // The root element may not be attached yet on first run; registerRootListener
    // fires with the current element and on every (re)mount.
    return editor.registerRootListener((rootElement, prevRootElement) => {
      prevRootElement?.removeEventListener(NAVIGATION_LAYOUT_CHANGED_EVENT, handler)
      rootElement?.addEventListener(NAVIGATION_LAYOUT_CHANGED_EVENT, handler)
    })
  }, [editor, updateView])

  // Bookmark id → label/icon/color, joined from the note's appData. Best-effort
  // and refreshed on each render tick (labels live outside the Lexical tree).
  const bookmarkMeta = useMemo(() => {
    const map = new Map<string, { label: string; icon?: string; color?: string }>()
    if (!activeNoteUuid) {
      return map
    }
    try {
      const note = application.items.findItem<SNNote>(activeNoteUuid)
      if (note) {
        const visibleIds = new Set(outline.bookmarks.map((bookmark) => bookmark.bookmarkId))
        for (const bookmark of getNoteBookmarks(note)) {
          if (!visibleIds.has(bookmark.id)) {
            continue
          }
          map.set(bookmark.id, { label: bookmark.label, icon: bookmark.icon, color: bookmark.color })
        }
      }
    } catch {
      /* tolerate a note that can't be resolved (e.g. during teardown) */
    }
    return map
    // Recompute when the note changes or the outline (a throttled tick) refreshes.
  }, [application, activeNoteUuid, outline])

  const jumpToHeading = useCallback(
    (nodeKey: string) => {
      const target = editor.getElementByKey(nodeKey)
      if (target) {
        scrollDocumentTarget(target, { behavior: 'smooth', block: 'start' })
      }
    },
    [editor],
  )

  const jumpToBookmark = useCallback(
    (nodeKey: string, bookmarkId: string) => {
      const byKey = editor.getElementByKey(nodeKey)
      if (byKey) {
        scrollDocumentTarget(byKey, { behavior: 'smooth', block: 'center' })
        return
      }
      // Fallback: the stable DOM id on the rendered anchor (t60's proven target).
      const domId = bookmarkAnchorDomId(bookmarkId)
      const byId = [...(editor.getRootElement()?.querySelectorAll<HTMLElement>('[id^="bookmark-anchor-"]') ?? [])].find(
        (candidate) => candidate.id === domId,
      )
      if (byId) {
        scrollDocumentTarget(byId, { behavior: 'smooth', block: 'center' })
      }
    },
    [editor],
  )

  const persistNavigation = useCallback(
    (patch: Partial<NavigationSettings>) => {
      const next: NavigationSettings = { ...navigation, ...patch }
      const layout = loadNoteLayout(activeNoteUuid)
      saveNoteLayout(activeNoteUuid, { ...layout, navigation: next })
      updateView({ tocVisible: next.visible, bookmarks: next.showBookmarks })
    },
    [activeNoteUuid, navigation, updateView],
  )

  if (!navigation.visible) {
    return view.settings.tocToggle ? (
      <button
        type="button"
        aria-label={t('viewOpenToc', { defaultValue: 'Show table of contents' })}
        title={t('viewTableOfContents', { defaultValue: 'Table of contents' })}
        className="border-border bg-default text-info absolute top-2 right-2 z-20 flex h-8 w-8 items-center justify-center rounded-md border shadow-sm"
        onClick={() => persistNavigation({ visible: true })}
      >
        <Icon type="toc" size="small" />
      </button>
    ) : null
  }

  const showBookmarks = navigation.showBookmarks && outline.bookmarks.length > 0
  const floating = isMobile || view.settings.tocMode === 'floating'
  const side = view.settings.tocMode

  return (
    <aside
      data-navigation-sidebar="true"
      ref={geometry.panel}
      aria-label={t('viewTableOfContents', { defaultValue: 'Table of contents' })}
      data-outline-placement={floating ? 'floating' : side}
      className={classNames(
        'border-border bg-default flex min-h-0 flex-shrink-0 flex-col border',
        floating
          ? 'z-dropdown-menu absolute overflow-hidden rounded-lg shadow-lg'
          : side === 'right'
            ? 'relative order-3 border-l'
            : 'relative order-first border-r',
      )}
      style={{
        width: geometry.geometry.tocWidth,
        maxWidth: 'calc(100% - 1rem)',
        ...(floating
          ? {
              left: Math.min(
                geometry.geometry.tocX,
                Math.max(
                  0,
                  (geometry.panel.current?.parentElement?.clientWidth || window.innerWidth) -
                    geometry.geometry.tocWidth,
                ),
              ),
              top: Math.min(
                geometry.geometry.tocY,
                Math.max(0, (geometry.panel.current?.parentElement?.clientHeight || window.innerHeight) - 48),
              ),
              height: geometry.geometry.tocHeight,
              maxHeight: 'calc(100% - 1rem)',
            }
          : {}),
      }}
    >
      <div
        className={classNames(
          'border-border bg-contrast flex items-center justify-between border-b px-3 py-2',
          floating && 'cursor-move touch-none',
        )}
        onPointerDown={floating ? geometry.drag : undefined}
        {...geometry.pointer}
      >
        <div className="flex min-w-0 items-center gap-2">
          <Icon type="list-bulleted" className="text-info flex-shrink-0" size="small" />
          <span className="truncate text-sm font-bold">{t('viewTocGroup', { defaultValue: 'Contents' })}</span>
        </div>
        <button
          className="hover:bg-default rounded p-1"
          onClick={() => persistNavigation({ visible: false })}
          aria-label={t('viewHideToc', { defaultValue: 'Hide navigation sidebar' })}
          title={t('viewHideTocAction', { defaultValue: 'Hide' })}
        >
          <Icon type="close" size="small" />
        </button>
      </div>
      <label className="border-border flex items-center justify-between gap-2 border-b px-2 py-1 text-xs">
        {t('viewTocShortPlacement', { defaultValue: 'Placement' })}
        <select
          aria-label={t('viewTocPanelPlacement', { defaultValue: 'Contents panel placement' })}
          className="bg-default text-text min-w-0 rounded border px-1"
          value={view.settings.tocMode}
          onChange={(event) => view.update({ tocMode: event.target.value as 'left' | 'right' | 'floating' })}
        >
          <option value="left">{t('viewTocLeft', { defaultValue: 'Left sidebar' })}</option>
          <option value="right">{t('viewTocRight', { defaultValue: 'Right sidebar' })}</option>
          <option value="floating">{t('viewTocFloating', { defaultValue: 'Floating popup' })}</option>
        </select>
      </label>

      <div className="min-h-0 flex-grow overflow-y-auto py-1">
        {outline.headings.length === 0 ? (
          <div className="text-passive-1 px-3 py-4 text-center text-xs">
            {t('viewNoHeadings', { defaultValue: 'No headings yet.' })}
          </div>
        ) : (
          <ul>
            {outline.headings.map((heading) => (
              <li key={heading.nodeKey}>
                <button
                  data-outline-heading="true"
                  className="text-text hover:bg-contrast flex w-full items-center truncate py-1 pr-2 text-left text-sm"
                  style={{ paddingLeft: (heading.level - 1) * 12 + 8 }}
                  onClick={() => jumpToHeading(heading.nodeKey)}
                  title={heading.text}
                >
                  <span className="truncate">{heading.text}</span>
                </button>
              </li>
            ))}
          </ul>
        )}

        {showBookmarks && (
          <div className="border-border mt-2 border-t pt-1">
            <div className="text-neutral px-3 py-1 text-xs font-semibold tracking-wide uppercase">
              {t('viewBookmarkGroup', { defaultValue: 'Bookmarks' })}
            </div>
            <ul>
              {outline.bookmarks.map((bookmark) => {
                const meta = bookmarkMeta.get(bookmark.bookmarkId)
                return (
                  <li key={bookmark.nodeKey}>
                    <button
                      data-outline-bookmark="true"
                      className={classNames(
                        'text-text hover:bg-contrast flex w-full items-center gap-2 py-1 pr-2 pl-2 text-left text-sm',
                      )}
                      onClick={() => jumpToBookmark(bookmark.nodeKey, bookmark.bookmarkId)}
                      title={meta?.label ?? t('viewBookmarkDefaultName', { defaultValue: 'Bookmark' })}
                    >
                      <span className="flex-shrink-0" style={meta?.color ? { color: meta.color } : undefined}>
                        <Icon
                          type={(meta?.icon as VectorIconNameOrEmoji) || DEFAULT_BOOKMARK_ICON}
                          size="small"
                          className={meta?.color ? 'fill-current' : undefined}
                        />
                      </span>
                      <span className="truncate">
                        {meta?.label ?? t('viewBookmarkDefaultName', { defaultValue: 'Bookmark' })}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>
        )}
      </div>
      <button
        type="button"
        aria-label={t('viewResizeToc', { defaultValue: 'Resize table of contents' })}
        className="text-passive-1 absolute right-0 bottom-0 h-5 w-5 cursor-se-resize touch-none"
        onPointerDown={geometry.resize}
        {...geometry.pointer}
        onKeyDown={(event) => {
          const step = event.shiftKey ? 50 : 10
          if (event.key.startsWith('Arrow')) {
            event.preventDefault()
            view.update({
              tocWidth:
                geometry.geometry.tocWidth +
                (event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0),
              tocHeight:
                geometry.geometry.tocHeight + (event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0),
            })
          }
        }}
      >
        ↘
      </button>
      {view.error && (
        <p role="alert" className="text-danger p-2 text-xs">
          {view.error}
        </p>
      )}
    </aside>
  )
}

export default NavigationSidebar
