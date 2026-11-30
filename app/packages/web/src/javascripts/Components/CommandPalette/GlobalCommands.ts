import { IconType } from '@standardnotes/snjs'
import {
  CHANGE_EDITOR_COMMAND,
  CREATE_NEW_NOTE_KEYBOARD_COMMAND,
  CREATE_NEW_TAG_COMMAND,
  KeyboardCommand,
  OPEN_PREFERENCES_COMMAND,
  SEARCH_KEYBOARD_COMMAND,
  TOGGLE_DARK_MODE_COMMAND,
  TOGGLE_KEYBOARD_SHORTCUTS_MODAL,
} from '@standardnotes/ui-services'
import { PreferencePaneId } from '@standardnotes/services'
import { WebApplication } from '@/Application/WebApplication'
import { achievements, METRICS } from '@/Achievements'
import { openOrFocusConstellationWindow } from '../Constellation/constellationWindow'
import { openOrCreateDiaryEntry } from '@/Diary/diaryService'
import { AppPaneId } from '../Panes/AppPaneMetadata'
import { OPEN_NAMED_WORKSPACES_EVENT } from '@/Services/WorkspaceStartup/workspaceState'

/**
 * A single command exposed in the command palette that is available globally
 * (i.e. not tied to a specific mounted component). Each entry maps a stable id
 * and human-readable title to a real, callable application action.
 *
 * To add a new global command, append an entry to {@link GLOBAL_COMMANDS}. Keep
 * `run` thin — delegate to existing controllers/services rather than
 * re-implementing behaviour, and only add a command whose action genuinely
 * exists. Optionally provide `isAvailable` to hide a command when its action
 * can't be performed in the current state (e.g. lock requires a passcode).
 */
export interface GlobalCommand {
  /** Stable, unique id. Also used as the recents key. */
  id: string
  /** Title shown in the palette and matched/highlighted by the fuzzy search. */
  title: string
  /** Extra search terms (synonyms) that match but aren't shown/highlighted. */
  keywords?: string[]
  icon: IconType
  /** When set, the palette shows this command's bound keyboard shortcut. */
  shortcut?: KeyboardCommand
  /** Perform the action. Should be safe to call without further arguments. */
  run: (application: WebApplication) => void
  /** When provided and it returns false, the command is omitted from the registry. */
  isAvailable?: (application: WebApplication) => boolean
}

function openPreferencesPane(pane: PreferencePaneId): (application: WebApplication) => void {
  return (application) => application.openPreferences(pane)
}

/**
 * Standard Red Notes: opens a full-column "pane" view as a TAB in the editor tab
 * bar instead of taking over the window as a column.
 */
function openAppPaneTab(pane: AppPaneId): (application: WebApplication) => void {
  return (application) => {
    application.paneController.openPaneTab(pane)
  }
}

