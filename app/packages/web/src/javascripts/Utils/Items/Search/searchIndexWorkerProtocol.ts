import type { IndexableNote, SearchIndexOptions } from './SearchIndex'

export type SearchIndexWorkerRequest =
  | { type: 'configure'; requestId: number; options: SearchIndexOptions }
  | { type: 'rebuild'; requestId: number; notes: IndexableNote[] }

export type SearchIndexWorkerResponse =
  | { type: 'configured'; requestId: number }
  | { type: 'rebuilt'; requestId: number; terms: string[][] }
  | { type: 'error'; requestId: number; message: string }
