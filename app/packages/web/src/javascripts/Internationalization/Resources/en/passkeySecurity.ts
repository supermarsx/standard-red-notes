const passkeySecurity = {
  passkeyUnlock: 'Unlock with passkey',
  passkeyUnlockHelp: 'Verify with your passkey to unlock the app on this device.',
  passkeyWaiting: 'Waiting for passkey…',
  passkeyVerificationFailed: 'Passkey verification was canceled or failed. Try again.',
  passkeyDisableConfirm: 'Use your verified app passcode and disable the passkey lock on this device?',
  passkeyUsePasscodeTitle: 'Use passcode instead?',
  passkeyUsePasscode: 'Use passcode',
  passkeyUseVerifiedPasscode: 'Use verified passcode instead',
  passkeyDisableRetry:
    'The passkey lock could not be disabled. Lock and unlock the app with your passcode, then try again.',
  passkeyDisableFailed: 'The passkey lock could not be disabled. Try again.',
  passkeyPasscodeRequired:
    'Set an app passcode first. You can use it to recover access if your passkey becomes unavailable.',
  passkeyLocalHelp:
    'Register a passkey (Touch ID, Windows Hello, or a security key) to unlock the app on this device. The passkey controls local access and leaves your encryption keys unchanged. Keep your app passcode as a recovery method.',
  passkeyRegister: 'Register passkey',
  passkeyRegistered: 'Passkey registered. You can use it to unlock the app on this device.',
  passkeyRegistrationFailed: 'Passkey registration was canceled or failed.',
  passkeyInactive: 'The stored passkey is inactive. Set a recovery passcode to use it.',
  passkeyRemove: 'Remove passkey',
  passkeyRemoveTitle: 'Remove passkey?',
  passkeyRemoveConfirm:
    'Remove the passkey used to unlock the app on this device? You can still unlock it with your passcode.',
  passkeyRemoved: 'Passkey removed.',
  passkeyMobileBiometric: 'Use the biometric lock in the mobile app.',
  passkeyBrowserRequired: 'Passkey registration is available after the app loads in a browser or desktop window.',
  passkeySecureContextRequired:
    'Passkeys require a secure HTTPS connection or localhost. Open this server over HTTPS and try again.',
  passkeyWebAuthnRequired:
    'This browser or device lacks WebAuthn passkey support. Try a current browser with passkeys enabled.',
  passkeySignInRequired: 'Sign in or create an account before adding a passkey or security key.',
  passkeyWebAppRequired: 'Use the web app to add an account passkey or security key.',
  passkeyTwoFactorRequired: 'Enable two-factor authentication before adding a passkey or security key.',
  passkeyAccountTitle: 'Passkeys and security keys',
  passkeyAccountHelp:
    'Authenticate with a passkey (Touch ID, Windows Hello, or your phone) or a hardware security key such as a YubiKey. Passkeys use WebAuthn for authentication. Your account password is still required to decrypt your data.',
  passkeyAddAccount: 'Add passkey or security key',
  passkeyDevices: 'Devices',
  passkeyDeviceName: 'Passkey or device name',
  passkeyNameRequired: 'Enter a name for the passkey or device.',
  passkeyListFailed: 'Could not load account passkeys. Try again.',
  passkeyDeleteFailed: 'Could not remove the account passkey. Try again.',
}

export default passkeySecurity
