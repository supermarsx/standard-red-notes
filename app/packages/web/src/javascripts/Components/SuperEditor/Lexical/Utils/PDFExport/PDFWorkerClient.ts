// @ts-expect-error The worker loader supplies the default constructor.
import PDFWorker, { type PDFWorkerInterface } from './PDFWorker.worker'
import { wrap } from 'comlink'
import { withExportTimeout } from './exportTimeout'
import { validatePdfPageGeometry } from './pageLayoutRender'

export function createPDFWorkerRenderer(
  createWorker: () => Worker,
  connect: (worker: Worker) => PDFWorkerInterface,
): PDFWorkerInterface['renderPDF'] {
  let worker: Worker | undefined
  let client: PDFWorkerInterface | undefined
  let tail: Promise<unknown> = Promise.resolve()
  return (nodes, pageSize, fonts, useCustomFonts, options) => {
    const result = tail.then(() => {
      validatePdfPageGeometry(options)
      worker ??= createWorker()
      client ??= connect(worker)
      const active = worker
      return withExportTimeout(
        client.renderPDF(nodes, pageSize, fonts, useCustomFonts, options),
        60_000,
        'PDF rendering',
        () => {
          active.terminate()
          worker = undefined
          client = undefined
        },
      )
    })
    tail = result.catch(() => undefined)
    return result
  }
}
export const renderPDFInWorker = createPDFWorkerRenderer(
  () => new PDFWorker(),
  (worker) => wrap<PDFWorkerInterface>(worker),
)
