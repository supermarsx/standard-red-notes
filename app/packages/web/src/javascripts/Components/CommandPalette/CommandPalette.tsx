import { observer } from 'mobx-react-lite'
import React, { startTransition, useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useKeyboardService } from '../KeyboardServiceProvider'
import { PlatformedKeyboardShortcut, TOGGLE_COMMAND_PALETTE } from '@standardrednotes/ui-services'
import {
  Combobox,
  ComboboxGroup,
  ComboboxGroupLabel,
  ComboboxItem,
  ComboboxList,
  ComboboxProvider,
  Dialog,
  Tab,
  TabList,
  TabPanel,
  TabProvider,
  useDialogStore,
  useTabContext,
} from '@ariakit/react'
import { classNames, DecryptedItemInterface, FileItem, SmartView, SNNote, SNTag } from '@standardrednotes/snjs'
import { KeyboardShortcutIndicator } from '../KeyboardShortcutIndicator/KeyboardShortcutIndicator'
import { useApplication } from '../ApplicationProvider'
import Icon from '../Icon/Icon'
import { getIconForItem } from '../../Utils/Items/Icons/getIconForItem'
import { FileItemActionType } from '../AttachedFilesPopover/PopoverFileItemAction'
import type { CommandService } from './CommandService'
import { requestCloseAllOpenModalsAndPopovers } from '../../Utils/CloseOpenModalsAndPopovers'
import { createFuzzyMatcher } from './fuzzySearch'
import { registerGlobalCommands } from './GlobalCommands'

type CommandPaletteItem = {
  id: string
  description: string
  icon: React.JSX.Element
  shortcut?: PlatformedKeyboardShortcut
  resultRange?: [number, number]
} & ({ section: 'notes' | 'files' | 'tags'; itemUuid: string } | { section: 'commands' })

function ListItemDescription({ item }: { item: CommandPaletteItem }) {
  const range = item.resultRange
  if (!range) {
    return item.description
  }
  return (
    <>
      {item.description.slice(0, range[0])}
      <span className="rounded-sm bg-[color-mix(in_srgb,var(--sn-stylekit-accessory-tint-color-1),rgba(255,255,255,.1))] p-px">
        {item.description.slice(range[0], range[1])}
      </span>
      {item.description.slice(range[1])}
    </>
  )
}

const Tabs = ['all', 'commands', 'notes', 'files', 'tags'] as const
type TabId = (typeof Tabs)[number]

function CommandPaletteListItem({
  id,
  item,
  index,
  handleClick,
  selectedTab,
}: {
  id: string
  item: CommandPaletteItem
  index: number
  handleClick: (item: CommandPaletteItem) => void
  selectedTab: TabId
}) {
  if (selectedTab !== 'all' && selectedTab !== item.section) {
    return null
  }
  return (
    <ComboboxItem
      id={id}
      value={item.id}
      hideOnClick={true}
      focusOnHover={true}
      blurOnHoverEnd={false}
      className={classNames(
        'data-[active-item]:bg-info data-[active-item]:text-info-contrast flex scroll-m-2 items-center gap-2 rounded-md px-2 py-2 text-[0.8rem] whitespace-nowrap [&>svg]:flex-shrink-0',
        index === 0 && 'scroll-m-8',
      )}
      onClick={() => handleClick(item)}
    >
      {item.icon}
      <div className="mr-auto overflow-hidden leading-none text-ellipsis whitespace-nowrap">
        <ListItemDescription item={item} />
      </div>
      {item.shortcut && <KeyboardShortcutIndicator className="ml-auto" shortcut={item.shortcut} small={false} />}
    </ComboboxItem>
  )
}

function ComboboxInput({ placeholder }: { placeholder: string }) {
  const tab = useTabContext()
  return (
    <Combobox
      autoSelect="always"
      className="h-10 w-full appearance-none bg-transparent px-1 text-base focus:shadow-none focus:outline-none"
      aria-label={placeholder}
      placeholder={placeholder}
      onKeyDown={(event) => {
        if (event.key !== 'Tab') {
          return
        }
        const activeId = tab?.getState().selectedId
        const options = { activeId }
        const nextId = event.shiftKey ? tab?.previous(options) : tab?.next(options)
        if (nextId) {
          event.preventDefault()
          tab?.select(nextId)
        }
      }}
    />
  )
}

