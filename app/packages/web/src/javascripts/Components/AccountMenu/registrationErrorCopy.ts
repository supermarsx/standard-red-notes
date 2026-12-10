export type RegistrationErrorCopy = { key: string; minimum?: number }

const knownErrors = new Map([
  ['User registration is currently not allowed.', 'registrationUnavailable'],
  ['Registration is not allowed for this email domain.', 'registrationDomainBlocked'],
  ['This email is already registered.', 'registrationEmailInUse'],
  ['This email is already registered for this workspace.', 'registrationWorkspaceEmailInUse'],
  ['An existing registration request is already in progress.', 'registrationInProgress'],
  ['Already registering.', 'registrationInProgress'],
  ['Could not complete the anti-bot verification challenge. Please try again.', 'registrationVerificationFailed'],
  ['Your passcode is required in order to register for an account.', 'registrationPasscodeRequired'],
  ['Please enter an email and a password to register.', 'registrationCredentialsRequired'],
  ['Username cannot be empty', 'signInValidEmail'],
  ['Username must be at least 3 characters long', 'signInValidEmail'],
  ['Username cannot be longer than 100 characters', 'signInValidEmail'],
  ['Tried to register when an account already exists.', 'signInSignOutFirst'],
  ['Too many successive server requests. Please wait a few minutes and try again.', 'signInRateLimited'],
])

export function registrationErrorCopy(error: unknown): RegistrationErrorCopy {
  const message =
    typeof error === 'object' && error && 'message' in error && typeof error.message === 'string'
      ? error.message
      : typeof error === 'string'
        ? error
        : ''
  const key = knownErrors.get(message)
  if (key) {
    return { key }
  }
  if (/^(?:Invalid|Unsupported) api version:/.test(message)) {
    return { key: 'registrationClientUnsupported' }
  }
  const minimum = /^Your password must be at least (\d+) characters in length\./.exec(message)?.[1]
  return minimum ? { key: 'signInRecoveryMinimum', minimum: Number(minimum) } : { key: 'registrationFailed' }
}
