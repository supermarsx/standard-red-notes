import { expect, test, type FrameLocator } from '@playwright/test'

// Exercise the published editor and its real component-relay protocol. The
// host stores exactly the note payload the iframe emits and reopens that copy.
const host = `<iframe id="editor" style="width:100%;height:90vh" src="/components/assets/org.standardnotes.standard-sheets/dist/index.html"></iframe>
<script>
const frame = document.querySelector('iframe')
const uuid = '3fce3029-16ff-4f7d-8810-422fe5191ec9'
const otherUuid = '1970d864-85dd-48f7-8c22-695c461dc6ee'
const send = message => frame.contentWindow.postMessage(message, location.origin)
frame.onload = () => send({action:'component-registered',sessionKey:'sheets-test',data:{environment:'web',platform:'web'}})
let stream
const select = (id, key) => {
  const text = localStorage.getItem(key) || JSON.stringify({sheets:[{name:'Sheet1'}],rows:75,columns:26})
  send({action:'reply',original:stream,data:{item:{uuid:id,content_type:'Note',content:{text}}}})
}
addEventListener('open-other-test-sheet', () => select(otherUuid, 'other-sheet'))
addEventListener('message', ({data,source}) => {
  if (source !== frame.contentWindow) return
  const reply = payload => send({action:'reply',original:data,data:payload})
  if (data.action === 'stream-context-item') {
    stream = data
    select(uuid, 'sheet-note')
  }
  if (data.action === 'save-items') {
    for (const note of data.data.items) localStorage.setItem(note.uuid === uuid ? 'sheet-note' : 'other-sheet', note.content.text)
    reply({})
  }
})
</script>`

const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAADAAAAAkCAIAAABAJy5dAAAAPElEQVR4nO3OMQ0AIBAAsdeCB/xrwQkamI6hSQV0zl5fmXwgJCQkVA+EhISE6oGQkJBQPRASEhKqB0KPLlxLOnmfPtooAAAAAElFTkSuQmCC',
  'base64',
)
const imageData = 'data:image/png;base64,' + png.toString('base64')

test.beforeEach(async ({ page }) => {
  await page.route('**/spreadsheet-image-test-host', (route) => route.fulfill({ contentType: 'text/html', body: host }))
})

async function insertImage(editor: FrameLocator) {
  await editor.getByTitle('Insert image', { exact: true }).click()
  await editor
    .locator('.k-spreadsheet-insert-image-dialog input')
    .setInputFiles({ name: 'pixel.png', mimeType: 'image/png', buffer: png })
  await editor.getByRole('button', { name: 'OK', exact: true }).click()
}

test('switches sheet chrome direction live while keeping Arabic and Latin cells at their original addresses', async ({
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      'sheet-note',
      JSON.stringify({
        sheets: [
          {
            name: 'مبيعات',
            rows: [{ cells: [{ value: 'السعر 42' }, { value: 'ID 42' }] }],
          },
        ],
        rows: 75,
        columns: 26,
      }),
    ),
  )
  await page.goto('/spreadsheet-image-test-host')
  const sheet = page.frameLocator('#editor')
  const arabic = sheet.locator('.k-spreadsheet-cell > div', {
    hasText: 'السعر 42',
  })
  const english = sheet.locator('.k-spreadsheet-cell > div', {
    hasText: 'ID 42',
  })
  await expect(arabic).toBeVisible()
  for (const [language, direction] of [
    ['ar', 'rtl'],
    ['en', 'ltr'],
  ]) {
    await page
      .locator('#editor')
      .evaluate((iframe, data) => (iframe as HTMLIFrameElement).contentWindow!.postMessage(data, '*'), {
        type: 'sn-sheets-direction',
        language,
        direction,
      })
    await expect(sheet.locator('html')).toHaveAttribute('dir', direction)
    await expect(sheet.locator('html')).toHaveAttribute('lang', language)
    await expect(arabic).toHaveCSS('unicode-bidi', 'plaintext')
    await english.click()
    await expect(sheet.getByRole('combobox', { name: 'Name Box' })).toHaveValue('B1')
  }
})

