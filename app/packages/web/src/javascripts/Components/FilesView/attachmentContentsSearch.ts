import type { WebApplication } from '@/Application/WebApplication'
import { concatenateUint8Arrays } from '@/Utils'
import { FileItem, isFile } from '@standardrednotes/snjs'
import { resolvePreviewKind } from '../FilePreview/isFilePreviewable'
import { buildOcrFileKey, readOcrCache } from '../FilePreview/pdfOcr'
import type { PdfPageText } from '../FilePreview/pdfSearch'
import { decodeTextPreview, MAX_TEXT_PREVIEW_BYTES, neutralizeBidiControls } from '../FilePreview/textPreviewContent'

export const MAX_ATTACHMENT_SEARCH_FILES = 100
export const MAX_ATTACHMENT_SEARCH_QUERY = 160
const MAX_PDF_BYTES = 16 * 1024 * 1024
const MAX_TOTAL_BYTES = 64 * 1024 * 1024
const MAX_PDF_PAGES = 100
const MAX_PAGE_CHARS = 100_000
const MAX_RESULT_COUNT = 100
const MAX_RESULTS_PER_FILE = 5

export type AttachmentMatch = {
  fileUuid: string
  remoteIdentifier: string
  page?: number
  snippet: { before: string; match: string; after: string }
}

export type AttachmentSearchReport = {
  matches: AttachmentMatch[]
  searched: number
  skipped: number
  limited: boolean
}

function normalizeText(text: string): string {
  return neutralizeBidiControls(text).text.replace(/\s+/gu, ' ').trim()
}

/** Snapshot identity excludes filenames and other metadata that independent edits can change. */
export function currentSearchFile(
  application: WebApplication,
  fileUuid: string,
  remoteIdentifier: string,
): FileItem | undefined {
  const file = application.items.findItem<FileItem>(fileUuid)
  return file &&
    isFile(file) &&
    !file.trashed &&
    file.remoteIdentifier === remoteIdentifier &&
    application.isAuthorizedToRenderItem(file)
    ? file
    : undefined
}

export function findAttachmentMatches(
  pages: readonly { pageNumber?: number; text: string }[],
  query: string,
): Pick<AttachmentMatch, 'page' | 'snippet'>[] {
  const phrase = normalizeText(query)
  if (!phrase) {
    return []
  }
  const pattern = new RegExp(phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'giu')
  const matches: Pick<AttachmentMatch, 'page' | 'snippet'>[] = []
  for (const page of pages) {
    const text = normalizeText(page.text)
    const result = pattern.exec(text)
    pattern.lastIndex = 0
    if (!result) {
      continue
    }
    const start = result.index
    const end = start + result[0].length
    const excerptStart = Math.max(0, start - 60)
    const excerptEnd = Math.min(end + 80, text.length)
    matches.push({
      page: page.pageNumber,
      snippet: {
        before: (excerptStart ? '…' : '') + text.slice(excerptStart, start),
        match: result[0],
        after: text.slice(end, excerptEnd) + (excerptEnd === text.length ? '' : '…'),
      },
    })
    if (matches.length >= MAX_RESULTS_PER_FILE) {
      break
    }
  }
  return matches
}

async function downloadSearchBytes(
  application: WebApplication,
  file: FileItem,
  limit: number,
  request: AbortController,
  countBytes: (received: number) => void,
): Promise<Uint8Array | undefined> {
  const { signal } = request
  const chunks: Uint8Array[] = []
  let length = 0
  const error = await application.files.downloadFile(
    file,
    async (chunk) => {
      if (signal.aborted) {
        return
      }
      countBytes(chunk.length)
      if (length + chunk.length > limit || !currentSearchFile(application, file.uuid, file.remoteIdentifier)) {
        request.abort()
        return
      }
      length += chunk.length
      chunks.push(chunk)
    },
    { signal },
  )
  return error || signal.aborted ? undefined : concatenateUint8Arrays(chunks)
}

type PdfTextResult = { pages: PdfPageText[]; limited: boolean }

