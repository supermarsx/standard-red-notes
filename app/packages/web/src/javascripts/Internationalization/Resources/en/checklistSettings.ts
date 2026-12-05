const checklistSettings = {
  checklistSettingsTooltip: 'Completion options, restoring items, and generating missed recurrences.',
  checklistSettings: 'Checklist settings',
  checklistMoveCompleted: 'Move completed tasks out of the way',
  checklistMoveCompletedHelp: 'Checked tasks move below open tasks in the same checklist.',
  checklistSelectionScope: 'These actions apply to the checklist containing your selection.',
  checklistGenerateNow: 'Generate now',
  checklistGenerateNowHelp: 'Runs over this note, even with automatic generation turned off.',
  checklistGenerationNone: 'No missed occurrences. Recurring tasks checked: {{examined}}.',
  checklistGenerationResult: 'Occurrences generated: {{generated}}. Tasks affected: {{tasks}}.',
  checklistGenerationSummaries: 'Summary tasks for older occurrences beyond the limit: {{summaries}}.',
  checklistGenerationSubtasks:
    'Generated occurrences include nested subtasks when enabled in account settings and on the recurring task.',
  checklistMonthEndHelp:
    'A month-end deadline keeps its original day where possible: January 31 becomes February 28, then March 31. A subtask that repeats on its parent’s schedule keeps its own original day.',
}

export default checklistSettings
