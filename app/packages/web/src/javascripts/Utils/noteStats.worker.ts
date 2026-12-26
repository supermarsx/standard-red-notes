import { computePlaintextStats, extractSuperText, NOTE_STATS_MAX_SCAN_LENGTH } from './NoteStatsCore'

if (typeof self !== 'undefined' && typeof document === 'undefined') {
  const ctx = self as unknown as DedicatedWorkerGlobalScope
  ctx.onmessage = ({ data }: MessageEvent<string>) => {
    ctx.postMessage(computePlaintextStats(extractSuperText(data, NOTE_STATS_MAX_SCAN_LENGTH)))
  }
}
