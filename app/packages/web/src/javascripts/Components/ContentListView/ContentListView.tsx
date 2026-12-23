import { ColumnContext, ColumnOptions, readColumns } from './ExplorerColumnOptions'
import {
  CANCEL_SEARCH_COMMAND,
  CREATE_NEW_NOTE_KEYBOARD_COMMAND,
  NEXT_LIST_ITEM_KEYBOARD_COMMAND,
  PREVIOUS_LIST_ITEM_KEYBOARD_COMMAND,
  SEARCH_KEYBOARD_COMMAND,
  SELECT_ALL_ITEMS_KEYBOARD_COMMAND,
} from '@standardrednotes/ui-services'
import { WebApplication } from '@/Application/WebApplication'
import { PANEL_NAME_NOTES } from '@/Constants/Constants'
import { FileItem, Platform, PrefKey, WebAppEvent, SystemViewId } from '@standardrednotes/snjs'
import { observer } from 'mobx-react-lite'
import { forwardRef, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useShortcutLabel } from '../KeyboardShortcutIndicator/shortcutKeyLabel'
import ContentList from '@/Components/ContentListView/ContentList'
import Spinner from '@/Components/Spinner/Spinner'
import { SkeletonList } from '@/Components/Skeleton/Skeleton'
import { ElementIds } from '@/Constants/ElementIDs'
import ContentListHeader from './Header/ContentListHeader'
import { AppPaneId } from '../Panes/AppPaneMetadata'
import { useResponsiveAppPane } from '../Panes/ResponsivePaneProvider'
import SearchBar from '../SearchBar/SearchBar'
import { classNames } from '@standardrednotes/utils'
import { useFileDragNDrop } from '../FileDragNDropProvider'
import DailyContentList from './Daily/DailyContentList'
import { ListableContentItem } from './Types/ListableContentItem'
import { PanelResizedData } from '@/Types/PanelResizedData'
import FloatingAddButton from './FloatingAddButton'
import ContentTableView from '../ContentTableView/ContentTableView'
import { MutuallyExclusiveMediaQueryBreakpoints, useMediaQuery } from '@/Hooks/useMediaQuery'
import { PaneLayout } from '@/Controllers/PaneController/PaneLayout'
import { viewTabOwnsCreateShortcut } from '@/Controllers/PaneController/ViewTab'
import { usePaneSwipeGesture } from '../Panes/usePaneGesture'
import { mergeRefs } from '@/Hooks/mergeRefs'
import Icon from '../Icon/Icon'
import MobileMultiSelectionToolbar from './MobileMultiSelectionToolbar'
import StyledTooltip from '../StyledTooltip/StyledTooltip'
import QuickActionsBar from '../QuickActions/QuickActionsBar'
import TrashActionsBar from './TrashActionsBar'

type Props = {
  application: WebApplication
  className?: string
  id: string
  children?: React.ReactNode
  explorer?: boolean
  onPanelWidthLoad?: (width: number) => void
}

// Keep the density choice while moving between editor tabs, scoped to this session.
const compactExplorers = new WeakSet<WebApplication>()

