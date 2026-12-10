/** @jest-environment jsdom */
jest.mock('./PDFWorker.worker', () => ({ __esModule: true, default: class {} }))
import { createPDFWorkerRenderer } from './PDFWorkerClient'
import { PageGeometryError, type PageLayoutOptions } from '../DocExport/PageLayoutOptions'

it('starts workers lazily, serializes exports, and recovers with a new worker after a stalled job', async () => {
  jest.useFakeTimers()
  const worker = { terminate: jest.fn() } as unknown as Worker
  const create = jest.fn(() => worker)
  const render = jest
    .fn()
    .mockImplementationOnce(() => new Promise(() => {}))
    .mockResolvedValue(new Blob(['%PDF-']))
  const renderer = createPDFWorkerRenderer(create, () => ({ renderPDF: render }))
  expect(create).not.toHaveBeenCalled()
  const first = renderer([], 'A4', []),
    second = renderer([], 'A4', [])
  const rejected = expect(first).rejects.toMatchObject({
    key: 'exportTimedOut',
    message: 'PDF rendering took too long. Please try again.',
  })
  await Promise.resolve()
  expect(render).toHaveBeenCalledTimes(1)
  await jest.advanceTimersByTimeAsync(60_000)
  await rejected
  await second
  expect(worker.terminate).toHaveBeenCalledTimes(1)
  expect(create).toHaveBeenCalledTimes(2)
  expect(render).toHaveBeenCalledTimes(2)
  expect(jest.getTimerCount()).toBe(0)
  jest.useRealTimers()
})

it('preserves localized PDF layout errors before starting the worker and accepts a corrected layout', async () => {
  const worker = { terminate: jest.fn() } as unknown as Worker
  const create = jest.fn(() => worker)
  const pdf = new Blob(['%PDF-'])
  const render = jest.fn().mockResolvedValue(pdf)
  const renderer = createPDFWorkerRenderer(create, () => ({ renderPDF: render }))
  const geometry = { widthMm: 210, heightMm: 297, marginMm: 10, columns: 1 }
  const run = (options: PageLayoutOptions) => renderer([], 'A4', [], false, options)

  await expect(run({ geometry: { ...geometry, columns: 2 } })).rejects.toMatchObject({
    name: PageGeometryError.name,
    key: 'viewPdfRequiresSingleColumn',
  })
  await expect(
    run({
      geometry: { ...geometry, heightMm: 25 },
      pageNumber: { location: 'footer', align: 'center', format: 'n', startAt: 1 },
    }),
  ).rejects.toMatchObject({
    name: PageGeometryError.name,
    key: 'viewPdfHeaderFooterLeaveNoPage',
  })
  expect(create).not.toHaveBeenCalled()
  await expect(run({ geometry })).resolves.toBe(pdf)
  expect(render).toHaveBeenCalledTimes(1)
})
