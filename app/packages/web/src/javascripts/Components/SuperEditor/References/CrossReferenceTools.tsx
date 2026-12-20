import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import {
  $getNodeByKey,
  $getSelection,
  $isRangeSelection,
  $setSelection,
  HISTORY_PUSH_TAG,
  type RangeSelection,
} from 'lexical'
import type { SNNote } from '@standardrednotes/snjs'
import { getNoteBookmarks } from '@/Bookmarks/bookmarks'
import { useApplication } from '@/Components/ApplicationProvider'
import Icon from '@/Components/Icon/Icon'
import Modal from '@/Components/Modal/Modal'
import ModalOverlay from '@/Components/Modal/ModalOverlay'
import { RibbonGroup } from '../Plugins/ToolbarPlugin/RibbonGroup'
import ToolbarButton from '../Plugins/ToolbarPlugin/ToolbarButton'
import {
  $insertCrossReference,
  $readReferenceTargets,
  $refreshCrossReferences,
  type ReferenceKind,
  type ReferenceTarget,
} from './crossReferences'

type ReferenceStatus =
  { kind: 'choose-position' } | { kind: 'refresh'; result: ReturnType<typeof $refreshCrossReferences> }

export function CrossReferenceTools({ note, editable }: { note: SNNote; editable: boolean }) {
  const { t, i18n } = useTranslation(['editor', 'common'])
  const locale = i18n.resolvedLanguage ?? i18n.language
  const [editor] = useLexicalComposerContext()
  const application = useApplication()
  const [draft, setDraft] = useState<{ selection: RangeSelection; targets: ReferenceTarget[] }>()
  const [selectedKey, setSelectedKey] = useState('')
  const [numbered, setNumbered] = useState(false)
  const [status, setStatus] = useState<ReferenceStatus>()
  const statusText =
    status?.kind === 'refresh'
      ? t('crossReferenceRefreshResult', status.result)
      : status?.kind === 'choose-position'
        ? t('crossReferenceChoosePosition')
        : undefined
  const selected = draft?.targets.find(({ key }) => key === selectedKey)
  const bookmarks = () => getNoteBookmarks(application.items.findItem<SNNote>(note.uuid) ?? note)
  const labels: Record<ReferenceKind, string> = {
    heading: t('crossReferenceHeading'),
    bookmark: t('crossReferenceBookmark'),
    figure: t('captionFigure'),
    table: t('captionTable'),
    equation: t('captionEquation'),
  }
  const close = () => setDraft(undefined)
  const open = () => {
    const snapshot = editor.getEditorState().read(
      () => {
        const selection = $getSelection()
        return $isRangeSelection(selection)
          ? { selection: selection.clone(), targets: $readReferenceTargets(bookmarks()) }
          : undefined
      },
      { editor },
    )
    if (!snapshot) {
      setStatus({ kind: 'choose-position' })
      return
    }
    setStatus(undefined)
    setSelectedKey(snapshot.targets[0]?.key ?? '')
    setNumbered(false)
    setDraft(snapshot)
  }
  const insert = () => {
    if (!editable || !editor.isEditable() || !draft || !selected) {
      return
    }
    editor.update(
      () => {
        const target = $readReferenceTargets(bookmarks()).find(({ key }) => key === selected.key)
        if (target && $getNodeByKey(draft.selection.anchor.key) && $getNodeByKey(draft.selection.focus.key)) {
          $setSelection(draft.selection.clone())
          if ($insertCrossReference(target, numbered ? labels[target.kind] : '', t('crossReferenceMissing'), locale)) {
            close()
            return
          }
        }
        setStatus({ kind: 'choose-position' })
      },
      { tag: HISTORY_PUSH_TAG },
    )
  }
  return (
    <RibbonGroup label={t('crossReferences')}>
      <ToolbarButton name={t('crossReferenceInsert')} disabled={!editable} onSelect={open}>
        <span className="flex items-center gap-1 text-xs whitespace-nowrap">
          <Icon type="link" size="small" />
          {t('crossReferenceInsert')}
        </span>
      </ToolbarButton>
      <ToolbarButton
        name={t('crossReferenceRefresh')}
        disabled={!editable}
        onSelect={() =>
          editor.update(
            () => {
              if (editor.isEditable()) {
                const result = $refreshCrossReferences(bookmarks())
                setStatus({ kind: 'refresh', result })
              }
            },
            { tag: HISTORY_PUSH_TAG },
          )
        }
      >
        <span className="text-xs">{t('crossReferenceRefresh')}</span>
      </ToolbarButton>
      {!draft && statusText && (
        <p className="text-passive-1 max-w-48 px-2 text-xs" role="status">
          {statusText}
        </p>
      )}
      {draft && (
        <ModalOverlay isOpen close={close} aria-label={t('crossReferenceInsert')}>
          <Modal
            title={t('crossReferenceInsert')}
            close={close}
            actions={[
              { type: 'cancel', label: t('common:cancel'), onClick: close },
              {
                type: 'primary',
                label: t('insert'),
                disabled: !selected,
                onClick: insert,
              },
            ]}
          >
            <div className="flex flex-col gap-3 p-4">
              <label className="grid gap-1 text-sm">
                {t('crossReferenceTarget')}
                <select
                  className="border-border bg-default text-text w-full rounded border p-2"
                  value={selectedKey}
                  onChange={(event) => {
                    setSelectedKey(event.target.value)
                    setNumbered(false)
                  }}
                  disabled={!draft.targets.length}
                >
                  {draft.targets.length === 0 && <option value="">{t('crossReferenceNoTargets')}</option>}
                  {draft.targets.map((target) => (
                    <option key={target.key} value={target.key}>
                      {labels[target.kind]} · {target.text}
                    </option>
                  ))}
                </select>
              </label>
              {selected?.number && (
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={numbered} onChange={(event) => setNumbered(event.target.checked)} />
                  {t('crossReferenceUseNumber')}
                </label>
              )}
              {statusText && (
                <p className="text-danger text-xs" role="alert">
                  {statusText}
                </p>
              )}
            </div>
          </Modal>
        </ModalOverlay>
      )}
    </RibbonGroup>
  )
}
