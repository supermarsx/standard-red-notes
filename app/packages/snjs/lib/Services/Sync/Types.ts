import { SyncOptions } from '@standardrednotes/services'

export type SyncPromise = {
  resolve: (value?: unknown) => void
  reject: () => void
  options?: SyncOptions
}
