import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { $dfs } from '@lexical/utils'
import { $getNodeByKey, type LexicalEditor } from 'lexical'
import { $isTableNode, $isTableRowNode } from '@lexical/table'
import { ContentType, FileItem, NoteType, PrefDefaults, PrefKey, type SNNote } from '@standardnotes/snjs'
import { sanitizeFileName } from '@standardnotes/utils'
import { useApplication } from '@/Components/ApplicationProvider'
import type { WebApplication } from '@/Application/WebApplication'
import Modal from '@/Components/Modal/Modal'
import ModalOverlay from '@/Components/Modal/ModalOverlay'
import { downloadOrShareBlobBasedOnPlatform } from '@/Utils/DownloadOrShareBasedOnPlatform'
import { getFullNoteText } from '@/Utils/Items/rehydrateLazyDecryptedNote'
import { parseSpreadsheetGrids, type SpreadsheetGrid } from '@/Utils/Spreadsheet/spreadsheetGrid'
import { getBase64FromBlob } from '@/Utils/Utils'
import { loadNoteLayout } from '../Layout/layoutSettings'
import { noteLayoutToPageLayoutOptions } from '../Lexical/Utils/DocExport/PageLayoutOptions'
import {
  buildFormBatchRecords,
  fillPdfFormFields,
  FORM_BATCH_TABLE_LIMIT,
  MAX_FORM_BATCH_ARCHIVE_BYTES,
  MAX_FORM_BATCH_RECORDS,
} from './formBatch'

function readSourceNote(application: WebApplication, id: string) {
  const note = application.items.findItem<SNNote>(id)
  return note && !note.locked && !note.trashed && application.isAuthorizedToRenderItem(note) ? note : undefined
}

function readTable(editor: LexicalEditor, key: string): SpreadsheetGrid['rows'] {
  return editor.getEditorState().read(() => {
    const table = $getNodeByKey(key)
    if (!$isTableNode(table)) {
      return []
    }
    if (table.getChildrenSize() > FORM_BATCH_TABLE_LIMIT.rows) {
      throw new Error('Table has too many rows')
    }
    return table.getChildren().map((row) => {
      if (!$isTableRowNode(row)) {
        return []
      }
      if (row.getChildrenSize() > FORM_BATCH_TABLE_LIMIT.columns) {
        throw new Error('Table has too many columns')
      }
      return row.getChildren().map((cell) => cell.getTextContent())
    })
  })
}

