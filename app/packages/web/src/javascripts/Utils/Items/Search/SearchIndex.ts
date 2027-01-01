// Lightweight, client-side full-text search index for notes.
//
// Notes are end-to-end encrypted and only decrypted in the browser, so search
// must run entirely client-side over decrypted items. This module builds an
// in-memory inverted index (term -> set of note uuids) over each note's
// title + text, lets the caller intersect/union posting lists to find candidate
// uuids fast, and optionally ranks them with the local BM25 retriever.
//
// Design goals (all to keep it cheap on large accounts):
//  - Lazy build: nothing is indexed until the index is first used while enabled.
//  - Incremental updates: addOrUpdate(note) / remove(uuid) touch only the
//    affected note's postings rather than rebuilding everything.
//  - Coalesced/debounced bulk updates via updateMany so rapid item-stream
//    bursts don't thrash the index.
//  - Bounded memory: per-note text is capped, an LRU caps recent query results,
//    and a compiled-regex cache is reused instead of recompiling per keystroke.
//  - No-op when disabled: search() returns null so the caller can fall back to
//    the existing substring behavior.

import { retrieve, RetrievalDoc } from '@/Assistant/retrieval'

export interface IndexableNote {
  uuid: string
  title: string
  text: string
}

export interface SearchIndexOptions {
  /** Maximum number of recent query results to cache (LRU). */
  queryCacheSize?: number
  /** Cap on indexed characters per note (title + text) to bound memory/cost. */
  maxTextLengthPerNote?: number
}

export interface SearchQueryOptions {
  /** When true, rank candidate uuids by BM25 relevance; otherwise return as-is. */
  rank?: boolean
  /** Limit on the number of returned uuids (after ranking). */
  limit?: number
}

const DEFAULT_QUERY_CACHE_SIZE = 50
const DEFAULT_MAX_TEXT_LENGTH = 50_000

export function textLimit(options: SearchIndexOptions) {
  return options.maxTextLengthPerNote && options.maxTextLengthPerNote > 0
    ? Math.floor(options.maxTextLengthPerNote)
    : DEFAULT_MAX_TEXT_LENGTH
}

export function cappedBody(note: IndexableNote, limit: number) {
  return (note.text ?? '').slice(0, Math.max(0, limit - (note.title ?? '').length - 1))
}

export function indexTerms(note: IndexableNote, limit: number) {
  return new Set(documentTokens((note.title ?? '').slice(0, limit) + '\n' + cappedBody(note, limit)))
}

/**
 * How many notes rebuild() indexes between progress callbacks. Coarse on purpose:
 * the callback exists only to drive a live "current job" readout in the settings UI,
 * so a heartbeat every few hundred notes is plenty and never makes the tight
 * tokenization loop chatty. Only used when an onProgress callback is supplied.
 */
export const SEARCH_INDEX_PROGRESS_BATCH = 200

// Memoized normalized tokenizer. The same tokenization as retrieval.ts (lowercase
// alphanumeric runs of length > 1) so index terms and query terms line up, but
// cached so re-tokenizing the same string (e.g. a repeated query) is free.
const tokenizeCache = new Map<string, string[]>()
const TOKENIZE_CACHE_CAP = 256

// Bulk note text is private and usually unique. Only queries need memoization.
function documentTokens(value: string) {
  return value.toLowerCase().match(/[a-z0-9]{2,}/g) ?? []
}

export function tokenizeNormalized(value: string): string[] {
  const cached = tokenizeCache.get(value)
  if (cached) {
    return cached
  }
  const tokens = documentTokens(value)
  if (tokenizeCache.size >= TOKENIZE_CACHE_CAP) {
    // Cheap eviction: drop the oldest inserted key.
    const oldest = tokenizeCache.keys().next().value
    if (oldest !== undefined) {
      tokenizeCache.delete(oldest)
    }
  }
  tokenizeCache.set(value, tokens)
  return tokens
}

// Compiled-regex cache: precompile a pattern once and reuse it. Used for
// highlight/fuzzy needs so we never recompile per keystroke.
const regexCache = new Map<string, RegExp>()
const REGEX_CACHE_CAP = 128

export function getCachedRegex(pattern: string, flags = 'gi'): RegExp {
  const key = `${flags}\x00${pattern}`
  const cached = regexCache.get(key)
  if (cached) {
    cached.lastIndex = 0
    return cached
  }
  const compiled = new RegExp(pattern, flags)
  if (regexCache.size >= REGEX_CACHE_CAP) {
    const oldest = regexCache.keys().next().value
    if (oldest !== undefined) {
      regexCache.delete(oldest)
    }
  }
  regexCache.set(key, compiled)
  return compiled
}

