/** @jest-environment jsdom */
import { act, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import {
  CREATE_NEW_NOTE_KEYBOARD_COMMAND,
  KeyboardService,
  NEXT_LIST_ITEM_KEYBOARD_COMMAND,
  PREVIOUS_LIST_ITEM_KEYBOARD_COMMAND,
  SUPER_TOGGLE_SEARCH,
  TOGGLE_KEYBOARD_SHORTCUTS_MODAL,
} from '@standardrednotes/ui-services'
import { Environment, Platform } from '@standardrednotes/snjs'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import KeyboardShortcutsHelpModal from './KeyboardShortcutsHelpModal'
import type { ModalAction } from '../Modal/Modal'

jest.mock('../Modal/ModalOverlay', () => ({
  __esModule: true,
  default: ({ isOpen, children }: { isOpen: boolean; children: ReactNode }) => isOpen && children,
}))
jest.mock('../Modal/Modal', () => ({
  __esModule: true,
  default: ({ title, actions, children }: { title: string; actions: ModalAction[]; children: ReactNode }) => (
    <div role="dialog" aria-label={title}>
      {children}
      <button onClick={actions[0].onClick}>{actions[0].label}</button>
    </div>
  ),
}))

it('keeps the registered shortcut working while a language change updates its open help and category labels', async () => {
  const i18n = initializeI18n()
  await changeLanguage('en-US')
  const keyboard = new KeyboardService(Platform.WindowsWeb, Environment.Web)
  const other = keyboard.registerExternalKeyboardShortcutHelpItem({
    category: 'Super notes',
    description: 'Custom command',
    platform: Platform.WindowsWeb,
    key: 'q',
  })
  const search = keyboard.addCommandHandler({
    command: SUPER_TOGGLE_SEARCH,
    category: 'Super notes',
    description: 'Search in current note',
    onKeyDown: () => undefined,
  })
  const navigate = keyboard.addCommandHandlers([
    {
      command: NEXT_LIST_ITEM_KEYBOARD_COMMAND,
      category: 'Notes list',
      description: 'Go to next item',
      onKeyDown: () => undefined,
    },
    {
      command: PREVIOUS_LIST_ITEM_KEYBOARD_COMMAND,
      category: 'Notes list',
      description: 'Go to previous item',
      onKeyDown: () => undefined,
    },
  ])
  const checklist = keyboard.registerExternalKeyboardShortcutHelpItem({
    category: 'Super notes',
    description: 'Toggle checklist item',
    descriptionKey: 'settings:shortcutHelpToggleChecklist',
    platform: Platform.WindowsWeb,
    key: 'Enter',
  })
  const upload = keyboard.addCommandHandler({
    command: CREATE_NEW_NOTE_KEYBOARD_COMMAND,
    category: 'General',
    description: 'Upload file',
    descriptionKey: 'files:uploadOneFile',
    onKeyDown: () => undefined,
  })
  const container = document.createElement('div')
  const root = createRoot(container)
  const shortcut = async () => {
    await act(async () => {
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: '/', ctrlKey: true, bubbles: true }))
    })
  }
  try {
    await act(async () => root.render(<KeyboardShortcutsHelpModal keyboardService={keyboard} />))
    const registeredHelp = keyboard
      .getRegisteredKeyboardShorcutHelpItems()
      .find((item) => item.command === TOGGLE_KEYBOARD_SHORTCUTS_MODAL)
    expect(registeredHelp?.category).toBe('General')
    await shortcut()
    expect(container.querySelector('[role=dialog]')?.getAttribute('aria-label')).toBe('Keyboard shortcuts')
    expect(container.textContent).toContain('Go to next item')
    expect(Array.from(container.querySelectorAll('kbd'), (key) => key.textContent)).toContain('Enter')
    await act(() => changeLanguage('ja'))
    const dialog = container.querySelector('[role=dialog]')
    expect(dialog?.getAttribute('aria-label')).toBe(i18n.t('auth:keyboardShortcuts'))
    expect(Array.from(container.querySelectorAll('h3'), (heading) => heading.textContent)).toEqual([
      'レッドノートの編集',
      'ノート一覧',
      '一般',
    ])
    expect(dialog?.textContent).toContain('キーボードショートカットのヘルプを表示または非表示にする')
    expect(dialog?.textContent).toContain('Custom command')
    expect(dialog?.textContent).toContain('チェックリスト項目のチェックを切り替える')
    expect(dialog?.textContent).toContain('次の項目に移動')
    expect(dialog?.textContent).toContain('前の項目に移動')
    expect(Array.from(dialog!.querySelectorAll('kbd'), (key) => key.textContent)).toEqual(
      expect.arrayContaining(['確定', '↓', '↑']),
    )
    expect(dialog?.textContent).toContain(i18n.t('files:uploadOneFile'))
    expect(dialog?.textContent).not.toContain('Toggle checklist item')
    expect(dialog?.textContent).toContain(i18n.t('settings:shortcutSettingsToggleSearch'))
    expect(container.querySelector('button')?.textContent).toBe('キャンセル')
    expect(keyboard.getRegisteredKeyboardShorcutHelpItems()).toContain(registeredHelp)
    expect(keyboard.keyboardShortcutForCommand(TOGGLE_KEYBOARD_SHORTCUTS_MODAL)?.key).toBe('/')
    expect(keyboard.keyboardShortcutForCommand(NEXT_LIST_ITEM_KEYBOARD_COMMAND)?.key).toBe('ArrowDown')
    await shortcut()
    expect(container.querySelector('[role=dialog]')).toBeNull()
  } finally {
    await act(async () => root.unmount())
    other()
    search()
    navigate()
    checklist()
    upload()
    keyboard.deinit()
    await changeLanguage('en-US')
  }
})
