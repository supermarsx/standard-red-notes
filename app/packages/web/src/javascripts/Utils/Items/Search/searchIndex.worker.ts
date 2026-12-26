// Stateless batches keep the worker from retaining a second decrypted index.
// The client owns the only live copy and applies incremental edits locally.
import { indexTerms, textLimit } from './SearchIndex'
import type { SearchIndexWorkerRequest, SearchIndexWorkerResponse } from './searchIndexWorkerProtocol'

const ctx = self as unknown as DedicatedWorkerGlobalScope
let limit = textLimit({})

function post(message: SearchIndexWorkerResponse) {
  ctx.postMessage(message)
}

ctx.onmessage = ({ data }: MessageEvent<SearchIndexWorkerRequest>) => {
  const { requestId } = data
  try {
    if (data.type === 'configure') {
      limit = textLimit(data.options)
      post({ type: 'configured', requestId })
    } else {
      const terms = data.notes.map((note) => Array.from(indexTerms(note, limit)))
      post({ type: 'rebuilt', requestId, terms })
    }
  } catch (error) {
    post({ type: 'error', requestId, message: error instanceof Error ? error.message : String(error) })
  }
}
