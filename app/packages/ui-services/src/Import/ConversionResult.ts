import { DecryptedItemInterface } from '@standardrednotes/models'

export type ConversionResult = {
  successful: DecryptedItemInterface[]
  errored: {
    name: string
    error: Error
    source?:
      | { kind: 'backup' }
      | { kind: 'google-keep'; position: number }
      | { kind: 'evernote'; fileName: string; position: number }
  }[]
}