async function readPdfText(bytes: Uint8Array, signal: AbortSignal): Promise<PdfTextResult> {
  const { getPdfjs } = await import('../FilePreview/pdfjs')
  signal.throwIfAborted()
  const task = getPdfjs().getDocument({ data: bytes })
  let destruction: Promise<void> | undefined
  const destroy = () => (destruction ??= task.destroy().catch(() => undefined))
  const abort = () => void destroy()
  signal.addEventListener('abort', abort, { once: true })
  try {
    const document = await task.promise
    const pageLimit = Math.min(document.numPages, MAX_PDF_PAGES)
    const pages = []
    let limited = pageLimit < document.numPages
    for (let pageNumber = 1; pageNumber <= pageLimit; pageNumber++) {
      signal.throwIfAborted()
      const page = await document.getPage(pageNumber)
      const reader = page.streamTextContent().getReader()
      let text = ''
      try {
        while (text.length < MAX_PAGE_CHARS) {
          signal.throwIfAborted()
          const entry = await reader.read()
          if (entry.done) {
            break
          }
          for (const item of entry.value.items) {
            if (text.length >= MAX_PAGE_CHARS) {
              break
            }
            if ('str' in item && item.str) {
              text += ' ' + item.str.slice(0, MAX_PAGE_CHARS - text.length)
            }
          }
        }
      } finally {
        if (text.length >= MAX_PAGE_CHARS || signal.aborted) {
          await reader.cancel().catch(() => undefined)
        }
        reader.releaseLock()
      }
      limited ||= text.length >= MAX_PAGE_CHARS
      pages.push({ pageNumber, text })
    }
    return { pages, limited }
  } finally {
    signal.removeEventListener('abort', abort)
    await destroy()
  }
}

export async function searchAttachmentContents(
  application: WebApplication,
  candidates: readonly FileItem[],
  query: string,
  signal: AbortSignal,
  onProgress: (completed: number, total: number) => void,
): Promise<AttachmentSearchReport> {
  const phrase = query.trim().slice(0, MAX_ATTACHMENT_SEARCH_QUERY)
  const report: AttachmentSearchReport = { matches: [], searched: 0, skipped: 0, limited: false }
  if (!phrase) {
    return report
  }

  const searchable = candidates.flatMap((candidate) => {
    const file = currentSearchFile(application, candidate.uuid, candidate.remoteIdentifier)
    const kind = file && resolvePreviewKind(file)
    return file && (kind === 'pdf' || kind === 'text') ? [{ file, kind }] : []
  })
  const total = Math.min(searchable.length, MAX_ATTACHMENT_SEARCH_FILES)
  report.limited = total < searchable.length
  let attemptedBytes = 0
  const deadlineAt = Date.now() + 60_000
  for (const [index, { file, kind }] of searchable.slice(0, total).entries()) {
    signal.throwIfAborted()
    if (Date.now() >= deadlineAt || report.matches.length >= MAX_RESULT_COUNT) {
      report.limited = true
      break
    }
    const candidate = currentSearchFile(application, file.uuid, file.remoteIdentifier)
    const limit = kind === 'pdf' ? MAX_PDF_BYTES : MAX_TEXT_PREVIEW_BYTES
    if (!candidate) {
      onProgress(index + 1, total)
      continue
    }
    const fileRequest = new AbortController()
    const abortFile = () => fileRequest.abort()
    const timeout = setTimeout(abortFile, Math.max(1, Math.min(20_000, deadlineAt - Date.now())))
    signal.addEventListener('abort', abortFile, { once: true })
    try {
      const { signal: fileSignal } = fileRequest
      const cached =
        kind === 'pdf' ? readOcrCache(buildOcrFileKey(candidate.uuid, candidate.remoteIdentifier)) : undefined
      let pages: { pageNumber?: number; text: string }[]
      if (cached?.length) {
        pages = cached
      } else {
        if (
          !Number.isFinite(candidate.decryptedSize) ||
          candidate.decryptedSize < 0 ||
          candidate.decryptedSize > limit
        ) {
          report.skipped++
          continue
        }
        const remaining = MAX_TOTAL_BYTES - attemptedBytes
        if (remaining <= 0 || candidate.decryptedSize > remaining) {
          report.limited = true
          report.skipped++
          continue
        }
        const bytes = await downloadSearchBytes(
          application,
          candidate,
          Math.min(limit, remaining),
          fileRequest,
          (received) => {
            attemptedBytes += received
          },
        )
        fileSignal.throwIfAborted()
        if (!bytes) {
          report.skipped++
          continue
        }
        if (kind === 'pdf') {
          const pdf = await readPdfText(bytes, fileSignal)
          pages = pdf.pages
          report.limited ||= pdf.limited
        } else {
          const decoded = decodeTextPreview(bytes)
          if (decoded.status !== 'ready') {
            report.skipped++
            continue
          }
          pages = [{ text: decoded.text }]
        }
      }
      fileSignal.throwIfAborted()
      if (currentSearchFile(application, candidate.uuid, candidate.remoteIdentifier)) {
        report.searched++
        const matches = findAttachmentMatches(pages, phrase)
        const available = MAX_RESULT_COUNT - report.matches.length
        report.limited ||= matches.length > available
        for (const match of matches.slice(0, available)) {
          report.matches.push({ ...match, fileUuid: candidate.uuid, remoteIdentifier: candidate.remoteIdentifier })
        }
      }
    } catch {
      signal.throwIfAborted()
      report.skipped++
    } finally {
      signal.removeEventListener('abort', abortFile)
      clearTimeout(timeout)
      onProgress(index + 1, total)
    }
  }
  return report
}
