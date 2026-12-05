import en from './en'

// Shared wording inherits the US source catalog. This catalog overrides UK spelling and terminology.
const enGB: typeof en = {
  ...en,
  common: {
    ...en.common,
    moveToTrash: 'Move to Bin',
  },
  navigation: {
    ...en.navigation,
    trash: 'Bin',
    favorites: 'Favourites',
  },
  editor: {
    ...en.editor,
    checklistMonthEndHelp:
      'A month-end deadline keeps its original day where possible: 31 January becomes 28 February, then 31 March. A subtask that repeats on its parent’s schedule keeps its own original day.',
    tocColors: 'Contents colours',
    tocTitleColor: 'Title colour',
    tocSubtitleColor: 'Subtitle colour',
    tocEntryColor: 'Entry colour',
    tocTypographyColors: 'Typography and colours',
    checklistTotalRecognize: 'Recognise amounts',
    checklistTotalHelp:
      'Currencies are totalled separately. Ordinary quantities and dates are ignored. Per-person checklists use your completion marks.',
    layoutBand_header_autoColor: 'Use automatic header colour',
    layoutBand_footer_autoColor: 'Use automatic footer colour',
    contextSummarizeAI: 'Summarise with AI',
    watermarkColor: 'Colour',
    watermarkAutomaticColor: 'Automatic colour',
    watermarkTopCenter: 'Top centre',
    watermarkCenter: 'Centre',
    watermarkBottomCenter: 'Bottom centre',
    columnsWideCenter: 'Wide centre column',
    ribbonCustomize: 'Customise toolbar',
    assistantEmptyChat: 'Ask the assistant to find, summarise, create, or organise your notes.',
    assistantTrashChat: 'Move chat to bin',
    assistantEmptyTrashAndHistory: 'Empty bin and clean deleted history',
    assistantTrashSelected: 'Move selected to bin',
    assistantMoveToTrash: 'Move to bin:',
    assistantEmptyTrash: 'Bin is empty.',
    assistantSummarizingEvidence: 'Summarising evidence',
    assistantTrashCount: 'Bin ({{count}})',
    assistantHistoryStorageSummary: 'Storage · {{active}} chats · {{trashed}} binned · {{used}}% of chat budget',
    assistantHistoryStorageLimits:
      '{{active}} / {{chatLimit}} active chat slots; {{transcriptRecords}} active transcript records; writer record cap {{recordLimit}}; up to {{writers}} writers per chat; single-record limit {{unitLimit}} serialised units.',
    assistantHistoryStorageUsage:
      '{{active}} / {{limit}} active serialised units; {{retained}} total retained units; {{trashed}} binned units; {{deleted}} deleted units; {{transcripts}} transcript records; {{lifecycle}} lifecycle markers; {{deletedChats}} deleted chat markers; {{residual}} retained deleted records; {{unreadable}} unreadable records.',
    assistantHistoryStorageHelp:
      'Hidden chats still use storage. Binned chats can be restored for {{days}} days, then are permanently deleted. Small deletion markers remain to prevent stale devices restoring deleted chats. Bin and deleted records do not count toward active chat limits. Restoring a chat requires room in the active budget. Expired bin is cleaned when the Assistant opens and periodically while it is running. Serialised units count JSON UTF-16 code units before encryption, not device disk space.',
    layoutBand_header_color: 'Header colour',
    layoutBand_footer_color: 'Footer colour',
    layoutBandAlign_center: 'Centre',
    textColor: 'Text colour',
    highlightColor: 'Highlight colour',
    alignCenter: 'Align centre',
    centerAlign: 'Centre align',
    customizeToolbar: 'Customise toolbar',
    textColorSwatch: 'Text colour {{color}}',
    highlightColorSwatch: 'Highlight colour {{color}}',
  },
  notes: {
    ...en.notes,
    organize: 'Organise',
    organizeNoteAI: 'Auto-organise note (AI)',
    organizeAllAI: 'Auto-organise all notes (AI)',
    emptyTrash: 'Empty Bin',
    trashNoteCount_one: '{{count}} note in Bin',
    trashNoteCount_other: '{{count}} notes in Bin',
    backgroundColor: 'Background colour',
    noteBackground: 'Note background colour',
    noteTextColor: 'Note text colour',
    colorLabel: 'Colour',
    noColor: 'No colour',
    applyPalette: 'Apply {{name}} colours',
    paletteGray: 'Grey',
    perTopicPreferencesMessageWithDaily:
      'Create powerful workflows and organisational layouts with per-topic display preferences and the all-new Daily Notebook calendar layout.',
    perTopicPreferencesMessage:
      'Create powerful workflows and organisational layouts with per-topic display preferences.',
    showTrashed: 'Show binned',
    trashed: 'Binned',
  },
  files: {
    ...en.files,
    noFilesMatchQuery: 'No files match ‘{{query}}’.',
    centerAlign: 'Centre align',
  },
  search: {
    ...en.search,
    trashed: 'Binned',
    flagTrashed: 'Binned',
  },
  auth: {
    ...en.auth,
    protectedItemNotice: 'This item is protected. Please authorise first.',
  },
  sharing: {
    ...en.sharing,
    accessLoadFailed: 'Could not load sharing access. Reopen this dialogue to try again.',
  },
  settings: {
    ...en.settings,
    adminRegistrationTab: 'Registration & sign-ups',
    adminRegistrationDisable: 'Disable new sign-ups',
    adminRegistrationEnvironmentBlocked: 'The environment setting is enabled and blocks sign-ups.',
    adminPanelHelp:
      'Manage users’ access to AI features and control whether new sign-ups are allowed. The server verifies your admin role for every action.',
    adminProfilesProfilesDescription:
      'Define assistant behaviour and choose either an embedded provider connection or a reusable backend profile. One assistant profile is the default. API keys are write-only. Changes here save as a set — click Save profiles to persist.',
    commandPaletteSearch: 'Search notes, files and commands…',
    'commandTitle_global-open-diary-entry': 'Open today’s diary entry',
    'commandTitle_global-empty-trash': 'Empty bin',
    syncSelectivePreUpload:
      'Choose which notes stay local before the first upload. Previously synchronised notes may already have an encrypted copy on the server.',
    'syncTransportReason_save-refused':
      'The gateway refused a save before executing it (not authorised, read-only, content limit or not ready). That save went over HTTP and the socket stayed up; saves use HTTP for a backoff window before the socket is tried again.',
    conflictKeepTrashConfirmation: 'Only the selected versions will be kept. The other versions will move to the bin.',
    conflictKeepAndTrash: 'Keep selected and move others to the bin',
    conflictTrashOthers: 'Move others to the bin',
    conflictTrashRecovered: 'Move recovered note to Bin',
    conflictTrashedRecovered: 'Recovered note moved to Bin.',
    conflictMergeTrashHelp:
      'The first line is the title. The original keeps its tags and attachments. After the merged note saves, the conflict copy goes to Bin.',
    conflictConsolidateIdentical_one: 'Move {{count}} identical copy to Bin',
    conflictConsolidateIdentical_other: 'Move {{count}} identical copies to Bin',
    conflictConsolidated: 'Identical copies moved to Bin.',
    syncDiagConflictUnknown: 'The request was rejected as a conflict. The server provided no recognised reason.',
    importPlanUndoConfirm:
      'Move the imported notes and attachments to Bin and remove the topics created by this import?',
    importPlanUndoDone: 'Import undone. Imported notes and attachments are in Bin.',
    updateSourceInvalid: 'The configured update source returned an unrecognised response.',
    'syncDiagEvent_storage-ready': 'App storage initialised',
    organizeFoldersTopics: 'Organise folders & tags',
    editingBehavior: 'Editing behaviour',
    brandingDescription: 'Customise this deployment’s web identity for light and dark mode.',
    brandingAccent: 'Accent colour',
    brandingAssetHelp:
      'Use an HTTPS image URL or a path starting with /. For the installed web app, use a square 512 px PNG or a scalable SVG. Enter colours as #RRGGBB. Blank fields use the default branding.',
    brandingSaveError: 'Could not save branding. Check the image URLs and accent colours and try again.',
  },
  tooltips: {
    ...en.tooltips,
    'clear bar color': 'clear bar colour',
    'clear column color': 'clear column colour',
    'customize home': 'customise home',
    'minimize to bubble': 'minimise to bubble',
    'pick a custom bar color': 'pick a custom bar colour',
    'pick a custom column color': 'pick a custom column colour',
    'set color': 'set colour',
    'set column color': 'set column colour',
    'move chat to trash': 'move chat to bin',
  },
}

export default enGB
