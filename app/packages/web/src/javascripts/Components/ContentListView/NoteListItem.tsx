import { ExplorerCells } from './ExplorerColumns'
import { isFile, SNNote } from '@standardrednotes/snjs'
import { observer } from 'mobx-react-lite'
import { FunctionComponent, MouseEvent, useCallback, useRef, useState } from 'react'
import Icon from '@/Components/Icon/Icon'
import ListItemConflictIndicator from './ListItemConflictIndicator'
import ListItemFlagIcons from './ListItemFlagIcons'
import ListItemTags from './ListItemTags'
import ListItemMetadata from './ListItemMetadata'
import NoteLastEditor from '../NoteView/NoteLastEditor'
import { DisplayableListItemProps } from './Types/DisplayableListItemProps'
import { useContextMenuEvent } from '@/Hooks/useContextMenuEvent'
import ListItemNotePreviewText from './ListItemNotePreviewText'
import { ListItemTitle } from './ListItemTitle'
import { log, LoggingDomain } from '@/Logging'
import { classNames } from '@standardrednotes/utils'
import { getIconAndTintForNoteType } from '@/Utils/Items/Icons/getIconAndTintForNoteType'
import ListItemVaultInfo from './ListItemVaultInfo'
import { NoteDragDataFormat } from '../Tags/DragNDrop'
import { MutuallyExclusiveMediaQueryBreakpoints, useMediaQuery } from '@/Hooks/useMediaQuery'
import useItem from '@/Hooks/useItem'
import CheckIndicator from '../Checkbox/CheckIndicator'

