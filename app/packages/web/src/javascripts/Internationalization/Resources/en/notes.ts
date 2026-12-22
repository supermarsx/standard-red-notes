/**
 * English strings for the notes surface (note list, note view chrome, note
 * context menus, status indicators, item actions). Source of truth: other
 * locales fall back to these until translated.
 */
import templatesView from './templatesView'
import notesAndFolders from './notesAndFolders'
import topicContextMenu from './topicContextMenu'
import trashActions from './trashActions'
import autoVaultRules from './autoVaultRules'
import bulkOrganizer from './bulkOrganizer'
import audioRecorder from './audioRecorder'
import noteTopics from './noteTopics'
import { noteTypeGroups } from './noteTypeGroups'
import noteTypePickerDetails from './noteTypePickerDetails'
import flashcards from './flashcards'
import researchLibrary from './researchLibrary'
import smartViewBuilder from './smartViewBuilder'
import linkedItems from './linkedItems'
import reviewRibbon from './reviewRibbon'
import splitNote from './splitNote'
import narration from './narration'
import githubPublish from './githubPublish'
import quickActions from './quickActions'
import sandboxEditor from './sandboxEditor'
import clipper from './clipper'
import autoOrganizeUi from './autoOrganizeUi'

const notes = {
  sharedTextNoteCreated: 'Created a note from shared text.',
  noteCreatedNotice: 'New note created.',
  numberedNewNoteTitle: 'Note {{number, number}}',
  contentListSearchResults: 'Search results ({{total, number}})',
  contentListExcludePinned: 'Excluding pinned',
  contentListExcludeProtected: 'Excluding protected',
  contentListExcludePinnedAndProtected: 'Excluding pinned and protected',
  noteRegionLabel: 'Note',
  ...templatesView,
  ...notesAndFolders,
  ...topicContextMenu,
  ...trashActions,
  ...autoVaultRules,
  ...bulkOrganizer,
  ...audioRecorder,
  ...noteTopics,
  ...noteTypeGroups,
  ...noteTypePickerDetails,
  ...flashcards,
  ...researchLibrary,
  ...smartViewBuilder,
  ...linkedItems,
  ...reviewRibbon,
  ...splitNote,
  ...narration,
  ...githubPublish,
  ...quickActions,
  ...sandboxEditor,
  ...clipper,
  ...autoOrganizeUi,
  // ContentListView
  explorerItems_one: '{{count, number}} item',
  explorerItems_other: '{{count, number}} items',
  explorerCompact: 'Compact',
  explorerStandard: 'Standard',
  explorerSelect: 'Select',
  notesAndFiles: 'Notes & Files',
  selectAllItems: 'Select all items',
  selectedCount: '{{count, number}} selected',
  cancelMultipleSelection: 'Cancel multiple selection',
  noFilesInFolder: 'No files in this folder.',
  noItems: 'No items.',
  legacyEditorBadge: 'Legacy',
  searchingNotes: 'Searching notes…',
  researchBibliography: 'Bibliography',
  researchCitation: 'Citation',
  researchBibliographyCount_one: '{{count, number}} reference in the current results',
  researchBibliographyCount_other: '{{count, number}} references in the current results',
  researchCitationStyle: 'Citation style',
  researchCitationStyleEdition: '{{name}} (edition {{edition, number}})',
  researchCitationStyleVariant_annotated: 'annotated bibliography',
  researchCitationStyleVariant_authorDate: 'author–date',
  researchCitationStyleVariant_notesBibliography: 'notes and bibliography',
  researchCitationStyleVariant_notes: 'notes',
  researchCitationStyleVariant_citationSequence: 'citation sequence',
  researchCitationStyleVariant_citationName: 'citation–name',
  researchCitationStyleVariant_nameYear: 'name–year',
  researchCitationStyleVariant_numeric: 'numeric',
  researchCitationFormat: 'Output',
  researchReferenceEntry: 'Reference entry',
  researchInTextOrNote: 'In-text citation or note',
  researchLocatorType: 'Locator type',
  researchLocator: 'Location, e.g. 42–44',
  researchLocator_page: 'Page',
  researchLocator_chapter: 'Chapter',
  researchLocator_section: 'Section',
  researchLocator_paragraph: 'Paragraph',
  researchCitationError: 'Could not format the references in this style.',
  researchCitationLoading: 'Loading citation styles…',
  researchNoCitation: 'No references to format.',
  researchCopyBibliography: 'Copy bibliography',
  researchCopyCitation: 'Copy citation',
  researchDownloadText: 'Download text',
  researchDownloadHtml: 'Download formatted HTML',
  researchCitationCopied: 'Copied to clipboard.',
  researchCitationCopyError: 'Could not access the clipboard.',
  revisionsGroup: 'Revisions',
  openRevisionHistory: 'Revision history',
  compareNoteChanges: 'Compare changes',
  diffAdded: 'added',
  diffRemoved: 'removed',
  diffShowChanges: 'Show changed sections',
  diffShowAll: 'Show all lines',
  diffShowMore: 'Show more lines',
  diffSplit: 'Split',
  diffUnified: 'Unified',
  diffNoChanges: 'No differences between these revisions.',
  diffNonTextChanges: 'Formatting or embedded content changed. The visible text is identical.',
  diffCompare: 'Compare',
  diffComparing: 'Comparing',
  diffCompareWith: 'Compare with',
  diffSelectedRevision: 'Selected revision',
  diffPreviousRevision: 'Previous revision',
  diffCurrentNote: 'Current note',
  diffNoRevisionSelected: 'No revision selected',
  diffPreviousUnavailable: 'No previous revision available to compare.',
  diffCurrentUnavailable: 'The current note is unavailable.',
  loadingRevisionHistory: 'Loading revision history',
  loadingRevision: 'Loading revision',
  loadingRevisionComparison: 'Loading comparison',
  loading: 'Loading...',
  uploadFileWithShortcut: 'Upload file {{shortcut}}',
  createNoteInTopicWithShortcut: 'Create a new note in the selected topic {{shortcut}}',
  dropFilesToUpload: 'Drop your files to upload and link them to topic "{{title}}"',

  // EmptyFilesView
  noFilesYet: "You don't have any files yet",
  filesAttachedAppearHere:
    'Files attached to your notes appear here. You can also upload files directly from this page.',
  uploadFiles: 'Upload files',

  // ContentListHeader
  syncing: 'Syncing...',
  loadingItemsProgress: 'Loading {{current}}/{{total}} items...',
  potentiallyOutOfSync: 'Potentially Out of Sync',
  syncResolutionTitle: 'Out of sync',
  syncResolutionMismatch:
    'The data in this session may differ from the server. Automatic recovery could not reconcile the differences.',
  syncResolutionRestart: 'Restart the app',
  syncResolutionRestartDescription: 'Close the app and reopen it. This may resolve the issue.',
  syncResolutionSignInAgain: 'Sign out and back in',
  syncResolutionSignInAgainDescription:
    'Download a backup first. Then sign out and sign back in to sync with the server again.',
  openDisplayOptionsMenu: 'Open display options menu',
  displayOptionsMenu: 'Display options menu',
  displayOptions: 'Display options',
  expandTopicsPanel: 'Expand topics panel',
  collapseNotesPanel: 'Collapse notes panel',
  expandNotesPanel: 'Expand notes panel',

  // AddItemMenuButton
  addItem: 'Add item',
  uploadFolder: 'Upload folder',
  takePhoto: 'Take photo',
  recordVideo: 'Record video',

  // SearchButton
  searchPlaceholder: 'Search...',

  // DisplayOptionsMenu
  notesListOptionsMenu: 'Notes list options menu',
  preferencesFor: 'Preferences for',
  global: 'Global',
  reset: 'Reset',
  upgradeForPerTopicPreferences: 'Upgrade for per-topic preferences',
  perTopicPreferencesMessageWithDaily:
    'Create powerful workflows and organizational layouts with per-topic display preferences and the all-new Daily Notebook calendar layout.',
  perTopicPreferencesMessage:
    'Create powerful workflows and organizational layouts with per-topic display preferences.',
  sortBy: 'Sort by',
  relevanceBestMatch: 'Relevance (best match)',
  dateModified: 'Date modified',
  creationDate: 'Creation date',
  title: 'Title',
  customDragToReorder: 'Custom (drag to reorder)',
  view: 'View',
  showNotePreview: 'Show note preview',
  showDate: 'Show date',
  showTags: 'Show tags',
  showIcon: 'Show icon',
  other: 'Other',
  showPinned: 'Show pinned',
  showProtected: 'Show protected',
  showArchived: 'Show archived',
  showTrashed: 'Show trashed',
  dailyNotebook: 'Daily Notebook',
  labs: 'Labs',
  dailyNotebookDescription: 'Capture new notes daily with a calendar-based layout',
  tableView: 'Table view',
  tableViewDescription: 'Display the notes and files in the current tag in a table layout',
  newNoteDefaults: 'New note defaults',

  // NewNotePreferences
  noteType: 'Note Type',
  selectDefaultNoteType: 'Select the default note type',
  titleFormat: 'Title Format',
  selectTitleFormat: 'Select the format for the note title',
  customFormatPlaceholder: 'e.g. YYYY-MM-DD',
  preview: 'Preview: ',
  useBracketsToEscape: '. Use ',
  toEscapeFormatting: ' to escape formatting.',

  // ListItemMetadata
  protected: 'Protected',
  modified: 'Modified',
  now: 'Now',

  // ListItemFlagIcons
  editingDisabled: 'Editing Disabled',
  trashed: 'Trashed',
  archived: 'Archived',
  files: 'Files',
  starred: 'Starred',
  fileBackedUpLocally: 'File is backed up locally',

  // ListItemConflictIndicator
  conflictedCopy: 'Conflicted Copy',

  // FilesFolderBar
  allFiles: 'All Files',
  noFolder: 'No folder',
  folderNamePlaceholder: 'Folder name',
  createNewFolder: 'Create a new folder',
  newFolder: 'New folder',

  // DailyContentList
  currentStreak: 'Current Streak',
  dayWithCount_one: 'Day',
  dayWithCount_other: 'Days',
}

export default notes
