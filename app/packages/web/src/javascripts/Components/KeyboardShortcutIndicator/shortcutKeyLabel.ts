import type { TFunction } from 'i18next'

const namedKeys = {
  Enter: 'shortcutKeyEnter',
  Escape: 'shortcutKeyEscape',
  Tab: 'shortcutKeyTab',
  Backspace: 'shortcutKeyBackspace',
  Home: 'shortcutKeyHome',
  End: 'shortcutKeyEnd',
  ' ': 'shortcutKeySpace',
  Space: 'shortcutKeySpace',
  Spacebar: 'shortcutKeySpace',
  PageUp: 'shortcutKeyPageUp',
  PageDown: 'shortcutKeyPageDown',
  Delete: 'shortcutKeyDelete',
  Insert: 'shortcutKeyInsert',
  Ctrl: 'shortcutKeyCtrl',
  Shift: 'shortcutKeyShift',
} as const

/** Translate named keys at render time. Shortcut definitions use DOM key and code values. */
export function shortcutKeyLabel(t: TFunction<'settings'>, key: string): string {
  return Object.hasOwn(namedKeys, key) ? t(namedKeys[key as keyof typeof namedKeys]) : key
}
