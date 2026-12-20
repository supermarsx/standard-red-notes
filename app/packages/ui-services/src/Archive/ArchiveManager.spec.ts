import { ContentType, Result } from '@standardnotes/domain-core'
import { BlobReader, TextWriter, ZipReader } from '@zip.js/zip.js'
import { isStandardNotesBackupContent } from '../Import/Importer'

import { ArchiveManager } from './ArchiveManager'

describe('ArchiveManager.downloadBackup', () => {
  it('resolves the decrypted filename after the ZIP is ready', async () => {
    const application = {
      createDecryptedBackupFile: { execute: jest.fn().mockResolvedValue(Result.ok({ items: [] })) },
    }
    const archive = new ArchiveManager(application as never)
    const zip = new Blob(['backup'])
    let filename = 'Backup.zip'
    jest.spyOn(archive, 'getZippedDecryptedItemsBlob').mockImplementation(async () => {
      filename = 'Cópia de segurança.zip'
      return zip
    })
    const download = jest.spyOn(archive, 'downloadData').mockImplementation(() => undefined)

    await archive.downloadBackup(false, () => filename)
    expect(download).toHaveBeenCalledWith(zip, 'Cópia de segurança.zip')
  })

  it('localizes decrypted ZIP entry names while preserving content and disambiguating duplicate titles', async () => {
    const data = {
      items: [
        { uuid: 'first-000', content_type: ContentType.TYPES.Note, content: { title: '', text: 'First body' } },
        { uuid: 'second-000', content_type: ContentType.TYPES.Note, content: { title: '  ', text: 'Second body' } },
      ],
    }
    const application = { createDecryptedBackupFile: { execute: async () => Result.ok(data) } }
    const archive = new ArchiveManager(application as never)
    const download = jest.spyOn(archive, 'downloadData').mockImplementation(() => undefined)
    await archive.downloadBackup(
      false,
      () => 'Cópia.zip',
      () => ({
        importFileTitle: 'Ficheiro de cópia de segurança e importação do Standard Red Notes',
        untitledNoteTitle: 'Nota sem título',
        unknownDate: 'data-desconhecida',
      }),
    )

    const [blob, fileName] = download.mock.calls[0]
    expect(fileName).toBe('Cópia.zip')
    const zip = new ZipReader(new BlobReader(blob as Blob))
    try {
      const entries = await zip.getEntries()
      expect(entries.map((entry) => entry.filename)).toEqual([
        'Ficheiro de cópia de segurança e importação do Standard Red Notes.txt',
        'Items/Note/Nota sem título - data-desconhecida.txt',
        'Items/Note/Nota sem título - data-desconhecida-second.txt',
      ])
      const [importFile, first, second] = entries
      if (importFile.directory || first.directory || second.directory) {
        throw new Error('Expected file entries in the backup')
      }
      const importContent = await importFile.getData(new TextWriter())
      expect(isStandardNotesBackupContent(importContent)).toBe(true)
      expect(JSON.parse(importContent)).toEqual(data)
      expect(await first.getData(new TextWriter())).toBe('First body')
      expect(await second.getData(new TextWriter())).toBe('Second body')
    } finally {
      await zip.close()
    }
  })

  it.each([
    ['encrypted', true],
    ['decrypted', false],
  ])('rejects instead of silently succeeding when %s backup creation fails', async (_label, encrypted) => {
    const failure = Result.fail('Backup creation stopped because an item was unavailable.')
    const application = {
      createEncryptedBackupFile: {
        execute: jest.fn().mockResolvedValue(failure),
      },
      createDecryptedBackupFile: {
        execute: jest.fn().mockResolvedValue(failure),
      },
    }
    const archive = new ArchiveManager(application as never)
    const downloadSpy = jest.spyOn(archive, 'downloadData')

    await expect(archive.downloadBackup(encrypted)).rejects.toThrow(
      'Backup creation stopped because an item was unavailable.',
    )
    expect(downloadSpy).not.toHaveBeenCalled()
  })
})

it('uses the supplied filename for a bulk encrypted-item download without changing its payload', async () => {
  const archive = new ArchiveManager({} as never)
  const download = jest.spyOn(archive, 'downloadData').mockImplementation(() => undefined)
  const payloads = [
    { uuid: 'first', content: 'encrypted' },
    { uuid: 'second', content: 'encrypted-again' },
  ]
  const items = payloads.map((payload) => ({ payload: { ejected: () => payload } }))

  archive.downloadEncryptedItems(items as never, 'itens-não-decifrados.txt')
  const [data, fileName] = download.mock.calls[0]
  expect(fileName).toBe('itens-não-decifrados.txt')
  expect(JSON.parse(await (data as Blob).text())).toEqual(payloads)

  archive.downloadEncryptedItems(items as never)
  expect(download).toHaveBeenLastCalledWith(expect.any(Blob), 'errored-items.txt')
})
