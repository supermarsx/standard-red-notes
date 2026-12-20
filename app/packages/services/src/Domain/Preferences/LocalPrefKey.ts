import { EditorFontSize, EditorLineHeight, EditorLineWidth } from '@standardrednotes/models'
import { NativeFeatureIdentifier } from '@standardrednotes/features'

/**
 * Standard Red Notes: the user-facing base color-scheme mode.
 * - `manual` preserves the non-layerable theme chosen from Quick Settings.
 * - `auto` follows the operating-system color scheme live (dark -> Standard Red,
 *   light -> Standard Blue), falling back to dark (Standard Red) when the OS
 *   preference can't be determined.
 * - `light` always forces the light theme (Standard Blue).
 * - `dark` always forces the dark/default theme (Standard Red).
 */
export type ColorSchemeMode = 'manual' | 'auto' | 'light' | 'dark'

/**
 * Increment when persisted color-scheme semantics need a one-time migration.
 * Version 1 changes the product default from OS-following Auto to dark-first.
 * Releases before this marker used the same stored `auto` value for both the
 * implicit default and an explicit Auto choice, so they cannot be distinguished.
 * The migration deliberately resets that ambiguous state once; explicit choices
 * made after version 1 are preserved.
 */
export const CurrentColorSchemeModeVersion = 1

/**
 * Standard Red Notes: persisted shape for the user-customizable Super editor
 * toolbar. `groupOrder` is a list of stable group ids (any not listed fall back
 * to their default position); `hiddenButtonIds` lists buttons the user turned
 * off. Both empty == the full default toolbar (a no-op). The id strings and the
 * filter/order logic live web-side in the ToolbarPlugin's ToolbarConfig module;
 * we keep the type structural here so this published-models-free local pref can
 * be declared without a services -> web dependency.
 */
export type SuperToolbarConfig = {
  groupOrder: string[]
  hiddenButtonIds: string[]
}

/**
 * A user-authored web theme stored with the application's encrypted local
 * preferences. Themes intentionally remain device/workspace-local: selecting a
 * color palette must work offline without turning appearance into synced note
 * data or leaking one workspace's choice into another.
 */
export type CustomThemePreference = {
  id: string
  name: string
  colors: {
    accent: string
    background: string
    foreground: string
    contrast: string
  }
}

export type CustomThemesPreference = {
  themes: CustomThemePreference[]
  selectedId: string | null
}

export enum LocalPrefKey {
  ListPaneCollapsed = 'listPaneCollapsed',
  NavigationPaneCollapsed = 'navigationPaneCollapsed',
  // Standard Red Notes: renders the navigation pane as a narrow icon-only rail
  // ("mini mode") instead of hiding it. A third pane state beside collapsed and
  // expanded, not a replacement for either: collapsed still means absent. Kept
  // device/workspace-local and encrypted with the two collapse keys, because it
  // is a layout choice about THIS screen, not account data.
  NavigationPaneMini = 'navigationPaneMini',
  NavigationFoldersCollapsed = 'navigationFoldersCollapsed',
  NavigationTopicsCollapsed = 'navigationTopicsCollapsed',
  // Standard Red Notes: remembers whether the docked assistant should be
  // restored after a full application reload. This remains encrypted and
  // device/workspace-local with the rest of LocalPreferences.
  AssistantPaneOpen = 'assistantPaneOpen',
  // Standard Red Notes: shows the collaborators in a note's title bar as a count
  // instead of a row of avatars. Device/workspace-local with the pane collapse
  // keys, for the same reason: it is a layout choice about THIS screen.
  CollaboratorsCollapsed = 'collaboratorsCollapsed',
  ActiveThemes = 'activeThemes',
  UseSystemColorScheme = 'useSystemColorScheme',
  UseTranslucentUI = 'useTranslucentUI',
  AutoLightThemeIdentifier = 'autoLightThemeIdentifier',
  AutoDarkThemeIdentifier = 'autoDarkThemeIdentifier',
  // Standard Red Notes: the manual/auto/light/dark color-scheme selector.
  // `manual` preserves the theme selected from Quick Settings, `auto` follows
  // the OS color scheme, and `light`/`dark` force Standard Blue / Standard Red.
  ColorSchemeMode = 'colorSchemeMode',
  ColorSchemeModeVersion = 'colorSchemeModeVersion',
  CustomThemes = 'customThemes',

