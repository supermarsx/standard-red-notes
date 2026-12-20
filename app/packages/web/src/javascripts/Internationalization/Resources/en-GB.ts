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
    checklistPanelOrganization: 'Checklist organisation',
    listMarker_tickbox: 'Tickbox',
    symbolCategory_math: 'Maths',
    assistantDenyNoteLocked: 'This note is locked, incomplete, or no longer authorised for assistant changes.',
    assistantDenyTagLocked: 'This tag is locked, incomplete, or no longer authorised for assistant changes.',
    assistantDenyNoteUnauthorized: 'The assistant is not authorised to access that note.',
    assistantDenyTagUnauthorized: 'The assistant is not authorised to access that tag.',
    assistantRuntimeStepsHelp:
      'Maximum number of model turns before the agent stops and summarises. Default: {{defaultSteps, number}}. Maximum: {{maxSteps, number}}.',
    tableFilterUnknownOperator:
      'A column filter was skipped because this version does not recognise the filter operator “{{operator}}”.',
    tableWidthUnrecognized:
      'This table has a saved width setting this version does not recognise. It is showing as “{{method}}” until you choose one.',
    tableColumnWidthUnrecognized:
      'This column has a saved width this version does not recognise, so no width is being applied to it.',
    tableHeadersUnrecognized:
      'This table has a saved header setting this version does not recognise, so headers are shown as differentiated.',
    searchMinimize: 'Minimise to bubble',
    mapSetColor: 'Set colour to {{color}}',
    mapClearColor: 'Clear {{color}} colour',
    mermaidUiAlign_center: 'Align centre',
    mermaidUiCustomise: 'Customise',
    mermaidUiCustomiseAction: 'Customise…',
    mermaidUiCustomiseField: 'Customise the diagram',
    mermaidUiCustomiseTitle: 'Customise diagram',
    'mermaidUiTheme_redux-color': 'Redux colour',
    'mermaidUiTheme_redux-dark-color': 'Redux dark colour',
    mermaidUiPresetHelp_sketch: 'Hand-drawn strokes, in the app’s colours.',
    mermaidUiPresetHelp_monochrome: 'Mermaid’s neutral theme: greys on a white page.',
    timelineNoteSetColor: 'Set colour to {{color}}',
    timelineNoteClearColor: 'Clear {{color}} colour',
    timelineBlockCustomColor: 'Custom bar colour',
    timelineBlockClearColor: 'Clear bar colour',
    canvasNoteSetColor: 'Set colour to {{color}}',
    canvasNoteClearColor: 'Clear {{color}} colour',
    kanbanEmptyHelp: 'Add a column to start organising cards.',
    kanbanSetColumnColor: 'Set column colour to {{color}}',
    kanbanCustomColumnColor: 'Pick a custom column colour',
    kanbanClearColumnColor: 'Clear column colour',
    styleEditorSwatch: 'Choose colour for {{field}}',
    styleEditorBorderColor: 'Border colour',
    styleEditorMarkerColor: 'Marker colour',
    styleEditorEmphasisSample: 'Emphasised text',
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
    assistantHistoryConfirmMove:
      'Move the selected conversations to the bin? Selected conversations: {{count, number}}. Any running replies will stop. Messages remain encrypted and can be restored for {{days, number}} days before permanent deletion. You can empty the bin earlier to reclaim space.',
    assistantHistoryConfirmEmpty:
      'Permanently delete every conversation in the bin and remove any retained transcripts from already deleted chats? This cannot be undone. Small deletion markers remain to prevent stale devices from restoring deleted chats.',
    assistantHistoryConfirmPurge:
      'Permanently delete the selected conversations in the bin and their messages? Selected conversations: {{count, number}}. This cannot be undone.',
    assistantHistoryMoveTitle: 'Move chats to the bin?',
    assistantHistoryMoveAction: 'Move to bin',
    assistantEmptyTrashAndHistory: 'Empty bin and clean deleted history',
    assistantTrashSelected: 'Move selected to bin',
    assistantMoveToTrash: 'Move to bin:',
    assistantEmptyTrash: 'Bin is empty.',
    assistantSummarizingEvidence: 'Summarising evidence',
    assistantToolTrashNote: 'Moving a note to the bin',
    assistantToolRestoreNote: 'Restoring a note from the bin',
    assistantToolDetailAddTag: 'Organising the selected note.',
    assistantToolDetailRemoveTag: 'Updating the selected note’s organisation.',
    assistantFieldIncludeTrashed: 'Include notes in the bin',
    assistantTransportRequestCancelled: 'Assistant request was cancelled.',
    assistantReportSaveErrorInterrupted:
      'The account changed or saving was cancelled. Try again in the current account.',
    assistantStorageChatTrashed: 'This chat is in the bin. Restore it before continuing.',
    assistantStorageChatLimit: 'The active chat limit has been reached. Move an older chat to the bin to free a slot.',
    assistantWorkspaceCleanupFailed: 'Automatic chat bin cleanup could not complete. {{detail}}',
    assistantResearchErrorCancelledOrAccount:
      'Research stopped because it was cancelled or the active account changed.',
    assistantTrashCount: 'Bin ({{count, number}})',
    assistantHistoryStorageSummary:
      'Storage · {{active}} active chats · {{trashed}} in the bin · {{used}} of the storage limit used',
    assistantHistoryStorageLimits:
      'Active chats: {{active}} of {{chatLimit}}. Active transcript records: {{transcriptRecords}}. Writer record limit: {{recordLimit}}. Up to {{writers}} writers per chat. Limit per record: {{unitLimit}} serialised units.',
    assistantHistoryStorageUsage:
      'Active serialised units: {{active}} of {{limit}}. Total retained units: {{retained}}, including {{trashed}} in the bin and {{deleted}} for deleted chats. Transcript records: {{transcripts}}. Status markers: {{lifecycle}}. Deletion markers: {{deletedChats}}. Records retained after deletion: {{residual}}. Unreadable records: {{unreadable}}.',
    assistantHistoryStorageHelp:
      'Hidden chats still use storage. You can restore chats from the bin for {{days}} days. After that, they are permanently deleted. Small deletion markers prevent devices with older sync data from restoring deleted chats. The bin and deleted records are excluded from active chat limits. Restoring a chat requires room within those limits. Expired items are removed when the Assistant opens and periodically during use. Serialised units count JSON UTF-16 code units before encryption. Disk space is measured separately.',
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
    splitNoteTrashWarning: 'The original note will be moved to the Bin.',
    smartViewHintTrashed: 'Whether the note is in the bin',
    smartViewOutsideTrash: 'Notes outside the bin containing “{{topic}}”',
    smartViewOutsideTrashHint: 'Find notes outside the bin whose text contains the given word.',
    noteTypePickerRichTextDescription: 'Format text, add tables and lists, or customise font sizes and colours.',
    noteTypePickerMarkdownMathDescription:
      'A split-pane Markdown editor with synchronised scrolling, LaTeX support, and syntax highlighting.',
    organize: 'Organise',
    organizeNoteAI: 'Auto-organise note (AI)',
    organizeAllAI: 'Auto-organise all notes (AI)',
    autoOrganizeTitle: 'Auto-organise note',
    autoOrganizeAllTitle: 'Auto-organise all notes',
    autoOrganizeConsentTitle: 'Auto-organise sends note content to an AI',
    autoOrganizeConsentApply:
      'Review the plan before applying it. Applying it can create folders and topics and add assignments. No notes go to the Bin or are deleted.',
    autoOrganizeMissingNote: 'No active note to organise.',
    autoOrganizeNoPlan: 'The AI didn’t return a usable organisation plan. Try generating again.',
    autoOrganizeEmptyNote: 'This note is empty. There is nothing to organise.',
    autoOrganizeEmptyLibrary: 'There are no notes to organise.',
    autoOrganizeApplied:
      'Notes organised: {{notes, number}}. Folder assignments: {{foldersAssigned, number}}. Topics added: {{tagsAdded, number}}.',
    autoOrganizeApplyErrorDetail: 'Could not organise notes: {{detail}}',
    autoOrganizeApplyError: 'Could not organise notes.',
    autoOrganizeCanceled: 'The assistant request was cancelled.',
    emptyTrash: 'Empty Bin',
    trashActionBar: 'Bin actions',
    trashActionFailed: 'The Bin action could not finish. The remaining items are still in the Bin.',
    trashActionPendingSave:
      'This note has unsaved changes. Reconnect or wait for collaboration to save them, then try moving the note to the Bin again.',
    trashActionMoveNamed: 'Move “{{name}}” to the Bin?',
    trashActionMoveOne: 'Move this note to the Bin?',
    trashActionMoveMany: 'Move the selected notes to the Bin?',
    trashActionEmptyConfirm: 'Permanently delete all notes and files in the Bin? Notes in the Bin: {{count, number}}.',
    trashActionMoveOutcome:
      'Notes moved to the Bin: {{succeeded, number}} of {{total, number}}. Failed: {{failed, number}}.',
    trashNoteCount_one: '{{count, number}} note in Bin',
    trashNoteCount_other: '{{count, number}} notes in Bin',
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
    signInCanceled: 'Sign-in was cancelled.',
    protectedItemNotice: 'This item is protected. Please authorise first.',
  },
  sharing: {
    ...en.sharing,
    collabSessionSetupNoteTrashed: 'Live collaboration is disabled for notes in the Bin.',
    collabSessionSetupNoteChangedDuringSync: 'The note changed while collaboration was synchronising.',
    collabSessionSetupKeyChangedDuringSync: 'The note encryption key changed while collaboration was synchronising.',
    collabSessionReconnectAuthorizationRejected:
      'The server rejected this note’s collaboration authorisation. Check note access before reconnecting.',
    collabSessionReconnectEditingDenied:
      'The server did not authorise live editing for this note. Check note access before reconnecting.',
    collabSessionReasonAuthorizationDenied:
      'The server did not authorise live editing for this note. Edit permission is required.',
    collabSessionReasonAuthorizationUnavailable:
      'Live collaboration authorisation is temporarily unavailable. It will retry automatically.',
    collabSessionReasonAuthorizationInvalid:
      'The collaboration gateway did not provide a valid encrypted room authorisation.',
    'collabSessionDenial-capability-invalid':
      'The collaboration gateway rejected the edit authorisation for this note. Edit permission is required.',
    'collabSessionDenial-capability-expired':
      'The collaboration authorisation expired. Checking current access and renewing the encrypted room.',
    'collabSessionDenial-policy': 'The server did not authorise an editor lease for this note.',
    overviewCancelled: 'Invite cancelled',
    accessLoadFailed: 'Could not load sharing access. Reopen this dialogue to try again.',
  },
  settings: {
    ...en.settings,
    'commandTitle_trash-current': 'Move selected notes to the Bin',
    encryptionCountDeleted: 'Notes in the bin: {{count, number}}',
    importBackupCancelled: 'Backup import cancelled.',
    purchaseIapFailed: 'Your purchase was cancelled or failed. Please try again.',
    adminFactorResetConfirm:
      'Reset all sign-in factors for {{email}}? This removes their authenticator, recovery codes and security keys, disables magic-link sign-in, revokes trusted devices and app passwords, and signs out every open session. They must sign in with their account password and enrol their factors again.',
    calendarEditorSetColor: 'Set colour to {{color}}',
    accountProfileOrganization: 'Organisation',
    homeWelcomeHelp:
      'Choose a note as your home page, or add cards that open your favourite notes, folders, and views.',
    homeCustomize: 'Customise home',
    homeCustomizeAction: 'Customise',
    homeMissingNote: 'Choose a home note in Customise home.',
    homeEmptyCards: 'Add note or topic cards in Customise home.',
    passkeyVerificationFailed: 'Passkey verification was cancelled or failed. Try again.',
    passkeyRegistrationFailed: 'Passkey registration was cancelled or failed.',
    codexPairInvalidStateOrCode: 'The pairing state or authorisation code is invalid.',
    codexPairCompleteFailed: 'Pairing could not be completed. Generate a new authorisation link and try again.',
    codexPairRedirect:
      'The default Codex client may allow redirects only to <loopback />. If it rejects the server redirect, paste the authorisation code in step 3.',
    codexPairGenerateHeading: 'Generate the authorisation link',
    codexPairGenerate: 'Generate authorisation link',
    codexPairOpenHeading: 'Open the link and authorise',
    codexPairOrigin:
      'Authorisation opens at <providerOrigin />. Verify the provider with your server operator before signing in or approving access.',
    codexPairFinishHelp:
      'If the redirect returned to this server, pairing completes automatically. Otherwise, paste the authorisation code shown after sign-in.',
    codexPairPaste: 'Paste authorisation code',
    codexPairBoundMismatch: 'The server did not bind the authorisation request to this subscription ID.',
    codexPairCodeMissing: 'Paste the authorisation code first.',
    codexPairTimeout:
      'Pairing timed out. Finish signing in to ChatGPT, then check pairing or paste the authorisation code.',
    assistantPairInvalid: 'The server did not return a valid authorisation URL. Check its pairing configuration.',
    assistantPairUnsafe: 'The server returned an unsafe authorisation URL.',
    achievementCategoryOrganization: 'Organising',
    ...{
      'achievementDescription_interior-decorator': 'Customise your appearance settings.',
    },
    appearanceColorScheme: 'Colour scheme',
    assistantActionOrganizeChecklist: 'Organise checklist',
    assistantActionCategorizeTasks: 'Categorise items',
    assistantPromptSummarize: 'Summarise the following text concisely.',
    assistantPromptOrganize:
      'Organise the following text for clarity using a logical structure. Preserve every fact and, for checklist content, preserve the original row order.',
    assistantPromptOrganizeChecklist:
      'Suggest a clearer order for these checklist items. Preserve completion state, dates, recurrence, priorities, pins, per-person ticks, comments, and task identities. Explain the proposed organisation and show changes for review before applying anything.',
    customThemeAccentColor: 'Accent colour',
    customThemeTextHelp: 'Primary text colour',
    customThemesHelp: 'Choose an accent colour and other colours to create a theme. Changes apply immediately.',
    assistantModelCoachText:
      'An encouraging writing coach. Explain patiently in plain language, recognise progress and offer constructive suggestions.',
    adminIntegrationWorkflowsOverview:
      'Standard Red Notes publishes a link. n8n runs on a separate hostname and manages authentication, authorisation, project isolation, and credentials. Enabling this setting neither creates an n8n account nor grants access to n8n.',
    adminSignupPolicy: 'Registration policy & sign-up caps',
    adminSignupSignupCaps: 'Sign-up rate caps',
    adminSignupIpCap: 'Per-IP sign-ups',
    adminSignupInviteOnly: 'Invite-only sign-ups',
    adminSignupNoPending: 'No sign-ups are awaiting approval.',
    adminSignupAccountLimits: 'Account limits & sign-up window',
    adminSignupSignupWindow: 'Sign-up window',
    adminSignupOpenTimeLabel: 'Sign-up window opens at (UTC)',
    adminSignupCloseTimeLabel: 'Sign-up window closes at (UTC)',
    adminSignupRejectTitle: 'Reject this sign-up?',
    adminSignupRejectSignup: 'Reject sign-up',
    adminSignupIpWindow: 'Per-IP sign-up window',
    adminSignupDeviceWindow: 'Per-device sign-up window',
    adminSignupPolicyUnavailable:
      'Editable server settings are not available on this server (the /v1/admin/server-settings endpoint is missing). Update the server to manage the registration policy and sign-up caps from here.',
    adminSignupRoleHelp:
      'The role assigned to every account created through self-service sign-up. New sign-ups are never given the admin role.',
    adminSignupCapsHelp:
      'Limit how many new accounts can be created. Enforced server-side on top of the anti-abuse rate limits (Security tab). A cap of 0 or blank means unlimited. Enforcement fails open — a cache outage never blocks legitimate sign-ups.',
    adminSignupEmailConfirmationHelp:
      'When on, a new sign-up is emailed a single-use verification link and must confirm before the gate below applies. Existing accounts are unaffected (they are treated as already confirmed). Requires SMTP to be configured and the base URL below set so the link is absolute.',
    adminSignupInviteOnlyHelp:
      'When on, registration requires a valid, unused invite URL created below. Missing or invalid invites are refused. This is a hard gate — if the server cannot verify an invite it fails closed (refuses), so sign-ups stay restricted even during a database blip.',
    adminSignupQueueHelp:
      'When on, a new sign-up is created but cannot sign in until an admin approves it below. Existing accounts are unaffected. Sign-ups made through an admin invite link above are auto-approved (issuing the link is itself the vetting step).',
    adminSignupQueueUnavailable:
      'The approval queue is not available on this server. Update the server image to review pending sign-ups from here.',
    adminSignupAccountLimitsHelp:
      'A global cap on total accounts, an optional open/close window for sign-ups, and the per-user quota for self-serve referral invites. Saved values override the matching environment variable until cleared.',
    adminSignupMaxAccountsHelp:
      'Hard cap on the total number of accounts on this instance. 0 or blank means unlimited. Enforcement fails open — a counting error never blocks a sign-up.',
    adminSignupSignupWindowHelp:
      'Allow sign-ups only between an open and a close time. Leave a side blank to leave it open-ended; leave both blank for always-open. Times are in UTC and evaluated against the server clock. Set them relative to the UTC time shown below. If the server clock is wrong, the window shifts with it.',
    assistantEndpointBaseHelp:
      'Enter an OpenAI-compatible API root, such as {{example}}. A host or full {{route}} URL is normalised automatically. Use HTTPS except for localhost or 127.0.0.1.',
    assistantTabBehavior: 'Behaviour',
    assistantPermissionAskHelp: 'Every read, search, navigation and change waits for your decision in the chat.',
    indexingSearchBehavior: 'Search behaviour',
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
    conflictConsolidateIdentical_one: 'Move {{count, number}} identical copy to Bin',
    conflictConsolidateIdentical_other: 'Move {{count, number}} identical copies to Bin',
    conflictConsolidated: 'Identical copies moved to Bin.',
    syncDiagConflictUnknown: 'The request was rejected as a conflict. The server provided no recognised reason.',
    importPlanUndoConfirm:
      'Move the imported notes and attachments to Bin and remove the topics created by this import?',
    importPlanUndoDone: 'Import undone. Imported notes and attachments are in Bin.',
    updateSourceInvalid: 'The configured update source returned an unrecognised response.',
    signInApprovalsHelp: en.settings.signInApprovalsHelp.replace('recognize', 'recognise'),
    'syncDiagEvent_storage-ready': 'App storage initialised',
    organizeFoldersTopics: 'Organise folders and topics',
    editingBehavior: 'Editing behaviour',
    brandingDescription: 'Customise this deployment’s web identity for light and dark mode.',
    brandingAccent: 'Accent colour',
    brandingPickColor: 'Choose accent colour',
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
