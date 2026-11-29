/** @jest-environment jsdom */
jest.mock('./PDFWorker.worker', () => ({ __esModule: true, default: class {} }))
import { createPDFWorkerRenderer } from './PDFWorkerClient'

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
  const rejected = expect(first).rejects.toThrow('PDF rendering took too long')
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
