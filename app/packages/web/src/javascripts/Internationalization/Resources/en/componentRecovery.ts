import legacyEditorNotices from './legacyEditorNotices'

export const componentRecovery = {
  ...legacyEditorNotices,
  recoveryRegionDefault: 'this part of the app',
  workspaceLocking: 'Locking workspace…',
  workspaceSwitching: 'Switching workspace…',
  workspaceSigningOut: 'Signing out of this workspace…',
  workspaceSigningOutAll: 'Signing out of all workspaces…',
  workspaceRecoveryDesktop: 'Secure memory cleared this app session. Restart the app to continue.',
  workspaceRecoveryBrowser:
    'Secure memory cleared this app session. Close this browser tab and open a new one to continue.',
  recoveryRegionEditor: 'the editor',
  recoveryRegionPdf: 'the PDF viewer',
  recoveryRegionDrawing: 'the drawing',
  recoveryRegionClipper: 'Web clipper',
  recoveryRegionNavigation: 'Navigation',
  recoveryRegionNoteList: 'Note list',
  recoveryLoadTitle: "{{region}} couldn't load",
  recoveryRenderTitle: 'Something went wrong in {{region}}',
  serverTemporarilyUnavailable: 'The app may be offline or restarting (HTTP 502). Please try again shortly.',
  requestRateLimited: 'The server temporarily rate-limited this request. Wait a moment and retry.',
  realtimeRateLimited: 'Realtime sync is temporarily throttled. Keep the app open while it retries.',
  collaborationRateLimited: 'Live collaboration is temporarily throttled. Keep this note open while it retries.',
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
