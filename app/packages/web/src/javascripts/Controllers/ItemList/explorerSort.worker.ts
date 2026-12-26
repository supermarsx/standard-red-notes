export type SortRun = {
  keys: string[]
  pins: Uint8Array
  locale: string
  descending: boolean
  offset: number
}

// Return source positions only. The caller merges adjacent runs with the same
// collation rules, keeping equal keys in original order across run boundaries.
export function sortRun({ keys, pins, locale, descending, offset }: SortRun) {
  const compare = new Intl.Collator(locale, { numeric: true, sensitivity: 'base' }).compare
  const sign = descending ? -1 : 1
  const positions = Array.from({ length: keys.length }, (_, i) => i)
  positions.sort((a, b) => pins[b] - pins[a] || (keys[a] === keys[b] ? 0 : sign * compare(keys[a], keys[b])))
  return Uint32Array.from(positions, (pos) => offset + pos)
}

if (typeof self !== 'undefined' && typeof document === 'undefined') {
  const ctx = self as unknown as DedicatedWorkerGlobalScope
  ctx.onmessage = ({ data }: MessageEvent<SortRun>) => {
    const result = sortRun(data)
    ctx.postMessage(result, [result.buffer])
  }
}
