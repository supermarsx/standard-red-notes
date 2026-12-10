export default {
  prefsEditorViewDefaults: 'Editor view defaults',
  prefsEditorViewDefaultsHelp:
    'Choose the outline, comments and compact writing view. Save a view for an individual note from the “{{view}}” tab. Those settings are encrypted and sync with the note. Turn off the floating contents button here to hide it in every note.',
  prefsEditorViewSaveFailed: 'View defaults could not be saved.',
  prefsPageLayoutDefaults: 'Page layout defaults',
  prefsPageLayoutDefaultsHelp:
    'These settings apply to notes without their own layout saved in this browser. Existing note layouts are preserved. To apply the defaults to a configured note, open “{{layout}}”, select “{{pageSize}}” and choose “{{reset}}”.',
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
    "When enabled, you'll get a daily reminder to write in your diary. Select the reminder to create or open today's entry with the “{{tag}}” tag. You can also open it anytime from the command palette with “{{command}}”.",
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
    'Generated occurrences include copies of nested subtasks when that option is enabled both in your account settings and on the recurring task. The copies are unchecked and due on the generated occurrence’s date.',
  prefsRecurrenceSync:
    'Both settings sync to your account. You can also find them in the editor’s “{{panel}}” panel, where “{{action}}” generates occurrences for the current note.',
}
