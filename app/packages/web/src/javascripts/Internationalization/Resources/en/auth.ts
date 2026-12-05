/**
 * English strings for authentication flows (sign in / register, two-factor,
 * passcode/biometrics, account recovery, session management). Source of truth:
 * other locales fall back to these until translated.
 */
import signInFlows from './signInFlows'
import challengeModal from './challengeModal'
import challengeHeadings from './challengeHeadings'

const auth = {
  ...signInFlows,
  ...challengeModal,
  ...challengeHeadings,
  emailConfirmTitle: 'Email confirmation',
  emailConfirmVerifying: 'Confirming your email address…',
  emailConfirmAlreadyConfirmed: 'Already confirmed',
  emailConfirmConfirmed: 'Email confirmed',
  emailConfirmAlreadyConfirmedMessage: 'Your email address was already confirmed. You can sign in.',
  emailConfirmConfirmedMessage: 'Thank you — your email address is confirmed. You can now sign in.',
  emailConfirmContinue: 'Continue to sign in',
  emailConfirmFailed: 'Confirmation failed',
  emailConfirmInvalid: 'This confirmation link is invalid.',
  emailConfirmUsed: 'This confirmation link has already been used.',
  emailConfirmExpired: 'This confirmation link has expired. Please request a new one.',
  emailConfirmVerificationFailed: 'Could not verify the confirmation link.',
  emailConfirmInvalidOrExpired: 'This confirmation link is invalid or has expired.',
  emailConfirmNetworkError: 'Could not reach the server. Please try again later.',
  emailConfirmResendSent:
    'If an account exists for that address and is not yet confirmed, a new confirmation link is on its way.',
  emailConfirmResendLabel: 'Request a new confirmation link',
  emailConfirmResendSending: 'Sending…',
  emailConfirmResendSubmit: 'Send new link',
  inviteBackdrop: 'Invite',
  inviteTitle: 'You’re invited',
  inviteIntro: 'Create an account to join Standard Red Notes.',
  inviteServerMismatch: 'This invitation belongs to this site’s sync server. Switch to it to create your account.',
  inviteServerError: 'Could not switch sync servers. Please try again.',
  useInviteServer: 'Use this site’s server',
  alreadyHaveAccount: 'Already have an account?',
  // AdvancedOptions
  unableToComputePrivateUsername: 'Unable to compute private username.',
  advancedOptions: 'Advanced options',
  privateUsernameMode: 'Private username mode',
  username: 'Username',
  useStrictSignIn: 'Use strict sign-in',
  useRecoveryCode: 'Use recovery code',
  recoveryCode: 'Recovery code',

  // ConfirmNoMergeDialog
  deleteLocalDataTitle: 'Delete local data?',
  noMergeWarning:
    'You have chosen not to merge your local data. If you proceed, your local notes and topics will be permanently deleted and replaced with data from your account. This action cannot be undone.',
  noMergeConfirmQuestion: 'Are you sure you want to continue without merging?',
  deleteLocalDataAndContinue: 'Delete Local Data and Continue',

  // ConfirmPassword
  passwordResetWarningPart1: 'Because your notes are encrypted using your password,',
  passwordResetWarningHighlight: 'Standard Red Notes does not have a password reset option',
  passwordResetWarningPart2: '. If you forget your password, you will permanently lose access to your data.',
  confirmPassword: 'Confirm password',
  creatingAccount: 'Creating account...',
  createAccountAndSignIn: 'Create account & sign in',
  staySignedIn: 'Stay signed in',
  goBack: 'Go back',
  humanVerification: 'Human verification',
  confirmPasswordTitle: 'Confirm password',
  // Standard Red Notes: APPROVAL / waitlist queue. Shown after a pending-approval
  // registration response (the account was created but is not yet active).
  awaitingApprovalTitle: 'Awaiting approval',
  awaitingApprovalMessage:
    'Your account has been created and is awaiting administrator approval. You will be able to sign in once an administrator approves it.',
  emailConfirmationRequiredTitle: 'Check your inbox',
  emailConfirmationRequiredMessage:
    'Your account has been created, but it is not signed in yet. Confirm your email address using the link we sent, then return here to sign in.',
  close: 'Close',

  // CreateAccount
  createAccount: 'Create account',
  workspaceNameOptional: 'Workspace name (optional)',

  // GeneralAccountMenu
  generalAccountMenuLabel: 'General account menu',
  signedInAs: "You're signed in as:",
  syncing: 'Syncing...',
  lastSynced: 'Last synced:',
  offlineSignInPrompt:
    'You’re offline. Sign in to sync your notes and preferences across all your devices and enable end-to-end encryption.',
  offline: 'Offline',
  accountSettings: 'Account settings',
  createFreeAccount: 'Create free account',
  documentation: 'Documentation',
  keyboardShortcuts: 'Keyboard shortcuts',
  commandPalette: 'Command palette',
  signOutWorkspace: 'Sign out workspace',

  // MergeLocalDataCheckbox
  mergeLocalData: 'Merge local data ({{count}} notes and topics)',
  mergeLocalDataTooltip:
    'If unchecked, your local notes and topics will be permanently deleted and replaced with data from your account.',

  // ServerPicker
  homeServerNotRunning: 'Home server is not running. Please open the prefences and home server tab to start it.',
  serverDefault: 'Default',
  serverCustom: 'Custom',
  serverHomeServer: 'Home Server',
  syncServer: 'Sync Server',

  // SignIn
  signingIn: 'Signing in...',

  // User
  syncUnreachable: 'Sync Unreachable',
  syncUnreachableMessage: "Hmm...we can't seem to sync your account. The reason: {{reason}}",

  // WorkspaceSwitcherMenu
  workspaceSwitcherMenuLabel: 'Workspace switcher menu',
  signOutAllWorkspacesConfirm: 'Are you sure you want to sign out of all workspaces on this device?',
  signOutAll: 'Sign out all',
  addAnotherWorkspace: 'Add another workspace',
  signOutAllWorkspaces: 'Sign out all workspaces',

  // ConfirmDeleteAccountModal
  deleteAccountTitle: 'Delete account?',
  deleteMyAccountForGood: 'Delete my account for good',

  // NoAccountWarningContent
  dataNotBackedUp: 'Data not backed up',
  signInOrRegisterToSync: 'Sign in or register to sync your notes to your other devices with end-to-end encryption.',
  openAccountMenu: 'Open Account menu',
  ignoreWarning: 'Ignore warning',

  // U2FAuthIframe
  waitingForSecurityKey: 'Waiting for security key...',
  authenticationSuccessful: 'Authentication successful!',
  insertSecurityKeyPrompt: 'Insert your hardware security key, then press the button below to authenticate.',
  authenticate: 'Authenticate',
  protectedOverlay: 'Protected overlay',
  protectedNoteTitle: 'This note is protected',
  protectedFileTitle: 'This file is protected',
  setupPasscodeNote: 'Set up this device’s app passcode in Security settings to view this note.',
  setupPasscodeFile: 'Set up this device’s app passcode in Security settings to view this file.',
  enterPasscodeNote: 'Enter this device’s app passcode to view this note.',
  enterPasscodeFile: 'Enter this device’s app passcode to view this file.',
  authenticateToViewNote: 'Authenticate to view this note.',
  addPasscodeToViewNote: 'Add a passcode or create an account to require authentication to view this note.',
  openSecurity: 'Open Security settings',
  viewNote: 'View note',
  protectedItemNotice: 'This item is protected. Please authorize first.',
}

export default auth
