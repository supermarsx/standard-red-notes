import { PrefKey, PrefValue } from '@standardnotes/snjs'
import { useApplication } from '../ApplicationProvider'
import Modal from '../Modal/Modal'
import usePreference from '@/Hooks/usePreference'
import { useEffect } from 'react'
import Switch from '../Switch/Switch'
import { noteHasEmbeddedFiles } from '@/Utils/NoteExportUtils'
import Dropdown from '../Dropdown/Dropdown'
import ModalOverlay from '../Modal/ModalOverlay'
import { observer } from 'mobx-react-lite'

const ModalContent = observer(() => {
  const application = useApplication()
  const notesController = application.notesController
  const notes = notesController.selectedNotes

  const superNoteExportFormat = usePreference(PrefKey.SuperNoteExportFormat)
  const superNoteExportEmbedBehavior = usePreference(PrefKey.SuperNoteExportEmbedBehavior)
  const superNoteExportUseMDFrontmatter = usePreference(PrefKey.SuperNoteExportUseMDFrontmatter)
  const superNoteExportPDFPageSize = usePreference(PrefKey.SuperNoteExportPDFPageSize)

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
          onClick: () => {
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
      className="md:max-w-[25vw]"
    >
      <ModalContent />
    </ModalOverlay>
  )
}

export default observer(SuperExportModal)
