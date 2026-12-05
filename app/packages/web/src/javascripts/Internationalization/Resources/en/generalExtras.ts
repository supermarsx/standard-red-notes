export default {
  prefsEditorViewDefaults: 'Editor view defaults',
  prefsEditorViewDefaultsHelp:
    'Choose the outline, comments and compact writing view. A note can save its own view from the View ribbon; those settings are encrypted and sync with the note. Turning off the floating contents button here hides it in every note.',
  prefsEditorViewSaveFailed: 'View defaults could not be saved.',
  prefsPageLayoutDefaults: 'Page layout defaults',
  prefsPageLayoutDefaultsHelp:
    'Defaults for notes without a saved Layout override in this browser. Changing these does not replace existing per-note layouts. Use Layout → Page size → Reset note to defaults to apply them to a configured note.',
  prefsPageLayoutExportHelp:
    'Print, DOCX and ODT support multiple columns. PDF exports currently require one column. Use physical margin units (mm, cm, in, pt, pc or px) for paginated exports.',
  prefsPageLayoutSaveFailed: 'Layout defaults could not be saved in this browser.',
  prefsPageLayoutRestore: 'Restore factory layout defaults',
  prefsToolsTitle: 'Tools',
  prefsToolsSavingStatus: 'Show note saving status while editing',
  prefsToolsSavingStatusHelp:
    'Control whether the animated saving status is shown while editing. Error statuses are always shown regardless of preference.',
  prefsDiaryMode: 'Diary mode',
  prefsDiarySubtitle: 'A once-a-day nudge to write your diary entry',
  prefsDiaryHelp:
    "When enabled, you'll be reminded once each day to write that day's diary entry. Clicking the reminder creates or opens today's entry (filed under a \"Diary\" tag). You can also open today's entry anytime from the command palette via \"Open today's diary entry\".",
  prefsDiaryTime: 'Remind me at',
  prefsTodoHeadings: 'Todos from headings',
  prefsTodoHeadingLevels: 'Headings create todo sublevels',
  prefsTodoHeadingLevelsHelp:
    'In the Todos view, a heading in a note opens a section and the tasks under it are nested inside it, up to six levels deep. With this off, headings contribute nothing and tasks are listed exactly as the checklist nests them.',
  prefsTodoHeadingDescription: 'Text after a heading is its description',
  prefsTodoHeadingDescriptionHelp:
    "The paragraphs immediately following a heading become that section's description, shown as a second muted line. A section with no text under it shows no second line at all.",
  prefsTodoHeadingDependency:
    'Turn "Headings create todo sublevels" on first — a description belongs to a heading section, so there is nothing for one to attach to while that is off.',
  prefsTodoHeadingSync: "The same two switches sit in the Todos view's filter bar. Both are synced to your account.",
  prefsRecurrenceTitle: 'Recurring checklist tasks',
  prefsRecurrenceCatchUp: 'Auto-generate missed recurrences',
  prefsRecurrenceCatchUpHelp:
    'A recurring task you fell behind on otherwise skips straight to its next occurrence and the ones it owed disappear. With this on, each owed occurrence is written down as a plain dated task beneath it.',
  prefsRecurrenceCap: 'Most occurrences to generate at once',
  prefsRecurrenceCapHelp:
    'An upper bound on one pass, between {{min}} and {{max}}. Older occurrences beyond it are not dropped silently — they are recorded as one summary task saying how many were missed and when.',
  prefsRecurrenceSubtasks:
    'Generated occurrences include a copy of the task’s nested subtasks when subtask propagation is enabled. Copies are open and due on the generated occurrence’s date.',
  prefsRecurrenceSync:
    'Both settings are synced to your account, and the same two sit in the editor\'s Checklists panel, which also has a "Generate now" button for the note you are in.',
}
