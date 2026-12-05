export type WebAuthnRuntime = {
  isSecureContext?: boolean
  PublicKeyCredential?: unknown
}

type WebAuthnUnavailableReason = 'passkeyBrowserRequired' | 'passkeySecureContextRequired' | 'passkeyWebAuthnRequired'

/**
 * Return the concrete browser prerequisite that prevents a WebAuthn ceremony.
 * `isSecureContext` may be absent in a test/legacy runtime; modern browsers
 * expose an explicit false value on insecure origins.
 */
export function getWebAuthnUnavailableReason(
  runtime: WebAuthnRuntime | null = typeof window === 'undefined' ? null : window,
): WebAuthnUnavailableReason | undefined {
  if (runtime === null) {
    return 'passkeyBrowserRequired'
  }

  if (runtime.isSecureContext === false) {
    return 'passkeySecureContextRequired'
  }

  if (runtime.PublicKeyCredential === undefined) {
    return 'passkeyWebAuthnRequired'
  }

  return undefined
}

export function getAccountPasskeyRegistrationUnavailableReason({
  isSignedIn,
  isFullU2FClient,
  is2FAEnabled,
  webAuthnUnavailableReason,
}: {
  isSignedIn: boolean
  isFullU2FClient: boolean
  is2FAEnabled: boolean
  webAuthnUnavailableReason: WebAuthnUnavailableReason | undefined
}) {
  if (!isSignedIn) {
    return 'passkeySignInRequired'
  }

  if (!isFullU2FClient) {
    return 'passkeyWebAppRequired'
  }

  if (webAuthnUnavailableReason) {
    return webAuthnUnavailableReason
  }

  if (!is2FAEnabled) {
    return 'passkeyTwoFactorRequired'
  }

  return undefined
}
