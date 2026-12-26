import * as WorkerModule from './explorerSort.worker'
import type { SortRun } from './explorerSort.worker'
import type { ExplorerSort } from './explorerSort'

// worker-loader supplies a default constructor in the production bundle.
const SortWorker =
  (WorkerModule as unknown as { default?: new () => Worker }).default ?? (WorkerModule as unknown as new () => Worker)

export async function sortExplorerRuns(
  keys: (string | number)[],
  pins: Uint8Array,
  sort: ExplorerSort,
  signal: AbortSignal,
) {
  if (signal.aborted || typeof Worker === 'undefined' || keys.length < 32768 || sort.column === 'pinned') {
    return
  }
  const lanes = Math.min(4, Math.max(1, (navigator.hardwareConcurrency || 2) - 1), Math.floor(keys.length / 24576))
  // Bound main-thread cloning for unusually long titles or tag sets.
  let chars = 0
  for (const value of keys) {
    if (typeof value !== 'string') {
      return
    }
    chars += value.length
    if (chars > 4_000_000) {
      return
    }
  }
  const width = Math.ceil(keys.length / lanes)
  const source = new Uint32Array(keys.length)
  const workers: Worker[] = []
  let cancel: () => void = () => undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await new Promise<{ source: Uint32Array; width: number } | undefined>((resolve) => {
      let remaining = lanes
      cancel = () => resolve(undefined)
      signal.addEventListener('abort', cancel, { once: true })
      timer = setTimeout(cancel, 10000)
      for (let offset = 0; offset < keys.length; offset += width) {
        const worker = new SortWorker()
        workers.push(worker)
        const request: SortRun = {
          offset,
          keys: keys.slice(offset, offset + width) as string[],
          pins: pins.slice(offset, offset + width),
          locale: sort.locale,
          descending: sort.descending,
        }
        const expected = request.keys.length
        worker.onerror = cancel
        worker.onmessageerror = cancel
        worker.onmessage = ({ data }) => {
          if (!(data instanceof Uint32Array) || data.length !== expected) {
            cancel()
            return
          }
          source.set(data, offset)
          if (--remaining === 0) {
            resolve({ source, width })
          }
        }
        worker.postMessage(request, [request.pins.buffer])
      }
    })
  } catch {
    // Worker construction or cloning failed. Use the cooperative local sorter.
    return
  } finally {
    clearTimeout(timer)
    signal.removeEventListener('abort', cancel)
    for (const worker of workers) {
      worker.terminate()
    }
  }
}
