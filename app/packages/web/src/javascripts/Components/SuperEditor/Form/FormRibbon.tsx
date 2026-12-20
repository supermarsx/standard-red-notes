import { useEffect, useRef, useState } from 'react'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { Toolbar } from '@ariakit/react'
import { useTranslation } from 'react-i18next'
import { $dfs } from '@lexical/utils'
import { $addUpdateTag, $getNodeByKey, $getRoot, $getSelection, HISTORY_PUSH_TAG, type LexicalNode } from 'lexical'
import type { SNNote } from '@standardrednotes/snjs'
import { useApplication } from '@/Components/ApplicationProvider'
import { downloadOrShareBlobBasedOnPlatform } from '@/Utils/DownloadOrShareBasedOnPlatform'
import { PageGeometryError, type PageGeometryErrorKey } from '../Lexical/Utils/DocExport/PageLayoutOptions'
import { ExportTimeoutError } from '../Lexical/Utils/PDFExport/exportTimeout'
import ToolbarButton from '../Plugins/ToolbarPlugin/ToolbarButton'
import { $createFormFieldNode, $isFormFieldNode } from './FormFieldNode'
import { FormFieldDialog, formKindLabels } from './FormFieldDialog'
import { FormBatchDialog } from './FormBatchDialog'
import { FORM_FIELD_KINDS, formColumnName, normalizeFormField, type FormField, type FormFieldKind } from './formField'

function $listFields() {
  return $dfs().flatMap(({ node }) => ($isFormFieldNode(node) ? [{ key: node.getKey(), field: node.getField() }] : []))
}

function $topLevel(node: LexicalNode | null) {
  while (node?.getParent()?.getType() !== 'root') {
    node = node?.getParent() ?? null
    if (!node) {
      return null
    }
  }
  return node
}