export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * A plain, structured-clone-safe snapshot of a built index. Produced by
 * toSnapshot() (e.g. inside a Web Worker after the heavy build) and consumed by
 * loadSnapshot() on another thread so the main thread can adopt a fully built
 * index without re-running the O(n) tokenization itself. Maps/Sets are flattened
 * to arrays so postMessage can transfer them.
 */
export interface SearchIndexSnapshot {
  invertedIndex: Array<[string, string[]]>
  noteTokens: Array<[string, string[]]>
  noteText: Array<[string, { title: string; text: string }]>
}

// A unique identifier or rare word needs only one UUID. Allocate a Set when
// another note shares it. Per-note lists point to the same record so repeated
// words from separate worker batches don't retain a string copy per note.
interface Posting {
  term: string
  uuids: string | Set<string>
}

export class SearchIndex {
  private invertedIndex = new Map<string, Posting>()
  private noteTokens = new Map<string, Posting[]>()
  /** Decrypted title+text per note, kept for BM25 ranking of candidates. */
  private noteText = new Map<string, { title: string; text: string }>()

  /** Release entire result arrays on mutation instead of retaining obsolete IDs. */
  private queryCache = new Map<string, string[]>()

  private built = false

  private readonly queryCacheSize: number
  private readonly maxTextLength: number

  constructor(options: SearchIndexOptions = {}) {
    this.queryCacheSize =
      options.queryCacheSize && options.queryCacheSize > 0
        ? Math.floor(options.queryCacheSize)
        : DEFAULT_QUERY_CACHE_SIZE
    this.maxTextLength = textLimit(options)
  }

  get isBuilt(): boolean {
    return this.built
  }

  get size(): number {
    return this.noteTokens.size
  }

  /**
   * Build (or rebuild) the whole index from the given notes. Lazy/idempotent.
   *
   * `onProgress`, when supplied, is invoked with (processed, total) every
   * SEARCH_INDEX_PROGRESS_BATCH notes and once more at the end. It exists so the
   * Web Worker can stream a cheap live "current job" heartbeat back to the UI; the
   * synchronous main-thread callers pass nothing and pay zero extra cost.
   */
  rebuild(notes: IndexableNote[], onProgress?: (processed: number, total: number) => void): void {
    this.invertedIndex.clear()
    this.noteTokens.clear()
    this.noteText.clear()
    const total = notes.length
    let processed = 0
    for (const note of notes) {
      this.indexNote(note)
      processed++
      if (onProgress && processed % SEARCH_INDEX_PROGRESS_BATCH === 0) {
        onProgress(processed, total)
      }
    }
    if (onProgress) {
      onProgress(total, total)
    }
    this.built = true
    this.queryCache.clear()
  }

  /**
   * Export a structured-clone-safe snapshot of the current built index. Returns
   * null when nothing has been built yet. Used to ship a worker-built index back
   * to the main thread (see loadSnapshot / ThreadedSearchIndex) so the main thread
   * never pays the O(n) tokenization cost.
   */
  toSnapshot(): SearchIndexSnapshot | null {
    if (!this.built) {
      return null
    }
    return {
      invertedIndex: Array.from(this.invertedIndex, ([term, { uuids }]) => [
        term,
        typeof uuids === 'string' ? [uuids] : [...uuids],
      ]),
      noteTokens: Array.from(this.noteTokens, ([uuid, postings]) => [uuid, postings.map(({ term }) => term)]),
      noteText: [...this.noteText],
    }
  }

  /**
   * Adopt a previously exported snapshot, replacing the current index. Cheap
   * (Map/Set rehydration only) compared to rebuild(), which re-tokenizes every
   * note. After loading, the index is marked built and incremental updates work
   * normally.
   */
  loadSnapshot(snapshot: SearchIndexSnapshot): void {
    this.invertedIndex.clear()
    this.noteTokens.clear()
    for (const [term, uuids] of snapshot.invertedIndex) {
      this.invertedIndex.set(term, { term, uuids: uuids.length === 1 ? uuids[0] : new Set(uuids) })
    }
    for (const [uuid, tokens] of snapshot.noteTokens) {
      this.noteTokens.set(
        uuid,
        tokens.map((term) => this.invertedIndex.get(term)!),
      )
    }
    this.noteText = new Map(snapshot.noteText)
    this.built = true
    this.queryCache.clear()
  }

