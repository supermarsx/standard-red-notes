import { getAccountPasskeyRegistrationUnavailableReason, getWebAuthnUnavailableReason } from './passkeyAvailability'

describe('passkey availability', () => {
  it('explains insecure and unsupported WebAuthn runtimes', () => {
    expect(getWebAuthnUnavailableReason(null)).toBe('passkeyBrowserRequired')
    expect(getWebAuthnUnavailableReason({ isSecureContext: false, PublicKeyCredential: {} })).toBe(
      'passkeySecureContextRequired',
    )
    expect(getWebAuthnUnavailableReason({ isSecureContext: true })).toBe('passkeyWebAuthnRequired')
    expect(getWebAuthnUnavailableReason({ isSecureContext: true, PublicKeyCredential: {} })).toBeUndefined()
  })

  it.each([
    [{ isSignedIn: false, isFullU2FClient: true, is2FAEnabled: true }, 'passkeySignInRequired'],
    [{ isSignedIn: true, isFullU2FClient: false, is2FAEnabled: true }, 'passkeyWebAppRequired'],
    [{ isSignedIn: true, isFullU2FClient: true, is2FAEnabled: false }, 'passkeyTwoFactorRequired'],
  ])('identifies the account registration blocker', (state, expectedReason) => {
    expect(
      getAccountPasskeyRegistrationUnavailableReason({
        ...state,
        webAuthnUnavailableReason: undefined,
      }),
    ).toBe(expectedReason)
  })

  it('surfaces a browser prerequisite before the 2FA prerequisite', () => {
    expect(
      getAccountPasskeyRegistrationUnavailableReason({
        isSignedIn: true,
        isFullU2FClient: true,
        is2FAEnabled: false,
        webAuthnUnavailableReason: 'passkeySecureContextRequired',
      }),
    ).toBe('passkeySecureContextRequired')
  })

  it('allows account registration only when every prerequisite is met', () => {
    expect(
      getAccountPasskeyRegistrationUnavailableReason({
        isSignedIn: true,
        isFullU2FClient: true,
        is2FAEnabled: true,
        webAuthnUnavailableReason: undefined,
      }),
    ).toBeUndefined()
  })
})
