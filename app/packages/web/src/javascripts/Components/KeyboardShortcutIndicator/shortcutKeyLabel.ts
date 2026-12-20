import type { TFunction } from 'i18next'
import { keyboardStringForShortcut, type PlatformedKeyboardShortcut } from '@standardrednotes/ui-services'
import { useTranslation } from 'react-i18next'
import { useCallback } from 'react'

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
  return translatedKey(t, key) ?? key
}

function translatedKey(t: TFunction<'settings'>, key: string): string | undefined {
  return Object.hasOwn(namedKeys, key) ? t(namedKeys[key as keyof typeof namedKeys]) : undefined
}

export function useShortcutLabel() {
  const { t } = useTranslation('settings')
  return useCallback(
    (shortcut: PlatformedKeyboardShortcut | undefined) =>
      keyboardStringForShortcut(shortcut, (key) => translatedKey(t, key)),
    [t],
  )
}
