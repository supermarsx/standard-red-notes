export default {
  adminDiagCheckTitleNegotiation: 'This tab’s live socket',
  adminDiagCheckDescriptionNegotiation:
    'Sends nothing. Reads what this tab’s own realtime transport reports: whether its socket is up, and which operations that socket negotiated.',
  adminDiagCheckTitleCapabilities: 'Capability descriptor',
  adminDiagCheckDescriptionCapabilities:
    'Reads the public capability descriptor over plain HTTP (GET /v1/sockets/sync/capabilities). Read-only: nothing is written.',
  adminDiagCheckTitleTicket: 'Socket ticket',
  adminDiagCheckDescriptionTicket:
    'Asks the server to mint ONE short-lived, single-use socket ticket for your own session (POST /v1/sockets/sync/ticket), under a throwaway device id so the device your live socket is registered under is not disturbed. The ticket is never redeemed and expires by itself. Nothing else is written.',
  adminDiagCheckTitleControlPlane: 'Authenticated control-plane read',
  adminDiagCheckDescriptionControlPlane:
    'Reads this pane’s own admin endpoint once more, through the same helper the rest of the app uses, and reports which lane carried it — the socket’s API_RPC lane when that is negotiated, plain HTTP otherwise. Read-only.',
  adminDiagCheckTitleMarker: 'Deployment marker',
  adminDiagCheckDescriptionMarker:
    'Sends nothing more. Reads the deployment marker this pane already fetched when it opened (/.well-known/srn-deployment.json, from the server that serves this page), which names the commit that server was built from. Refresh fetches it again.',
  adminDiagCheckTitleAppShell: 'App shell this tab is running',
  adminDiagCheckDescriptionAppShell:
    'Sends nothing more. Compares the commit compiled into the code THIS TAB is running with the commit the server that serves this page says it is — the deployment marker this pane already fetched, which is never served from a cache.',
  adminDiagCheckTitleSyncWorker: 'Sync worker this tab is running',
  adminDiagCheckDescriptionSyncWorker:
    'Sends nothing. Compares the commit compiled into the code of this page with the commit this tab’s sync worker — a separate file, which does the realtime sync and the file transfers — said it was built from when it started.',
  adminDiagCheckTitleServerBuild: 'Web app and server are one build',
  adminDiagCheckDescriptionServerBuild:
    'Reads the API server’s own readiness answer over plain HTTP (GET /healthcheck/readiness), which names the commit that server was built from, and compares it with the commit of the web app. Read-only: nothing is written.',
  adminDiagCheckTitleSync: 'Sync round trip',
  adminDiagCheckDescriptionSync:
    'Asks the app to run one ordinary sync now — the same request it makes whenever a note changes — and reads from this tab’s own transport which lane carried it. It makes no change of its own: with nothing unsaved a sync uploads nothing and only asks what is new, and anything it does upload is an edit you had already made and the app was about to send.',
  adminDiagCheckTitleRevisions: 'Revision history read',
  adminDiagCheckDescriptionRevisions:
    'Asks the server for the revision list of one note already in this account (GET /v2/items/…/revisions), over plain HTTP. Read-only: it lists history and opens none of it. Skipped when this account holds no note to ask about.',
  adminDiagCheckTitleFileTransfer: 'File transfer round trip',
  adminDiagCheckDescriptionFileTransfer:
    'Uploads ONE throwaway object of {{size}} KiB of random bytes over HTTP, under an identifier made up for this check; reads it back in two ranged requests over HTTP — and over the socket lane too, where this tab’s socket negotiated FILES_V1 — and compares every byte; then deletes it. No file item is created, so nothing appears in your files, and none of your own files is read, changed or removed. The object is deleted even when an earlier step fails; if the delete itself fails, the result says so.',
  adminDiagCheckCompletedNote: '{{detail}} What this check does: {{description}}',
  adminDiagCheckWritesTicket: 'mints one short-lived socket ticket that is never used',
  adminDiagCheckWritesFileTransfer:
    'uploads one throwaway {{size}} KiB file of random bytes, reads it back and deletes it',
  adminDiagCheckWritesOther: 'runs “{{check}}”',
  adminDiagEffortAccount: 'Admin setting',
  adminDiagEffortRestart: 'Config + restart',
  adminDiagEffortRebuild: 'Rebuild required',
  adminDiagEffortPeer: 'Another service',
  adminDiagEffortDevice: 'On this device',
  adminDiagEffortClientUpdate: 'Client update',
  adminDiagEffortServerUpgrade: 'Newer server',
  adminDiagEffortUnavailable: 'Not fixable here',
  adminDiagEffortWait: 'Transient',
  adminDiagEffortNoAction: 'Nothing to do',
  adminDiagEffortMissing:
    'No fix is recorded in this client build for this finding. That is a gap in the client, not a statement that nothing can be done.',
}