export function FormBatchDialog({ note, editor, close }: { note: SNNote; editor: LexicalEditor; close: () => void }) {
  const { t } = useTranslation('editor')
  const application = useApplication()
  const [tables] = useState(() =>
    editor.getEditorState().read(() => $dfs().flatMap(({ node }) => ($isTableNode(node) ? [node.getKey()] : []))),
  )
  const [spreadsheets] = useState(() =>
    application.items
      .getItems<SNNote>(ContentType.TYPES.Note)
      .filter(
        (candidate) => candidate.noteType === NoteType.Spreadsheet && readSourceNote(application, candidate.uuid),
      ),
  )
  const [source, setSource] = useState('')
  const [sheets, setSheets] = useState<SpreadsheetGrid[]>([])
  const [sheet, setSheet] = useState(0)
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState('')
  const [error, setError] = useState(false)
  const mounted = useRef(false)
  const spreadsheetId = source.startsWith('note:') ? source.slice(5) : undefined

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  useEffect(() => {
    if (!spreadsheetId) {
      return
    }
    let cancelled = false
    const load = async () => {
      try {
        const current = readSourceNote(application, spreadsheetId)
        if (!current || current.noteType !== NoteType.Spreadsheet) {
          throw new Error('Spreadsheet is unavailable')
        }
        const text = await getFullNoteText(application.sync, current)
        if (cancelled) {
          return
        }
        if (!readSourceNote(application, spreadsheetId) || text.length > 3_000_000) {
          throw new Error('Spreadsheet is unavailable')
        }
        const grids = parseSpreadsheetGrids(text, FORM_BATCH_TABLE_LIMIT)
        if (!grids.length) {
          throw new Error('No worksheets')
        }
        setSheets(grids)
      } catch {
        if (!cancelled) {
          setError(true)
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [application, spreadsheetId])

  async function exportBatch() {
    if (!source || busy || loading) {
      return
    }
    const user = application.sessions.getUser()
    const canExport = () =>
      mounted.current &&
      application.sessions.getUser() === user &&
      Boolean(readSourceNote(application, note.uuid)) &&
      (!spreadsheetId || Boolean(readSourceNote(application, spreadsheetId)))
    if (!canExport()) {
      return
    }
    setBusy(true)
    setError(false)
    setProgress('')
    try {
      const currentWorksheet = spreadsheetId ? sheets[sheet] : undefined
      if (spreadsheetId && !currentWorksheet) {
        throw new Error('No worksheet')
      }
      let rows = readTable(editor, source.slice(6))
      if (spreadsheetId) {
        const current = readSourceNote(application, spreadsheetId)
        if (!current || current.noteType !== NoteType.Spreadsheet) {
          throw new Error('Spreadsheet is unavailable')
        }
        const text = await getFullNoteText(application.sync, current)
        if (!canExport() || text.length > 3_000_000) {
          throw new Error('Spreadsheet is unavailable')
        }
        const fresh = parseSpreadsheetGrids(text, FORM_BATCH_TABLE_LIMIT)[sheet]
        if (!fresh || fresh.name !== currentWorksheet?.name) {
          throw new Error('Worksheet changed')
        }
        rows = fresh.rows
      }
      const records = buildFormBatchRecords(rows)
      const snapshot = JSON.stringify(editor.getEditorState().toJSON())
      const [{ HeadlessSuperConverter }, { renderPDFInWorker }, zip, { validatePDFBlob }] = await Promise.all([
        import('../Tools/HeadlessSuperConverter'),
        import('../Lexical/Utils/PDFExport/PDFWorkerClient'),
        import('@zip.js/zip.js'),
        import('@/Utils/NoteExportUtils'),
      ])
      const pageSize = application.getPreference(
        PrefKey.SuperNoteExportPDFPageSize,
        PrefDefaults[PrefKey.SuperNoteExportPDFPageSize],
      )
      const getFileItem = (id: string) => application.items.findItem<FileItem>(id)
      const converter = new HeadlessSuperConverter()
      const blob = await converter.withSuperPDFProjection(
        snapshot,
        {
          embedBehavior: 'inline',
          getFileItem,
          getFileBase64: async (id) => {
            const file = getFileItem(id)
            if (!file || !canExport() || !application.isAuthorizedToRenderItem(file)) {
              return undefined
            }
            const content = await application.filesController.getFileBlob(file)
            return content && canExport() ? await getBase64FromBlob(content) : undefined
          },
          pdf: { pageSize, pageLayout: noteLayoutToPageLayoutOptions(loadNoteLayout(note.uuid), true) },
        },
        async (signal, nodes, size, fonts, useCustomFonts, options) => {
          // Validate every record before rendering the first document.
          for (const record of records) {
            fillPdfFormFields(nodes, record)
          }
          const archive = new zip.ZipWriter(new zip.BlobWriter('application/zip'))
          let archiveBytes = 0
          try {
            for (const [index, record] of records.entries()) {
              signal.throwIfAborted()
              if (!canExport()) {
                throw new Error('The form is unavailable')
              }
              setProgress(t('formBatchProgress', { current: index + 1, total: records.length }))
              const pdf = await validatePDFBlob(
                await renderPDFInWorker(fillPdfFormFields(nodes, record), size, fonts, useCustomFonts, options),
              )
              archiveBytes += pdf.size
              if (archiveBytes > MAX_FORM_BATCH_ARCHIVE_BYTES) {
                throw new Error('Batch archive is too large')
              }
              await archive.add(`record-${index + 1}.pdf`, new zip.BlobReader(pdf))
            }
            return await archive.close()
          } catch (error) {
            await archive.close().catch(() => undefined)
            throw error
          }
        },
      )
      if (!canExport()) {
        return
      }
      await downloadOrShareBlobBasedOnPlatform({
        archiveService: application.archiveService,
        platform: application.platform,
        mobileDevice: application.mobileDevice,
        blob,
        filename: `${sanitizeFileName(note.title) || 'Form'}-batch.zip`,
        isNativeMobileWeb: application.isNativeMobileWeb(),
      })
      close()
    } catch {
      if (mounted.current) {
        setError(true)
      }
    } finally {
      if (mounted.current) {
        setBusy(false)
        setProgress('')
      }
    }
  }

  return (
    <ModalOverlay isOpen close={close} aria-label={t('formBatchExport')}>
      <Modal
        title={t('formBatchExport')}
        close={close}
        actions={[
          { label: t('formCancel'), type: 'cancel', onClick: close },
          {
            label: t('formBatchDownload'),
            type: 'primary',
            onClick: () => void exportBatch(),
            disabled: !source || busy || loading || Boolean(spreadsheetId && !sheets.length),
          },
        ]}
      >
        <div className="flex flex-col gap-3 p-4">
          <p className="text-sm">{t('formBatchHelp', { count: MAX_FORM_BATCH_RECORDS })}</p>
          <label className="flex flex-col gap-1">
            {t('formBatchSource')}
            <select
              className="bg-default border-border rounded border p-1"
              value={source}
              disabled={busy}
              onChange={(event) => {
                const next = event.target.value
                setSource(next)
                setSheet(0)
                setSheets([])
                setLoading(next.startsWith('note:'))
                setError(false)
              }}
            >
              <option value="">{t('formFieldChoose')}</option>
              {tables.map((table, index) => (
                <option key={table} value={`table:${table}`}>
                  {t('formBatchTable', { number: index + 1 })}
                </option>
              ))}
              {spreadsheets.map((spreadsheet) => (
                <option key={spreadsheet.uuid} value={`note:${spreadsheet.uuid}`}>
                  {spreadsheet.title || t('formBatchSpreadsheet')}
                </option>
              ))}
            </select>
          </label>
          {sheets.length > 0 && (
            <label className="flex flex-col gap-1">
              {t('formBatchWorksheet')}
              <select
                className="bg-default border-border rounded border p-1"
                value={sheet}
                disabled={busy}
                onChange={(event) => setSheet(Number(event.target.value))}
              >
                {sheets.map((entry, index) => (
                  <option key={index} value={index}>
                    {entry.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {(progress || loading) && (
            <p role="status" className="text-sm">
              {progress || t('formBatchLoading')}
            </p>
          )}
          {error && (
            <p role="alert" className="text-danger text-sm">
              {t('formBatchError')}
            </p>
          )}
        </div>
      </Modal>
    </ModalOverlay>
  )
}
