import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { waitForApplicationReady } from '../helpers/stress'

test('Quick export downloads a PDF from the packaged worker', async ({ page }) => {
  await page.goto('/')
  await waitForApplicationReady(page)
  await page.evaluate(async () => {
    const app = window.mainApplicationGroup!.primaryApplication!
    const template = app.items.createTemplateItem('Note', {
      title: 'Quick PDF probe',
      text: 'Packaged export preserves português.',
      noteType: 'plain-text',
      references: [],
    })
    const note = await app.mutator.insertItem(template)
    await app.sync.sync()
    await app.itemListController.selectUuids([note.uuid], true)
  })

  await page.getByRole('button', { name: 'Note options menu', exact: true }).click()
  await page.getByText('Export & print', { exact: true }).click()
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 15_000 }),
    page.getByText('Quick export to PDF', { exact: true }).click(),
  ])
  expect(download.suggestedFilename()).toBe('Quick PDF probe.pdf')
  expect((await readFile(await download.path())).subarray(0, 5).toString()).toBe('%PDF-')
})
