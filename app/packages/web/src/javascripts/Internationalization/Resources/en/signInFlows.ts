const signInFlows = {
  signInInvalidCredentials: 'Invalid email or password.',
  signInValidEmail: 'Please provide a valid email address.',
  signInContinueTo: 'to continue to {{name}}.',
  signInNoAccount: 'Don’t have an account yet?',
  signInFailed: 'Could not sign in. Please try again.',
  signInInProgress: 'A sign-in request is already in progress.',
  signInRateLimited: 'Too many requests. Wait a few minutes and try again.',
  networkAddressBlocked: 'The server administrator has blocked your network address.',
  signInClientUpdateRequired: 'Update the app before signing in.',
  signInPasscodeRequired: 'Enter your app passcode to sign in to your account.',
  signInIncorrectMfa: 'Incorrect two-factor authentication code. Please try again.',
  signInSessionRestored: 'Your session has been restored.',
  signInMagicLinkDeliveryFailed:
    'Could not send the verification code by email. Try again later or contact your server administrator.',
  signInMagicLinkUnavailable: 'Email sign-in is unavailable because email delivery is not configured.',
  signInMagicLinkAddressRequired: 'Enter an email address to request a verification code.',
  signInCanceled: 'Sign-in was canceled.',
  signInDenied: 'One of your trusted devices denied this sign-in.',
  signInSuspended: 'This account has been suspended. Contact an administrator.',
  signInConfirmEmail: 'Confirm your email address before signing in. Check your inbox for the confirmation link.',
  signInUpdateApp: 'Update the app to sign in to this newer account type.',
  signInOldProtocol: 'This app no longer supports your account’s encryption version.',
  signInUnsupportedBrowser:
    'This browser cannot securely derive your account keys in a reasonable time. Sign in using a current browser with stronger security capabilities.',
  signInInsecureParameters: 'Sign-in was blocked because the server returned insecure password parameters.',
  signInSignOutFirst: 'Sign out of your current account before trying again.',
  signInStrictVersion:
    'Strict sign-in expects version {{latestVersion}}, but the server reported {{reportedVersion}}. To proceed anyway, turn off strict sign-in and try again.',
  signInRecoveryBack: 'Back to sign in',
  signInRecoveryCode: 'Account recovery code',
  signInRecoveryConfirmPassword: 'Confirm new password',
  signInRecoveryEntry: 'Recover account with an account recovery code',
  signInRecoveryFailed: 'Account recovery could not be completed.',
  signInRecoveryFieldsRequired: 'Enter the account recovery code, a strong new password, and its confirmation.',
  signInRecoveryHeading: 'Recover account',
  signInRecoveryInvalidCode: 'The account recovery code is invalid.',
  signInRecoveryLocalRollbackFailed:
    'The server restored your previous credentials, but local encryption could not be restored on this device. Keep your old credentials and stay signed in until syncing succeeds.',
  signInRecoveryLocalSetupIncomplete: 'You signed in, but local account setup did not finish.',
  signInRecoveryMinimum: 'Minimum new password length: {{minimum, number}} characters.',
  signInRecoveryMismatch: 'The new password and confirmation do not match.',
  signInRecoveryNewPassword: 'Strong new password',
  signInRecoveryPasscodeRequired: 'Enter your app passcode to finish changing your account credentials.',
  signInRecoveryPasswordChangedWithoutCode:
    'Your password was changed. Enable account recovery again from Security settings.',
  signInRecoveryPasswordRetry: 'Retry the password change from Security settings.',
  signInRecoveryPasswordUnchanged: 'You are signed in, but the password was not changed.',
  signInRecoveryProgress: 'Recovering account…',
  signInRecoveryReenable: 'A replacement recovery code could not be created.',
  signInRecoveryReplacementWarning:
    'Your password was changed. The previous code no longer works, and this replacement is shown once.',
  signInRecoveryRollbackRejected:
    'Your credentials changed, but key sync failed and the previous credentials could not be restored safely. Keep using the new credentials and stay signed in until syncing succeeds.',
  signInRecoveryRollbackUnconfirmed:
    'The server did not confirm that your previous credentials were restored. Keep both sets of credentials and stay signed in until you verify syncing and sign-in.',
  signInRecoverySignInFailed: 'Could not sign in with account recovery.',
  signInRecoverySubmit: 'Recover account and change password',
  signInRecoveryTrustWarning:
    'The recovery code can decrypt your account keys offline. Multi-factor authentication still protects server sign-in. Use the code only on a device you trust.',
  signInRecoveryUnavailable: 'Account recovery is unavailable.',
  mfaRecoveryCopied: 'Recovery code copied to clipboard.',
  mfaRecoveryHelp:
    'Use this code to sign in if you lose access to your two-factor authentication device or app. Save it somewhere secure outside your account.',
  mfaRecoveryLoading: 'Loading recovery code…',
  mfaRecoveryRetrieveFailed: 'Could not retrieve your recovery code. Try again.',
  mfaRecoveryShow: 'Show recovery code',
  mfaRecoveryTitle: 'Save your recovery code',
}

export default signInFlows
