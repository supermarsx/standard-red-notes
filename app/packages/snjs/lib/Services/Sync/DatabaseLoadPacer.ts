/** Keep device reads large while adapting the work between UI turns. */
export class DatabaseLoadPacer {
  private workMs = 0
  private size: number

  constructor(private readonly maximum: number) {
    this.size = Math.min(maximum, 512)
  }

  get batchSize(): number {
    return this.size
  }

  // Measure mapping through emission, excluding device reads and intentional waits.
  // Leave headroom for rendering and avoid learning from short chunk tails.
  record(count: number, elapsedMs: number, inputPending: boolean): boolean {
    this.workMs += elapsedMs
    if (inputPending || elapsedMs > 24) {
      this.size = Math.min(this.maximum, Math.max(128, Math.floor(this.size / 2)))
    } else if (count === this.size && elapsedMs < 8) {
      this.size = Math.min(this.maximum, this.size * 2)
    }

    if (inputPending || this.workMs >= 12) {
      this.workMs = 0
      return true
    }
    return false
  }
}

export function hasPendingInput(): boolean {
  const navigator = globalThis.navigator as Navigator & { scheduling?: { isInputPending?(): boolean } }
  return navigator?.scheduling?.isInputPending?.() ?? false
}

export async function yieldDatabaseLoad(delay: number): Promise<void> {
  const { scheduler } = globalThis as typeof globalThis & { scheduler?: { yield?(): Promise<void> } }
  if (scheduler?.yield) {
    await scheduler.yield()
  } else {
    await new Promise<void>((resolve) => setTimeout(resolve, delay))
  }
}