// Future TODO, nice to have: A way to expose items like the current note's options
// directly in the command palette rather than only having a way to open the menu
function CommandPalette() {
  const { t, i18n } = useTranslation(['settings', 'navigation'])
  const language = i18n.resolvedLanguage ?? i18n.language
  const application = useApplication()
  const keyboardService = useKeyboardService()
  const toggleDescription = t('commandPaletteToggle', { defaultValue: 'Toggle command palette' })
  const untitled = t('commandPaletteUntitled', { defaultValue: 'Untitled' })
  const [isOpen, setIsOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [recents, setRecents] = useState<CommandPaletteItem[]>([])
  const [items, setItems] = useState<CommandPaletteItem[]>([])
  // Storing counts as separate state to avoid iterating items multiple times
  const [itemCountsPerTab, setItemCounts] = useState({
    commands: 0,
    notes: 0,
    files: 0,
    tags: 0,
  })
  const [selectedTab, setSelectedTab] = useState<TabId>('all')
  const dialog = useDialogStore({
    open: isOpen,
    setOpen: setIsOpen,
  })

  useEffect(() => {
    if (isOpen) {
      keyboardService.disableEventHandling()
      requestCloseAllOpenModalsAndPopovers()
    } else {
      keyboardService.enableEventHandling()
    }
  }, [keyboardService, isOpen])

  useEffect(() => {
    // Register the always-available global commands (new note, open prefs,
    // empty trash, lock, etc.) so they are searchable in the palette. These are
    // owned here because they aren't tied to any single mounted component.
    return registerGlobalCommands(application, (id, defaultValue) => t(`commandTitle_${id}`, { defaultValue }))
  }, [application, t])

  useEffect(() => {
    return keyboardService.addCommandHandler({
      command: TOGGLE_COMMAND_PALETTE,
      category: 'General',
      description: toggleDescription,
      onKeyDown: (e) => {
        e.preventDefault()
        setIsOpen((open) => !open)
        setQuery('')
      },
    })
  }, [keyboardService, toggleDescription])

  const handleItemClick = useCallback(
    (item: CommandPaletteItem) => {
      if (item.section === 'commands') {
        application.commands.triggerCommand(item.id)
        application.recents.add(item.id, 'command')
      } else {
        const decryptedItem = application.items.findItem<DecryptedItemInterface>(item.itemUuid)
        if (!decryptedItem) {
          return
        }
        if (decryptedItem instanceof SNNote) {
          application.itemListController.keepActiveItemOpenForSystemView(decryptedItem.uuid)
          void application.itemListController.selectItemUsingInstance(decryptedItem, true)
        } else if (decryptedItem instanceof FileItem) {
          void application.filesController.handleFileAction({
            type: FileItemActionType.PreviewFile,
            payload: { file: decryptedItem },
          })
        } else if (decryptedItem instanceof SNTag || decryptedItem instanceof SmartView) {
          void application.navigationController.setSelectedTag(decryptedItem, 'all', {
            userTriggered: true,
          })
        }
      }
    },
    [
      application.commands,
      application.filesController,
      application.itemListController,
      application.items,
      application.navigationController,
      application.recents,
    ],
  )

  const createItemForInteractableItem = useCallback(
    (item: DecryptedItemInterface): CommandPaletteItem => {
      const icon = getIconForItem(item, application)
      let section: 'notes' | 'files' | 'tags'
      if (item instanceof SNNote) {
        section = 'notes'
      } else if (item instanceof FileItem) {
        section = 'files'
      } else if (item instanceof SNTag || item instanceof SmartView) {
        section = 'tags'
      } else {
        throw new Error('Item is not a note, file or tag')
      }
      return {
        section,
        id: `palette-item-${item.uuid}`,
        itemUuid: item.uuid,
        description: item.title || untitled,
        icon: <Icon type={icon[0]} className={item instanceof SNNote ? icon[1] : ''} />,
      }
    },
    [application, untitled],
  )

  const createItemForCommand = useCallback(
    (command: ReturnType<CommandService['getCommandDescriptions']>[0]): CommandPaletteItem => {
      const shortcut = command.shortcut_id
        ? application.keyboardService.keyboardShortcutForCommand(command.shortcut_id)
        : undefined
      return {
        id: command.id,
        description: command.description,
        section: 'commands',
        icon: <Icon type={command.icon} />,
        shortcut,
      }
    },
    [application.keyboardService],
  )

  useEffect(
    function updateCommandPaletteItems() {
      if (!isOpen) {
        setSelectedTab('all')
        setItems([])
        return
      }

      const recents: CommandPaletteItem[] = []
      const items: CommandPaletteItem[] = []
      const itemCounts: typeof itemCountsPerTab = {
        commands: 0,
        notes: 0,
        files: 0,
        tags: 0,
      }

      const searchQuery = query.trim()
      const hasQuery = searchQuery.length > 0

      if (hasQuery) {
        // Fuzzy-match + rank commands and items independently, then interleave by
        // score so the strongest matches (regardless of kind) surface first. We
        // build lightweight scored entries and only materialize the up-to-50
        // best into CommandPaletteItems.
        type ScoredEntry = {
          score: number
          build: () => CommandPaletteItem
        }
        const scored: ScoredEntry[] = []
        const matchTitle = createFuzzyMatcher(searchQuery, language)

        const commands = application.commands.getCommandDescriptions()
        for (let i = 0; i < commands.length; i++) {
          const command = commands[i]
          if (!command) {
            continue
          }
          const match = matchTitle(command.description, false)
          if (!match.matched) {
            continue
          }
          scored.push({
            score: match.score,
            build: () => createItemForCommand(command),
          })
        }

        const interactableItems = application.items.getInteractableItems()
        for (let i = 0; i < interactableItems.length; i++) {
          const decryptedItem = interactableItems[i]
          if (!decryptedItem || !decryptedItem.title) {
            continue
          }
          const match = matchTitle(decryptedItem.title, false)
          if (!match.matched) {
            continue
          }
          scored.push({
            score: match.score,
            build: () => createItemForInteractableItem(decryptedItem),
          })
        }

        scored.sort((a, b) => b.score - a.score)

        for (let i = 0; i < scored.length && items.length < 50; i++) {
          const entry = scored[i]
          if (!entry) {
            continue
          }
          const item = entry.build()
          item.resultRange = matchTitle(item.description).ranges[0]
          items.push(item)
          itemCounts[item.section]++
        }
      } else {
        const recentCommands = application.recents.commandUuids
        for (let i = 0; i < recentCommands.length; i++) {
          const command = application.commands.getCommandDescription(recentCommands[i])
          if (!command) {
            continue
          }
          const item = createItemForCommand(command)
          recents.push(item)
          itemCounts[item.section]++
        }
        const recentItems = application.recents.itemUuids
        for (let i = 0; i < recentItems.length; i++) {
          const decryptedItem = application.items.findItem(recentItems[i])
          if (!decryptedItem) {
            continue
          }
          const item = createItemForInteractableItem(decryptedItem)
          recents.push(item)
          itemCounts[item.section]++
        }

        const commands = application.commands.getCommandDescriptions()
        for (let i = 0; i < commands.length; i++) {
          const command = commands[i]
          if (!command) {
            continue
          }
          const item = createItemForCommand(command)
          items.push(item)
          itemCounts[item.section]++
        }
        items.sort((a, b) => a.description.localeCompare(b.description, language, { sensitivity: 'base' }))
      }

      setItems(items)
      setRecents(recents)
      setItemCounts(itemCounts)
    },
    [application, createItemForCommand, createItemForInteractableItem, isOpen, language, query, t],
  )

  const hasNoItemsAtAll = items.length === 0
  const hasNoItemsInSelectedTab = selectedTab !== 'all' && itemCountsPerTab[selectedTab] === 0
  const tabLabels: Record<TabId, string> = {
    all: t('commandPaletteAll', { defaultValue: 'All' }),
    commands: t('commandPaletteCommands', { defaultValue: 'Commands' }),
    notes: t('navigation:notes', { defaultValue: 'Notes' }),
    files: t('navigation:files', { defaultValue: 'Files' }),
    tags: t('navigation:tags', { defaultValue: 'Topics' }),
  }

  return (
    <Dialog
      store={dialog}
      aria-label={t('commandPaletteTitle', { defaultValue: 'Command palette' })}
      className="z-modal shadow-main fixed inset-3 top-[10vh] bottom-[10vh] m-auto mt-0 flex h-fit max-h-[70vh] w-[min(45rem,90vw)] flex-col gap-3 overflow-auto rounded-xl border border-(--popover-border-color) bg-(--popover-background-color) px-3 py-3 [backdrop-filter:var(--popover-backdrop-filter)]"
      backdrop={<div className="bg-passive-5 opacity-50 transition-opacity duration-75 data-[enter]:opacity-85" />}
    >
      <ComboboxProvider
        disclosure={dialog}
        includesBaseElement={false}
        resetValueOnHide={true}
        setValue={(value) => {
          startTransition(() => setQuery(value))
        }}
      >
        <TabProvider selectedId={selectedTab} setSelectedId={(id) => setSelectedTab((id as TabId) || 'all')}>
          <div className="flex rounded-lg border border-(--popover-border-color) bg-(--popover-background-color) px-2">
            <ComboboxInput
              placeholder={t('commandPaletteSearch', { defaultValue: 'Search notes, files, and commands…' })}
            />
          </div>
          <TabList className="flex items-center gap-1">
            {Tabs.map((id) => (
              <Tab
                key={id}
                id={id}
                className="aria-selected:bg-info aria-selected:text-info-contrast data-[active-item]:ring-info rounded-full px-3 py-1 disabled:opacity-65 data-[active-item]:ring-1 data-[active-item]:ring-offset-1 data-[active-item]:ring-offset-transparent"
                disabled={hasNoItemsAtAll || (id !== 'all' && itemCountsPerTab[id] === 0)}
                accessibleWhenDisabled={false}
              >
                {tabLabels[id]}
              </Tab>
            ))}
          </TabList>
          <TabPanel className="flex flex-col gap-1.5 overflow-y-auto" tabId={selectedTab}>
            {query.length > 0 && (hasNoItemsAtAll || hasNoItemsInSelectedTab) && (
              <div className="mx-auto px-2 text-sm font-semibold opacity-75">
                {t('commandPaletteNoItems', { defaultValue: 'No items found' })}
              </div>
            )}
            <ComboboxList className="focus:shadow-none focus:outline-none">
              {recents.length > 0 && (
                <ComboboxGroup>
                  <ComboboxGroupLabel className="px-2 font-semibold opacity-75">
                    {t('commandPaletteRecent', { defaultValue: 'Recent' })}
                  </ComboboxGroupLabel>
                  {recents.map((item, index) => (
                    <CommandPaletteListItem
                      key={item.id}
                      id={
                        /* ariakit doesn't like multiple items with the same id in the same combobox list */
                        item.id + 'recent'
                      }
                      index={index}
                      item={item}
                      handleClick={handleItemClick}
                      selectedTab={selectedTab}
                    />
                  ))}
                </ComboboxGroup>
              )}
              {!hasNoItemsAtAll && (
                <ComboboxGroup>
                  {recents.length > 0 && (
                    <ComboboxGroupLabel className="mt-2 px-2 font-semibold opacity-75">
                      {t('commandPaletteAllCommands', { defaultValue: 'All commands' })}
                    </ComboboxGroupLabel>
                  )}
                  {items.map((item, index) => (
                    <CommandPaletteListItem
                      key={item.id}
                      id={item.id}
                      index={index}
                      item={item}
                      handleClick={handleItemClick}
                      selectedTab={selectedTab}
                    />
                  ))}
                </ComboboxGroup>
              )}
            </ComboboxList>
          </TabPanel>
        </TabProvider>
      </ComboboxProvider>
    </Dialog>
  )
}

export default observer(CommandPalette)
