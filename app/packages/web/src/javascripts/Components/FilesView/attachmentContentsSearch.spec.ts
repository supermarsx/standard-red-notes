import { ContentType, FileItem } from '@standardrednotes/snjs'
import type { WebApplication } from '@/Application/WebApplication'
import { TextDecoder as NodeTextDecoder } from 'node:util'
import { buildOcrFileKey, writeOcrCache } from '../FilePreview/pdfOcr'
import { findAttachmentMatches, searchAttachmentContents } from './attachmentContentsSearch'

const codecGlobal = globalThis as unknown as { TextDecoder?: unknown }
codecGlobal.TextDecoder ??= NodeTextDecoder

const mockGetPdfDocument = jest.fn()
jest.mock('../FilePreview/pdfjs', () => ({ getPdfjs: () => ({ getDocument: mockGetPdfDocument }) }))

const bytesOf = (text: string) => new Uint8Array(Buffer.from(text))

const makeFile = (uuid: string, mimeType = 'text/plain') =>
  ({
    uuid,
    mimeType,
    content_type: ContentType.TYPES.File,
    name: uuid,
    remoteIdentifier: 'original',
    decryptedSize: 64,
  }) as FileItem

test('finds literal, case-insensitive phrases across PDF text fragments and returns each page', () => {
  const matches = findAttachmentMatches(
    [
      { pageNumber: 1, text: 'page without a match' },
      { pageNumber: 2, text: 'Report [TOTAL]\nleft' },
      { pageNumber: 3, text: 'report [total] right' },
    ],
    'report [total]',
  )
  expect(matches).toEqual([
    { page: 2, snippet: { before: '', match: 'Report [TOTAL]', after: ' left' } },
    { page: 3, snippet: { before: '', match: 'report [total]', after: ' right' } },
  ])
})

test('skips locked files and suppresses matches from files revoked or replaced during a download', async () => {
  const locked = makeFile('locked')
  const revoked = makeFile('revoked')
  const replaced = makeFile('replaced')
  const allowed = makeFile('allowed')
  const files = new Map([locked, revoked, replaced, allowed].map((file) => [file.uuid, file]))
  const denied = new Set([locked.uuid])
  const downloadFile = jest.fn(async (file: FileItem, deliver: (bytes: Uint8Array) => Promise<void>) => {
    await deliver(bytesOf('prefix MATCH suffix'))
    if (file.uuid === revoked.uuid) denied.add(file.uuid)
    if (file.uuid === replaced.uuid) files.set(file.uuid, { ...file, remoteIdentifier: 'replacement' } as FileItem)
  })
  const application = {
    items: { findItem: (uuid: string) => files.get(uuid) },
    files: { downloadFile },
    isAuthorizedToRenderItem: (file: FileItem) => !denied.has(file.uuid),
  } as unknown as WebApplication
  const progress = jest.fn()
  const report = await searchAttachmentContents(
    application,
    [locked, revoked, replaced, allowed],
    'match',
    new AbortController().signal,
    progress,
  )
  expect(downloadFile.mock.calls.map(([file]) => file.uuid)).toEqual([revoked.uuid, replaced.uuid, allowed.uuid])
  expect(report.matches).toEqual([
    expect.objectContaining({
      fileUuid: allowed.uuid,
      snippet: { before: 'prefix ', match: 'MATCH', after: ' suffix' },
    }),
  ])
  expect(progress).toHaveBeenLastCalledWith(3, 3)
})

test('extracts PDF text in page order and closes the worker', async () => {
  const file = makeFile('pdf', 'application/pdf')
  const destroy = jest.fn(async () => undefined)
  mockGetPdfDocument.mockReturnValueOnce({
    destroy,
    promise: Promise.resolve({
      numPages: 2,
      getPage: async (pageNumber: number) => ({
        streamTextContent: () => ({
          getReader: () => ({
            read: jest
              .fn()
              .mockResolvedValueOnce({
                done: false,
                value: { items: [{ str: pageNumber === 2 ? 'Binding' : 'Other' }, { str: 'reference' }] },
              })
              .mockResolvedValueOnce({ done: true }),
            releaseLock: jest.fn(),
            cancel: jest.fn(async () => undefined),
          }),
        }),
      }),
    }),
  })
  const application = {
    items: { findItem: () => file },
    files: {
      downloadFile: async (_: FileItem, deliver: (bytes: Uint8Array) => Promise<void>) => {
        await deliver(bytesOf('pdf fixture'))
      },
    },
    isAuthorizedToRenderItem: () => true,
  } as unknown as WebApplication
  const report = await searchAttachmentContents(
    application,
    [file],
    'binding reference',
    new AbortController().signal,
    jest.fn(),
  )
  expect(report.matches).toEqual([
    expect.objectContaining({ page: 2, snippet: { before: '', match: 'Binding reference', after: '' } }),
  ])
  expect(destroy).toHaveBeenCalledTimes(1)
})

test('searches recognized PDF text already extracted in the viewer without downloading the file again', async () => {
  const file = makeFile('scanned-pdf', 'application/pdf')
  expect(
    writeOcrCache(buildOcrFileKey(file.uuid, file.remoteIdentifier), [{ pageNumber: 8, text: 'OCR document' }]),
  ).toBe(true)
  const downloadFile = jest.fn()
  const application = {
    items: { findItem: () => file },
    files: { downloadFile },
    isAuthorizedToRenderItem: () => true,
  } as unknown as WebApplication
  const report = await searchAttachmentContents(
    application,
    [file],
    'OCR document',
    new AbortController().signal,
    jest.fn(),
  )
  expect(report.matches).toEqual([expect.objectContaining({ page: 8 })])
  expect(downloadFile).not.toHaveBeenCalled()
})
