/** @jest-environment jsdom */
import { Environment, Platform } from '@standardrednotes/snjs'
import { KeyboardService } from './KeyboardService'
import { FORMATTING_COMMANDS } from './FormattingCommands'
import { KeyboardModifier } from './KeyboardModifier'
import { CREATE_NEW_NOTE_KEYBOARD_COMMAND } from './KeyboardCommands'
import { KEYBOARD_SHORTCUT_OVERRIDES_STORAGE_KEY, shortcutsConflict } from './KeyboardShortcutOverrides'

let service: KeyboardService
beforeEach(() => {
  localStorage.clear()
  service = new KeyboardService(Platform.LinuxWeb, Environment.Web)
})
afterEach(() => service.deinit())
const key = (action: string) => FORMATTING_COMMANDS.find((entry) => entry.action === action)!.command.description!

it('exposes unassigned formatting actions without capturing ordinary typing; supports assigning and disabling', () => {
  const command = FORMATTING_COMMANDS.find((entry) => entry.action === 'h2')!.command
  const handler = jest.fn()
  service.addCommandHandler({ command, onKeyDown: handler })
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', code: 'KeyA' }))
  expect(handler).not.toHaveBeenCalled()
  expect(
    service.getConfigurableShortcuts().find((row) => row.command === command)?.effectiveShortcut.key,
  ).toBeUndefined()
  service.setShortcutOverride(key('h2'), { code: 'KeyH', modifiers: [KeyboardModifier.Ctrl, KeyboardModifier.Alt] })
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'h', code: 'KeyH', ctrlKey: true, altKey: true }))
  expect(handler).toHaveBeenCalledTimes(1)
  service.setShortcutOverride(key('h2'), { disabled: true })
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'h', code: 'KeyH', ctrlKey: true, altKey: true }))
  expect(handler).toHaveBeenCalledTimes(1)
})

it('keeps profiles isolated across switches and reloads; resetting one leaves another intact', () => {
  service.setShortcutProfile('alice')
  service.setShortcutOverride(key('bold'), { key: 'q', modifiers: [KeyboardModifier.Ctrl] })
  const exported = service.exportShortcutOverrides()
  service.setShortcutProfile('bob')
  expect(service.keyboardShortcutForCommand(FORMATTING_COMMANDS[0].command)?.key).toBe('b')
  service.setShortcutOverride(key('italic'), { disabled: true })
  service.setShortcutProfile('alice')
  expect(service.exportShortcutOverrides()).toBe(exported)
  service.resetAllShortcutOverrides()
  service.setShortcutProfile('bob')
  expect(service.getConfigurableShortcuts().find((row) => row.commandKey === key('italic'))?.isDisabled).toBe(true)
  service.deinit()
  service = new KeyboardService(Platform.LinuxWeb, Environment.Web)
  service.setShortcutProfile('bob')
  expect(service.getConfigurableShortcuts().find((row) => row.commandKey === key('italic'))?.isDisabled).toBe(true)
})

it('migrates legacy device overrides once and rejects malformed or conflicting imports atomically', () => {
  localStorage.setItem(
    KEYBOARD_SHORTCUT_OVERRIDES_STORAGE_KEY,
    JSON.stringify({ [key('bold')]: { key: 'q', modifiers: [KeyboardModifier.Ctrl] } }),
  )
  service.setShortcutProfile('first')
  expect(service.keyboardShortcutForCommand(FORMATTING_COMMANDS[0].command)?.key).toBe('q')
  const exported = service.exportShortcutOverrides()
  service.importShortcutOverrides(exported)
  expect(() =>
    service.importShortcutOverrides(
      JSON.stringify({ version: 1, shortcuts: { [key('bold')]: { key: 'i', modifiers: [KeyboardModifier.Ctrl] } } }),
    ),
  ).toThrow('Conflicting')
  expect(() =>
    service.importShortcutOverrides(
      JSON.stringify({ version: 1, shortcuts: { [key('bold')]: { modifiers: 'Control' } } }),
    ),
  ).toThrow('Invalid shortcut')
  expect(service.exportShortcutOverrides()).toBe(exported)
  service.setShortcutProfile('second')
  expect(service.keyboardShortcutForCommand(FORMATTING_COMMANDS[0].command)?.key).toBe('b')
  expect(
    shortcutsConflict(
      { key: 'b', modifiers: [KeyboardModifier.Ctrl] },
      { code: 'KeyB', modifiers: [KeyboardModifier.Ctrl] },
    ),
  ).toBe(true)
  expect(
    service.findConflictingCommandKey(
      { code: 'KeyB', modifiers: [KeyboardModifier.Ctrl] },
      CREATE_NEW_NOTE_KEYBOARD_COMMAND.description!,
    ),
  ).toBe(key('bold'))
})
