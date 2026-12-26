import { computePlaintextStats, extractSuperText, NOTE_STATS_MAX_SCAN_LENGTH, NoteStats } from './NoteStatsCore'
import * as WorkerModule from './noteStats.worker'

const StatsWorker =
  (WorkerModule as unknown as { default?: new () => Worker }).default ?? (WorkerModule as unknown as new () => Worker)

/** One active computation per footer. Cancel on edits, navigation or teardown. */
export function readNoteStats(text: string, superNote: boolean, publish: (stats: NoteStats) => void): () => void {
  const compute = () => computePlaintextStats(superNote ? extractSuperText(text, NOTE_STATS_MAX_SCAN_LENGTH) : text)
  if (!superNote || text.length < 262144 || typeof Worker === 'undefined') {
    publish(compute())
    return () => undefined
  }
  let worker: Worker | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let closed = false
  const stop = () => {
    closed = true
    clearTimeout(timer)
    worker?.terminate()
    worker = undefined
  }
  const fallback = () => {
    if (!closed) {
      stop()
      publish(compute())
    }
  }
  try {
    worker = new StatsWorker()
    worker.onmessage = ({ data }: MessageEvent<NoteStats>) => {
      if (!closed) {
        stop()
        publish(data)
      }
    }
    worker.onerror = fallback
    worker.onmessageerror = fallback
    timer = setTimeout(fallback, 10000)
    worker.postMessage(text)
  } catch {
    fallback()
  }
  return stop
}