export function FormRibbon({
  note,
  editable,
  flushChanges,
}: {
  note: SNNote
  editable: boolean
  flushChanges?: () => void
}) {
  const { t } = useTranslation('editor')
  const [editor] = useLexicalComposerContext()
  const application = useApplication()
  const [fields, setFields] = useState(() => editor.getEditorState().read($listFields))
  const [selected, setSelected] = useState('')
  const [dialog, setDialog] = useState<{ initial: FormField; fieldKey?: string; anchorKey?: string }>()
  const [batchOpen, setBatchOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<PageGeometryErrorKey | ExportTimeoutError['key'] | 'formExportError'>()
  const canEdit = useRef(editable)
  canEdit.current = editable
  const mounted = useRef(false)

  useEffect(() => {
    mounted.current = true
    const unsubscribe = editor.registerUpdateListener(({ editorState, dirtyElements, dirtyLeaves }) => {
      if (!dirtyElements.size && !dirtyLeaves.size) {
        return
      }
      const next = editorState.read($listFields)
      setFields((previous) => {
        return previous.length === next.length &&
          previous.every(({ key, field }, index) => key === next[index].key && field === next[index].field)
          ? previous
          : next
      })
    })
    return () => {
      mounted.current = false
      unsubscribe()
    }
  }, [editor])

  async function exportPdf() {
    if (busy) {
      return
    }
    const user = application.sessions.getUser()
    setBusy(true)
    setError(undefined)
    try {
      flushChanges?.()
      const current = application.items.findItem<SNNote>(note.uuid)
      if (!current) {
        throw new Error('The form is unavailable')
      }
      const { createQuickPdfExport } = await import('@/Utils/NoteExportUtils')
      const result = await createQuickPdfExport(application, current, JSON.stringify(editor.getEditorState().toJSON()))
      if (!result || !mounted.current || application.sessions.getUser() !== user) {
        return
      }
      await downloadOrShareBlobBasedOnPlatform({
        archiveService: application.archiveService,
        platform: application.platform,
        mobileDevice: application.mobileDevice,
        blob: result.blob,
        filename: result.fileName,
        isNativeMobileWeb: application.isNativeMobileWeb(),
      })
    } catch (failure) {
      if (mounted.current) {
        setError(
          failure instanceof PageGeometryError || failure instanceof ExportTimeoutError
            ? failure.key
            : 'formExportError',
        )
      }
    } finally {
      if (mounted.current) {
        setBusy(false)
      }
    }
  }

  const fieldToEdit = fields.find(({ key }) => key === selected) ?? fields[0]
  function insert(kind: FormFieldKind) {
    const anchorKey = editor.getEditorState().read(() => $topLevel($getSelection()?.getNodes()[0] ?? null)?.getKey())
    setDialog({ initial: normalizeFormField({ kind, id: crypto.randomUUID() }), anchorKey })
  }

  function save(field: FormField) {
    if (!canEdit.current || !editor.isEditable() || !dialog) {
      return false
    }
    let succeeded = false
    editor.update(
      () => {
        if (!canEdit.current || !editor.isEditable()) {
          return
        }
        const name = formColumnName(field.name)
        if (
          $listFields().some(
            (existing) => existing.key !== dialog.fieldKey && formColumnName(existing.field.name) === name,
          )
        ) {
          return
        }
        if (dialog.fieldKey) {
          const node = $getNodeByKey(dialog.fieldKey)
          if (!$isFormFieldNode(node) || node.getField().id !== dialog.initial.id) {
            return
          }
          node.setField({ ...field, value: node.getField().value })
        } else {
          const node = $createFormFieldNode(field)
          const anchor = dialog.anchorKey && $getNodeByKey(dialog.anchorKey)
          if (anchor && anchor.getParent()?.getType() === 'root') {
            anchor.insertAfter(node)
          } else {
            $getRoot().append(node)
          }
          setSelected(node.getKey())
        }
        $addUpdateTag(HISTORY_PUSH_TAG)
        succeeded = true
      },
      { discrete: true },
    )
    return succeeded
  }

  function remove() {
    if (!canEdit.current || !editor.isEditable() || !dialog?.fieldKey) {
      return
    }
    editor.update(
      () => {
        if (!canEdit.current || !editor.isEditable()) {
          return
        }
        const node = $getNodeByKey(dialog.fieldKey!)
        if ($isFormFieldNode(node) && node.getField().id === dialog.initial.id) {
          node.remove()
        }
      },
      { tag: HISTORY_PUSH_TAG },
    )
    setDialog(undefined)
  }

  const groupClass = 'super-toolbar-group bg-contrast flex shrink-0 flex-wrap items-center gap-1 rounded-lg px-1 py-0.5'
  return (
    <>
      <Toolbar
        className="super-toolbar flex min-w-0 items-center gap-2 overflow-x-auto px-1 py-1"
        aria-label={t('ribbonTab_form')}
      >
        <div className={groupClass} role="group" aria-label={t('formInsertFields')}>
          {FORM_FIELD_KINDS.map((kind) => (
            <ToolbarButton
              key={kind}
              aria-label={t(formKindLabels[kind])}
              name={t(formKindLabels[kind])}
              disabled={!editable}
              onSelect={() => insert(kind)}
            >
              <span className="text-xs whitespace-nowrap">{t(formKindLabels[kind])}</span>
            </ToolbarButton>
          ))}
        </div>
        <div className={groupClass} role="group" aria-label={t('formManageFields')}>
          <select
            aria-label={t('formSelectField')}
            className="bg-default border-border max-w-36 rounded border px-1 text-xs"
            disabled={!fields.length}
            value={fieldToEdit?.key ?? ''}
            onChange={(event) => setSelected(event.target.value)}
          >
            {!fields.length && <option value="">{t('formNoFields')}</option>}
            {fields.map(({ key, field }) => (
              <option key={key} value={key}>
                {field.label || field.name || t('formFieldUnnamed')}
              </option>
            ))}
          </select>
          <ToolbarButton
            name={t('formEditField')}
            aria-label={t('formEditField')}
            disabled={!editable || !fieldToEdit}
            onSelect={() => {
              if (fieldToEdit) {
                setDialog({ initial: fieldToEdit.field, fieldKey: fieldToEdit.key })
              }
            }}
          >
            <span className="text-xs whitespace-nowrap">{t('formEditField')}</span>
          </ToolbarButton>
        </div>
        <div className={groupClass} role="group" aria-label={t('formExport')}>
          <ToolbarButton
            name={t('formExportPdf')}
            aria-label={t('formExportPdf')}
            disabled={busy || !fields.length}
            onSelect={() => void exportPdf()}
          >
            <span className="text-xs whitespace-nowrap">{t('formExportPdf')}</span>
          </ToolbarButton>
          <ToolbarButton
            name={t('formBatchExport')}
            aria-label={t('formBatchExport')}
            disabled={busy || !fields.length}
            onSelect={() => setBatchOpen(true)}
          >
            <span className="text-xs whitespace-nowrap">{t('formBatchExport')}</span>
          </ToolbarButton>
          {error && (
            <p role="alert" className="text-danger text-xs">
              {t(error)}
            </p>
          )}
        </div>
      </Toolbar>
      {dialog && editable && (
        <FormFieldDialog
          initial={dialog.initial}
          close={() => setDialog(undefined)}
          save={save}
          remove={dialog.fieldKey ? remove : undefined}
        />
      )}
      {batchOpen && <FormBatchDialog note={note} editor={editor} close={() => setBatchOpen(false)} />}
    </>
  )
}
