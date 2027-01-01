// Local, dependency-free relevance retrieval over the user's notes ("RAG-like").
//
// Notes are end-to-end encrypted and only decrypted in the browser, so retrieval
// must run entirely client-side with no external embedding service. This uses
// BM25 ranking over note paragraphs (chunks): it scores passages by term
// frequency, term rarity (IDF) and length normalization, then returns the most
// relevant snippets with their note uuids. That gives the agent focused context
// to answer a question without reading every note, and ranks better than a plain
// substring search — while staying private and offline.

export interface RetrievalDoc {
  uuid: string
  title: string
  text: string
}

export interface RetrievalHit {
  noteUuid: string
  noteTitle: string
  /** The most relevant passage from the note, truncated for prompt economy. */
  snippet: string
  /** BM25 relevance score (higher is more relevant). */
  score: number
  chunkIndex: number
}

export interface RetrieveOptions {
  /** Max passages to return (default 5). */
  limit?: number
  /** Collapse to the single best passage per note before taking the top results. */
  perNote?: boolean
}

// A small, conservative stopword list. Kept short on purpose: aggressive
// stopword removal hurts short-note retrieval more than it helps.
const STOPWORDS = new Set([
  'the',
  'a',
  'an',
  'and',
  'or',
  'of',
  'to',
  'in',
  'is',
  'it',
  'for',
  'on',
  'with',
  'as',
  'at',
  'by',
  'be',
  'this',
  'that',
  'are',
  'was',
  'from',
  'but',
  'not',
  'i',
  'you',
  'we',
  'they',
  'he',
  'she',
])

const MAX_CHUNK_CHARS = 600
const SNIPPET_CHARS = 400
const BM25_K1 = 1.5
const BM25_B = 0.75

function tokenize(value: string): string[] {
  return value.toLowerCase().match(/[a-z0-9]{2,}/g) ?? []
}

/**
 * Split a note into passage-sized chunks: paragraphs first, then windowed if a
 * paragraph is very long. The title is prepended so a query matching the title
 * surfaces the note's opening passage.
 */
function chunkNote(title: string, text: string): string[] {
  const full = `${title ? `${title}\n` : ''}${text ?? ''}`.trim()
  if (!full) {
    return []
  }
  const paragraphs = full
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean)

  const chunks: string[] = []
  for (const paragraph of paragraphs) {
    if (paragraph.length <= MAX_CHUNK_CHARS) {
      chunks.push(paragraph)
    } else {
      for (let offset = 0; offset < paragraph.length; offset += MAX_CHUNK_CHARS) {
        chunks.push(paragraph.slice(offset, offset + MAX_CHUNK_CHARS))
      }
    }
  }
  return chunks.length > 0 ? chunks : [full]
}

interface ScoredChunk {
  noteUuid: string
  noteTitle: string
  chunkIndex: number
  text: string
  length: number
  termFrequencies: Map<string, number>
}

interface RankedPassage {
  chunk: ScoredChunk
  score: number
}

// For short lists, keep only the winners in descending score order. Later
// ties always follow earlier passages, even when replacing a note's weaker hit.
function offerPassage(ranked: RankedPassage[], chunk: ScoredChunk, score: number, limit: number, perNote: boolean) {
  if (ranked.length === limit && score <= ranked[limit - 1].score) {
    return
  }
  if (perNote) {
    for (let i = 0; i < ranked.length; i++) {
      if (ranked[i].chunk.noteUuid === chunk.noteUuid) {
        if (ranked[i].score >= score) {
          return
        }
        ranked.splice(i, 1)
        break
      }
    }
  }
  let position = ranked.length
  while (position > 0 && ranked[position - 1].score < score) {
    position--
  }
  ranked.splice(position, 0, { chunk, score })
  if (ranked.length > limit) {
    ranked.pop()
  }
}

export function retrieve(docs: RetrievalDoc[], query: string, options: RetrieveOptions = {}): RetrievalHit[] {
  const limit = options.limit && options.limit > 0 ? Math.floor(options.limit) : 5
  const queryTerms = new Set(tokenize(query).filter((term) => !STOPWORDS.has(term)))
  if (queryTerms.size === 0 || limit === 0) {
    return []
  }

  // Every token-bearing passage contributes to normalization, but only
  // passages containing a query term need to survive until scoring.
  let totalChunks = 0
  let totalLength = 0
  const documentFrequency = new Map<string, number>()
  const chunks: ScoredChunk[] = []
  for (const doc of docs) {
    chunkNote(doc.title, doc.text).forEach((chunkText, chunkIndex) => {
      const tokens = tokenize(chunkText)
      if (tokens.length === 0) {
        return
      }
      totalChunks++
      totalLength += tokens.length
      let termFrequencies: Map<string, number> | undefined
      for (const token of tokens) {
        if (!queryTerms.has(token)) {
          continue
        }
        termFrequencies ??= new Map<string, number>()
        const frequency = termFrequencies.get(token) ?? 0
        if (frequency === 0) {
          documentFrequency.set(token, (documentFrequency.get(token) ?? 0) + 1)
        }
        termFrequencies.set(token, frequency + 1)
      }
      if (!termFrequencies) {
        return
      }
      chunks.push({
        noteUuid: doc.uuid,
        noteTitle: doc.title,
        chunkIndex,
        text: chunkText,
        length: tokens.length,
        termFrequencies,
      })
    })
  }

  if (chunks.length === 0) {
    return []
  }

  const averageLength = totalLength / totalChunks
  // Preserve query order for floating-point addition, including score ties.
  const weights = new Map<string, number>()
  for (const term of queryTerms) {
    const n = documentFrequency.get(term)
    if (n) {
      weights.set(term, Math.log(1 + (totalChunks - n + 0.5) / (n + 0.5)))
    }
  }

  const scoreChunk = (chunk: ScoredChunk) => {
    let score = 0
    for (const [term, weight] of weights) {
      const frequency = chunk.termFrequencies.get(term) ?? 0
      if (frequency === 0) {
        continue
      }
      const denominator = frequency + BM25_K1 * (1 - BM25_B + (BM25_B * chunk.length) / (averageLength || 1))
      score += weight * ((frequency * (BM25_K1 + 1)) / denominator)
    }
    return score
  }

  // Bound linear insertion costs for callers requesting large or complete lists.
  if (limit <= 32 && limit < chunks.length) {
    const winners: RankedPassage[] = []
    for (const chunk of chunks) {
      offerPassage(winners, chunk, scoreChunk(chunk), limit, !!options.perNote)
    }
    return winners.map(toHit)
  }

  const scored = chunks.map((chunk) => ({ chunk, score: scoreChunk(chunk) })).sort((a, b) => b.score - a.score)
  let ranked = scored
  if (options.perNote) {
    // The stable score sort already puts each note's best passage first.
    const seen = new Set<string>()
    ranked = []
    for (const entry of scored) {
      if (!seen.has(entry.chunk.noteUuid)) {
        seen.add(entry.chunk.noteUuid)
        ranked.push(entry)
        if (ranked.length === limit) {
          break
        }
      }
    }
  }

  return ranked.slice(0, limit).map(toHit)
}

function toHit(entry: RankedPassage): RetrievalHit {
  return {
    noteUuid: entry.chunk.noteUuid,
    noteTitle: entry.chunk.noteTitle,
    snippet:
      entry.chunk.text.length > SNIPPET_CHARS ? `${entry.chunk.text.slice(0, SNIPPET_CHARS)}…` : entry.chunk.text,
    score: Math.round(entry.score * 1000) / 1000,
    chunkIndex: entry.chunk.chunkIndex,
  }
}
