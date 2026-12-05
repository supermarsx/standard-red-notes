import { KeyboardKey } from './KeyboardKey'
import { KeyboardModifier } from './KeyboardModifier'
import { KeyboardShortcut } from './KeyboardShortcut'

/**
 * Standard Red Notes: user-configurable keyboard shortcuts.
 *
 * Keyboard commands are JS Symbols, which are not serializable. Each command is
 * created via `Symbol(type)` with a stable `description` string (see
 * {@link KeyboardCommands}). We use that `Symbol.description` as the stable
 * persistence key for a user's override, so overrides survive reloads and remain
 * matched to the right command even though the Symbol identity changes per page
 * load.
 *
 * Only the chord (modifiers + key/code) is overridable. The `preventDefault`
 * behaviour and the command identity itself are never user-editable.
 */
export type SerializedKeyboardShortcut = {
  modifiers?: KeyboardModifier[]
  key?: KeyboardKey | string
  code?: string
  disabled?: boolean
}

/** Map of `Symbol.description` -> overridden chord. */
export type KeyboardShortcutOverrides = Record<string, SerializedKeyboardShortcut>

export type ShortcutImportIssue =
  | { code: 'unsupported-format' }
  | { code: 'invalid-shortcut'; command: string }
  | { code: 'conflict'; first: string; second: string }

export class ShortcutImportError extends Error {
  constructor(
    readonly issue: ShortcutImportIssue,
    message: string,
  ) {
    super(message)
    this.name = 'ShortcutImportError'
  }
}

export const KEYBOARD_SHORTCUT_OVERRIDES_STORAGE_KEY = 'keyboardShortcutOverrides'

export function serializeShortcut(shortcut: KeyboardShortcut): SerializedKeyboardShortcut {
  const serialized: SerializedKeyboardShortcut = {}
  if (shortcut.modifiers && shortcut.modifiers.length > 0) {
    serialized.modifiers = [...shortcut.modifiers]
  }
  if (shortcut.key) {
    serialized.key = shortcut.key
  }
  if (shortcut.code) {
    serialized.code = shortcut.code
  }
  return serialized
}

type ShortcutProfiles = { version: 2; profiles: Record<string, KeyboardShortcutOverrides> }

function readProfiles(): ShortcutProfiles {
  const raw = localStorage.getItem(KEYBOARD_SHORTCUT_OVERRIDES_STORAGE_KEY)
  const parsed = raw ? JSON.parse(raw) : {}
  if (parsed?.version === 2 && parsed.profiles && typeof parsed.profiles === 'object') {
    return parsed as ShortcutProfiles
  }
  return { version: 2, profiles: { legacy: parsed && typeof parsed === 'object' ? parsed : {} } }
}

export function loadKeyboardShortcutOverrides(profile = 'legacy'): KeyboardShortcutOverrides {
  try {
    const state = readProfiles()
    // Adopt legacy device settings once. Other accounts start with their own defaults.
    if (
      profile !== 'legacy' &&
      !Object.prototype.hasOwnProperty.call(state.profiles, profile) &&
      state.profiles.legacy
    ) {
      state.profiles[profile] = state.profiles.legacy
      delete state.profiles.legacy
      localStorage.setItem(KEYBOARD_SHORTCUT_OVERRIDES_STORAGE_KEY, JSON.stringify(state))
    }
    const result = state.profiles[profile] ?? {}
    return Object.fromEntries(Object.entries(result).filter(([, value]) => isValidShortcut(value)))
  } catch (error) {
    console.error('Failed to load keyboard shortcut overrides', error)
    return {}
  }
}

export function persistKeyboardShortcutOverrides(overrides: KeyboardShortcutOverrides, profile = 'legacy'): void {
  try {
    const state = readProfiles()
    state.profiles[profile] = overrides
    localStorage.setItem(KEYBOARD_SHORTCUT_OVERRIDES_STORAGE_KEY, JSON.stringify(state))
  } catch (error) {
    console.error('Failed to persist keyboard shortcut overrides', error)
  }
}

export function isValidShortcut(value: unknown): value is SerializedKeyboardShortcut {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false
  }
  const chord = value as SerializedKeyboardShortcut
  if (chord.disabled === true) {
    return true
  }
  return (
    ((typeof chord.key === 'string' && chord.key.length > 0 && chord.key.length < 32) ||
      (typeof chord.code === 'string' && chord.code.length > 0 && chord.code.length < 32)) &&
    (chord.modifiers === undefined ||
      (Array.isArray(chord.modifiers) &&
        chord.modifiers.length <= 4 &&
        new Set(chord.modifiers).size === chord.modifiers.length &&
        chord.modifiers.every((m) => Object.values(KeyboardModifier).includes(m))))
  )
}

/**
 * Two chords are considered to conflict when they require the exact same set of
 * modifiers and resolve to the same physical key. A chord with neither a key nor
 * a code (a bare-modifier shortcut, e.g. Alt) only conflicts with another
 * bare-modifier chord using the same modifiers.
 */
export function shortcutsConflict(a: SerializedKeyboardShortcut, b: SerializedKeyboardShortcut): boolean {
  const modsA = [...(a.modifiers ?? [])].sort()
  const modsB = [...(b.modifiers ?? [])].sort()
  if (modsA.length !== modsB.length || modsA.some((mod, index) => mod !== modsB[index])) {
    return false
  }

  const canonicalKey = (chord: SerializedKeyboardShortcut) =>
    chord.key?.toLowerCase() ??
    chord.code
      ?.replace(/^Key([A-Z])$/, '$1')
      .replace(/^Digit([0-9])$/, '$1')
      .toLowerCase()
  const keyA = canonicalKey(a)
  const keyB = canonicalKey(b)
  if (keyA || keyB) {
    return keyA === keyB
  }

  const codeA = a.code
  const codeB = b.code
  if (codeA || codeB) {
    return codeA === codeB
  }

  // Both are bare-modifier chords with identical modifier sets.
  return true
}
