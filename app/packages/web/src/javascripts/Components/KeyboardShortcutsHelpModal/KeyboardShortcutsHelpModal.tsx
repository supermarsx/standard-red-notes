import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import english from '@/Internationalization/Resources/en/shortcutHelp'
import Modal, { ModalAction } from '../Modal/Modal'
import ModalOverlay from '../Modal/ModalOverlay'
import {
  KeyboardService,
  KeyboardShortcutCategory,
  KeyboardShortcutHelpItem,
  TOGGLE_KEYBOARD_SHORTCUTS_MODAL,
} from '@standardnotes/ui-services'
import { observer } from 'mobx-react-lite'
import { KeyboardShortcutIndicator } from '../KeyboardShortcutIndicator/KeyboardShortcutIndicator'
import { shortcutCommandLabel, shortcutNamespaces } from '../Preferences/Panes/Shortcuts/shortcutLabels'

type GroupedItems = {
  [category in KeyboardShortcutCategory]: KeyboardShortcutHelpItem[]
}

const createGroupedItems = (items: KeyboardShortcutHelpItem[]): GroupedItems => {
  const groupedItems: GroupedItems = {
    'Current note': [],
    Formatting: [],
    'Super notes': [],
    'Notes list': [],
    General: [],
  }
  return items.reduce((acc, item) => {
    acc[item.category].push(item)
    return acc
  }, groupedItems)
}

const categoryLabels: Record<KeyboardShortcutCategory, string> = {
  'Current note': 'notes:diffCurrentNote',
  Formatting: 'editor:trackedChangesFormatting',
  'Super notes': 'settings:shortcutHelpSuperNotes',
  'Notes list': 'settings:shortcutHelpNotesList',
  General: 'preferences:general',
}

const Item = ({ item, description }: { item: KeyboardShortcutHelpItem; description: string }) => {
  return (
    <div className="flex items-center gap-2 px-4 py-2.5">
      <div>{description}</div>
      <KeyboardShortcutIndicator className="ms-auto" shortcut={item} small={false} dimmed={false} />
    </div>
  )
}

const KeyboardShortcutsModal = ({ keyboardService }: { keyboardService: KeyboardService }) => {
  const { t } = useTranslation(shortcutNamespaces)
  const [isOpen, setIsOpen] = useState(false)
  const [items, setItems] = useState(() => createGroupedItems(keyboardService.getRegisteredKeyboardShorcutHelpItems()))

  const close = useCallback(() => {
    setIsOpen(false)
  }, [])

  useEffect(() => {
    return keyboardService.addCommandHandler({
      command: TOGGLE_KEYBOARD_SHORTCUTS_MODAL,
      category: 'General',
      description: english.shortcutHelpToggle,
      onKeyDown: () => {
        setItems(createGroupedItems(keyboardService.getRegisteredKeyboardShorcutHelpItems()))
        setIsOpen((open) => !open)
      },
    })
  }, [keyboardService])

  const actions = useMemo(
    (): ModalAction[] => [
      {
        label: t('common:cancel', { defaultValue: 'Cancel' }),
        onClick: close,
        type: 'cancel',
        mobileSlot: 'left',
      },
    ],
    [close, t],
  )

  return (
    <ModalOverlay isOpen={isOpen} close={close}>
      <Modal
        title={t('auth:keyboardShortcuts', { defaultValue: 'Keyboard shortcuts' })}
        close={close}
        actions={actions}
      >
        {Object.entries(items).map(
          ([category, items]) =>
            items.length > 0 && (
              <div key={category}>
                <h3 className="p-4 pt-4 pb-0.5 text-base font-semibold">
                  {t(categoryLabels[category as KeyboardShortcutCategory], { defaultValue: category })}
                </h3>
                {items.map((item) => (
                  <Item
                    item={item}
                    description={
                      item.command?.description
                        ? shortcutCommandLabel(t, item.command.description, item.description)
                        : item.description
                    }
                    key={item.id}
                  />
                ))}
              </div>
            ),
        )}
      </Modal>
    </ModalOverlay>
  )
}

export default observer(KeyboardShortcutsModal)
