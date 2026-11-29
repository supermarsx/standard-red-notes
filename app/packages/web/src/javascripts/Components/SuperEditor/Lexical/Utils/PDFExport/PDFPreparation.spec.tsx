/** @jest-environment jsdom */
jest.mock('@react-pdf/renderer', () => ({
  Font: { register: jest.fn() },
  StyleSheet: { create: (value: unknown) => value },
}))
jest.mock('./PDFWorker.worker', () => ({ __esModule: true, default: class {} }))
jest.mock('unicode-script', () => ({ unicodeScripts: () => [] }))
import { createHeadlessEditor } from '@lexical/headless'
import { $createParagraphNode, $createTextNode, $getRoot } from 'lexical'
import { $createInlineFileNode, InlineFileNode } from '../../../Plugins/InlineFilePlugin/InlineFileNode'
import { $generatePDFFromNodes } from './PDFExport'
import { PDF_PAGE_PADDING, PDF_BLOCK_GAP } from './PDFLayoutConstants'
beforeEach(() => {
  Object.defineProperty(globalThis, 'fetch', { configurable: true, writable: true, value: jest.fn() })
})

const create = () =>
  createHeadlessEditor({
    nodes: [InlineFileNode],
    onError: (error) => {
      throw error
    },
  })
afterEach(() => {
  jest.restoreAllMocks()
  jest.useRealTimers()
})

it('does not stall indefinitely checking optional fonts', async () => {
  jest.useFakeTimers()
  jest.spyOn(globalThis, 'fetch').mockImplementation(() => new Promise(() => {}))
  const editor = create()
  editor.update(
    () => {
      $getRoot().append($createParagraphNode().append($createTextNode('Hello')))
    },
    { discrete: true },
  )
  const render = jest.fn().mockResolvedValue(new Blob(['%PDF-']))
  const pending = $generatePDFFromNodes(editor, 'A4', undefined, Date.now(), render)
  await jest.advanceTimersByTimeAsync(3_000)
  await pending
  expect(render).toHaveBeenCalledWith(expect.any(Array), 'A4', expect.any(Array), false, undefined)
  expect(jest.getTimerCount()).toBe(0)
})
it('fits tall images inside page height as well as width, retaining their aspect ratio', async () => {
  jest.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: false } as Response)
  class ImageFixture {
    onload: (() => void) | null = null
    onerror: (() => void) | null = null
    naturalWidth = 800
    naturalHeight = 10_000
    set src(_value: string) {
      queueMicrotask(() => this.onload?.())
    }
  }
  jest.spyOn(window, 'Image').mockImplementation(() => new ImageFixture() as never)
  const editor = create()
  editor.update(
    () => {
      $getRoot().append($createInlineFileNode('data:image/png;base64,chart', 'image/png', 'Tall chart'))
    },
    { discrete: true },
  )
  const render = jest.fn().mockResolvedValue(new Blob(['%PDF-']))
  await $generatePDFFromNodes(editor, 'A4', undefined, Date.now(), render)
  const image = render.mock.calls[0][0][0]
  expect(image.type).toBe('Image')
  expect(image.style.height).toBeLessThanOrEqual(841.89 - 2 * PDF_PAGE_PADDING - PDF_BLOCK_GAP)
  expect(image.style.width / image.style.height).toBeCloseTo(800 / 10_000)
})
