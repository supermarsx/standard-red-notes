import {
  API_MESSAGE_FALLBACK_LOGIN_FAIL,
  API_MESSAGE_GENERIC_INVALID_LOGIN,
  API_MESSAGE_LOGIN_IN_PROGRESS,
  API_MESSAGE_RATE_LIMITED,
  CredentialsChangeStrings,
  EXPIRED_PROTOCOL_VERSION,
  INVALID_PASSWORD_COST,
  INVALID_PASSWORD,
  SignInStrings,
  UNSUPPORTED_KEY_DERIVATION,
  UNSUPPORTED_PROTOCOL_VERSION,
} from '@standardrednotes/services'
import type { TFunction } from 'i18next'

export type SignInCopy = {
  key: string
  minimum?: number
  reportedVersion?: string
  latestVersion?: string
}

const knownMessages: Readonly<Record<string, string>> = {
  [API_MESSAGE_FALLBACK_LOGIN_FAIL]: 'signInInvalidCredentials',
  'Invalid email or password': 'signInInvalidCredentials',
  [API_MESSAGE_GENERIC_INVALID_LOGIN]: 'signInFailed',
  [API_MESSAGE_LOGIN_IN_PROGRESS]: 'signInInProgress',
  [API_MESSAGE_RATE_LIMITED]: 'signInRateLimited',
  'Too many requests. Please wait a moment and try again.': 'signInRateLimited',
  'Your network address has been blocked by the server administrator.': 'networkAddressBlocked',
  'Please update your client application.': 'signInClientUpdateRequired',
  [SignInStrings.PasscodeRequired]: 'signInPasscodeRequired',
  [SignInStrings.IncorrectMfa]: 'signInIncorrectMfa',
  [SignInStrings.SignInCanceledMissingMfa]: 'signInCanceled',
  [SignInStrings.SignInDeniedFromTrustedDevice]: 'signInDenied',
  'Your account is awaiting administrator approval.': 'awaitingApprovalTitle',
  'This account has been suspended. Please contact an administrator.': 'signInSuspended',
  'Please confirm your email address before signing in. Check your inbox for the confirmation link.':
    'signInConfirmEmail',
  [UNSUPPORTED_PROTOCOL_VERSION]: 'signInUpdateApp',
  [EXPIRED_PROTOCOL_VERSION]: 'signInOldProtocol',
  [UNSUPPORTED_KEY_DERIVATION]: 'signInUnsupportedBrowser',
  [INVALID_PASSWORD_COST]: 'signInInsecureParameters',
  'Tried to sign in when an account already exists.': 'signInSignOutFirst',
  'Could not retrieve recovery key params': 'signInRecoveryFailed',
  'Could not sign in with recovery code': 'signInRecoveryFailed',
  'Sign out before starting account recovery.': 'signInSignOutFirst',
  'The new password and confirmation do not match.': 'signInRecoveryMismatch',
  'The account recovery code is invalid.': 'signInRecoveryInvalidCode',
  'Account recovery is unavailable.': 'signInRecoveryUnavailable',
  'Account recovery sign-in could not be completed.': 'signInRecoverySignInFailed',
  'Account recovery signed in, but local account setup did not finish.': 'signInRecoveryLocalSetupIncomplete',
  'The password change could not be completed.': 'signInRecoveryPasswordRetry',
  [CredentialsChangeStrings.Failed]: 'signInRecoveryPasswordRetry',
  [CredentialsChangeStrings.PasscodeRequired]: 'signInRecoveryPasscodeRequired',
  [CredentialsChangeStrings.RollbackRejected]: 'signInRecoveryRollbackRejected',
  [CredentialsChangeStrings.RollbackUnconfirmed]: 'signInRecoveryRollbackUnconfirmed',
  [CredentialsChangeStrings.LocalRollbackFailed]: 'signInRecoveryLocalRollbackFailed',
  'Your current account password is required.': 'settings:accountRecoveryPasswordRequired',
  'The account password is incorrect.': 'settings:accountRecoveryIncorrectPassword',
  [INVALID_PASSWORD]: 'settings:accountRecoveryIncorrectPassword',
  'The current password you entered is incorrect. Please try again.': 'settings:accountRecoveryIncorrectPassword',
  'The active account keys cannot be safely escrowed.': 'settings:accountRecoveryUnsafeKeys',
  'Account recovery could not be enabled.': 'settings:accountRecoveryEnableFailed',
}

export function signInErrorCopy(error: unknown, fallback: string): SignInCopy {
  const message =
    typeof error === 'object' && error && 'message' in error && typeof error.message === 'string'
      ? error.message
      : typeof error === 'string'
        ? error
        : undefined
  if (!message) {
    return { key: fallback }
  }
  if (Object.hasOwn(knownMessages, message)) {
    return { key: knownMessages[message] }
  }
  const minimum =
    /^The new password must contain at least (\d+) characters\.$/.exec(message)?.[1] ??
    /^Your password must be at least (\d+) characters in length\./.exec(message)?.[1]
  if (minimum) {
    return { key: 'signInRecoveryMinimum', minimum: Number(minimum) }
  }
  const version =
    /^Strict Sign In has refused the server's sign-in parameters\. The latest account version is (\d+), but the server is reporting a version of (\d+) for your account\./.exec(
      message,
    )
  if (version) {
    return { key: 'signInStrictVersion', latestVersion: version[1], reportedVersion: version[2] }
  }
  return { key: fallback }
}

export function renderSignInCopy(t: TFunction<'auth'>, copy: SignInCopy): string {
  const { key, minimum, reportedVersion, latestVersion } = copy
  return t(key, { minimum, reportedVersion, latestVersion })
}
