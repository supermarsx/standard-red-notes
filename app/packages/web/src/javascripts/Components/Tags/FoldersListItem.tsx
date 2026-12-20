import { sidebarMenuHandlers } from './sidebarMenuHandlers'
import { inlineArrow } from '@/Hooks/useInterfaceRTL'
import { useTranslation } from 'react-i18next'
import Icon from '@/Components/Icon/Icon'
import { FOCUSABLE_BUT_NOT_TABBABLE, TAG_FOLDERS_FEATURE_NAME } from '@/Constants/Constants'
import { KeyboardKey } from '@standardrednotes/ui-services'
import { FeaturesController } from '@/Controllers/FeaturesController'
import { NavigationController } from '@/Controllers/Navigation/NavigationController'
import { IconType, SNFolder, SNNote, SNTag, DefaultFolderIconName, DefaultTagIconName } from '@standardrednotes/snjs'
import { computed } from 'mobx'
import { observer } from 'mobx-react-lite'
import {
  DragEventHandler,
  FormEventHandler,
  FunctionComponent,
  KeyboardEventHandler,
  MouseEvent,
  MouseEventHandler,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react'
import { classNames } from '@standardrednotes/utils'
import { LinkingController } from '@/Controllers/LinkingController'
import { TagListSectionType } from './TagListSection'
import { log, LoggingDomain } from '@/Logging'
import { NoteDragDataFormat, TagDragDataFormat } from './DragNDrop'
import { usePremiumModal } from '@/Hooks/usePremiumModal'
import { useApplication } from '../ApplicationProvider'

type Props = {
  folder: SNFolder
  folderContents: ReadonlyMap<string, SNTag[]>
  navigationController: NavigationController
  features: FeaturesController
  linkingController: LinkingController
  level: number
  onContextMenu: (folder: SNFolder, posX: number, posY: number) => void
}

const PADDING_BASE_PX = 14
const PADDING_PER_LEVEL_PX = 21
// Folders nest to any depth, but each level adds PADDING_PER_LEVEL_PX of indent
// which would push deep folders (e.g. 50 levels) off-screen. Cap the VISUAL
// indent so deeply-nested folders stay readable/clickable; the collapse/expand
// tree still conveys the hierarchy beyond the cap.
const MAX_INDENT_LEVELS = 8
const indentPx = (lvl: number): number => Math.min(lvl, MAX_INDENT_LEVELS) * PADDING_PER_LEVEL_PX + PADDING_BASE_PX
const TYPE: TagListSectionType = 'folders'

export const FoldersListItem: FunctionComponent<Props> = observer(
  ({ folder, folderContents, features, navigationController, level, onContextMenu, linkingController }) => {
    const { t } = useTranslation('notes')
    const application = useApplication()

    const [title, setTitle] = useState(folder.title || '')
    const [subfolderTitle, setSubfolderTitle] = useState('')

    const folderRef = useRef<HTMLDivElement>(null)
    const inputRef = useRef<HTMLInputElement>(null)
    const subfolderInputRef = useRef<HTMLInputElement>(null)
    const menuButtonRef = useRef<HTMLAnchorElement>(null)
    const templateSubmitStartedRef = useRef(false)
    const subfolderSubmitStartedRef = useRef(false)

    const isContextMenuOpenForFolder =
      navigationController.contextMenuFolder === folder &&
      navigationController.contextMenuOpen &&
      navigationController.contextMenuTagSection === TYPE
    const isCurrentFolder =
      navigationController.selectedFolder === folder && navigationController.selectedLocation === TYPE
    const isSelected = isCurrentFolder && !navigationController.selectedFolderTagUuid
    const isEditing = navigationController.editingFolder === folder
    const isAddingSubfolder = navigationController.addingSubfolderTo === folder
    const noteCounts = computed(() => navigationController.getFolderNotesCount(folder))

    const childTags = folderContents.get(folder.uuid)
    const childrenFolders = childTags ? navigationController.getFolderChildren(folder) : []
    const hasChildren = childrenFolders.length > 0 || Boolean(childTags?.length)

    const displayIconType = (folder.iconString || DefaultFolderIconName) as IconType

    const hasFolders = features.hasFolders

    const premiumModal = usePremiumModal()

    const [showChildren, setShowChildren] = useState(folder.expanded)
    const disclosureLabel = t(showChildren ? 'collapseFolder' : 'expandFolder', { title })

    const [isBeingDraggedOver, setIsBeingDraggedOver] = useState(false)
    // Standard Red Notes: when true, dropping reorders the dragged folder to sit
    // immediately before this one (rather than nesting it as a child). Set while
    // the cursor hovers the top edge of the row during a folder drag.
    const [isReorderBefore, setIsReorderBefore] = useState(false)

    const isTemplate = application.items.isTemplateItem(folder)

    /**
     * Standard Red Notes: a hidden folder only reaches this component while the sidebar's
     * reveal toggle is on, so the row has to say why it is here — otherwise the user has no
     * way to tell which of the rows in front of them are the hidden ones they came to
     * unhide. The marker states what hiding does (keeps the row out of this list) and
     * nothing more; it must not read as a lock.
     */
    const isFolderHidden = navigationController.isFolderHidden(folder)

    useEffect(() => {
      setTitle(folder.title || '')
    }, [setTitle, folder])

    const setFolderExpanded = useCallback(
      (expanded: boolean) => {
        if (!hasChildren || expanded === showChildren) {
          return
        }
        setShowChildren(expanded)
        navigationController.setFolderExpanded(folder, expanded, showChildren)
      },
      [hasChildren, navigationController, folder, showChildren],
    )

    const toggleChildren = useCallback(
      (e?: MouseEvent) => {
        e?.stopPropagation()
        setFolderExpanded(!showChildren)
      },
      [showChildren, setFolderExpanded],
    )

    useEffect(() => {
      setShowChildren(folder.expanded)
    }, [folder.expanded])

    const selectCurrentFolder = useCallback(async () => {
      if (isTemplate) {
        return
      }
      await navigationController.setSelectedFolder(folder, {
        userTriggered: true,
        scrollIntoView: false,
      })
    }, [navigationController, folder, isTemplate])

    const onBlur = useCallback(() => {
      if (isTemplate) {
        if (templateSubmitStartedRef.current) {
          return
        }
        templateSubmitStartedRef.current = true
        navigationController.createFolder(title).catch(console.error)
      } else {
        navigationController.renameFolder(folder, title).catch(console.error)
        setTitle(folder.title)
      }
    }, [navigationController, folder, title, isTemplate])

    const onInput: FormEventHandler = useCallback((e) => {
      setTitle((e.target as HTMLInputElement).value)
    }, [])

    const onKeyDown: KeyboardEventHandler = useCallback((e) => {
      if (e.key === KeyboardKey.Enter) {
        inputRef.current?.blur()
        e.preventDefault()
      }
    }, [])

    useEffect(() => {
      if (isEditing) {
        inputRef.current?.focus()
      }
    }, [isEditing])

    const onSubfolderInput: FormEventHandler<HTMLInputElement> = useCallback((e) => {
      setSubfolderTitle((e.target as HTMLInputElement).value)
    }, [])

    const onSubfolderInputBlur = useCallback(() => {
      if (subfolderSubmitStartedRef.current) {
        return
      }
      subfolderSubmitStartedRef.current = true
      navigationController.createFolder(subfolderTitle, folder).catch(console.error)
      setSubfolderTitle('')
    }, [subfolderTitle, folder, navigationController])

    const onSubfolderKeyDown: KeyboardEventHandler = useCallback((e) => {
      if (e.key === KeyboardKey.Enter) {
        e.preventDefault()
        subfolderInputRef.current?.blur()
      }
    }, [])

    useEffect(() => {
      if (isAddingSubfolder) {
        subfolderSubmitStartedRef.current = false
        subfolderInputRef.current?.focus()
      }
    }, [isAddingSubfolder])

    const toggleContextMenu: MouseEventHandler<HTMLAnchorElement> = useCallback(
      (event) => {
        event.preventDefault()
        event.stopPropagation()

        if (!menuButtonRef.current) {
          return
        }

        const contextMenuOpen = navigationController.contextMenuOpen
        const menuButtonRect = menuButtonRef.current?.getBoundingClientRect()

        if (contextMenuOpen) {
          navigationController.setContextMenuOpen(false)
        } else {
          onContextMenu(folder, menuButtonRect.right, menuButtonRect.top)
        }
      },
      [navigationController, onContextMenu, folder],
    )

    log(LoggingDomain.NavigationList, 'Rendering FoldersListItem')

    const onDragStart: DragEventHandler<HTMLDivElement> = useCallback(
      (event) => {
        if (isTemplate) {
          return
        }
        event.dataTransfer.setData(TagDragDataFormat, folder.uuid)
      },
      [folder.uuid, isTemplate],
    )

    const onDragEnter: DragEventHandler<HTMLDivElement> = useCallback((event): void => {
      const isFolderDrag = event.dataTransfer.types.includes(TagDragDataFormat)
      const isNoteDrag = event.dataTransfer.types.includes(NoteDragDataFormat)
      if (isFolderDrag || isNoteDrag) {
        event.preventDefault()
        setIsBeingDraggedOver(true)
      }
    }, [])

    const removeDragIndicator = useCallback(() => {
      setIsBeingDraggedOver(false)
      setIsReorderBefore(false)
    }, [])

    const onDragOver: DragEventHandler<HTMLDivElement> = useCallback((event): void => {
      const isFolderDrag = event.dataTransfer.types.includes(TagDragDataFormat)
      const isNoteDrag = event.dataTransfer.types.includes(NoteDragDataFormat)
      if (isFolderDrag || isNoteDrag) {
        event.preventDefault()
      }
      // Folder-on-folder: top quarter of the row = reorder before; rest = re-parent.
      if (isFolderDrag) {
        const rect = (event.currentTarget as HTMLDivElement).getBoundingClientRect()
        const inTopZone = event.clientY - rect.top < rect.height / 4
        setIsReorderBefore(inTopZone)
      }
    }, [])

    const onDrop: DragEventHandler<HTMLDivElement> = useCallback(
      async (event) => {
        const wasReorder = isReorderBefore
        setIsBeingDraggedOver(false)
        setIsReorderBefore(false)
        const draggedFolderUuid = event.dataTransfer.getData(TagDragDataFormat)
        const draggedNoteUuid = event.dataTransfer.getData(NoteDragDataFormat)
        if (draggedFolderUuid) {
          if (draggedFolderUuid === folder.uuid) {
            return
          }
          if (!hasFolders) {
            premiumModal.activate(TAG_FOLDERS_FEATURE_NAME)
            return
          }
          if (wasReorder) {
            // Reorder the dragged folder among this folder's siblings, before it.
            await navigationController.reorderSiblingByDrag(
              'folders',
              navigationController.getFolderSiblings(folder),
              draggedFolderUuid,
              folder.uuid,
            )
            return
          }
          // Dropping a folder onto a folder re-parents it.
          void navigationController.assignFolderParent(draggedFolderUuid, folder.uuid)
          return
        } else if (draggedNoteUuid) {
          const note = application.items.findSureItem<SNNote>(draggedNoteUuid)
          // Dropping a note on a folder MOVES it there — a note lives in one folder.
          await navigationController.moveNoteToFolder(note, folder)
          return
        }
      },
      [application.items, hasFolders, navigationController, premiumModal, folder, isReorderBefore],
    )

    const menu = sidebarMenuHandlers((x, y) => onContextMenu(folder, x, y))
    return (
      <>
        <div
          role="button"
          tabIndex={FOCUSABLE_BUT_NOT_TABBABLE}
          className={classNames(
            'tag group relative px-3.5 py-0.5 focus-visible:!shadow-inner md:py-0',
            (isSelected || isContextMenuOpenForFolder) && 'selected',
            isBeingDraggedOver && !isReorderBefore && 'is-drag-over',
            isReorderBefore && '!border-t-info border-t-2',
            isFolderHidden && 'opacity-60',
          )}
          onClick={selectCurrentFolder}
          {...menu}
          onKeyDown={(event) => {
            menu.onKeyDown(event)
            if (event.defaultPrevented) {
              return
            }
            if (event.target !== event.currentTarget) {
              return
            }
            if (event.key === KeyboardKey.Enter || event.key === KeyboardKey.Space) {
              selectCurrentFolder().catch(console.error)
            } else if (event.key === KeyboardKey.Left || event.key === KeyboardKey.Right) {
              event.preventDefault()
              setFolderExpanded(inlineArrow(event.key) === 'end')
            }
          }}
          ref={folderRef}
          style={{
            paddingInlineStart: `${indentPx(level)}px`,
          }}
          draggable={!isTemplate}
          onDragStart={onDragStart}
          onDragEnter={onDragEnter}
          onDragExit={removeDragIndicator}
          onDragOver={onDragOver}
          onDragLeave={removeDragIndicator}
          onDrop={onDrop}
        >
          {folder.color && (
            <div
              className="absolute start-0 top-0 bottom-0 w-1 rounded-e"
              style={{ backgroundColor: folder.color }}
              aria-hidden="true"
            />
          )}
          <div className="tag-info" title={title}>
            <div className={'tag-icon draggable me-2'} style={folder.color ? { color: folder.color } : undefined}>
              <Icon
                type={displayIconType}
                className={classNames(
                  'cursor-pointer',
                  folder.color ? 'fill-current' : isSelected ? 'text-info' : 'text-neutral group-hover:text-text',
                )}
              />
            </div>

            {isEditing && (
              <input
                dir="auto"
                aria-label={t('folderNamePlaceholder')}
                className="title editing text-mobile-navigation-list-item lg:text-navigation-list-item min-w-0 overflow-hidden focus:shadow-none focus:outline-none"
                id={`react-folder-${folder.uuid}`}
                onBlur={onBlur}
                onInput={onInput}
                value={title}
                onKeyDown={onKeyDown}
                spellCheck={false}
                ref={inputRef}
              />
            )}

            {!isEditing && (
              <div
                dir="auto"
                className="title text-mobile-navigation-list-item lg:text-navigation-list-item overflow-hidden text-start focus:shadow-none focus:outline-none"
                id={`react-folder-${folder.uuid}`}
              >
                {title}
              </div>
            )}

            <div className="flex items-center">
              {isFolderHidden && (
                <span
                  className="text-neutral me-2 flex items-center"
                  title={t('hiddenFolderTooltip')}
                  aria-label={t('hiddenFolderLabel')}
                >
                  <Icon type="eye-off" />
                </span>
              )}

              {isSelected && (
                <a
                  role="button"
                  aria-label={t('folderOptions')}
                  className={
                    'hover:bg-contrast me-2 flex cursor-pointer items-center justify-center rounded border-0 bg-transparent focus:shadow-inner pointer-coarse:min-h-[2rem] pointer-coarse:min-w-[2rem]'
                  }
                  onClick={toggleContextMenu}
                  onMouseDown={(e) => {
                    e.stopPropagation()
                    e.preventDefault()
                  }}
                  ref={menuButtonRef}
                >
                  <Icon type="more" className="text-neutral" />
                </a>
              )}

              {hasChildren && (
                <button
                  type="button"
                  tabIndex={FOCUSABLE_BUT_NOT_TABBABLE}
                  aria-expanded={showChildren}
                  aria-label={disclosureLabel}
                  title={disclosureLabel}
                  className={`flex items-center justify-center rounded focus:shadow-inner pointer-coarse:min-h-[2rem] pointer-coarse:min-w-[2rem] ${
                    showChildren ? 'cursor-n-resize' : 'cursor-s-resize'
                  } ${showChildren ? 'opened' : 'closed'} `}
                  onClick={toggleChildren}
                >
                  <Icon
                    className={classNames('text-neutral', !showChildren && 'rtl:-scale-x-100')}
                    size="large"
                    type={showChildren ? 'menu-arrow-down-alt' : 'menu-arrow-right'}
                  />
                </button>
              )}
              <div
                onClick={hasChildren ? toggleChildren : undefined}
                className={`count text-base lg:text-sm ${
                  hasChildren ? (showChildren ? 'cursor-n-resize' : 'cursor-s-resize') : ''
                }`}
              >
                {childTags && noteCounts.get()}
              </div>
            </div>
          </div>
        </div>
        {isAddingSubfolder && (
          <div
            className="tag overflow-hidden"
            style={{
              paddingInlineStart: `${indentPx(level + 1)}px`,
            }}
          >
            <div className="tag-info">
              <div className="flex h-full min-w-[22px] items-center border-0 bg-transparent p-0" />
              <div className="tag-icon me-1">
                <Icon type="folder" className="text-neutral me-1" />
              </div>
              <input
                dir="auto"
                aria-label={t('folderNamePlaceholder')}
                className="title text-mobile-navigation-list-item lg:text-navigation-list-item w-full focus:shadow-none focus:outline-none"
                type="text"
                ref={subfolderInputRef}
                onBlur={onSubfolderInputBlur}
                onKeyDown={onSubfolderKeyDown}
                value={subfolderTitle}
                onInput={onSubfolderInput}
              />
            </div>
          </div>
        )}
        {showChildren && childTags && (
          <>
            {childrenFolders.map((child) => {
              return (
                <FoldersListItem
                  level={level + 1}
                  key={child.uuid}
                  folder={child}
                  folderContents={folderContents}
                  navigationController={navigationController}
                  features={features}
                  linkingController={linkingController}
                  onContextMenu={onContextMenu}
                />
              )
            })}
            {childTags.map((tag) => {
              const active = isCurrentFolder && navigationController.selectedFolderTagUuid === tag.uuid
              return (
                <button
                  key={tag.uuid}
                  type="button"
                  tabIndex={FOCUSABLE_BUT_NOT_TABBABLE}
                  aria-pressed={active}
                  className={classNames('tag group w-full px-3.5 py-0.5 md:py-0', active && 'selected')}
                  style={{ paddingInlineStart: `${indentPx(level + 1)}px` }}
                  {...sidebarMenuHandlers((x, y) => {
                    navigationController.setContextMenuTag(tag, TYPE)
                    navigationController.setContextMenuClickLocation({ x, y })
                    navigationController.setContextMenuOpen(true)
                  })}
                  onClick={() => void navigationController.setSelectedFolder(folder, { userTriggered: true, tag })}
                >
                  <span className="tag-info" title={tag.title}>
                    <Icon type={tag.iconString || DefaultTagIconName} className="text-neutral me-2" />
                    <span
                      dir="auto"
                      className="title text-mobile-navigation-list-item lg:text-navigation-list-item truncate text-start"
                    >
                      {tag.title}
                    </span>
                  </span>
                </button>
              )
            })}
          </>
        )}
      </>
    )
  },
)

FoldersListItem.displayName = 'FoldersListItem'
