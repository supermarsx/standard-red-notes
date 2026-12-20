import { expect, test } from '@playwright/test'
import { createSuperNote, openNote, superNoteWithDiagrams } from '../helpers/mermaid'

test('full-width charts follow the editor column while explicit Mermaid sizes survive resizing', async ({ page }) => {
  await page.setViewportSize({ width: 2600, height: 1200 })
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  const widths = [undefined, '100%', '50%', '480px']
  const note = JSON.parse(
    superNoteWithDiagrams(widths.map((width) => ({ name: width ?? 'Automatic', code: 'flowchart LR\nA-->B' }))),
  )
  const diagrams = note.root.children.filter((node: { type: string }) => node.type === 'mermaid')
  widths.forEach((width, index) => Object.assign(diagrams[index], { width, viewMode: 'preview' }))
  note.root.children.push(
    { type: 'gantt-chart', version: 1 },
    { type: 'timing-diagram', version: 1 },
    { type: 'stock-chart', version: 1 },
    {
      type: 'datatable',
      version: 1,
      data: {
        columns: ['Label', 'Value'],
        rows: [
          ['A', '4'],
          ['B', '7'],
        ],
        hideSource: true,
        chart: { type: 'bar', xColumn: 0, yColumns: [1] },
      },
    },
  )
  const title = 'Chart container widths'
  await openNote(page, await createSuperNote(page, title, JSON.stringify(note)), title)
  const editor = page.locator('#super-editor-content:visible')
  await expect(editor.locator('[data-datatable-block] [data-chart-frame]')).toBeAttached()
  await expect(editor.locator('[data-mermaid-block] [data-mermaid-viewport]')).toHaveCount(widths.length)

  for (const width of [2600, 1100, 2600]) {
    await page.setViewportSize({ width, height: 1200 })
    const measure = () =>
      editor.evaluate((root) => {
        const style = getComputedStyle(root)
        const column = root.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
        const blocks = root.querySelectorAll(
          '[data-mermaid-block], [data-gantt-block], [data-timing-block], [data-stock-chart-block], [data-datatable-block]',
        )
        return {
          wide: column > 1200,
          column,
          sizes: Array.from(blocks, (block) => block.getBoundingClientRect().width),
        }
      })
    await expect(async () => {
      const { wide, column, sizes } = await measure()
      expect(wide).toBe(width === 2600)
      const expected = [column, column, column / 2, Math.min(480, column), column, column, column, column]
      expect(sizes).toHaveLength(expected.length)
      sizes.forEach((size, index) => expect(Math.abs(size - expected[index])).toBeLessThanOrEqual(1))
    }).toPass({ timeout: 5000 })
  }
})
