import { VectorIconNameOrEmoji } from '@standardrednotes/snjs'
import { AppPaneId } from '@/Components/Panes/AppPaneMetadata'

/**
 * Standard Red Notes: a view tab is a full-column "pane" view (Home, Dashboard,
 * Reminders, Calendar, Todos, Research) surfaced as a TAB in the editor tab bar
 * instead of taking over the whole window as a column. The `id` is the pane id
 * string so a given pane can only have a single tab open at once.
 */
export const SETTINGS_TAB_ID = 'workspace-settings'

export type ViewTab =
  | {
      id: typeof SETTINGS_TAB_ID
      kind: 'settings'
      title: string
      icon: VectorIconNameOrEmoji
    }
  | {
      id: string
      kind: 'pane'
      paneId: AppPaneId
      title: string
      icon: VectorIconNameOrEmoji
    }
  | {
      id: string
      kind: 'conflict'
      noteUuid: string
      title: string
      icon: VectorIconNameOrEmoji
    }
  | {
      /**
       * Standard Red Notes: an empty placeholder tab (no note/file/pane yet). Opened
       * by the tab-bar "+" when the user has set the new-tab behavior to "empty". It
       * renders an EmptyTabView from which a note can be created in place.
       */
      id: string
      kind: 'empty'
      title: string
      icon: VectorIconNameOrEmoji
    }

/**
 * Whether the active view tab rebinds the create shortcut to its own action.
 *
 * The Files tab binds it to "upload file", the way the Files smart view did before
 * that surface replaced it. The notes list (ContentListView) stays mounted beside
 * the tab surface and binds the same command to "create new note", so it must stand
 * down while such a tab is active: KeyboardService keeps handlers in a Set and would
 * fire both, creating a note *and* opening the file picker, and CommandService keys
 * the palette entry by command id so whichever registered last would win.
 *
 * Any future tab that binds the create shortcut belongs in this predicate.
 */
export const viewTabOwnsCreateShortcut = (tab: ViewTab | undefined): boolean =>
  tab?.kind === 'pane' && tab.paneId === AppPaneId.Files

/**
 * The panes that are surfaced as tabs. Each entry's icon matches the icon that
 * pane's sidebar SectionButton already uses.
 */
export const TABBABLE_PANES: { paneId: AppPaneId; title: string; labelKey: string; icon: VectorIconNameOrEmoji }[] = [
  { paneId: AppPaneId.Assistant, title: 'Assistant', labelKey: 'settings:assistant', icon: 'assistant' },
  { paneId: AppPaneId.NotesExplorer, title: 'Notes', labelKey: 'navigation:notes', icon: 'notes' },
  { paneId: AppPaneId.Home, title: 'Home', labelKey: 'settings:home', icon: 'window' },
  { paneId: AppPaneId.Dashboard, title: 'Dashboard', labelKey: 'navigation:dashboard', icon: 'dashboard' },
  { paneId: AppPaneId.Reminders, title: 'Reminders', labelKey: 'settings:reminders', icon: 'clock' },
  { paneId: AppPaneId.Calendar, title: 'Calendar', labelKey: 'settings:calendar', icon: 'history' },
  { paneId: AppPaneId.Todos, title: 'Todos', labelKey: 'settings:todos', icon: 'list-check' },
  { paneId: AppPaneId.Research, title: 'Research', labelKey: 'settings:research', icon: 'toc' },
  { paneId: AppPaneId.Bookmarks, title: 'Bookmarks', labelKey: 'settings:bookmarks', icon: 'pin' },
  { paneId: AppPaneId.Templates, title: 'Templates', labelKey: 'settings:templates', icon: 'copy' },
  { paneId: AppPaneId.Constellation, title: 'Constellation', labelKey: 'settings:constellation', icon: 'star-filled' },
  { paneId: AppPaneId.Notifications, title: 'Notifications', labelKey: 'settings:notifications', icon: 'info' },
  { paneId: AppPaneId.Files, title: 'Files', labelKey: 'navigation:files', icon: 'attachment-file' },
  { paneId: AppPaneId.Workflows, title: 'Workflows', labelKey: 'settings:workflows', icon: 'tune' },
]
