const autoOrganizeUi = {
  autoOrganizeTitle: 'Auto-organize note',
  autoOrganizeAllTitle: 'Auto-organize all notes',
  autoOrganizeApplying: 'Applying…',
  autoOrganizeConsentTitle: 'Auto-organize sends note content to an AI',
  autoOrganizeConsentNote: 'Generating a plan sends this note’s title and text to your configured AI provider.',
  autoOrganizeConsentAll:
    'Generating a plan sends your configured AI provider a digest of titles and short excerpts from up to {{limit, number}} notes.',
  autoOrganizeConsentApply:
    'Review the plan before applying it. Applying it can create folders and topics and add assignments. No notes go to Trash or are deleted.',
  autoOrganizePlanning: 'Planning…',
  autoOrganizePlanAgain: 'Plan again',
  autoOrganizeGenerate: 'Generate plan',
  autoOrganizeGenerateError: 'Could not generate a plan: {{detail}}',
  autoOrganizeGenerateFailed: 'Could not generate a plan.',
  autoOrganizeMissingNote: 'No active note to organize.',
  autoOrganizeNoPlan: 'The AI didn’t return a usable organization plan. Try generating again.',
  autoOrganizePartial:
    'Notes considered: {{considered, number}}. Notes skipped: {{skipped, number}}. The library exceeds the {{limit, number}}-note limit or the amount of text allowed. Generate another plan after applying this one to handle the rest.',
  autoOrganizeWillCreate: 'Will create',
  autoOrganizeAssignments: 'Notes with assignments: {{assigned, number}}',
  autoOrganizeUntitled: 'Untitled note',
  autoOrganizeEmptyNote: 'This note is empty. There is nothing to organize.',
  autoOrganizeEmptyLibrary: 'There are no notes to organize.',
  autoOrganizeApplied:
    'Notes organized: {{notes, number}}. Folder assignments: {{foldersAssigned, number}}. Topics added: {{tagsAdded, number}}.',
  autoOrganizeApplyErrorDetail: 'Could not organize notes: {{detail}}',
  autoOrganizeApplyError: 'Could not organize notes.',
  autoOrganizeProxyHttp: 'The assistant server proxy returned HTTP {{status}}.',
  autoOrganizeProxyRoute:
    'This server does not expose the assistant proxy route. Update and restart the server deployment.',
  autoOrganizeSession: 'Sign in again and check that your account is allowed to use the assistant.',
  autoOrganizeProxyNetwork:
    'Could not reach the assistant proxy. Check your connection and whether the Standard Red Notes server is running.',
  autoOrganizeTimeout: 'The assistant took too long to respond. Generate the plan again to retry.',
  autoOrganizeCanceled: 'The assistant request was canceled.',
  autoOrganizeInterrupted: 'The assistant response ended before the plan was ready. Generate the plan again to retry.',
  autoOrganizeApplyPlan: 'Apply plan',
}

export default autoOrganizeUi
