import { NoteType, PrefKey, PrefValue } from '@standardnotes/snjs'
import { useApplication } from '../ApplicationProvider'
import Modal from '../Modal/Modal'
import usePreference from '@/Hooks/usePreference'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import Switch from '../Switch/Switch'
import { noteHasEmbeddedFiles } from '@/Utils/NoteExportUtils'
import Dropdown from '../Dropdown/Dropdown'
import ModalOverlay from '../Modal/ModalOverlay'
import { observer } from 'mobx-react-lite'
import { exportPreflight } from '@/Utils/exportPreflight'
import { getFullNoteText, isLiteNote } from '@/Utils/Items/rehydrateLazyDecryptedNote'
import { loadNoteLayout } from '../SuperEditor/Layout/layoutSettings'

const ModalContent = observer(() => {
  const application = useApplication()
  const notesController = application.notesController
  const notes = notesController.selectedNotes
  const { t } = useTranslation('editor')

  const superNoteExportFormat = usePreference(PrefKey.SuperNoteExportFormat)
  const superNoteExportEmbedBehavior = usePreference(PrefKey.SuperNoteExportEmbedBehavior)
  const superNoteExportUseMDFrontmatter = usePreference(PrefKey.SuperNoteExportUseMDFrontmatter)
  const superNoteExportPDFPageSize = usePreference(PrefKey.SuperNoteExportPDFPageSize)
  const [check, setCheck] = useState<{
    notes: typeof notes
    format: string
    result: ReturnType<typeof exportPreflight>
  }>()
  const report = check?.notes === notes && check.format === superNoteExportFormat ? check.result : undefined

  useEffect(() => {
    let active = true
    const inspect = async () => {
      const result: ReturnType<typeof exportPreflight> = { warnings: [], blockers: [], preserved: [] }
      for (const note of notes) {
        if (!active) return
        if (note.noteType !== NoteType.Super) continue
        if (!application.isAuthorizedToRenderItem(note)) {
          result.blockers.push('exportPreflightAccess')
          continue
        }
        try {
          const text = await getFullNoteText(application.sync, note)
          if (!application.isAuthorizedToRenderItem(note)) {
            result.blockers.push('exportPreflightAccess')
            continue
          }
          if (!text && isLiteNote(note)) result.blockers.push('exportPreflightBodyUnavailable')
          const noteReport = exportPreflight(text, loadNoteLayout(note.uuid), superNoteExportFormat)
          result.warnings.push(...noteReport.warnings)
          result.blockers.push(...noteReport.blockers)
          result.preserved.push(...noteReport.preserved)
        } catch {
          result.blockers.push('exportPreflightBodyUnavailable')
        }
      }
      if (active) setCheck({ notes, format: superNoteExportFormat, result })
    }
    void inspect()
    return () => {
      active = false
    }
  }, [application, notes, superNoteExportFormat])

  useEffect(() => {
    if (superNoteExportFormat === 'json' && superNoteExportEmbedBehavior === 'separate') {
      void application.setPreference(PrefKey.SuperNoteExportEmbedBehavior, 'reference')
    }
    if (superNoteExportFormat === 'md' && superNoteExportEmbedBehavior === 'reference') {
      void application.setPreference(PrefKey.SuperNoteExportEmbedBehavior, 'separate')
    }
    if (superNoteExportFormat === 'pdf' && superNoteExportEmbedBehavior !== 'inline') {
      void application.setPreference(PrefKey.SuperNoteExportEmbedBehavior, 'inline')
    }
    // DOCX and ODT embed images inline (base64 in the document) as a single file.
    if (
      (superNoteExportFormat === 'docx' || superNoteExportFormat === 'odt') &&
      superNoteExportEmbedBehavior !== 'inline'
    ) {
      void application.setPreference(PrefKey.SuperNoteExportEmbedBehavior, 'inline')
    }
  }, [application, superNoteExportEmbedBehavior, superNoteExportFormat])

  const someNotesHaveEmbeddedFiles = notes.some((note) => noteHasEmbeddedFiles(note))

  // json/pdf bundle everything in one file; docx/odt embed inline; txt strips files.
  const canShowEmbeddedFileOptions = !['json', 'pdf', 'docx', 'odt', 'txt'].includes(superNoteExportFormat)

  return (
    <Modal
      title="Export notes"
      className="p-4"
      close={notesController.closeSuperExportModal}
      actions={[
        {
          label: 'Cancel',
          type: 'cancel',
          onClick: notesController.closeSuperExportModal,
          mobileSlot: 'left',
        },
        {
          label: 'Export',
          type: 'primary',
          disabled: !report || report.blockers.length > 0,
          onClick: () => {
            if (!report || report.blockers.length) return
            void notesController.downloadSelectedNotes()
            notesController.closeSuperExportModal()
          },
          mobileSlot: 'right',
        },
      ]}
    >
      <div className="mb-2">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div className="text-base">Choose export format {notes.length > 1 ? 'for Super notes' : ''}</div>
          <Dropdown
            label="Export format"
            items={[
              { label: 'Super (.json)', value: 'json' },
              { label: 'Markdown (.md)', value: 'md' },
              { label: 'HTML', value: 'html' },
              { label: 'Word (.docx)', value: 'docx' },
              { label: 'OpenDocument (.odt)', value: 'odt' },
              { label: 'Plain text (.txt)', value: 'txt' },
              { label: 'PDF', value: 'pdf' },
            ]}
            value={superNoteExportFormat}
            onChange={(value) => {
              void application.setPreference(
                PrefKey.SuperNoteExportFormat,
                value as PrefValue[PrefKey.SuperNoteExportFormat],
              )
            }}
            classNameOverride={{
              wrapper: 'w-full md:w-fit',
            }}
          />
        </div>
        {superNoteExportFormat === 'md' && (
          <div className="text-passive-0 mt-2 text-xs">
            Note that conversion to Markdown is not lossless. Some features like collapsible blocks and formatting like
            superscript/subscript may not be correctly converted.
          </div>
        )}
        {superNoteExportFormat === 'docx' && (
          <div className="text-passive-0 mt-2 text-xs">
            Exports a Word document (.docx) with structured formatting that opens faithfully in Word, LibreOffice,
            Google Docs and Pages. Mermaid diagrams are included as images; other interactive blocks may use text.
          </div>
        )}
        {superNoteExportFormat === 'odt' && (
          <div className="text-passive-0 mt-2 text-xs">
            Exports an OpenDocument Text file (.odt) that opens in LibreOffice, OpenOffice, Word and Google Docs. Some
            interactive blocks use text; Mermaid diagrams are included as images.
          </div>
        )}
        {(superNoteExportFormat as string) === 'txt' && (
          <div className="text-passive-0 mt-2 text-xs">Exports plain text with all formatting removed.</div>
        )}
        {['docx', 'odt', 'pdf'].includes(superNoteExportFormat) && (
          <div className="text-passive-0 mt-2 text-xs">
            Headers, footers and page numbers follow this note&apos;s Page layout (toolbar → Page → Header/Footer).
          </div>
        )}
      </div>
      <section aria-label={t('exportPreflight')} className="border-border mt-3 rounded border p-3 text-sm">
        <h3 className="font-semibold">{t('exportPreflight')}</h3>
        {!report && <p role="status">{t('exportPreflightChecking')}</p>}
        {report && (
          <div className="mt-1 space-y-1">
            {[...new Set(report.blockers)].map((key) => (
              <p key={key} role="alert" className="text-danger">
                {t(key)}
              </p>
            ))}
            {[...new Set(report.warnings)].map((key) => (
              <p key={key} className="text-warning">
                {t(key)}
              </p>
            ))}
            {[...new Set(report.preserved)].map((key) => (
              <p key={key}>{t(key)}</p>
            ))}
            {!report.warnings.length && !report.blockers.length && !report.preserved.length && (
              <p>{t('exportPreflightClear')}</p>
            )}
          </div>
        )}
      </section>
      {superNoteExportFormat === 'pdf' && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <div className="text-base">Page size</div>
          <Dropdown
            label="Page size"
            items={
              [
                { label: 'A3', value: 'A3' },
                { label: 'A4', value: 'A4' },
                { label: 'Letter', value: 'LETTER' },
                { label: 'Legal', value: 'LEGAL' },
                { label: 'Tabloid', value: 'TABLOID' },
              ] satisfies {
                label: string
                value: PrefValue[PrefKey.SuperNoteExportPDFPageSize]
              }[]
            }
            value={superNoteExportPDFPageSize}
            onChange={(value) => {
              void application.setPreference(
                PrefKey.SuperNoteExportPDFPageSize,
                value as PrefValue[PrefKey.SuperNoteExportPDFPageSize],
              )
            }}
            classNameOverride={{
              wrapper: 'w-full md:w-fit',
            }}
          />
        </div>
      )}
      {superNoteExportFormat === 'md' && (
        <div className="mt-4">
          <Switch
            checked={superNoteExportUseMDFrontmatter}
            onChange={(checked) => {
              void application.setPreference(
                PrefKey.SuperNoteExportUseMDFrontmatter,
                checked as PrefValue[PrefKey.SuperNoteExportUseMDFrontmatter],
              )
            }}
            className="!flex items-center"
          >
            <span className="ml-2">Export with frontmatter</span>
          </Switch>
        </div>
      )}
      {canShowEmbeddedFileOptions && someNotesHaveEmbeddedFiles && (
        <div className="mt-4 mb-2 flex flex-wrap items-center justify-between gap-2">
          <div className="text-base">Embedded files</div>
          <Dropdown
            label="Embedded files"
            items={[
              { label: 'Inline', value: 'inline' },
              { label: 'Export separately', value: 'separate' },
            ].concat(superNoteExportFormat !== 'md' ? [{ label: 'Keep as reference', value: 'reference' }] : [])}
            value={superNoteExportEmbedBehavior}
            onChange={(value) => {
              void application.setPreference(
                PrefKey.SuperNoteExportEmbedBehavior,
                value as PrefValue[PrefKey.SuperNoteExportEmbedBehavior],
              )
            }}
          />
        </div>
      )}
    </Modal>
  )
})

const SuperExportModal = () => {
  const application = useApplication()
  const notesController = application.notesController

  return (
    <ModalOverlay
      isOpen={notesController.shouldShowSuperExportModal}
      close={notesController.closeSuperExportModal}
      className="md:max-w-xl"
    >
      <ModalContent />
    </ModalOverlay>
  )
}

export default observer(SuperExportModal)
