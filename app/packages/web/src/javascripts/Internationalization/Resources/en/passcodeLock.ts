const passcodeLock = {
  passcodeLockTitle: 'Passcode lock',
  passcodeLockHelp: 'Add a passcode to lock the app and encrypt the keys stored on this device.',
  passcodeLockAdd: 'Add passcode',
  passcodeLockTemporary:
    'Temporary sessions cannot use a passcode. Sign out, then sign back in with “{{staySignedIn}}” selected.',
  passcodeLockField: 'Passcode',
  passcodeLockConfirm: 'Confirm passcode',
  passcodeLockSet: 'Set passcode',
  passcodeLockEnabled: 'Passcode lock is enabled.',
  passcodeLockChange: 'Change passcode',
  passcodeLockRemove: 'Remove passcode',
  passcodeLockAutoTitle: 'Autolock',
  passcodeLockAutoHelp: 'The autolock timer starts when the window or tab loses focus.',
  passcodeLockRequire: 'Require passcode',
  passcodeLockOff: 'Off',
  passcodeLockImmediate: 'Immediately',
  passcodeLockOnQuit: 'On quit',
  passcodeLockEnter: 'Please enter a passcode.',
  passcodeLockMismatch: 'The two passcodes you entered do not match. Please try again.',
  passcodeLockChanging:
    'A passcode change is in progress. You may lose data if you quit the app. Are you sure you want to quit?',
  passcodeLockRemoving:
    'Passcode removal is in progress. You may lose data if you quit the app. Are you sure you want to quit?',
  passcodeLockKeyStorageWindows:
    'Your keys are stored in Windows Credential Manager. Adding a passcode prevents the operating system from reading them.',
  passcodeLockKeyStorageMac:
    'Your keys are stored in the macOS Keychain. Adding a passcode prevents the operating system from reading them.',
  passcodeLockKeyStorageOther:
    'Your keys are stored in the operating system’s password manager. Adding a passcode prevents the operating system from reading them.',
}

export default passcodeLock