  /** Ensure the index has been built at least once; builds lazily if not. */
  ensureBuilt(notesProvider: () => IndexableNote[]): void {
    if (!this.built) {
      this.rebuild(notesProvider())
    }
  }

  /** Append one worker batch to a private, unpublished index. */
  appendBatch(notes: IndexableNote[], terms?: string[][]): void {
    for (let i = 0; i < notes.length; i++) {
      this.indexNote(notes[i], terms?.[i])
    }
    this.queryCache.clear()
  }

  private indexNote(note: IndexableNote, terms?: string[]): void {
    const title = note.title ?? ''
    const text = cappedBody(note, this.maxTextLength)
    const tokens = terms ?? indexTerms(note, this.maxTextLength)
    const postings = new Array<Posting>(Array.isArray(tokens) ? tokens.length : tokens.size)
    let i = 0
    for (const term of tokens) {
      let posting = this.invertedIndex.get(term)
      if (!posting) {
        posting = { term, uuids: note.uuid }
        this.invertedIndex.set(term, posting)
      } else if (typeof posting.uuids === 'string') {
        posting.uuids = new Set([posting.uuids, note.uuid])
      } else {
        posting.uuids.add(note.uuid)
      }
      postings[i++] = posting
    }
    this.noteTokens.set(note.uuid, postings)
    this.noteText.set(note.uuid, { title, text })
  }

  private unindexNote(uuid: string): void {
    const tokens = this.noteTokens.get(uuid)
    if (!tokens) {
      return
    }
    for (const posting of tokens) {
      const { term, uuids } = posting
      if (typeof uuids === 'string') {
        this.invertedIndex.delete(term)
      } else {
        uuids.delete(uuid)
        if (uuids.size === 1) {
          posting.uuids = uuids.values().next().value!
        } else if (uuids.size === 0) {
          this.invertedIndex.delete(term)
        }
      }
    }
    this.noteTokens.delete(uuid)
    this.noteText.delete(uuid)
  }

  private replaceNote(note: IndexableNote): void {
    const { uuid } = note
    const stored = this.noteText.get(uuid)
    if (stored && stored.title === (note.title ?? '') && stored.text === cappedBody(note, this.maxTextLength)) {
      // Metadata-only updates need no tokenization. Preserve the delete/add
      // order of both search results and snapshots, including singleton terms.
      const postings = this.noteTokens.get(uuid)!
      for (const posting of postings) {
        if (typeof posting.uuids === 'string') {
          this.invertedIndex.delete(posting.term)
          this.invertedIndex.set(posting.term, posting)
        } else {
          posting.uuids.delete(uuid)
          posting.uuids.add(uuid)
        }
      }
      this.noteTokens.delete(uuid)
      this.noteTokens.set(uuid, postings)
      this.noteText.delete(uuid)
      this.noteText.set(uuid, stored)
      return
    }
    this.unindexNote(uuid)
    this.indexNote(note)
  }

  /** Incrementally add or update a single note. */
  addOrUpdate(note: IndexableNote): void {
    if (!this.built) {
      return
    }
    this.replaceNote(note)
    this.queryCache.clear()
  }

  /** Incrementally remove a single note. */
  remove(uuid: string): void {
    if (!this.built) {
      return
    }
    this.unindexNote(uuid)
    this.queryCache.clear()
  }

  /**
   * Apply a coalesced batch of stream changes in one pass. Cheaper than calling
   * addOrUpdate/remove individually because the query cache is cleared once.
   */
  updateMany(changedOrInserted: IndexableNote[], removed: string[]): void {
    if (!this.built) {
      return
    }
    for (const uuid of removed) {
      this.unindexNote(uuid)
    }
    for (const note of changedOrInserted) {
      this.replaceNote(note)
    }
    this.queryCache.clear()
  }

  /** Clear the index and query cache; the next ensureBuilt() rebuilds lazily. */
  flush(): void {
    this.invertedIndex.clear()
    this.noteTokens.clear()
    this.noteText.clear()
    this.queryCache.clear()
    this.built = false
  }

  /** Alias for flush(): drop everything and force a lazy rebuild on next use. */
  refresh(): void {
    this.flush()
  }

  private readQueryCache(key: string): string[] | undefined {
    const entry = this.queryCache.get(key)
    if (!entry) {
      return undefined
    }
    // LRU touch: re-insert to mark most-recently-used.
    this.queryCache.delete(key)
    this.queryCache.set(key, entry)
    return entry
  }

