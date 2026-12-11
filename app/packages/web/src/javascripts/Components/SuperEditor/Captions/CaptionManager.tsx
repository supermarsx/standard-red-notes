import { useEffect, useState } from 'react'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { useTranslation } from 'react-i18next'
import { $getNodeByKey, HISTORY_PUSH_TAG } from 'lexical'
import Icon from '@/Components/Icon/Icon'
import Modal from '@/Components/Modal/Modal'
import ModalOverlay from '@/Components/Modal/ModalOverlay'
import { RibbonGroup } from '../Plugins/ToolbarPlugin/RibbonGroup'
import ToolbarButton from '../Plugins/ToolbarPlugin/ToolbarButton'
import { $buildCaptionIndex, $readCaptionRows, $setFigureCaption, type CaptionKind } from './captionIndex'

const KINDS: CaptionKind[] = ['figure', 'table', 'equation']

export function CaptionManager({ editable }: { editable: boolean }) {
  const { t } = useTranslation('editor')
  const [open, setOpen] = useState(false)
  return (
    <RibbonGroup label={t('captionManager')}>
      <ToolbarButton name={t('captionManager')} onSelect={() => setOpen(true)}>
        <span className="flex items-center gap-1.5 text-xs whitespace-nowrap">
          <Icon type="list-bulleted" className="super-toolbar-icon" />
          {t('captionManager')}
        </span>
      </ToolbarButton>
      {open && <CaptionManagerDialog editable={editable} close={() => setOpen(false)} />}
    </RibbonGroup>
  )
}

function CaptionManagerDialog({ editable, close }: { editable: boolean; close: () => void }) {
  const { t, i18n } = useTranslation(['editor', 'common'])
  const locale = i18n.resolvedLanguage ?? i18n.language
  const numbers = new Intl.NumberFormat(locale)
  const [editor] = useLexicalComposerContext()
  const [rows, setRows] = useState(() => editor.getEditorState().read($readCaptionRows, { editor }))
  const [scope, setScope] = useState('all')
  const [editing, setEditing] = useState<{ key: string; draft: string }>()
  const [indexUpdated, setIndexUpdated] = useState(false)
  const labels = { figure: t('captionFigure'), table: t('captionTable'), equation: t('captionEquation') }
  const kinds = scope === 'all' ? KINDS : KINDS.filter((kind) => kind === scope)
  const visible = rows.filter((row) => kinds.includes(row.kind))
  const canEdit = editable && editor.isEditable()
  const inputClass = 'border-border bg-default text-text rounded border px-2 py-1 text-sm'

  useEffect(
    () =>
      editor.registerUpdateListener(({ editorState, dirtyElements, dirtyLeaves }) => {
        if (dirtyElements.size || dirtyLeaves.size) {
          setRows(editorState.read($readCaptionRows, { editor }))
        }
      }),
    [editor],
  )

  function writeCaption(key: string, text: string) {
    if (!canEdit) {
      return
    }
    editor.update(
      () => {
        if (!editor.isEditable() || !$getNodeByKey(key)) {
          return
        }
        if ($setFigureCaption(key, text)) {
          setEditing(undefined)
        }
      },
      { tag: HISTORY_PUSH_TAG },
    )
  }

  return (
    <ModalOverlay isOpen close={close} aria-label={t('captionManager')}>
      <Modal
        title={t('captionManager')}
        close={close}
        actions={[
          { label: t('common:done'), type: 'cancel', onClick: close },
          {
            label: t('captionBuildIndex'),
            type: 'primary',
            disabled: !canEdit || !visible.some((row) => row.caption.trim()),
            onClick: () =>
              editor.update(
                () => {
                  if (editor.isEditable() && $buildCaptionIndex(kinds, labels, numbers.format)) {
                    setIndexUpdated(true)
                  }
                },
                { tag: HISTORY_PUSH_TAG },
              ),
          },
        ]}
      >
        <div className="flex flex-col gap-3 p-4">
          <label className="flex flex-col gap-1 text-sm">
            {t('captionCategory')}
            <select className={inputClass} value={scope} onChange={(event) => setScope(event.target.value)}>
              <option value="all">{t('captionAllCategories')}</option>
              {KINDS.map((kind) => (
                <option key={kind} value={kind}>
                  {labels[kind]}
                </option>
              ))}
            </select>
          </label>
          <ul className="max-h-[45vh] space-y-2 overflow-y-auto">
            {visible.map((row, index) => (
              <li key={row.key} className="border-border flex min-w-0 flex-col gap-1 rounded border p-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="min-w-0 text-sm font-medium break-words">
                    {labels[row.kind]} {numbers.format(index + 1)}
                    {row.label ? ` · ${row.label}` : ''}
                  </span>
                  <button
                    type="button"
                    className={inputClass}
                    onClick={() => {
                      editor.getElementByKey(row.key)?.scrollIntoView({ block: 'center', inline: 'nearest' })
                      close()
                    }}
                  >
                    {t('trackedChangesLocate')}
                  </button>
                </div>
                {editing?.key === row.key ? (
                  <div className="flex flex-wrap gap-1">
                    <input
                      aria-label={t('captionText')}
                      className={`${inputClass} min-w-28 flex-1`}
                      value={editing.draft}
                      maxLength={1000}
                      onChange={(event) => setEditing({ key: row.key, draft: event.target.value })}
                    />
                    <button
                      type="button"
                      className={inputClass}
                      disabled={!canEdit}
                      onClick={() => writeCaption(row.key, editing.draft)}
                    >
                      {t('captionSave')}
                    </button>
                    <button type="button" className={inputClass} onClick={() => setEditing(undefined)}>
                      {t('trackedChangesCancel')}
                    </button>
                  </div>
                ) : (
                  <>
                    {row.caption && (
                      <p dir="auto" className="text-passive-1 text-sm break-words">
                        {row.caption}
                      </p>
                    )}
                    {canEdit && (
                      <div className="flex gap-1">
                        <button
                          type="button"
                          className={inputClass}
                          onClick={() => setEditing({ key: row.key, draft: row.caption })}
                        >
                          {t(row.caption ? 'captionEdit' : 'captionAdd')}
                        </button>
                        {row.caption && (
                          <button type="button" className={inputClass} onClick={() => writeCaption(row.key, '')}>
                            {t('captionRemove')}
                          </button>
                        )}
                      </div>
                    )}
                  </>
                )}
              </li>
            ))}
          </ul>
          {!visible.length && <p className="text-passive-1 text-sm">{t('captionEmpty')}</p>}
          {indexUpdated && (
            <p role="status" className="text-sm">
              {t('captionIndexUpdated')}
            </p>
          )}
        </div>
      </Modal>
    </ModalOverlay>
  )
}
