import { sidebarMenuHandlers } from './sidebarMenuHandlers'
import { inlineArrow } from '@/Hooks/useInterfaceRTL'
import { useTranslation } from 'react-i18next'
import Icon from '@/Components/Icon/Icon'
import { FOCUSABLE_BUT_NOT_TABBABLE, TAG_FOLDERS_FEATURE_NAME } from '@/Constants/Constants'
import { KeyboardKey } from '@standardrednotes/ui-services'
import { FeaturesController } from '@/Controllers/FeaturesController'
import { NavigationController } from '@/Controllers/Navigation/NavigationController'
import { DefaultFolderIconName, IconType, SNFolder, SNNote, SNTag } from '@standardrednotes/snjs'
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
import { useFileDragNDrop } from '../FileDragNDropProvider'
import { LinkingController } from '@/Controllers/LinkingController'
import { TagListSectionType } from './TagListSection'
import { log, LoggingDomain } from '@/Logging'
import { NoteDragDataFormat, TagDragDataFormat } from './DragNDrop'
import { usePremiumModal } from '@/Hooks/usePremiumModal'
import { useApplication } from '../ApplicationProvider'
import { mergeRefs } from '../../Hooks/mergeRefs'
import { getTitleForLinkedTag } from '../../Utils/Items/Display/getTitleForLinkedTag'
import { navigationTagRowProjection, useNavigationMini } from './navigationMini'

type Props = {
  tag: SNTag
  foldersByTag?: ReadonlyMap<string, SNFolder[]>
  onFolderContextMenu?: (folder: SNFolder, x: number, y: number) => void
  type: TagListSectionType
  navigationController: NavigationController
  features: FeaturesController
  linkingController: LinkingController
  level: number
  onContextMenu: (tag: SNTag, section: TagListSectionType, posX: number, posY: number) => void
}

const PADDING_BASE_PX = 14
const PADDING_PER_LEVEL_PX = 21
// Sub-tags nest to any depth, but each level adds PADDING_PER_LEVEL_PX of indent
// which would push deep tags (e.g. 50 levels) off-screen. Cap the VISUAL indent
// so deeply-nested tags stay readable/clickable; the collapse/expand tree still
// conveys the hierarchy beyond the cap.
const MAX_INDENT_LEVELS = 8
const indentPx = (lvl: number): number => Math.min(lvl, MAX_INDENT_LEVELS) * PADDING_PER_LEVEL_PX + PADDING_BASE_PX

