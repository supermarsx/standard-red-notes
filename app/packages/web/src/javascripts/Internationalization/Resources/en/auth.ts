/**
 * English strings for authentication flows (sign in / register, two-factor,
 * passcode/biometrics, account recovery, session management). Source of truth:
 * other locales fall back to these until translated.
 */
import signInFlows from './signInFlows'
import challengeModal from './challengeModal'
import challengeHeadings from './challengeHeadings'

const auth = {
  authentikBrowserLogout: 'Sign out of Authentik in this browser',
  authentikBrowserLogoutHelp: 'Opens a new tab. This may affect other apps that use Authentik.',
  authentikChecking: 'Checking sign-in options…',
  authentikStart: 'Verify with Authentik',
  authentikSwitch: 'Use a different Authentik account',
  authentikRequired:
    'Verify your email with Authentik first. You still need your Red Notes password and any required second factor.',
  authentikOptional:
    'You can verify your email with Authentik. Your Red Notes password and any required second factor still apply.',
  authentikWaiting:
    'Finish verification in the new tab, then return here. If no tab opened, allow pop-ups and try again.',
  authentikVerified: 'Authentik verified {{email}}. Continue with your Red Notes password.',
  authentikActionDenied:
    'Your Authentik account cannot perform this action. Switch accounts or contact an administrator.',
  authentikMismatch: 'The verified email changed. Go back and check the email before creating your account.',
  authentikFailed: 'Authentik verification is unavailable or failed. Please try again.',
  authentikTimeout: 'Verification timed out after five minutes. Please try again.',
  authentikRetry: 'Retry Authentik verification',
  ...signInFlows,
  ...challengeModal,
  ...challengeHeadings,
  emailConfirmTitle: 'Email confirmation',
  subscriptionInviteAccepting: 'Accepting invitation…',
  subscriptionInviteAccepted: 'Successfully joined a shared subscription.',
  subscriptionInviteFailed: 'Could not accept the subscription invitation.',
  subscriptionInviteMissing:
    'The subscription invitation could not be found. It may have already been accepted or declined.',
  subscriptionInviteAccountMissing: 'Create an account before accepting the subscription invitation.',
  subscriptionInviteInactive: 'The person who invited you no longer has an active subscription.',
  userRequestProcessing: 'Processing your request…',
  userRequestSubmitted: 'We have received your request. Please check your email for further instructions.',
  userRequestFailed: 'We could not process your request. Please try again or contact support if the issue persists.',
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
  purchaseSignInInstead: 'Sign in instead',
  purchaseSubscribeWithoutAccount: 'Subscribe without an account',
  registrationPasswordsMismatch: 'The passwords do not match. Try again.',
  registrationFailed: 'Could not create an account. Try again.',
  registrationUnavailable: 'Account registration is unavailable.',
  registrationDomainBlocked: 'This server does not allow signups from this email domain.',
  registrationEmailInUse: 'This email address is already registered.',
  registrationWorkspaceEmailInUse: 'This email address is already registered for this workspace.',
  registrationInProgress: 'An account creation request is already in progress.',
  registrationVerificationFailed: 'Could not complete the verification challenge. Try again.',
  registrationPasscodeRequired: 'Enter your app passcode to create an account.',
  registrationCredentialsRequired: 'Enter your email address and password to create an account.',
  registrationClientUnsupported: 'Update the app to create an account on this server.',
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
  mergeLocalData: 'Merge local data (notes and topics: {{count, number}})',
  mergeLocalDataTooltip:
    'If unchecked, your local notes and topics will be permanently deleted and replaced with data from your account.',

  // ServerPicker
  homeServerNotRunning: 'Home server is not running. Open the Home Server tab in Preferences to start it.',
  serverDefault: 'Default',
  serverCustom: 'Custom',
  serverHomeServer: 'Home Server',
  syncServer: 'Sync Server',

  // SignIn
  signingIn: 'Signing in...',

  // User
  syncUnreachable: 'Sync unavailable',
  syncUnreachableMessage: 'We couldn’t sync your account. Try again shortly.',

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