export const GLOBAL_COMMANDS: GlobalCommand[] = [
  {
    id: 'global-named-workspaces',
    title: 'Manage named workspaces',
    keywords: ['tabs', 'snapshot', 'restore', 'workspace'],
    icon: 'folder',
    run: (application) =>
      window.dispatchEvent(new CustomEvent(OPEN_NAMED_WORKSPACES_EVENT, { detail: application.identifier })),
  },
  {
    id: 'global-reopen-closed-tab',
    title: 'Reopen recently closed tab',
    keywords: ['workspace', 'undo', 'tab'],
    icon: 'clock',
    isAvailable: (application) => application.workspaceStartupService?.canReopenClosedItem() === true,
    run: (application) => void application.workspaceStartupService.reopenClosedItem().catch(console.error),
  },
  // --- Creation -----------------------------------------------------------
  {
    id: 'global-create-note',
    title: 'New note',
    keywords: ['create', 'add', 'compose'],
    icon: 'add',
    shortcut: CREATE_NEW_NOTE_KEYBOARD_COMMAND,
    run: (application) => application.keyboardService.triggerCommand(CREATE_NEW_NOTE_KEYBOARD_COMMAND),
  },
  {
    id: 'global-create-tag',
    title: 'New topic or folder',
    keywords: ['create', 'add', 'folder'],
    icon: 'folder',
    shortcut: CREATE_NEW_TAG_COMMAND,
    run: (application) => application.keyboardService.triggerCommand(CREATE_NEW_TAG_COMMAND),
  },
  {
    id: 'global-create-note-current-tag',
    title: 'New note in current topic',
    keywords: ['create', 'add', 'tag', 'topic', 'folder', 'here'],
    icon: 'add-text',
    // createNewNote files the note under the currently selected regular tag (and
    // falls back to All Notes for smart views), so this is "new note here".
    run: (application) => void application.itemListController.createNewNote(undefined, undefined, 'editor', true),
  },
  {
    id: 'global-open-diary-entry',
    title: "Open today's diary entry",
    keywords: ['diary', 'journal', 'today', 'daily'],
    icon: 'pencil-off',
    run: (application) => void openOrCreateDiaryEntry(application),
  },

  // --- Navigation / search ------------------------------------------------
  {
    id: 'global-focus-search',
    title: 'Search notes',
    keywords: ['find', 'filter', 'focus'],
    icon: 'search',
    shortcut: SEARCH_KEYBOARD_COMMAND,
    run: (application) => application.keyboardService.triggerCommand(SEARCH_KEYBOARD_COMMAND),
  },
  {
    id: 'global-clear-search',
    title: 'Clear search filter',
    keywords: ['reset', 'cancel', 'find', 'filter'],
    icon: 'clear-circle-filled',
    run: (application) => application.itemListController.clearFilterText(),
  },
  {
    id: 'global-go-home',
    title: 'Go to all notes',
    keywords: ['home', 'navigate'],
    icon: 'notes',
    run: (application) => void application.navigationController.selectHomeNavigationView(),
  },
  // 'global-go-files' (which selected the Files smart view) is intentionally absent:
  // it duplicated 'global-open-files' below, which opens the Files tab. Two palette
  // entries named for the same thing landed the user in two different file UIs.
  {
    id: 'global-open-constellation',
    title: 'Open constellation graph',
    keywords: ['graph', 'stars', 'links', 'visualize'],
    icon: 'asterisk',
    run: () => openOrFocusConstellationWindow(),
  },

  // --- Views (aggregate / dashboard panes) --------------------------------
  {
    id: 'global-open-dashboard',
    title: 'Open Dashboard',
    keywords: ['view', 'overview', 'summary', 'home'],
    icon: 'dashboard',
    run: openAppPaneTab(AppPaneId.Dashboard),
  },
  {
    id: 'global-open-reminders',
    title: 'Open Reminders',
    keywords: ['view', 'alerts', 'due', 'notifications'],
    icon: 'clock',
    run: openAppPaneTab(AppPaneId.Reminders),
  },
  {
    id: 'global-open-calendar',
    title: 'Open Calendar',
    keywords: ['view', 'dates', 'schedule', 'agenda'],
    icon: 'history',
    run: openAppPaneTab(AppPaneId.Calendar),
  },
  {
    id: 'global-open-todos',
    title: 'Open Todos',
    keywords: ['view', 'tasks', 'checklist', 'to-do'],
    icon: 'tasks',
    run: openAppPaneTab(AppPaneId.Todos),
  },
  {
    id: 'global-open-files',
    title: 'Open Files',
    // 'navigate' / 'go to' carried over from the removed 'global-go-files' so the
    // palette still answers the same searches now that this is the only Files entry.
    keywords: ['attachments', 'gallery', 'uploads', 'documents', 'navigate', 'go to'],
    icon: 'attachment-file',
    run: openAppPaneTab(AppPaneId.Files),
  },

  // --- Editor -------------------------------------------------------------
  {
    id: 'global-change-editor',
    title: 'Change note type / editor',
    keywords: ['switch', 'editor', 'super', 'markdown', 'plain'],
    icon: 'dashboard',
    shortcut: CHANGE_EDITOR_COMMAND,
    run: (application) => application.keyboardService.triggerCommand(CHANGE_EDITOR_COMMAND),
  },

  // --- Appearance ---------------------------------------------------------
  {
    id: 'global-toggle-dark-mode',
    title: 'Toggle dark mode',
    keywords: ['theme', 'appearance', 'light'],
    icon: 'themes',
    shortcut: TOGGLE_DARK_MODE_COMMAND,
    run: (application) => application.keyboardService.triggerCommand(TOGGLE_DARK_MODE_COMMAND),
  },
  {
    id: 'global-open-appearance',
    title: 'Open Appearance preferences',
    keywords: ['theme', 'settings', 'font', 'editor width'],
    icon: 'themes',
    run: openPreferencesPane('appearance'),
  },

  // --- Preferences (deep links) ------------------------------------------
  {
    id: 'global-open-preferences',
    title: 'Open Preferences',
    keywords: ['settings', 'options', 'config'],
    icon: 'settings',
    shortcut: OPEN_PREFERENCES_COMMAND,
    run: (application) => application.openPreferences(),
  },
  {
    id: 'global-open-pref-general',
    title: 'Open General preferences',
    keywords: ['settings', 'account', 'defaults', 'language'],
    icon: 'settings',
    run: openPreferencesPane('general'),
  },
  {
    id: 'global-open-pref-account',
    title: 'Open Account preferences',
    keywords: ['settings', 'subscription', 'email', 'profile', 'sign'],
    icon: 'account-circle',
    run: openPreferencesPane('account'),
  },
  {
    id: 'global-open-pref-security',
    title: 'Open Security preferences',
    keywords: ['settings', 'passcode', 'encryption', 'protections'],
    icon: 'security',
    run: openPreferencesPane('security'),
  },
  {
    id: 'global-open-pref-backups',
    title: 'Open Backups preferences',
    keywords: ['settings', 'export', 'data'],
    icon: 'restore',
    run: openPreferencesPane('backups'),
  },
  {
    id: 'global-open-pref-assistant',
    title: 'Open Assistant preferences',
    keywords: ['settings', 'ai', 'narration'],
    icon: 'dashboard',
    run: openPreferencesPane('assistant'),
  },
  {
    id: 'global-open-pref-accessibility',
    title: 'Open Accessibility preferences',
    keywords: ['settings', 'spellcheck', 'a11y'],
    icon: 'accessibility',
    run: openPreferencesPane('accessibility'),
  },
  {
    id: 'global-open-pref-conflicts',
    title: 'Open Sync Conflicts',
    keywords: ['settings', 'sync', 'duplicate', 'resolve'],
    icon: 'sync',
    // Sync conflicts now live as a section within the unified Sync pane.
    run: openPreferencesPane('sync'),
  },
  {
    id: 'global-open-pref-achievements',
    title: 'Open Achievements',
    keywords: ['settings', 'badges', 'progress', 'stats', 'gamification'],
    icon: 'star',
    run: openPreferencesPane('achievements'),
  },
  {
    id: 'global-open-pref-shortcuts',
    title: 'Open Keyboard Shortcuts preferences',
    keywords: ['settings', 'keys', 'hotkeys', 'bindings'],
    icon: 'keyboard',
    run: openPreferencesPane('shortcuts'),
  },

  // --- Import / Export ----------------------------------------------------
  {
    id: 'global-open-import',
    title: 'Import data…',
    keywords: ['upload', 'csv', 'evernote', 'google keep', 'backup', 'restore'],
    icon: 'upload',
    run: (application) => application.importModalController.setIsVisible(true),
  },
  {
    id: 'global-open-export',
    title: 'Export data…',
    keywords: ['download', 'backup', 'save', 'decrypted', 'encrypted'],
    icon: 'download',
    run: (application) => application.exportModalController.setIsVisible(true),
  },

  // --- Sync ---------------------------------------------------------------
  {
    id: 'global-sync-now',
    title: 'Sync now',
    keywords: ['sync', 'refresh', 'push', 'pull', 'manual', 'update'],
    icon: 'sync',
    // Explicit user-initiated sync. Always runs, even when Manual sync mode is on.
    run: (application) => {
      achievements.increment(METRICS.manualSyncTotal)
      void application.sync.sync({ isUserInitiated: true })
    },
  },
  {
    id: 'global-open-pref-sync',
    title: 'Open Sync preferences',
    keywords: ['settings', 'manual', 'local-only', 'selective'],
    icon: 'sync',
    run: openPreferencesPane('sync'),
  },

  // --- Maintenance / security --------------------------------------------
  {
    id: 'global-empty-trash',
    title: 'Empty trash',
    keywords: ['delete', 'clear', 'permanently'],
    icon: 'trash',
    run: (application) => void application.notesController.emptyTrash(),
  },
  {
    id: 'global-lock-application',
    title: 'Lock application',
    keywords: ['passcode', 'secure', 'sign out screen'],
    icon: 'lock',
    isAvailable: (application) => application.hasPasscode(),
    run: (application) => void application.lock(),
  },

  // --- Help ---------------------------------------------------------------
  {
    id: 'global-keyboard-shortcuts',
    title: 'Show keyboard shortcuts',
    keywords: ['help', 'keys', 'hotkeys', 'bindings'],
    icon: 'keyboard',
    shortcut: TOGGLE_KEYBOARD_SHORTCUTS_MODAL,
    run: (application) => application.keyboardService.triggerCommand(TOGGLE_KEYBOARD_SHORTCUTS_MODAL),
  },
]

/**
 * Register every available global command with the application's CommandService
 * so it appears in the palette (searchable, recents-tracked). Returns a
 * disposer that unregisters all of them.
 */
export function registerGlobalCommands(application: WebApplication): () => void {
  const disposers: Array<() => void> = []
  for (const command of GLOBAL_COMMANDS) {
    if (command.isAvailable && !command.isAvailable(application)) {
      continue
    }
    disposers.push(
      application.commands.add(
        command.id,
        command.title,
        () => command.run(application),
        command.icon,
        command.shortcut,
      ),
    )
  }
  return () => disposers.forEach((dispose) => dispose())
}
