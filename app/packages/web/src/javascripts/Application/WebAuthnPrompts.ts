type Browser = typeof import('@simplewebauthn/browser')

// Share the async boundary across sign-in, app lock and the authentication iframe.
export const startRegistration: Browser['startRegistration'] = async (options) => {
  const browser = await import('@simplewebauthn/browser')
  return browser.startRegistration(options)
}

export const startAuthentication: Browser['startAuthentication'] = async (options) => {
  const browser = await import('@simplewebauthn/browser')
  return browser.startAuthentication(options)
}
