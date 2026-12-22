import { WebApplication } from '@/Application/WebApplication'
import { startRegistration, startAuthentication } from '@/Application/WebAuthnPrompts'
import i18n from 'i18next'
import {
  AppLockPasskeyCredential,
  AppLockPasskeyStorageKey,
  buildAppLockAuthenticationOptions,
  buildAppLockRegistrationOptions,
  hasRegisteredAppLockPasskey,
  normalizeAppLockPasskeyCredential,
  rpIdFromHostname,
} from './appLockPasskey'
import { getWebAuthnUnavailableReason } from './passkeyAvailability'

/**
 * Standard Red Notes: Passkey app-lock — application-bound side effects.
 *
 * Impure counterpart to `appLockPasskey.ts`. Runs the browser WebAuthn ceremonies
 * (reusing the same `@simplewebauthn/browser` helpers the sign-in passkey uses)
 * and reads/writes the registered credential via the app storage K/V.
 *
 * SECURITY SCOPE: this is a LOCAL UI ACCESS GATE only (see appLockPasskey.ts). A
 * successful assertion grants local unlock; it does NOT decrypt data and does NOT
 * touch the E2E encryption keys (which derive from the account password / local
 * passcode).
 */

/**
 * Read the raw stored credential, defending against the app-KV early-load throw.
 *
 * `application.getValue` THROWS "Attempting to get storage key … before loading
 * local storage" if called before the app's local data has loaded.
 * `isAppLockPasskeyRegistered` is read from `ApplicationView` (on launch and on
 * biometric soft-lock changes), so a read failure of any kind must degrade to
 * "no credential" (the safe default: do not engage the passkey gate) rather than
 * crash the React render.
 */
function readStoredCredential(application: WebApplication): Partial<AppLockPasskeyCredential> | undefined {
  try {
    return application.getValue<Partial<AppLockPasskeyCredential> | undefined>(AppLockPasskeyStorageKey)
  } catch {
    return undefined
  }
}

/** Read the registered app-lock passkey credential (normalized), or null. */
export function getAppLockPasskeyCredential(application: WebApplication): AppLockPasskeyCredential | null {
  return normalizeAppLockPasskeyCredential(readStoredCredential(application))
}

/**
 * A passkey may only be an additional local gate when a passcode remains
 * available as a recovery factor. This also makes legacy credentials fail open
 * after their passcode has been removed instead of permanently locking the
 * local vault behind an unavailable authenticator.
 */
export function hasAppLockPasscodeFallback(application: WebApplication): boolean {
  try {
    return application.hasPasscode()
  } catch {
    return false
  }
}

/** True iff a usable, recoverable app-lock passkey is registered on this device. */
export function isAppLockPasskeyRegistered(application: WebApplication): boolean {
  return hasAppLockPasscodeFallback(application) && hasRegisteredAppLockPasskey(readStoredCredential(application))
}

/**
 * Whether this device/browser can support a passkey app-lock. Requires the
 * WebAuthn API and excludes native mobile web (which uses biometrics instead).
 */
export function isAppLockPasskeySupported(application: WebApplication): boolean {
  return getAppLockPasskeyUnavailableReason(application) === undefined
}

/** A user-facing explanation for every known app-lock passkey blocker. */
export function getAppLockPasskeyUnavailableReason(application: WebApplication) {
  if (application.isNativeMobileWeb()) {
    return 'passkeyMobileBiometric'
  }

  return getWebAuthnUnavailableReason()
}

function currentRpId(): string {
  return rpIdFromHostname(typeof window !== 'undefined' ? window.location.hostname : undefined)
}

/**
 * Register a platform passkey to unlock the app. Runs the WebAuthn `create`
 * ceremony and, on success, persists the credential locally. Returns the stored
 * credential, or null if the user cancelled / the ceremony failed.
 */
export async function registerAppLockPasskey(
  application: WebApplication,
  label = 'This device',
): Promise<AppLockPasskeyCredential | null> {
  if (!hasAppLockPasscodeFallback(application)) {
    return null
  }

  const appLockName = i18n.isInitialized ? i18n.t('settings:appLock') : undefined
  const optionsJSON = buildAppLockRegistrationOptions({
    rpId: currentRpId(),
    rpName: appLockName ? `Standard Red Notes (${appLockName})` : undefined,
    userName: appLockName,
  })

  let registration
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    registration = await startRegistration({ optionsJSON: optionsJSON as any })
  } catch (error) {
    // User cancelled, no platform authenticator, or ceremony error: do not register.
    console.error('App-lock passkey registration failed or was cancelled', error)
    return null
  }

  if (!registration || !registration.id) {
    return null
  }

  const credential: AppLockPasskeyCredential = {
    credentialId: registration.id,
    label,
    registeredAt: Date.now(),
  }

  application.setValue(AppLockPasskeyStorageKey, credential)
  return credential
}

/** Remove the registered app-lock passkey (disables passkey unlock on this device). */
export async function removeAppLockPasskey(application: WebApplication): Promise<void> {
  await application.removeValue(AppLockPasskeyStorageKey)
}

/**
 * Run an unlock assertion against the registered app-lock passkey. Returns true
 * only if the WebAuthn `get` ceremony succeeds and returns the registered
 * credential id. Cancellation/failure returns false (caller stays locked).
 */
export async function authenticateAppLockPasskey(application: WebApplication): Promise<boolean> {
  if (!hasAppLockPasscodeFallback(application)) {
    return false
  }

  const credential = getAppLockPasskeyCredential(application)
  if (!credential) {
    return false
  }

  const optionsJSON = buildAppLockAuthenticationOptions({
    rpId: currentRpId(),
    credentialId: credential.credentialId,
  })

  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const assertion = await startAuthentication({ optionsJSON: optionsJSON as any })
    // The browser only returns an assertion for a credential the platform
    // authenticator holds; confirm it matches the registered credential id.
    return !!assertion && assertion.id === credential.credentialId
  } catch (error) {
    console.error('App-lock passkey unlock failed or was cancelled', error)
    return false
  }
}

/**
 * Recover from an unavailable passkey after the normal passcode gate has
 * already been satisfied. The lock screen calls this only after launch, but the
 * protection-state check is kept here as defense in depth so an unverified
 * caller cannot remove the additional gate.
 */
export async function disableAppLockPasskeyAfterVerifiedPasscode(application: WebApplication): Promise<boolean> {
  if (!hasAppLockPasscodeFallback(application) || (await application.protections.isLocked())) {
    return false
  }

  await removeAppLockPasskey(application)
  return true
}