const ContentListView = forwardRef<HTMLDivElement, Props>(
  ({ application, className, id, children, onPanelWidthLoad, explorer = false }, ref) => {
    const { t } = useTranslation('notes')
    const [columns, setColumns] = useState(readColumns)
    const [compact, setCompact] = useState(() => compactExplorers.has(application))
    const shortcutLabel = useShortcutLabel()
    const {
      paneController,
      itemListController,
      navigationController,
      searchOptionsController,
      linkingController,
      notesController,
    } = application

    const { setPaneLayout, panes } = useResponsiveAppPane()

    const { selected: selectedTag, selectedAsTag } = navigationController
    const {
      completedFullSync,
      createNewNote,
      displayOptions,
      isFiltering,
      items,
      isCurrentNoteTemplate,
      isTableViewEnabled,
      selectedUuids,
      selectNextItem,
      selectPreviousItem,
    } = itemListController

    const innerRef = useRef<HTMLDivElement | null>(null)

    const { addDragTarget, removeDragTarget } = useFileDragNDrop()

    useEffect(() => {
      if (explorer) {
        return
      }
      return application.addWebEventObserver((event, data) => {
        if (event === WebAppEvent.PanelResized) {
          const { panel, width } = data as PanelResizedData
          if (panel === PANEL_NAME_NOTES) {
            if (selectedAsTag) {
              void navigationController.setPanelWidthForTag(selectedAsTag, width)
            } else {
              void application.setPreference(PrefKey.NotesPanelWidth, width).catch(console.error)
            }
          }
        }
      })
    }, [application, navigationController, selectedAsTag, explorer])

    useEffect(() => {
      const panelWidth = selectedTag?.preferences?.panelWidth || application.getPreference(PrefKey.NotesPanelWidth)
      if (panelWidth && onPanelWidthLoad && !explorer) {
        onPanelWidthLoad(panelWidth)
      }
    }, [selectedTag, application, onPanelWidthLoad, explorer])

    const fileDropCallback = useCallback(
      async (file: FileItem) => {
        const currentTag = navigationController.selected

        if (!currentTag) {
          return
        }

        if (navigationController.isInAnySystemView() || navigationController.isInSmartView()) {
          console.error('Trying to link uploaded files to smart view')
          return
        }

        await linkingController.linkItems(file, currentTag)
      },
      [navigationController, linkingController],
    )

    useEffect(() => {
      const target = innerRef.current
      const currentTag = navigationController.selected
      // Normal tags (and folders) accept tag-linking drops.
      const shouldAddDropTarget =
        !navigationController.isInAnySystemView() && !navigationController.isInSmartView() && Boolean(currentTag)

      if (target && shouldAddDropTarget) {
        addDragTarget(target, {
          getTooltipText: (translate) => translate('notes:dropFilesToUpload', { title: currentTag?.title ?? '' }),
          callback: fileDropCallback,
        })
      }

      return () => {
        if (target) {
          removeDragTarget(target)
        }
      }
    }, [
      addDragTarget,
      fileDropCallback,
      navigationController,
      navigationController.selected,
      removeDragTarget,
      innerRef,
    ])

    const icon = selectedTag?.iconString

    const filteredItems = items

    const addNewItem = useCallback(async () => {
      await createNewNote(undefined, undefined, undefined, true)
      setPaneLayout(PaneLayout.Editing)
    }, [createNewNote, setPaneLayout])

    const isMobileScreen = useMediaQuery(MutuallyExclusiveMediaQueryBreakpoints.sm)
    const shouldUseTableView = isTableViewEnabled && !isMobileScreen

    useEffect(() => {
      const searchBarElement = document.getElementById(ElementIds.SearchBar)
      /**
       * In the browser we're not allowed to override cmd/ctrl + n, so we have to
       * use Control modifier as well. These rules don't apply to desktop, but
       * probably better to be consistent.
       */
      return application.keyboardService.addCommandHandlers([
        {
          command: NEXT_LIST_ITEM_KEYBOARD_COMMAND,
          category: 'Notes list',
          description: 'Go to next item',
          elements: [document.body, ...(searchBarElement ? [searchBarElement] : [])],
          onKeyDown: () => {
            if (searchBarElement === document.activeElement) {
              searchBarElement?.blur()
            }
            if (shouldUseTableView) {
              return
            }
            selectNextItem()
          },
        },
        {
          command: PREVIOUS_LIST_ITEM_KEYBOARD_COMMAND,
          category: 'Notes list',
          description: 'Go to previous item',
          element: document.body,
          onKeyDown: () => {
            if (shouldUseTableView) {
              return
            }
            selectPreviousItem()
          },
        },
        {
          command: SEARCH_KEYBOARD_COMMAND,
          category: 'General',
          description: 'Toggle global search',
          onKeyDown: (event) => {
            if (searchBarElement) {
              event.preventDefault()
              searchBarElement.focus()
            }
          },
        },
        {
          command: CANCEL_SEARCH_COMMAND,
          onKeyDown: () => {
            if (searchBarElement) {
              searchBarElement.blur()
            }
          },
        },
        {
          command: SELECT_ALL_ITEMS_KEYBOARD_COMMAND,
          category: 'General',
          description: 'Select all items',
          onKeyDown: (event) => {
            const isTargetInsideContentList = (event.target as HTMLElement).closest(`#${ElementIds.ContentList}`)

            if (!isTargetInsideContentList) {
              return
            }

            event.preventDefault()
            itemListController.selectAll()
          },
        },
      ])
    }, [
      addNewItem,
      application.keyboardService,
      createNewNote,
      itemListController,
      selectNextItem,
      selectPreviousItem,
      shouldUseTableView,
    ])

    const shortcutForCreate = useMemo(
      () => application.keyboardService.keyboardShortcutForCommand(CREATE_NEW_NOTE_KEYBOARD_COMMAND),
      [application],
    )

    const addButtonLabel = useMemo(() => {
      let shortcut = shortcutLabel(shortcutForCreate)
      if (shortcut) {
        shortcut = '(' + shortcut + ')'
      }
      return t('createNoteInTopicWithShortcut', { shortcut })
    }, [shortcutForCreate, shortcutLabel, t])

    // Stand down while a view tab binds the create shortcut to its own action (the
    // Files tab makes it "upload file"), so only one handler is ever installed.
    const createShortcutOwnedByViewTab = viewTabOwnsCreateShortcut(paneController.activeViewTab)

    useEffect(() => {
      if (createShortcutOwnedByViewTab) {
        return
      }
      return application.commands.addWithShortcut(
        CREATE_NEW_NOTE_KEYBOARD_COMMAND,
        'General',
        t('settings:commandTitle_global-create-note'),
        (event) => {
          event?.preventDefault()
          void addNewItem()
        },
        'add',
        'settings:commandTitle_global-create-note',
      )
    }, [addNewItem, application.commands, createShortcutOwnedByViewTab, t])

    const dailyMode = selectedAsTag?.isDailyEntry
    const explorerList = explorer && !dailyMode && !shouldUseTableView

    const handleDailyListSelection = useCallback(
      async (item: ListableContentItem, userTriggered: boolean) => {
        await itemListController.selectItemWithScrollHandling(item, {
          userTriggered: true,
          scrollIntoView: userTriggered === false,
          animated: false,
        })
      },
      [itemListController],
    )

    useEffect(() => {
      const hasEditorPane = panes.includes(AppPaneId.Editor)
      if (!hasEditorPane) {
        innerRef.current?.style.removeProperty('width')
      }
    }, [selectedUuids, innerRef, isCurrentNoteTemplate, filteredItems, panes])

    const [setElement] = usePaneSwipeGesture('inline-end', () => setPaneLayout(PaneLayout.TagSelection), {
      requiresStartFromEdge: application.platform !== Platform.Android,
    })

    return (
      <div
        id={id}
        className={classNames(
          className,
          'sn-component section h-full overflow-hidden',
          explorer ? 'notes-explorer relative flex min-h-0 w-full min-w-0 flex-1 flex-col' : 'pt-safe-top',
        )}
        aria-label={t('notesAndFiles')}
        ref={mergeRefs([ref, innerRef, ...(explorer ? [] : [setElement])])}
      >
        {isMobileScreen && !itemListController.isMultipleSelectionMode && (
          <FloatingAddButton onClick={addNewItem} label={addButtonLabel} style={dailyMode ? 'danger' : 'info'} />
        )}
        <div
          id="items-title-bar"
          className={classNames(
            'section-title-bar border-border border-solid',
            explorerList ? 'explorer-top' : 'border-b',
          )}
        >
          <div id="items-title-bar-container">
            {selectedTag && (
              <ContentListHeader
                application={application}
                explorerCount={explorerList ? items.length : undefined}
                searchResultCount={isFiltering ? items.length : undefined}
                icon={icon}
                addButtonLabel={addButtonLabel}
                addNewItem={addNewItem}
                isTableViewEnabled={isTableViewEnabled}
                includePinned={displayOptions.includePinned}
                includeProtected={displayOptions.includeProtected}
                selectedTag={selectedTag}
                itemListController={itemListController}
                paneController={paneController}
              />
            )}
            {(!shouldUseTableView || isMobileScreen) && (
              <SearchBar
                application={application}
                itemListController={itemListController}
                searchOptionsController={searchOptionsController}
                explorer={explorerList}
                hideOptions={shouldUseTableView}
              />
            )}
          </div>
        </div>
        {explorerList && !itemListController.isMultipleSelectionMode && (
          <div className="explorer-tools text-passive-0 flex shrink-0 items-center gap-2 px-4 pb-2 text-xs">
            <QuickActionsBar application={application} compact />
            <div className="explorer-view-tools ms-auto flex shrink-0 items-center gap-2">
              <ColumnOptions
                columns={columns}
                change={setColumns}
                hideTags={itemListController.webDisplayOptions.hideTags}
                hideDate={itemListController.webDisplayOptions.hideDate}
                hidePreview={itemListController.webDisplayOptions.hideNotePreview}
              />
              <div className="bg-contrast flex rounded-lg p-0.5" role="group" aria-label={t('view')}>
                {[false, true].map((dense) => (
                  <button
                    type="button"
                    key={String(dense)}
                    aria-pressed={compact === dense}
                    className={classNames(
                      'hover:text-text rounded-md px-3 py-1',
                      compact === dense && 'bg-default text-text font-medium shadow-sm',
                    )}
                    onClick={() => {
                      if (dense) {
                        compactExplorers.add(application)
                      } else {
                        compactExplorers.delete(application)
                      }
                      setCompact(dense)
                    }}
                  >
                    {dense ? t('explorerCompact') : t('explorerStandard')}
                  </button>
                ))}
              </div>
              <button
                type="button"
                aria-label={t('explorerSelect')}
                disabled={!items.length}
                className="hover:bg-contrast text-text flex items-center gap-1.5 rounded-md px-2 py-1 disabled:opacity-50"
                onClick={() => itemListController.enableMultipleSelectionMode()}
              >
                <Icon type="select-all" size="small" />
                <span>{t('explorerSelect')}</span>
              </button>
            </div>
          </div>
        )}
        {!explorerList && !itemListController.isMultipleSelectionMode && <QuickActionsBar application={application} />}
        {itemListController.isMultipleSelectionMode && (
          <div className="border-border flex items-center border-s-2 border-b border-s-transparent py-2.5 pe-4">
            <div className="px-4">
              <StyledTooltip label={t('selectAllItems')} showOnHover showOnMobile>
                <button
                  className="border-border hover:bg-contrast ms-auto rounded border p-1"
                  onClick={() => {
                    itemListController.selectAll()
                  }}
                >
                  <Icon type="select-all" size="medium" />
                </button>
              </StyledTooltip>
            </div>
            <div className="text-base font-semibold md:text-sm">
              {t('selectedCount', { count: itemListController.selectedItemsCount })}
            </div>
            <StyledTooltip label={t('cancelMultipleSelection')} showOnHover showOnMobile>
              <button
                className="border-border hover:bg-contrast ms-auto rounded border p-1"
                onClick={() => {
                  itemListController.cancelMultipleSelection()
                }}
              >
                <Icon type="close" size="medium" />
              </button>
            </StyledTooltip>
          </div>
        )}
        {selectedTag?.uuid === SystemViewId.TrashedNotes && <TrashActionsBar application={application} />}
        {selectedAsTag && dailyMode && (
          <DailyContentList
            items={items}
            selectedTag={selectedAsTag}
            selectedUuids={selectedUuids}
            itemListController={itemListController}
            onSelect={handleDailyListSelection}
          />
        )}
        {!dailyMode && !filteredItems.length ? (
          itemListController.noteSearchPending || !completedFullSync ? (
            <SkeletonList
              count={5}
              className="px-4 py-3"
              rowClassName="h-9"
              label={itemListController.noteSearchPending ? t('searchingNotes') : t('loading')}
            />
          ) : explorerList && isFiltering ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center text-sm">
              <Icon type="search" className="text-passive-1" />
              <p role="status">{t('files:noResults')}</p>
              <button
                type="button"
                className="text-info rounded px-2 py-1 font-medium hover:underline"
                onClick={() => {
                  itemListController.clearFilterText()
                  document.getElementById(ElementIds.SearchBar)?.focus()
                }}
              >
                {t('editor:clearSearch')}
              </button>
            </div>
          ) : (
            <p className="empty-items-list opacity-50">{t('noItems')}</p>
          )
        ) : null}
        {!dailyMode && filteredItems.length > 0 && itemListController.noteSearchPending && (
          <div className="flex items-center gap-2 px-4 py-1 text-sm" role="status" aria-busy="true">
            <Spinner className="h-3 w-3" />
            <span>{t('searchingNotes')}</span>
          </div>
        )}
        {!dailyMode && filteredItems.length ? (
          shouldUseTableView ? (
            <ContentTableView items={filteredItems} application={application} />
          ) : (
            <ColumnContext.Provider value={columns}>
              <ContentList
                items={filteredItems}
                selectedUuids={selectedUuids}
                application={application}
                compact={explorer && compact}
                explorer={explorer}
              />
            </ColumnContext.Provider>
          )
        ) : null}
        {(explorer || isMobileScreen) && itemListController.isMultipleSelectionMode && (
          <MobileMultiSelectionToolbar notesController={notesController} navigationController={navigationController} />
        )}
        <div className="h-safe-bottom absolute bottom-0 w-full" />
        {children}
      </div>
    )
  },
)

export default observer(ContentListView)
