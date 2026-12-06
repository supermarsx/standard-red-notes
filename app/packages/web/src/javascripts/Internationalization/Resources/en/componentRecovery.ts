import legacyEditorNotices from './legacyEditorNotices'

export const componentRecovery = {
  ...legacyEditorNotices,
  recoveryRegionDefault: 'this part of the app',
  recoveryRegionEditor: 'the editor',
  recoveryRegionPdf: 'the PDF viewer',
  recoveryRegionDrawing: 'the drawing',
  recoveryRegionClipper: 'Clipper',
  recoveryRegionNavigation: 'Navigation',
  recoveryRegionNoteList: 'Note list',
  recoveryLoadTitle: "{{region}} couldn't load",
  recoveryRenderTitle: 'Something went wrong in {{region}}',
  recoveryRetryFailed:
    "Trying again didn't help. The same error came back. Reloading the page is the only thing that can fix this.",
  recoveryLoadHelp: "This part of the app couldn't load. It may have just been updated. Reload to get the latest.",
  recoveryRenderHelp:
    'Something went wrong, but the rest of the app is still usable. You can try again, or reload the page.',
  recoveryReload: 'Reload',
  recoveryTryAgain: 'Try again',
  recoveryDetails: 'Details',
  recoveryToast: '{{region}} failed to load. You can keep using the rest of the app.',
  recoveryNavigationUnavailable: 'Navigation unavailable',
  recoveryListUnavailable: 'List unavailable',
}
