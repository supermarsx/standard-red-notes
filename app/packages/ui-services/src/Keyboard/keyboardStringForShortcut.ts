import { isMacPlatform } from '@standardrednotes/ui-services'
import { keyboardCharacterForModifier } from './keyboardCharacterForModifier'
import { PlatformedKeyboardShortcut } from './KeyboardShortcut'

function stringForCode(code = ''): string {
  return code.replace('Key', '').replace('Digit', '')
}

export function keyboardStringForShortcut(
  shortcut: PlatformedKeyboardShortcut | undefined,
  translateKey?: (key: string) => string | undefined,
) {
  if (!shortcut) {
    return ''
  }

  const rawKey = shortcut.key || stringForCode(shortcut.code)
  const key = translateKey?.(rawKey) ?? (shortcut.key?.toUpperCase() || rawKey)

  if (!shortcut.modifiers || shortcut.modifiers.length === 0) {
    return key
  }

  const modifierCharacters = shortcut.modifiers.map((modifier) => {
    const character = keyboardCharacterForModifier(modifier, shortcut.platform)
    return translateKey?.(character) ?? character
  })

  if (isMacPlatform(shortcut.platform)) {
    return `${modifierCharacters.join('')}${key}`
  } else {
    return `${modifierCharacters.join('+')}+${key}`
  }
}
