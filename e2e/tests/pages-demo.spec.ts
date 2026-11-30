import { expect, test } from '@playwright/test'

// Only the Pages artifact contains the intentionally local guest workspace.
const demoUrl = process.env.SRN_DEMO_TEST_URL
test.skip(!demoUrl, 'Set SRN_DEMO_TEST_URL to the deployed or locally served demo directory.')

test('edits a local demo note, persists across reloads, and leaves other origin storage alone', async ({
  page,
  context,
}) => {
  test.setTimeout(120_000)
  const base = new URL(demoUrl!)
  const sentinel = await context.newPage()
  const probe = new URL('/__pages_demo_isolation_probe__', base).href
  await sentinel.route(probe, (route) =>
    route.fulfill({ contentType: 'text/html', body: '<title>Sibling page</title>' }),
  )
  await sentinel.goto(probe)
  await sentinel.evaluate(() => {
    localStorage.setItem('descriptors', 'sibling workspace sentinel')
    localStorage.setItem('keychain', 'sibling keychain sentinel')
    sessionStorage.setItem('docs-test', 'sibling session sentinel')
  })

  const unexpected: string[] = []
  context.on('request', (request) => {
    const url = new URL(request.url())
    if (url.protocol === 'blob:' || url.protocol === 'data:') return
    if (
      url.origin !== base.origin ||
      !url.pathname.startsWith(base.pathname) ||
      /\/(?:v1|auth|api)(?:\/|$)/.test(url.pathname) ||
      !['GET', 'HEAD'].includes(request.method())
    ) {
      unexpected.push(`${request.method()} ${url.origin}${url.pathname}`)
    }
  })
  page.on('websocket', (socket) => unexpected.push(`WebSocket ${new URL(socket.url()).origin}`))
  await page.goto(base.href + '?invite=demo-route-must-remain-local')
  const welcome = page.locator('.content-list-item').filter({ hasText: 'Welcome to Standard Red Notes' })
  const scratch = page.locator('.content-list-item').filter({ hasText: 'Scratchpad' })
  await expect(welcome).toHaveCount(1, { timeout: 60_000 })
  await expect(scratch).toHaveCount(1)
  await welcome.click()
  await expect(page.getByText('Your browser is your workspace', { exact: true }).last()).toBeVisible()
  await scratch.click()
  const editor = page.locator('textarea#note-text-editor:visible')
  const edited = 'A demo edit that survives reload.'
  await editor.fill(edited)
  await welcome.click()

  // Observe actual IndexedDB durability from the sibling document. The test never
  // calls a save/sync helper or otherwise changes the application's write timing.
  await expect
    .poll(
      () =>
        sentinel.evaluate(async (text) => {
          const db = await new Promise<IDBDatabase>((resolve, reject) => {
            const open = indexedDB.open('pages-demo-standard-red-notes:standardnotes')
            open.onsuccess = () => resolve(open.result)
            open.onerror = () => reject(open.error)
          })
          try {
            return await new Promise<boolean>((resolve, reject) => {
              const read = db.transaction('items').objectStore('items').get('7aff18e3-5dc4-4768-acf1-6723b490c17a')
              read.onsuccess = () => resolve(JSON.stringify(read.result ?? '').includes(text))
              read.onerror = () => reject(read.error)
            })
          } finally {
            db.close()
          }
        }, edited),
      { timeout: 20_000 },
    )
    .toBe(true)

  await page.reload()
  await expect(welcome).toHaveCount(1)
  await expect(scratch).toHaveCount(1)
  await scratch.click()
  await expect(editor).toHaveValue(edited)
  expect(
    await sentinel.evaluate(() => [
      localStorage.getItem('descriptors'),
      localStorage.getItem('keychain'),
      sessionStorage.getItem('docs-test'),
    ]),
  ).toEqual(['sibling workspace sentinel', 'sibling keychain sentinel', 'sibling session sentinel'])
  expect(await sentinel.evaluate(async () => (await indexedDB.databases()).map((db) => db.name))).not.toContain(
    'standardnotes',
  )
  expect(unexpected).toEqual([])
})