test('a spreadsheet image survives rebuilding and reopening the sheet and its removal is saved', async ({ page }) => {
  await page.goto('/spreadsheet-image-test-host')
  const editor = page.frameLocator('#editor')
  await insertImage(editor)
  const savedImages = () =>
    page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('sheet-note') || '{}').images || {}))
  await expect.poll(savedImages).toEqual([imageData])
  await editor.getByText('Insert', { exact: true }).first().click()
  await editor.getByRole('button', { name: 'Add row below', exact: true }).click()
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('sheet-note')!).rows)).toBe(76)
  const content = await page.evaluate(() => JSON.parse(localStorage.getItem('sheet-note')!))
  expect(content.images[content.sheets[0].drawings[0].image]).toBe(imageData)
  await page.reload()
  const drawing = editor.locator('.k-spreadsheet-drawing')
  await expect(drawing.first()).toBeVisible()
  await expect(drawing.locator('.k-spreadsheet-drawing-image')).toHaveCSS('background-image', `url("${imageData}")`)
  await drawing.first().click({ button: 'right' })
  await editor.locator('[data-action="delete-drawing"]').click()
  await expect.poll(savedImages).toEqual([])
  await page.reload()
  await expect(editor.locator('.k-spreadsheet-view')).toBeVisible()
  await expect(editor.locator('.k-spreadsheet-drawing')).toHaveCount(0)
})

test('a delayed image read belongs to the original note after switching spreadsheets', async ({ page }) => {
  await page.addInitScript(() => {
    const nativeRead = FileReader.prototype.readAsDataURL
    FileReader.prototype.readAsDataURL = function (file) {
      document.body.dataset.imageReads = String(1 + Number(document.body.dataset.imageReads || 0))
      window.addEventListener('finish-test-image-read', () => nativeRead.call(this, file), { once: true })
    }
  })
  await page.goto('/spreadsheet-image-test-host')
  const editor = page.frameLocator('#editor')
  await insertImage(editor)
  await expect(editor.locator('body')).toHaveAttribute('data-image-reads', '1')
  await page.evaluate(() => window.dispatchEvent(new Event('open-other-test-sheet')))
  await expect(editor.locator('.k-spreadsheet-drawing')).toHaveCount(0)
  await editor.locator('body').evaluate(() => window.dispatchEvent(new Event('finish-test-image-read')))
  await expect
    .poll(() => page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('sheet-note') || '{}').images || {})))
    .toEqual([imageData])
  expect(
    await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('other-sheet') || '{}').images || {})),
  ).toEqual([])
})

test('a sheet with a missing historical image retains its cells and a new image gets its own drawing', async ({
  page,
}) => {
  await page.addInitScript(() => {
    if (window !== window.top) return
    localStorage.setItem(
      'sheet-note',
      JSON.stringify({
        sheets: [
          {
            name: 'Sheet1',
            rows: [{ index: 0, cells: [{ index: 2, value: 'keep this cell' }] }],
            drawings: [{ topLeftCell: 'B5', width: 12, height: 10, opacity: 1, image: '1' }],
          },
        ],
        rows: 75,
        columns: 26,
      }),
    )
  })
  await page.goto('/spreadsheet-image-test-host')
  const editor = page.frameLocator('#editor')
  await insertImage(editor)
  await expect
    .poll(() => page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('sheet-note')!).images || {})))
    .toEqual([imageData])
  const note = await page.evaluate(() => JSON.parse(localStorage.getItem('sheet-note')!))
  expect(note.sheets[0].rows[0].cells[0].value).toBe('keep this cell')
  expect(note.sheets[0].drawings).toHaveLength(2)
  expect(note.images[note.sheets[0].drawings[0].image]).toBeUndefined()
  expect(note.images[note.sheets[0].drawings[1].image]).toBe(imageData)
})
