import { observer } from 'mobx-react-lite'
import ItemLinkAutocompleteInput from './ItemLinkAutocompleteInput'
import { LinkingController } from '@/Controllers/LinkingController'
import LinkedItemBubble from './LinkedItemBubble'
import { MouseEventHandler, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useResponsiveAppPane } from '../Panes/ResponsivePaneProvider'
import { ElementIds } from '@/Constants/ElementIDs'
import { classNames } from '@standardrednotes/utils'
import { ContentType, DecryptedItemInterface, isNote } from '@standardrednotes/snjs'
import Icon from '../Icon/Icon'
import { LinkableItem } from '@/Utils/Items/Search/LinkableItem'
import { ItemLink } from '@/Utils/Items/Search/ItemLink'
import { FOCUS_TAGS_INPUT_COMMAND } from '@standardrednotes/ui-services'
import { useShortcutLabel } from '../KeyboardShortcutIndicator/shortcutKeyLabel'
import { useItemLinks } from '@/Hooks/useItemLinks'
import VaultNameBadge from '../Vaults/VaultNameBadge'
import NoteVaultPicker from '../Vaults/NoteVaultPicker'
import LastEditedByBadge from '../Vaults/LastEditedByBadge'
import NoteLastEditor from '../NoteView/NoteLastEditor'
import { useItemVaultInfo } from '@/Hooks/useItemVaultInfo'
import mergeRegister from '../../Hooks/mergeRegister'
import { useApplication } from '../ApplicationProvider'
import { PRINT_NOTE_VIEW_ATTRIBUTE } from '../NoteView/Print/PrintNote'

type Props = {
  linkingController: LinkingController
  item: DecryptedItemInterface
  readonly?: boolean
  className?: {
    base?: string
  }
}

