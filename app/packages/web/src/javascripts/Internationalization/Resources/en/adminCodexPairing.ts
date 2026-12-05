const adminCodexPairing = {
  codexPairInvalidStateOrCode: 'The pairing state or authorization code is invalid.',
  codexPairCompleteFailed: 'Pairing could not be completed. Generate a new authorization link and try again.',
  codexPairRedirect:
    'The default Codex client may allow redirects only to <loopback />. If it rejects the server redirect, paste the authorization code in step 3.',
  codexPairSecurity: 'Server credential security',
  codexPairSecurityHelp:
    'Pairing gives this instance a renewable credential for your ChatGPT account. Protect the host, backups and <encryptionKey />. Restrict access to trusted administrators and unpair immediately if you suspect the host or key was compromised.',
  codexPairStatus: 'Current status · {{id}}',
  codexPairStatusUnknown: 'Unknown',
  codexPairProfiles: 'Used by these assistant or backend profiles: {{profiles}}.',
  codexPairGenerateHeading: 'Generate the authorization link',
  codexPairGenerateHelp:
    'The link contains a one-time state and a PKCE challenge. The verifier remains encrypted on the server. This app receives no access or refresh token.',
  codexPairIdPlaceholder: 'Subscription ID (e.g. {{example}})',
  codexPairGenerating: 'Generating…',
  codexPairGenerate: 'Generate authorization link',
  codexPairIdHelp:
    'Leave the ID empty to use {{defaultId}}. To add another pairing, enter the ID set in its subscription backend profile.',
  codexPairOpenHeading: 'Open the link and authorize',
  codexPairOpenHelp: 'Open the link, sign in to ChatGPT and approve access.',
  codexPairLinkPrivate: 'Open the one-time link in a separate tab. The URL itself is hidden.',
  codexPairOrigin:
    'Authorization opens at <providerOrigin />. Verify the provider with your server operator before signing in or approving access.',
  codexPairOpen: 'Open in new tab',
  codexPairCheck: 'Check pairing',
  codexPairFinishHeading: 'Finish pairing',
  codexPairFinishHelp:
    'If the redirect returned to this server, pairing completes automatically. Otherwise, paste the authorization code shown after sign-in.',
  codexPairPaste: 'Paste authorization code',
  codexPairCompleting: 'Completing…',
  codexPairComplete: 'Complete pairing',
  codexPairInvalidId:
    'Use 1–128 letters, numbers, dots, underscores or hyphens for the subscription ID. Start and end with an ASCII letter or digit (A–Z, a–z, 0–9).',
  codexPairBoundMismatch: 'The server did not bind the authorization request to this subscription ID.',
  codexPairOpenUnsafe: 'This link can no longer be opened safely. Generate a new link.',
  codexPairCodeMissing: 'Paste the authorization code first.',
  codexPairCodeRejected: 'The server rejected the pairing code.',
  codexPairPaired: 'ChatGPT subscription paired.',
  codexPairUnpaired: 'Subscription unpaired.',
  codexPairConfirm: 'Unpair subscription “{{id}}”?',
  codexPairTimeout:
    'Pairing timed out. Finish signing in to ChatGPT, then check pairing or paste the authorization code.',
}

export default adminCodexPairing
