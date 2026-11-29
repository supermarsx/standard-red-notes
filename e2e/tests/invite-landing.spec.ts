import { expect, test } from '@playwright/test'

test.describe('registration request', () => {
  // The registration response is simulated only for this case. All other cases
  // run with the published PWA service worker.
  test.use({ serviceWorkers: 'block' })

  test('a signup invite survives Back and reaches registration with the confirmation flow intact', async ({ page }) => {
    await page.route(
      (url) => url.pathname.endsWith('/v1/meta'),
      (route) => route.fulfill({ json: { data: { captchaUIUrl: '' } } }),
    )
    await page.route(
      (url) => url.pathname.endsWith('/v1/users'),
      (route) => route.fulfill({ json: { data: { pendingApproval: true } } }),
    )
    await page.goto('/?invite=browser-test-invitation')
    const landing = page.getByRole('main', { name: 'You’re invited' })
    await expect(landing).toBeVisible()
    await expect(landing.getByText('Invite', { exact: true })).toBeVisible()
    await expect(landing.getByText('Custom', { exact: true })).toHaveCount(0)

    await landing.getByPlaceholder('Email', { exact: true }).fill('invitee@example.test')
    await landing.getByPlaceholder('Password', { exact: true }).fill('a-random-test-password')
    await landing.getByRole('button', { name: 'Next', exact: true }).click()
    await expect(landing.getByPlaceholder('Confirm password')).toBeVisible()
    await landing.getByRole('button', { name: 'Go back' }).click()
    await expect(landing.getByPlaceholder('Email', { exact: true })).toHaveValue('invitee@example.test')
    await landing.getByRole('button', { name: 'Next', exact: true }).click()
    await landing.getByPlaceholder('Confirm password').fill('a-random-test-password')
    const registration = page.waitForRequest(
      (request) => new URL(request.url()).pathname.endsWith('/v1/users') && request.method() === 'POST',
    )
    await landing.getByRole('button', { name: 'Create account & sign in' }).click()
    const body = (await registration).postDataJSON()
    expect(body.invite_token).toBe('browser-test-invitation')
    expect(body.email).toBe('invitee@example.test')
    expect(body.password).toBeTruthy()
    expect(body.password).not.toBe('a-random-test-password')
    await expect(landing.getByText('Awaiting approval', { exact: true })).toBeVisible()
    await landing.getByRole('button', { name: 'Close', exact: true }).click()
    await expect(landing).toHaveCount(0)
    await expect(page).not.toHaveURL(/invite=/)
  })
})

test('existing-account sign-in discards the signup credential and preserves URL state', async ({ page }) => {
  await page.goto('/?invite=browser-test-invitation&source=mail#inbox')
  const landing = page.getByRole('main', { name: 'You’re invited' })
  await landing.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(landing).toHaveCount(0)
  await expect(page).toHaveURL(/[?]source=mail#inbox$/)
  const signIn = page.getByRole('main', { name: 'Sign in' })
  await expect(signIn.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible()
  await expect(signIn.getByPlaceholder('Email', { exact: true })).toBeFocused()
  await signIn.getByRole('button', { name: 'Go back' }).click()
  await expect(signIn).toHaveCount(0)
})

test.describe('European Portuguese invitation', () => {
  test.use({ locale: 'pt-PT' })

  test('displays account creation and password confirmation in Portuguese', async ({ page }) => {
    await page.goto('/?invite=browser-test-invitation')
    const landing = page.getByRole('main', { name: 'Recebeu um convite' })
    await expect(landing).toBeVisible()
    await expect(landing.getByText('Convite', { exact: true })).toBeVisible()
    await expect(landing.getByRole('button', { name: 'Iniciar sessão', exact: true })).toBeVisible()
    await landing.locator('input[type="email"]').fill('convite@example.test')
    await landing.getByPlaceholder('Palavra-passe', { exact: true }).fill('uma-palavra-passe-de-teste')
    await landing.getByRole('button', { name: 'Seguinte', exact: true }).click()
    await expect(landing.getByPlaceholder('Confirmar palavra-passe')).toBeVisible()
  })
})