const LinkedItemBubblesContainer = ({ item, linkingController, readonly = false, className = {} }: Props) => {
  const { toggleAppPane } = useResponsiveAppPane()

  const application = useApplication()
  const { t, i18n } = useTranslation('notes')
  const shortcutLabel = useShortcutLabel()
  const numberFormat = useMemo(() => new Intl.NumberFormat(i18n.resolvedLanguage), [i18n.resolvedLanguage])
  const keyboardService = application.keyboardService

  const { unlinkItems, activateItem } = linkingController
  const unlinkItem = useCallback(
    async (itemToUnlink: LinkableItem) => {
      void unlinkItems(item, itemToUnlink)
    },
    [item, unlinkItems],
  )

  const { notesLinkedToItem, filesLinkedToItem, tagsLinkedToItem, notesLinkingToItem, filesLinkingToItem } =
    useItemLinks(item)

  const navigationController = application.navigationController

  // The single folder the note currently lives in, rendered as a distinct chip below.
  // Folders are no longer tags, so the tag chip list needs no folder exclusion.
  //
  // Deliberately NOT memoized: `navigationController.folders` is a mobx observable, so a
  // useMemo keyed on [item, navigationController] would hand back the folder from before
  // a move, and — because its body stops running — would also drop the observer's
  // subscription to that read, freezing the chip permanently.
  const noteFolder = isNote(item) ? navigationController.getNoteFolder(item) : undefined

  const removeFromFolder: MouseEventHandler = useCallback(
    (event) => {
      event.stopPropagation()
      if (!isNote(item)) {
        return
      }
      // moveNoteToFolder syncs internally and can reject; the chip is already gone
      // locally by then, so a failure files as best-effort rather than an unhandled
      // rejection out of a click handler.
      navigationController.moveNoteToFolder(item, undefined).catch(console.error)
    },
    [item, navigationController],
  )

  const allItemsLinkedToItem: ItemLink[] = useMemo(
    () => new Array<ItemLink>().concat(notesLinkedToItem, filesLinkedToItem, tagsLinkedToItem),
    [filesLinkedToItem, notesLinkedToItem, tagsLinkedToItem],
  )

  const containerRef = useRef<HTMLDivElement>(null)
  const linkInputRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    /**
     * Standard Red Notes (t112): one of these containers is mounted per OPEN note, not per
     * visible note — from the second open tab onward the tiled editor mounts every
     * NoteView and merely hides the inactive ones. They all register the same
     * `FOCUS_TAGS_INPUT_COMMAND` handler, and the keyboard service calls every handler it
     * holds, so "link items to the current note" used to focus the LAST mounted tile's
     * input: a different note than the user is looking at, and in single-tile layout a
     * `hidden` one, where focus silently goes nowhere and the shortcut looks dead.
     *
     * Only the tile whose note is the active controller item answers. A container that is
     * not inside a note tile at all (the file view, the file preview modal, the clipper)
     * has no ambiguity to resolve and keeps answering unconditionally.
     */
    const isThisNotesTurn = () => {
      const tile = containerRef.current?.closest(`[${PRINT_NOTE_VIEW_ATTRIBUTE}]`)
      if (!tile) {
        return true
      }
      const activeItemUuid = application.itemControllerGroup.activeItemViewController?.item.uuid
      return activeItemUuid === undefined || activeItemUuid === item.uuid
    }
    const focusInput = () => {
      if (!isThisNotesTurn()) {
        return
      }
      const input = linkInputRef.current
      if (input) {
        setTimeout(() => input.focus())
      }
    }
    return mergeRegister(
      keyboardService.addCommandHandler({
        command: FOCUS_TAGS_INPUT_COMMAND,
        category: 'Current note',
        description: 'Link topics, notes, files',
        onKeyDown: focusInput,
      }),
      /**
       * The command palette's registry is a Map keyed by command id, so with several
       * containers mounted only ONE of these registrations survives — and it is not
       * necessarily the active note's. Broadcasting makes every registration equivalent:
       * whichever one survives, the handler above that belongs to the active note is the
       * one that actually focuses.
       */
      application.commands.add(
        'link-items-current',
        t('linkedItemsLinkToCurrentNote'),
        () => keyboardService.triggerCommand(FOCUS_TAGS_INPUT_COMMAND),
        'link',
      ),
    )
  }, [application.commands, application.itemControllerGroup, item.uuid, keyboardService, t])

  const shortcut = useMemo(
    () => shortcutLabel(keyboardService.keyboardShortcutForCommand(FOCUS_TAGS_INPUT_COMMAND)),
    [keyboardService, shortcutLabel],
  )

  const [focusedId, setFocusedId] = useState<string>()
  // Keep the focus order matching the visual order: outgoing links, the autocomplete input, then backlinks.
  const focusableIds = allItemsLinkedToItem
    .map((link) => link.id)
    .concat(
      [ElementIds.ItemLinkAutocompleteInput],
      notesLinkingToItem.map((link) => link.id),
      filesLinkingToItem.map((link) => link.id),
    )

  const focusPreviousItem = useCallback(() => {
    const currentFocusedIndex = focusableIds.findIndex((id) => id === focusedId)
    const previousIndex = currentFocusedIndex - 1

    if (previousIndex > -1) {
      setFocusedId(focusableIds[previousIndex])
    }
  }, [focusableIds, focusedId])

  const focusNextItem = useCallback(() => {
    const currentFocusedIndex = focusableIds.findIndex((id) => id === focusedId)
    const nextIndex = currentFocusedIndex + 1

    if (nextIndex < focusableIds.length) {
      setFocusedId(focusableIds[nextIndex])
    }
  }, [focusableIds, focusedId])

  const activateItemAndTogglePane = useCallback(
    async (item: LinkableItem) => {
      const paneId = await activateItem(item)
      if (paneId) {
        toggleAppPane(paneId)
      }
    },
    [activateItem, toggleAppPane],
  )

  const isItemBidirectionallyLinked = (link: ItemLink) => {
    const existsInAllItemLinks = !!allItemsLinkedToItem.find((item) => link.item.uuid === item.item.uuid)
    const existsInNotesLinkingToItem = !!notesLinkingToItem.find((item) => link.item.uuid === item.item.uuid)
    const existsInFilesLinkingToItem = !!filesLinkingToItem.find((item) => link.item.uuid === item.item.uuid)

    return (
      existsInAllItemLinks &&
      (link.item.content_type === ContentType.TYPES.Note ? existsInNotesLinkingToItem : existsInFilesLinkingToItem)
    )
  }

  // Outgoing links (this note -> others) and incoming links / backlinks (others -> this note),
  // kept as separate groups so both directions are clearly visible at a glance.
  const outgoingLinks = allItemsLinkedToItem
  const backlinks = useMemo(
    () => new Array<ItemLink>().concat(notesLinkingToItem, filesLinkingToItem),
    [notesLinkingToItem, filesLinkingToItem],
  )

  const { vault, lastEditedByContact } = useItemVaultInfo(item)

  if (readonly && outgoingLinks.length === 0 && backlinks.length === 0 && !vault) {
    return null
  }

  const renderBubble = (link: ItemLink) => (
    <LinkedItemBubble
      link={link}
      key={link.id}
      activateItem={activateItemAndTogglePane}
      unlinkItem={unlinkItem}
      focusPreviousItem={focusPreviousItem}
      focusNextItem={focusNextItem}
      focusedId={focusedId}
      setFocusedId={setFocusedId}
      isBidirectional={isItemBidirectionallyLinked(link)}
      readonly={readonly}
    />
  )

  const groupLabelClassName = 'me-0.5 flex-shrink-0 select-none text-xs font-semibold uppercase text-passive-1'

  return (
    <div ref={containerRef} className={classNames('flex w-full flex-wrap gap-1', className.base)}>
      <div
        className={classNames(
          'note-view-linking-container flex max-w-full min-w-0 flex-wrap items-center gap-1.5 bg-transparent md:min-w-80',
          allItemsLinkedToItem.length || notesLinkingToItem.length ? 'mt-0.5' : 'mt-0',
        )}
      >
        {readonly ? vault && <VaultNameBadge vault={vault} /> : <NoteVaultPicker item={item} vault={vault} />}
        {isNote(item) && item.shared_vault_uuid ? (
          <NoteLastEditor note={item} badge />
        ) : (
          lastEditedByContact && <LastEditedByBadge contact={lastEditedByContact} />
        )}
        {noteFolder && (
          <button
            className={classNames(
              'group border-border flex h-6 flex-shrink-0 cursor-pointer items-center rounded border py-2 ps-1 pe-2',
              'text-text hover:bg-contrast focus:bg-contrast align-middle text-sm lg:text-xs',
            )}
            title={t('linkedItemsFolder', { title: noteFolder.title })}
            onClick={() => {
              void navigationController.setSelectedFolder(noteFolder, { userTriggered: true })
            }}
          >
            <Icon type="folder" className="text-info me-1 flex-shrink-0" size="small" />
            <bdi className="overflow-hidden overflow-ellipsis whitespace-nowrap">{noteFolder.title}</bdi>
            {!readonly && (
              <a
                role="button"
                aria-label={t('linkedItemsRemoveFromFolder')}
                title={t('linkedItemsRemoveFromFolder')}
                data-remove-from-folder
                className="ms-2 -me-1 flex cursor-pointer border-0 bg-transparent p-0"
                onClick={removeFromFolder}
              >
                <Icon type="close" className="text-neutral hover:text-info" size="small" />
              </a>
            )}
          </button>
        )}

        {(outgoingLinks.length > 0 || !readonly) && (
          <span className="flex flex-shrink-0 items-center gap-1" title={t('linkedItemsOutgoingHint')}>
            <Icon type="link" className="text-passive-1 flex-shrink-0" size="small" />
            <span className={groupLabelClassName}>
              {outgoingLinks.length > 0
                ? t('linkedItemsOutgoingCount', { total: numberFormat.format(outgoingLinks.length) })
                : t('linkedItemsOutgoing')}
            </span>
          </span>
        )}
        {outgoingLinks.map(renderBubble)}
        {!readonly && (
          <ItemLinkAutocompleteInput
            ref={linkInputRef}
            focusedId={focusedId}
            linkingController={linkingController}
            focusPreviousItem={focusPreviousItem}
            setFocusedId={setFocusedId}
            hoverLabel={shortcut ? t('linkedItemsFocusInput', { shortcut }) : t('linkedItemsLinkInput')}
            item={item}
          />
        )}

        {backlinks.length > 0 && (
          <span
            className="border-border ms-1 flex flex-shrink-0 items-center gap-1 border-s ps-2"
            title={t('linkedItemsIncomingHint')}
          >
            <Icon type="link-off" className="text-passive-1 flex-shrink-0" size="small" />
            <span className={groupLabelClassName}>
              {t('linkedItemsIncomingCount', { total: numberFormat.format(backlinks.length) })}
            </span>
          </span>
        )}
        {backlinks.map(renderBubble)}
      </div>
    </div>
  )
}

export default observer(LinkedItemBubblesContainer)