export const TagsListItem: FunctionComponent<Props> = observer(
  ({
    tag,
    foldersByTag,
    onFolderContextMenu,
    type,
    features,
    navigationController,
    level,
    onContextMenu,
    linkingController,
  }) => {
    const application = useApplication()
    const { t } = useTranslation('notes')

    const [title, setTitle] = useState(tag.title || '')
    const [subtagTitle, setSubtagTitle] = useState('')

    const tagRef = useRef<HTMLDivElement>(null)
    const inputRef = useRef<HTMLInputElement>(null)
    const subtagInputRef = useRef<HTMLInputElement>(null)
    const menuButtonRef = useRef<HTMLAnchorElement>(null)

    const isContextMenuOpenForTag =
      navigationController.contextMenuTag === tag &&
      navigationController.contextMenuOpen &&
      navigationController.contextMenuTagSection === type
    const isSelected = navigationController.selected === tag && navigationController.selectedLocation === type
    const isEditing =
      navigationController.editingTag === tag &&
      (navigationController.selectedLocation === type ||
        (type === 'tags' && navigationController.selectedLocation === 'all'))
    const isAddingSubtag =
      navigationController.addingSubtagTo === tag &&
      (navigationController.contextMenuTag === tag
        ? navigationController.contextMenuTagSection === type
        : navigationController.selectedLocation === type)
    const noteCounts = computed(() => navigationController.getNotesCount(tag))

    // Tags support subtags (a nestable label hierarchy), shown as a collapsible tree.
    const isFlatTag = false

    const childrenTags = computed(() => (isFlatTag ? [] : navigationController.getChildren(tag))).get()
    const folders = foldersByTag?.get(tag.uuid)
    const hasChildren = childrenTags.length > 0 || Boolean(folders?.length)

    const displayIconType = tag.iconString as IconType

    const hasFolders = features.hasFolders

    const premiumModal = usePremiumModal()

    const [showChildren, setShowChildren] = useState(tag.expanded)
    const disclosureLabel = t(showChildren ? 'collapseFolder' : 'expandFolder', { title })

    const [isBeingDraggedOver, setIsBeingDraggedOver] = useState(false)
    // Standard Red Notes: top-edge hover during a tag drag = reorder before this
    // tag among its siblings, rather than nesting it as a subtag.
    const [isReorderBefore, setIsReorderBefore] = useState(false)

    const tagHierarchyPrefix = navigationController.isSearching && getTitleForLinkedTag(tag, application)?.titlePrefix

    useEffect(() => {
      setTitle(tag.title || '')
    }, [setTitle, tag])

    const setTagExpanded = useCallback(
      (expanded: boolean) => {
        if (!hasChildren || expanded === showChildren) {
          return
        }
        setShowChildren(expanded)
        if (!navigationController.isSearching) {
          navigationController.setExpanded(tag, expanded, showChildren)
        }
      },
      [hasChildren, navigationController, tag, showChildren],
    )

    const toggleChildren = useCallback(
      (e?: MouseEvent) => {
        e?.stopPropagation()
        const shouldShowChildren = !showChildren
        setTagExpanded(shouldShowChildren)
      },
      [showChildren, setTagExpanded],
    )

    useEffect(() => {
      if (!navigationController.isSearching) {
        setShowChildren(tag.expanded)
      }
    }, [navigationController.isSearching, tag.expanded])

    const selectCurrentTag = useCallback(async () => {
      await navigationController.setSelectedTag(tag, type, {
        userTriggered: true,
        scrollIntoView: false,
      })
    }, [navigationController, tag, type])

    const clearSearchAndSelectCurrentTag = useCallback(async () => {
      if (!navigationController.isSearching) {
        return
      }
      navigationController.setSearchQuery('')
      await navigationController.setSelectedTag(tag, type, {
        userTriggered: true,
        scrollIntoView: true,
      })
    }, [navigationController, tag, type])

    const onBlur = useCallback(() => {
      navigationController.save(tag, title).catch(console.error)
      setTitle(tag.title)
    }, [navigationController, tag, title, setTitle])

    const onInput: FormEventHandler = useCallback(
      (e) => {
        const value = (e.target as HTMLInputElement).value
        setTitle(value)
      },
      [setTitle],
    )

    const onKeyDown: KeyboardEventHandler = useCallback(
      (e) => {
        if (e.key === KeyboardKey.Enter) {
          inputRef.current?.blur()
          e.preventDefault()
        }
      },
      [inputRef],
    )

    useEffect(() => {
      if (isEditing) {
        inputRef.current?.focus()
      }
    }, [inputRef, isEditing])

    const onSubtagInput: FormEventHandler<HTMLInputElement> = useCallback((e) => {
      const value = (e.target as HTMLInputElement).value
      setSubtagTitle(value)
    }, [])

    const onSubtagInputBlur = useCallback(() => {
      navigationController.createSubtagAndAssignParent(tag, subtagTitle).catch(console.error)
      setSubtagTitle('')
    }, [subtagTitle, tag, navigationController])

    const onSubtagKeyDown: KeyboardEventHandler = useCallback(
      (e) => {
        if (e.key === KeyboardKey.Enter) {
          e.preventDefault()
          subtagInputRef.current?.blur()
        }
      },
      [subtagInputRef],
    )

    useEffect(() => {
      if (isAddingSubtag) {
        subtagInputRef.current?.focus()
      }
    }, [subtagInputRef, isAddingSubtag])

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
          onContextMenu(tag, type, menuButtonRect.right, menuButtonRect.top)
        }
      },
      [navigationController, onContextMenu, tag, type],
    )

    const { addDragTarget, removeDragTarget } = useFileDragNDrop()

    useEffect(() => {
      const target = tagRef.current

      if (target) {
        addDragTarget(target, {
          getTooltipText: (translate) => translate('notes:dropFilesToUpload', { title: tag.title }),
          async callback(file) {
            await linkingController.linkItems(file, tag)
          },
        })
      }

      return () => {
        if (target) {
          removeDragTarget(target)
        }
      }
    }, [addDragTarget, linkingController, removeDragTarget, tag])

    const isMini = useNavigationMini()
    const isTagHidden = navigationController.isTagHidden(tag)
    const hiddenLabel = t('topicContextHiddenLabel')
    const row = navigationTagRowProjection({
      mini: isMini,
      level,
      indentPx: indentPx(level),
      label: title,
      // The rail has no room for a second glyph beside the tag's own, so the
      // hidden state reaches the reader through the accessible name and the
      // row's dimming instead of being dropped.
      accessibleLabel: isTagHidden ? [title.trim(), hiddenLabel].filter(Boolean).join(', ') : undefined,
    })

    log(LoggingDomain.NavigationList, 'Rendering TagsListItem')

    const onDragStart: DragEventHandler<HTMLDivElement> = useCallback(
      (event) => {
        // Tags are flat labels and are not drag sources; only folders re-nest.
        if (isFlatTag) {
          return
        }
        event.dataTransfer.setData(TagDragDataFormat, tag.uuid)
      },
      [isFlatTag, tag.uuid],
    )

    const onDragEnter: DragEventHandler<HTMLDivElement> = useCallback(
      (event): void => {
        const isTagDrag = event.dataTransfer.types.includes(TagDragDataFormat)
        const isNoteDrag = event.dataTransfer.types.includes(NoteDragDataFormat)
        if ((isTagDrag && !isFlatTag) || isNoteDrag) {
          event.preventDefault()
          setIsBeingDraggedOver(true)
        }
      },
      [isFlatTag],
    )

    const removeDragIndicator = useCallback(() => {
      setIsBeingDraggedOver(false)
      setIsReorderBefore(false)
    }, [])

    const onDragOver: DragEventHandler<HTMLDivElement> = useCallback(
      (event): void => {
        const isTagDrag = event.dataTransfer.types.includes(TagDragDataFormat)
        const isNoteDrag = event.dataTransfer.types.includes(NoteDragDataFormat)
        if ((isTagDrag && !isFlatTag) || isNoteDrag) {
          event.preventDefault()
        }
        if (isTagDrag && !isFlatTag) {
          const rect = (event.currentTarget as HTMLDivElement).getBoundingClientRect()
          const inTopZone = event.clientY - rect.top < rect.height / 4
          setIsReorderBefore(inTopZone)
        }
      },
      [isFlatTag],
    )

    const onDrop: DragEventHandler<HTMLDivElement> = useCallback(
      async (event) => {
        const wasReorder = isReorderBefore
        setIsBeingDraggedOver(false)
        setIsReorderBefore(false)
        const draggedTagUuid = event.dataTransfer.getData(TagDragDataFormat)
        const draggedNoteUuid = event.dataTransfer.getData(NoteDragDataFormat)
        if (draggedTagUuid) {
          if (isFlatTag) {
            return
          }
          if (draggedTagUuid === tag.uuid) {
            return
          }
          if (wasReorder) {
            // Reorder the dragged tag among this tag's siblings, before it.
            await navigationController.reorderSiblingByDrag(
              'tags',
              navigationController.getTagSiblings(tag),
              draggedTagUuid,
              tag.uuid,
            )
            return
          }
          if (!navigationController.isValidTagParent(tag, { uuid: draggedTagUuid } as SNTag)) {
            return
          }
          if (!hasFolders) {
            premiumModal.activate(TAG_FOLDERS_FEATURE_NAME)
            return
          }

          void navigationController.assignParent(draggedTagUuid, tag.uuid)
          return
        } else if (draggedNoteUuid) {
          const note = application.items.findSureItem<SNNote>(draggedNoteUuid)
          // Dropping a note on a tag just applies the label (additive).
          await linkingController.linkItems(note, tag)
          return
        }
      },
      [
        application.items,
        hasFolders,
        isFlatTag,
        isReorderBefore,
        linkingController,
        navigationController,
        premiumModal,
        tag,
      ],
    )

    const menu = sidebarMenuHandlers((x, y) => onContextMenu(tag, type, x, y))
    return (
      <>
        <div
          role="button"
          tabIndex={FOCUSABLE_BUT_NOT_TABBABLE}
          className={classNames(
            'tag group relative py-0.5 focus-visible:!shadow-inner md:py-0',
            row.paddingClassName,
            isTagHidden && 'opacity-60',
            (isSelected || isContextMenuOpenForTag) && 'selected',
            isBeingDraggedOver && !isReorderBefore && 'is-drag-over',
            isReorderBefore && '!border-t-info border-t-2',
          )}
          {...row.labelProps}
          onClick={selectCurrentTag}
          onDoubleClick={clearSearchAndSelectCurrentTag}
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
              selectCurrentTag().catch(console.error)
            } else if (event.key === KeyboardKey.Left || event.key === KeyboardKey.Right) {
              event.preventDefault()
              setTagExpanded(inlineArrow(event.key) === 'end')
            }
          }}
          ref={mergeRefs([
            tagRef,
            function scrollIntoViewIfNeeded(el) {
              if (!el || navigationController.tagToScrollIntoView !== tag) {
                return
              }
              el.scrollIntoView({
                block: 'center',
              })
              navigationController.tagToScrollIntoView = undefined
            },
          ])}
          style={row.style}
          draggable={!navigationController.isSearching && !isFlatTag}
          onDragStart={onDragStart}
          onDragEnter={onDragEnter}
          onDragExit={removeDragIndicator}
          onDragOver={onDragOver}
          onDragLeave={removeDragIndicator}
          onDrop={onDrop}
        >
          {tag.color && (
            <div
              className="absolute start-0 top-0 bottom-0 w-1 rounded-e"
              style={{ backgroundColor: tag.color }}
              aria-hidden="true"
            />
          )}
          <div className="tag-info" title={title}>
            <div
              onClick={selectCurrentTag}
              className={classNames('tag-icon draggable', !isMini && 'me-2')}
              style={tag.color ? { color: tag.color } : undefined}
            >
              <Icon
                type={displayIconType}
                className={classNames(
                  'cursor-pointer',
                  tag.color ? 'fill-current' : isSelected ? 'text-info' : 'text-neutral group-hover:text-text',
                )}
              />
            </div>

            {row.showTitle && isEditing && (
              <input
                dir="auto"
                aria-label={t('topicContextName')}
                className="title editing text-mobile-navigation-list-item lg:text-navigation-list-item min-w-0 overflow-hidden focus:shadow-none focus:outline-none"
                id={`react-tag-${tag.uuid}-${type}`}
                onBlur={onBlur}
                onInput={onInput}
                value={title}
                onKeyDown={onKeyDown}
                spellCheck={false}
                ref={inputRef}
              />
            )}

            {row.showTitle && !isEditing && (
              <>
                <div
                  dir="auto"
                  className="title text-mobile-navigation-list-item lg:text-navigation-list-item overflow-hidden text-start focus:shadow-none focus:outline-none"
                  id={`react-tag-${tag.uuid}-${type}`}
                >
                  {tagHierarchyPrefix && <span className="opacity-50">{tagHierarchyPrefix}</span>}
                  {title}
                </div>
              </>
            )}

            <div className="flex items-center">
              {row.showHiddenMarker && isTagHidden && (
                <span
                  className="text-neutral me-2 flex items-center"
                  title={t('topicContextHiddenTooltip')}
                  aria-label={hiddenLabel}
                >
                  <Icon type="eye-off" />
                </span>
              )}

              {row.showMenu && isSelected && (
                <a
                  role="button"
                  aria-label={t('topicContextTitle')}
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
              {row.showCount && (
                <div
                  onClick={hasChildren ? toggleChildren : undefined}
                  className={`count text-base lg:text-sm ${
                    hasChildren ? (showChildren ? 'cursor-n-resize' : 'cursor-s-resize') : ''
                  }`}
                >
                  {noteCounts.get()}
                </div>
              )}
            </div>
          </div>

          {tag.conflictOf && <div className="text-danger -mt-1 text-[0.625rem] font-bold">{t('conflictedCopy')}</div>}
        </div>
        {isAddingSubtag && (
          <div
            className="tag overflow-hidden"
            style={{
              paddingInlineStart: `${indentPx(level + 1)}px`,
            }}
          >
            <div className="tag-info">
              <div className="flex h-full min-w-[22px] items-center border-0 bg-transparent p-0" />
              <div className="tag-icon me-1">
                <Icon type="hashtag" className="text-neutral me-1" />
              </div>
              <input
                dir="auto"
                aria-label={t('topicContextSubtopicName')}
                className="title text-mobile-navigation-list-item lg:text-navigation-list-item w-full focus:shadow-none focus:outline-none"
                type="text"
                ref={subtagInputRef}
                onBlur={onSubtagInputBlur}
                onKeyDown={onSubtagKeyDown}
                value={subtagTitle}
                onInput={onSubtagInput}
              />
            </div>
          </div>
        )}
        {showChildren && (
          <>
            {childrenTags.map((tag) => {
              return (
                <TagsListItem
                  level={level + 1}
                  key={tag.uuid}
                  tag={tag}
                  foldersByTag={foldersByTag}
                  onFolderContextMenu={onFolderContextMenu}
                  type={type}
                  navigationController={navigationController}
                  features={features}
                  linkingController={linkingController}
                  onContextMenu={onContextMenu}
                />
              )
            })}
            {folders?.map((folder) => {
              const active =
                navigationController.selectedFolder === folder &&
                navigationController.selectedLocation === 'folders' &&
                navigationController.selectedFolderTagUuid === tag.uuid
              return (
                <button
                  key={folder.uuid}
                  type="button"
                  tabIndex={FOCUSABLE_BUT_NOT_TABBABLE}
                  aria-pressed={active}
                  className={classNames('tag group w-full px-3.5 py-0.5 md:py-0', active && 'selected')}
                  style={{ paddingInlineStart: `${indentPx(level + 1)}px` }}
                  onClick={() => void navigationController.setSelectedFolder(folder, { userTriggered: true, tag })}
                  {...sidebarMenuHandlers((x, y) => onFolderContextMenu?.(folder, x, y))}
                >
                  <span className="tag-info" title={folder.title}>
                    <Icon type={folder.iconString || DefaultFolderIconName} className="text-neutral me-2" />
                    <span
                      dir="auto"
                      className="title text-mobile-navigation-list-item lg:text-navigation-list-item truncate text-start"
                    >
                      {folder.title}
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

TagsListItem.displayName = 'TagsListItem'