  EditorMonospaceEnabled = 'monospaceFont',
  EditorLineHeight = 'editorLineHeight',
  EditorLineWidth = 'editorLineWidth',
  EditorFontSize = 'editorFontSize',
  // Standard Red Notes: enables OpenType ligatures (common + contextual, plus
  // coding ligatures for monospace) across the editors. Web-only, stored
  // locally to avoid touching the published @standardrednotes/models package.
  EditorLigaturesEnabled = 'editorLigaturesEnabled',
  // Standard Red Notes: user customization of the Super editor toolbar (which
  // buttons are shown + group order). JSON object, web-only, stored locally to
  // avoid touching the published @standardrednotes/models package.
  SuperToolbarConfig = 'superToolbarConfig',
}

export type LocalPrefValue = {
  [LocalPrefKey.ListPaneCollapsed]: boolean
  [LocalPrefKey.NavigationPaneCollapsed]: boolean
  [LocalPrefKey.NavigationPaneMini]: boolean
  [LocalPrefKey.NavigationFoldersCollapsed]: boolean
  [LocalPrefKey.NavigationTopicsCollapsed]: boolean
  [LocalPrefKey.AssistantPaneOpen]: boolean
  [LocalPrefKey.CollaboratorsCollapsed]: boolean
  [LocalPrefKey.ActiveThemes]: string[]
  [LocalPrefKey.UseSystemColorScheme]: boolean
  [LocalPrefKey.UseTranslucentUI]: boolean
  [LocalPrefKey.AutoLightThemeIdentifier]: string
  [LocalPrefKey.AutoDarkThemeIdentifier]: string
  [LocalPrefKey.ColorSchemeMode]: ColorSchemeMode
  [LocalPrefKey.ColorSchemeModeVersion]: number
  [LocalPrefKey.CustomThemes]: CustomThemesPreference

  [LocalPrefKey.EditorMonospaceEnabled]: boolean
  [LocalPrefKey.EditorLineHeight]: EditorLineHeight
  [LocalPrefKey.EditorLineWidth]: EditorLineWidth
  [LocalPrefKey.EditorFontSize]: EditorFontSize
  [LocalPrefKey.EditorLigaturesEnabled]: boolean
  [LocalPrefKey.SuperToolbarConfig]: SuperToolbarConfig
}

export const LocalPrefDefaults = {
  [LocalPrefKey.ListPaneCollapsed]: false,
  [LocalPrefKey.NavigationPaneCollapsed]: false,
  // Default OFF: the full labelled sidebar is the shipped layout; the icon rail
  // is an explicit user choice.
  [LocalPrefKey.NavigationPaneMini]: false,
  [LocalPrefKey.NavigationFoldersCollapsed]: false,
  [LocalPrefKey.NavigationTopicsCollapsed]: false,
  [LocalPrefKey.AssistantPaneOpen]: false,
  // Default OFF: the avatars are the shipped title bar; the count is a choice.
  [LocalPrefKey.CollaboratorsCollapsed]: false,
  [LocalPrefKey.ActiveThemes]: [],
  [LocalPrefKey.UseSystemColorScheme]: false,
  [LocalPrefKey.UseTranslucentUI]: true,
  [LocalPrefKey.AutoLightThemeIdentifier]: 'Default',
  [LocalPrefKey.AutoDarkThemeIdentifier]: NativeFeatureIdentifier.TYPES.DarkTheme,
  // Standard Red Notes is dark-first. Auto and Light remain explicit choices.
  [LocalPrefKey.ColorSchemeMode]: 'dark',
  [LocalPrefKey.ColorSchemeModeVersion]: CurrentColorSchemeModeVersion,
  [LocalPrefKey.CustomThemes]: { themes: [], selectedId: null },

  [LocalPrefKey.EditorMonospaceEnabled]: false,
  [LocalPrefKey.EditorLineHeight]: EditorLineHeight.Normal,
  [LocalPrefKey.EditorLineWidth]: EditorLineWidth.FullWidth,
  [LocalPrefKey.EditorFontSize]: EditorFontSize.Normal,
  // Default OFF: ligatures change text rendering, so they're opt-in.
  [LocalPrefKey.EditorLigaturesEnabled]: false,
  // Default = empty arrays == the full default toolbar, so out of the box there
  // is no visible change vs. the hardcoded toolbar.
  [LocalPrefKey.SuperToolbarConfig]: { groupOrder: [], hiddenButtonIds: [] },
} satisfies {
  [key in LocalPrefKey]: LocalPrefValue[key]
}
