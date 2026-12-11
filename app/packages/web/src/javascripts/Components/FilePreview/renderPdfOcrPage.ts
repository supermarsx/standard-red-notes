import type { PDFPageProxy } from './pdfjs'

export class PdfOcrPageRenderError extends Error {
  constructor(
    readonly pageNumber: number,
    cause: unknown,
  ) {
    super('Could not render a PDF page for OCR', { cause })
  }
}

export async function renderPdfOcrPage(page: PDFPageProxy, scale: number): Promise<HTMLCanvasElement> {
  try {
    const viewport = page.getViewport({ scale })
    const canvas = document.createElement('canvas')
    canvas.width = Math.floor(viewport.width)
    canvas.height = Math.floor(viewport.height)
    const context = canvas.getContext('2d')
    if (!context) {
      throw new Error('Could not get a 2D canvas context')
    }

    await page.render({ canvas: null, canvasContext: context, viewport }).promise
    return canvas
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw error
    }
    throw new PdfOcrPageRenderError(page.pageNumber, error)
  }
}
