import { NativeFeatureIdentifier } from '@standardrednotes/features'
import { CollectionSort } from '../../Runtime/Collection/CollectionSort'
import { EditorFontSize } from './EditorFontSize'
import { SuperToolbarIconSize } from './SuperToolbarIconSize'
import { EditorLineHeight } from './EditorLineHeight'
import { EditorLineWidth } from './EditorLineWidth'
import {
  CurrentUserAppearancePreferenceVersion,
  DefaultTodoCalendarPublicationPreference,
  DefaultTodoFiltersPreference,
  PrefKey,
  PrefValue,
} from './PrefKey'
import { NewNoteTitleFormat } from './NewNoteTitleFormat'
import { DEFAULT_TYPOGRAPHY_PROFILE, DEFAULT_TYPOGRAPHY_PROFILE_ID } from './TypographyProfile'

export const PrefDefaults = {
  [PrefKey.TagsPanelWidth]: 220,
  [PrefKey.NotesPanelWidth]: 350,
  [PrefKey.AssistantPanelWidth]: 400,
  [PrefKey.ConstellationPosition]: 'right',
  [PrefKey.EditorWidth]: null,
  [PrefKey.EditorLeft]: null,
  [PrefKey.DEPRECATED_EditorMonospaceEnabled]: false,
  [PrefKey.EditorSpellcheck]: true,
  [PrefKey.EditorResizersEnabled]: false,
  [PrefKey.DEPRECATED_EditorLineHeight]: EditorLineHeight.Normal,
  [PrefKey.DEPRECATED_EditorLineWidth]: EditorLineWidth.FullWidth,
  [PrefKey.DEPRECATED_EditorFontSize]: EditorFontSize.Normal,
  [PrefKey.SortNotesBy]: CollectionSort.CreatedAt,
  [PrefKey.SortNotesReverse]: false,
  [PrefKey.NotesShowArchived]: false,
  [PrefKey.NotesShowTrashed]: false,
  [PrefKey.NotesHidePinned]: false,
  [PrefKey.NotesHideProtected]: false,
  [PrefKey.NotesHideNotePreview]: false,
  [PrefKey.NotesHideDate]: false,
  [PrefKey.NotesHideTags]: false,
  [PrefKey.NotesHideEditorIcon]: false,
  [PrefKey.DEPRECATED_UseSystemColorScheme]: false,
  [PrefKey.DEPRECATED_UseTranslucentUI]: true,
  [PrefKey.DEPRECATED_AutoLightThemeIdentifier]: 'Default',
  [PrefKey.DEPRECATED_AutoDarkThemeIdentifier]: NativeFeatureIdentifier.TYPES.DarkTheme,
  [PrefKey.NoteAddToParentFolders]: true,
  [PrefKey.NewNoteTitleFormat]: NewNoteTitleFormat.CurrentDateAndTime,
  [PrefKey.CustomNoteTitleFormat]: 'YYYY-MM-DD [at] hh:mm A',
  [PrefKey.UpdateSavingStatusIndicator]: true,
  [PrefKey.PaneGesturesEnabled]: true,
  [PrefKey.UserAppearance]: {
    version: CurrentUserAppearancePreferenceVersion,
    colorSchemeMode: 'dark',
    activeThemes: [],
  },
  [PrefKey.ShowInAppBranding]: false,
  [PrefKey.MomentsDefaultTagUuid]: undefined,
  [PrefKey.ClipperDefaultTagUuid]: undefined,
  [PrefKey.DefaultEditorIdentifier]: NativeFeatureIdentifier.TYPES.PlainEditor,
  [PrefKey.SuperNoteExportFormat]: 'json',
  [PrefKey.SuperNoteExportEmbedBehavior]: 'reference',
  [PrefKey.SuperNoteExportUseMDFrontmatter]: true,
  [PrefKey.SuperNoteExportPDFPageSize]: 'A4',
  [PrefKey.SuperNoteImageAlignment]: 'left',
  [PrefKey.EditorFontFamily]: '',
  [PrefKey.SystemViewPreferences]: {},
  [PrefKey.AuthenticatorNames]: '',
  [PrefKey.ComponentPreferences]: {},
  [PrefKey.DEPRECATED_ActiveThemes]: [],
  [PrefKey.ActiveComponents]: [],
  [PrefKey.AlwaysShowSuperToolbar]: true,
  // Standard Red Notes: default to the slightly smaller Small toolbar icons;
  // users can bump this to Medium (previous size) or Large.
  [PrefKey.SuperToolbarIconSize]: SuperToolbarIconSize.Small,
  // Standard Red Notes: the docked Super toolbar does NOT auto-hide unless the
  // user asks for it, so nobody's toolbar moves on upgrade. As with the mermaid
  // entry below, web does not read this default at runtime: it pins the literal
  // in `ToolbarAutoHidePreference.ts` and treats anything but an explicit `true`
  // as off, because a brand-new member of this file is `undefined` in the
  // browser until `models` AND the webpack-bundled `snjs` have been rebuilt.
  [PrefKey.SuperToolbarAutoHide]: false,
  // Standard Red Notes: mermaid source highlighting is ON. A diagram source in
  // one undifferentiated colour is the state the feature exists to end, so the
  // toggle is an escape hatch rather than an opt-in. Note that web does NOT
  // read this default at runtime: it pins the literal and its own default in
  // `MermaidSourceHighlightPreference.ts`, because a brand-new member of this
  // file is `undefined` in the browser until `models` AND the webpack-bundled
  // `snjs` have both been rebuilt.
  [PrefKey.SuperMermaidSourceHighlighting]: true,
  [PrefKey.AssistantProvider]: '',
  [PrefKey.AssistantModel]: '',
  [PrefKey.AssistantImageInputCapability]: '',
  [PrefKey.AssistantInternetAccessEnabled]: true,
  [PrefKey.AssistantWebAccessMode]: 'allow',
  [PrefKey.AssistantConfirmBeforeWrite]: true,
  [PrefKey.AssistantToolPermissionMode]: 'allow-read',
  [PrefKey.AssistantPersonalChatGPT]: { enabled: false, model: 'gpt-5.4', effort: '' },
  [PrefKey.AssistantConnectionMode]: 'direct',
  [PrefKey.AssistantBaseUrl]: 'http://localhost:1234/v1',
  [PrefKey.AssistantApiKey]: '',
  [PrefKey.AssistantAuthMode]: 'api-key',
  [PrefKey.AssistantSubscriptionToken]: '',
  [PrefKey.AssistantExtraHeaders]: '',
  [PrefKey.AssistantSelectionActions]: '',
  [PrefKey.AiPoweredSearchEnabled]: false,
  [PrefKey.AddImportsToTag]: true,
  [PrefKey.AlwaysCreateNewTagForImports]: true,
  [PrefKey.ExistingTagForImports]: undefined,
  // Standard Red Notes: default to surfacing conflicts for manual review, with
  // auto-resolution off. The server may override the strategy default via the
  // CONFLICT_RESOLUTION_STRATEGY setting; the client pref always wins when set.
  [PrefKey.ConflictResolutionStrategy]: 'ask',
  [PrefKey.ConflictResolutionAutoResolve]: false,
  // Standard Red Notes: the client-side search index is on by default and falls
  // back to substring search for queries shorter than SearchMinQueryLength. The
  // query-result LRU is capped at SearchQueryCacheSize entries.
  [PrefKey.SearchIndexEnabled]: true,
  [PrefKey.SearchQueryCacheSize]: 50,
  [PrefKey.SearchMinQueryLength]: 2,
  // MaxIndexedBodyLength caps indexed characters per note (matches SearchIndex's
  // internal default). MaxIndexedNotes is the displayable-note ceiling above which
  // the full Tier-2 index build is skipped to avoid OOM on very large accounts.
  [PrefKey.MaxIndexedBodyLength]: 50000,
  [PrefKey.MaxIndexedNotes]: 50000,
  // Standard Red Notes: 0 == "auto" — the decryption pool derives its ceiling from
  // hardwareConcurrency - 1 and spawns workers lazily, so the default never spins
  // more workers than a load actually needs.
  [PrefKey.MaxDecryptionWorkers]: 0,
  // Standard Red Notes: the recently-opened-notes history starts empty and is
  // populated as the user opens notes.
  [PrefKey.RecentNotesHistory]: [],
  [PrefKey.RecentNotesRecordingEnabled]: true,
  [PrefKey.RecentNotesHistoryLimit]: 25,
  [PrefKey.PrivateNoteComments]: undefined,
  [PrefKey.AutoVaultRules]: [],
  // Standard Red Notes: custom manual orderings start empty; until the user
  // drags to reorder, the Custom sort falls back to its stable secondary sort.
  [PrefKey.CustomNotesOrder]: [],
  [PrefKey.CustomFoldersOrder]: [],
  [PrefKey.CustomTagsOrder]: [],
  // Standard Red Notes: 0 == Unlimited — no user cap on local storage usage; the
  // Storage pane measures against the browser quota estimate instead. Any value
  // > 0 is an advisory (soft) cap in bytes; it never blocks saving or syncing.
  [PrefKey.StorageMaxUsageBytes]: 0,
  [PrefKey.AccountProfile]: {},
  // Checking the upstream release feed is optional. Deployed browser builds
  // are detected independently by the app shell.
  [PrefKey.UpdateCheckAutoEnabled]: false,
  [PrefKey.UpdateCheckInterval]: 'every-week',
  // Standard Red Notes: the "What's New" section in Preferences is hidden by
  // default; users opt in via Preferences → General → Updates. Hiding it also
  // suppresses the unread-changelog dot and the open-to-What's-New behavior.
  [PrefKey.ShowWhatsNewSection]: false,
  // Standard Red Notes: ship with only the built-in Default profile active. Its
  // per-block styles reproduce editor.scss, so the default active state is a
  // zero-visual-change no-op for existing notes.
  [PrefKey.TypographyProfiles]: [DEFAULT_TYPOGRAPHY_PROFILE],
  [PrefKey.ActiveTypographyProfileId]: DEFAULT_TYPOGRAPHY_PROFILE_ID,
  // Standard Red Notes: empty = "no customization → use the code default gallery
  // order" (GALLERY_BLOCKS). Storing the full default here instead would fossilize
  // the order and force sync migrations whenever the block-style set changes.
  [PrefKey.BlockStyleGalleryOrder]: [],
  // Standard Red Notes: the Todos view opens showing everything; see
  // DefaultTodoFiltersPreference.
  [PrefKey.TodoFilters]: DefaultTodoFiltersPreference,
  // Standard Red Notes: todo hierarchy and heading descriptions are both ON by
  // default — a note that uses headings reads as the outline it already looks
  // like. Either turned OFF reproduces the flat, description-less behaviour.
  [PrefKey.TodoHeadingLevels]: true,
  [PrefKey.TodoHeadingDescriptions]: true,
  // Publishes NOTHING until the user picks a scope: see
  // DefaultTodoCalendarPublicationPreference.
  [PrefKey.TodoCalendarPublication]: DefaultTodoCalendarPublicationPreference,
  // Standard Red Notes: note covers are OFF by default. Their bytes are stored
  // inline in the note's appData, so every cover is re-encrypted and re-uploaded
  // with every revision of its note — an opt-in cost, not a default one.
  [PrefKey.NoteCoversEnabled]: false,
  // Standard Red Notes: generating the occurrences a late completion owed is ON
  // by default (silently skipping them is the defect being fixed), bounded at 12
  // per pass so one very overdue yearly task cannot flood a note; the remainder
  // is collapsed into a single summary task instead.
  [PrefKey.ChecklistAutoGenerateRecurrences]: true,
  [PrefKey.ChecklistGenerateCap]: 12,
  [PrefKey.HideSingleWorkspaceTab]: true,
  [PrefKey.PropagateRecurringChecklistSubtasks]: true,
  [PrefKey.LocalMultiCursorEnabled]: true,
  [PrefKey.UseSkeletonLoaders]: true,
  [PrefKey.ShowMissingSurvivorAlert]: false,
  // -1 inherits the instance threshold, 0 explicitly disables that warning.
  [PrefKey.TrashAlertItems]: -1,
  [PrefKey.TrashAlertMiB]: -1,
  [PrefKey.NotesPanelEnabled]: false,
  [PrefKey.ShowLegacyNoteTypes]: false,
  [PrefKey.FormBuilderEnabled]: false,
  [PrefKey.InterfaceLanguage]: 'auto',
} satisfies {
  [key in PrefKey]: PrefValue[key]
}