  private writeQueryCache(key: string, uuids: string[]): void {
    if (this.queryCache.size >= this.queryCacheSize) {
      const oldest = this.queryCache.keys().next().value
      if (oldest !== undefined) {
        this.queryCache.delete(oldest)
      }
    }
    this.queryCache.set(key, uuids)
  }

  /**
   * Search the index for a query.
   *
   * Returns an array of matching note uuids (optionally BM25-ranked), or null
   * when the index is not built — letting the caller fall back to substring
   * search. An empty array means "built but no matches".
   *
   * Candidate selection: tokenize the query, then AND the posting lists of all
   * query terms (every term must appear somewhere in the note's title/text).
   * This mirrors a substring "all words present" intuition while being fast.
   */
  search(query: string, options: SearchQueryOptions = {}): string[] | null {
    if (!this.built) {
      return null
    }
    const queryTokens = [...new Set(tokenizeNormalized(query))]
    if (queryTokens.length === 0) {
      // Nothing indexable in the query (e.g. all single-char). Let caller fall back.
      return null
    }

    const cacheKey = `${options.rank ? 'r' : 'p'}\x00${options.limit ?? 0}\x00${queryTokens.join(' ')}`
    const cached = this.readQueryCache(cacheKey)
    if (cached) {
      return cached
    }

    // Intersect posting lists, smallest first for an early exit.
    const postingLists: Set<string>[] = []
    for (const token of queryTokens) {
      const postings = this.invertedIndex.get(token)?.uuids
      if (postings === undefined) {
        // A required term is absent entirely; no note can match.
        this.writeQueryCache(cacheKey, [])
        return []
      }
      postingLists.push(typeof postings === 'string' ? new Set([postings]) : postings)
    }
    postingLists.sort((a, b) => a.size - b.size)
    // A term present in every indexed note cannot narrow this intersection.
    // Keep the first list even if all terms are universal: it defines tie order.
    while (postingLists.length > 1 && postingLists[postingLists.length - 1].size === this.size) {
      postingLists.pop()
    }

    // Do not truncate before BM25. For plain queries stop after the requested
    // number of matches, without allocating a new array for every intersection.
    const limit = !options.rank && options.limit && options.limit > 0 ? Math.floor(options.limit) : Infinity
    const candidates: string[] = postingLists.length === 1 && limit >= postingLists[0].size ? [...postingLists[0]] : []
    if (!candidates.length && limit > 0) {
      outer: for (const uuid of postingLists[0]) {
        for (let i = 1; i < postingLists.length; i++) {
          if (!postingLists[i].has(uuid)) {
            continue outer
          }
        }
        candidates.push(uuid)
        if (candidates.length >= limit) {
          break
        }
      }
    }
    const result =
      options.rank && candidates.length
        ? this.rankCandidates(candidates, query, options.limit)
        : options.limit && options.limit < 0
          ? candidates.slice(0, options.limit)
          : candidates
    this.writeQueryCache(cacheKey, result)
    return result
  }

  /** BM25-rank a set of candidate uuids by reusing the retrieval.ts retriever. */
  private rankCandidates(candidates: string[], query: string, limit?: number): string[] {
    const docs: RetrievalDoc[] = []
    for (const uuid of candidates) {
      const stored = this.noteText.get(uuid)
      if (stored) {
        docs.push({ uuid, title: stored.title, text: stored.text })
      }
    }
    const hits = retrieve(docs, query, { perNote: true, limit: limit && limit > 0 ? limit : docs.length })
    if (hits.length === 0) {
      // No BM25 signal (e.g. all query terms are stopwords); keep candidate order.
      return limit && candidates.length > limit ? candidates.slice(0, limit) : candidates
    }
    const ranked = hits.map((hit) => hit.noteUuid)
    // Per-note retrieval emits unique candidates. Once the requested prefix
    // is complete there is no need to build a second UUID set or scan it.
    if (ranked.length === candidates.length || (limit && limit > 0 && ranked.length >= Math.floor(limit))) {
      return limit && limit < 0 ? ranked.slice(0, limit) : ranked
    }
    // Append any candidates the ranker dropped (e.g. stopword-only overlap) so we
    // don't lose matches that the index legitimately found.
    const seen = new Set(ranked)
    for (const uuid of candidates) {
      if (!seen.has(uuid)) {
        ranked.push(uuid)
      }
    }
    return limit && ranked.length > limit ? ranked.slice(0, limit) : ranked
  }
}
