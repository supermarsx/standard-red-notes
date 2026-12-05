const splitNote = {
  splitNoteTitle: 'Split note',
  splitNoteHeadings: 'By Markdown headings',
  splitNoteHeadingsHelp:
    'Start a new note at every Markdown heading such as # or ##. Content before the first heading becomes a separate note.',
  splitNoteRule: 'By horizontal rule',
  splitNoteRuleHelp: 'Start a new note at every horizontal rule (---, ***, or ___ on its own line).',
  splitNoteDelimiterMode: 'By custom delimiter',
  splitNoteDelimiterHelp: 'Split wherever the exact text entered below appears.',
  splitNotePlainParts: 'Plain-text parts',
  splitNotePlainPartsHelp:
    'Splitting creates plain-text notes from visible text. Tables, embeds, and other rich formatting are omitted.',
  splitNoteMethod: 'Split method',
  splitNoteDelimiter: 'Delimiter',
  splitNoteDelimiterPlaceholder: 'e.g. --- or ===',
  splitNoteDelimiterRequired: 'Enter a delimiter to split on.',
  splitNoteInheritTags: 'Apply the original note’s tags to each part',
  splitNoteLinkParts: 'Link the parts together',
  splitNoteKeepOriginal: 'Keep the original note',
  splitNoteTrashWarning: 'The original note will be moved to the trash.',
  splitNotePending: 'Splitting…',
  splitNotePreviewFailed: 'Could not preview the split.',
  splitNoteNoMatch: 'This note does not contain the chosen split point.',
  splitNoteFailed:
    'Could not finish splitting the note. Check your note list for any parts already created before trying again.',
  splitNoteFallbackTitle: 'Part {{count, number}}',
  splitNoteConfirm_one: 'Split into {{count, number}} note',
  splitNotePreview_one: 'This will create <strong>{{count, number}}</strong> note.',
  splitNoteComplete_one: 'Split note into {{count, number}} note.',
  splitNoteConfirm_other: 'Split into {{count, number}} notes',
  splitNotePreview_other: 'This will create <strong>{{count, number}}</strong> notes.',
  splitNoteComplete_other: 'Split note into {{count, number}} notes.',
}

export default splitNote