const NoteListItem: FunctionComponent<DisplayableListItemProps<SNNote>> = ({
  application,
  notesController,
  onSelect,
  explorer,
  hideDate,
  hideIcon,
  hideTags,
  hidePreview,
  item,
  selected,
  sortBy,
  tags,
  isPreviousItemTiled,
  isNextItemTiled,
}) => {
  const listItemRef = useRef<HTMLDivElement>(null)
  const liveItem = useItem<SNNote>(item.uuid)

  const editor = liveItem ? application.componentManager.editorForNote(liveItem) : undefined
  const noteType = liveItem?.noteType ? liveItem.noteType : editor ? editor.noteType : undefined

  const [icon, tint] = getIconAndTintForNoteType(noteType)
  const hasFiles = application.items.itemsReferencingItem(item).filter(isFile).length > 0

  const openNoteContextMenu = (posX: number, posY: number) => {
    notesController.setContextMenuClickLocation({
      x: posX,
      y: posY,
    })
    notesController.setContextMenuOpen(true)
  }

  const isMobileScreen = useMediaQuery(MutuallyExclusiveMediaQueryBreakpoints.sm)

  const handleContextMenuEvent = async (posX: number, posY: number) => {
    if (isMobileScreen) {
      if (!application.itemListController.isMultipleSelectionMode) {
        application.itemListController.replaceSelection(item)
      }
      application.itemListController.enableMultipleSelectionMode()
      return
    }

    if ((await application.itemListController.selectNoteForContextMenu(item.uuid)) && listItemRef.current) {
      openNoteContextMenu(posX, posY)
    }
  }

  /**
   * Standard Red Notes: what the editor's active tab held when the current click
   * burst began, captured on the FIRST click of the burst so `onDoubleClick`
   * below can tell what the single-click open displaced. Held in a per-row ref
   * because that is exactly the scope a burst has: a `dblclick` only fires when
   * both clicks land on the same element.
   */
  const displacedByClickRef = useRef<{ uuid: string; index: number } | undefined>(undefined)

  const onClick = useCallback(
    (event: MouseEvent) => {
      if (event.detail <= 1) {
        // First click of a (possible) burst. Record the tab about to be taken
        // over before anything opens, while it is still the truth.
        const group = application.itemControllerGroup
        const active = group.activeItemViewController
        const activeUuid = active?.item?.uuid
        displacedByClickRef.current =
          active && activeUuid ? { uuid: activeUuid, index: group.itemControllers.indexOf(active) } : undefined
      }
      const hasMultiSelectionModifierKey = !isMobileScreen && (event.ctrlKey || event.metaKey)
      if (hasMultiSelectionModifierKey && !application.itemListController.isMultipleSelectionMode) {
        application.itemListController.enableMultipleSelectionMode()
      }
      if (selected && !application.itemListController.isMultipleSelectionMode) {
        application.itemListController.openSingleSelectedItem({ userTriggered: true }).catch(console.error)
        return
      }
      onSelect(item, true).catch(console.error)
    },
    [application.itemControllerGroup, application.itemListController, isMobileScreen, item, onSelect, selected],
  )

  /**
   * Standard Red Notes: double-clicking a row opens the note in a NEW editor tab
   * instead of taking the current one over. See
   * `ItemListController.openListItemInNewTabFromDoubleClick` for why this repairs
   * the first click's takeover rather than withholding it.
   *
   * Skipped in multiple-selection mode, where a click is a checkbox toggle and a
   * second one just unticks it — there is no "current tab" story to repair.
   */
  const onDoubleClick = useCallback(() => {
    if (application.itemListController.isMultipleSelectionMode) {
      return
    }
    const displaced = displacedByClickRef.current
    displacedByClickRef.current = undefined
    application.itemListController.openListItemInNewTabFromDoubleClick(item.uuid, displaced).catch(console.error)
  }, [application.itemListController, item.uuid])

  useContextMenuEvent(listItemRef, handleContextMenuEvent)

  log(LoggingDomain.ItemsList, 'Rendering note list item', item.title)

  const hasOffsetBorder = !isNextItemTiled

  const dragPreview = useRef<HTMLDivElement | undefined>(undefined)

  // Standard Red Notes: when the notes list is in Custom (manual) sort mode,
  // dropping one note row onto another reorders them and persists the new order.
  const isCustomSortMode = application.itemListController.isCustomSortMode
  const [isReorderTarget, setIsReorderTarget] = useState(false)

  // Standard Red Notes: briefly highlight a row right after the user creates it,
  // so the new note visibly catches the eye. Keyed off the controller's
  // recentlyCreatedNoteUuid, which auto-clears after ~1.2s.
  const isRecentlyCreated = application.itemListController.recentlyCreatedNoteUuid === item.uuid

  const onReorderDragOver = useCallback(
    (event: React.DragEvent<HTMLDivElement>) => {
      if (!isCustomSortMode) {
        return
      }
      if (!event.dataTransfer.types.includes(NoteDragDataFormat)) {
        return
      }
      event.preventDefault()
      setIsReorderTarget(true)
    },
    [isCustomSortMode],
  )

  const onReorderDrop = useCallback(
    (event: React.DragEvent<HTMLDivElement>) => {
      setIsReorderTarget(false)
      if (!isCustomSortMode) {
        return
      }
      const draggedUuid = event.dataTransfer.getData(NoteDragDataFormat)
      if (!draggedUuid || draggedUuid === item.uuid) {
        return
      }
      event.preventDefault()
      void application.itemListController.reorderNoteByDrag(draggedUuid, item.uuid)
    },
    [application.itemListController, isCustomSortMode, item.uuid],
  )

  const createDragPreview = () => {
    if (!listItemRef.current) {
      throw new Error('List item ref is not set')
    }

    const element = listItemRef.current.cloneNode(true)
    // Only keep icon & title in drag preview
    Array.from(element.childNodes[1].childNodes).forEach((node, key) => {
      if (key !== 0) {
        node.remove()
      }
    })
    while (element.childNodes.length > 2) {
      element.lastChild?.remove()
    }
    if (element instanceof HTMLDivElement) {
      element.style.width = `${listItemRef.current.clientWidth}px`
      element.style.position = 'absolute'
      element.style.top = '0'
      element.style.left = '0'
      element.style.zIndex = '-100000'
      document.body.appendChild(element)
      dragPreview.current = element
    }
    return element as HTMLDivElement
  }

  return (
    <div
      ref={listItemRef}
      role="button"
      className={classNames(
        'content-list-item text-text flex w-full cursor-pointer items-stretch border-s-2',
        explorer && 'explorer-columns explorer-note border-b-border border-b text-xs',
        selected
          ? `selected ${
              application.itemListController.isMultipleSelectionMode ? 'border-info' : `border-accessory-tint-${tint}`
            }`
          : 'border-transparent',
        isPreviousItemTiled && 'border-t-border mt-3 border-t',
        isNextItemTiled && 'border-b-border mb-3 border-b',
        isReorderTarget && '!border-t-info border-t-2',
        isRecentlyCreated && 'note-just-created',
      )}
      id={item.uuid}
      onClick={onClick}
      onDoubleClick={onDoubleClick}
      draggable={!isMobileScreen && !application.itemListController.isMultipleSelectionMode}
      onDragStart={(event) => {
        if (!listItemRef.current) {
          return
        }

        const { dataTransfer } = event

        const element = createDragPreview()
        dataTransfer.setDragImage(element, 0, 0)
        dataTransfer.setData(NoteDragDataFormat, item.uuid)
      }}
      onDragOver={onReorderDragOver}
      onDragLeave={() => {
        setIsReorderTarget(false)
        if (dragPreview.current) {
          dragPreview.current.remove()
        }
      }}
      onDrop={onReorderDrop}
    >
      {application.itemListController.isMultipleSelectionMode ? (
        <div className="me-0 flex flex-col items-center justify-between gap-2 p-3 pe-4">
          <CheckIndicator className="md:!h-5 md:!w-5" checked={selected} />
        </div>
      ) : !hideIcon ? (
        <div className="me-0 flex flex-col items-center justify-between gap-2 p-3 pe-4">
          <Icon type={icon} className={`text-accessory-tint-${tint}`} />
        </div>
      ) : (
        <div className="pr-4" />
      )}
      {explorer ? (
        <ExplorerCells
          application={application}
          item={item}
          tags={tags}
          hideTags={hideTags}
          hidePreview={hidePreview}
          hideDate={hideDate}
          hasFiles={hasFiles}
        />
      ) : (
        <>
          <div className={`min-w-0 flex-grow ${hasOffsetBorder && 'border-border border-b border-solid'} px-0 py-3`}>
            <ListItemTitle item={item} />
            <ListItemNotePreviewText item={item} hidePreview={hidePreview} />
            <ListItemMetadata
              item={item}
              hideDate={hideDate}
              sortBy={sortBy}
              lastEditor={<NoteLastEditor note={liveItem ?? item} />}
            />
            <ListItemTags hideTags={hideTags} tags={tags} />
            <ListItemConflictIndicator item={item} />
            <ListItemVaultInfo item={item} className="mt-1.5" />
          </div>
          <ListItemFlagIcons className="p-3" item={item} hasFiles={hasFiles} hasBorder={hasOffsetBorder} />
        </>
      )}
    </div>
  )
}

export default observer(NoteListItem)
