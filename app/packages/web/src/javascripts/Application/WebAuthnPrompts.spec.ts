it('loads the browser library on the first passkey prompt and shares it across ceremonies', async () => {
  const startRegistration = jest.fn().mockResolvedValue('registered')
  const startAuthentication = jest.fn().mockResolvedValue('authenticated')
  const loadBrowser = jest.fn(() => ({ startRegistration, startAuthentication }))
  jest.doMock('@simplewebauthn/browser', loadBrowser)

  const prompts = await import('./WebAuthnPrompts')
  expect(loadBrowser).not.toHaveBeenCalled()

  const registration = { optionsJSON: { challenge: 'register' } } as Parameters<typeof prompts.startRegistration>[0]
  await expect(prompts.startRegistration(registration)).resolves.toBe('registered')
  expect(startRegistration).toHaveBeenCalledWith(registration)

  const authentication = { optionsJSON: { challenge: 'verify' } }
  await expect(prompts.startAuthentication(authentication)).resolves.toBe('authenticated')
  expect(startAuthentication).toHaveBeenCalledWith(authentication)
  expect(loadBrowser).toHaveBeenCalledTimes(1)
})
