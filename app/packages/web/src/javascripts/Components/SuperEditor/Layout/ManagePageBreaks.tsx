import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { $getNodeByKey, $getRoot, HISTORY_PUSH_TAG, type LexicalEditor, type NodeKey } from 'lexical'
import { $isPageBreakNode, isSectionBreak, PAGE_BREAK_KINDS, type PageBreakKind } from '../Lexical/Nodes/PageBreakNode'
import { loadNoteLayout, type NoteLayout } from './layoutSettings'
import { PageLayoutFields } from './PageLayoutFields'
import { sectionLayoutForFields, type SectionLayout } from './sectionLayout'

type Break = { key: NodeKey; kind: PageBreakKind; section?: SectionLayout }

function readBreaks(editor: LexicalEditor): Break[] {
  return editor.getEditorState().read(() =>
    $getRoot()
      .getChildren()
      .filter($isPageBreakNode)
      .map((node) => ({ key: node.getKey(), kind: node.getKind(), section: node.getSectionLayout() })),
  )
}

export function ManagePageBreaks({ editor, noteUuid }: { editor: LexicalEditor; noteUuid?: string }) {
  const { t } = useTranslation('editor')
  const [breaks, setBreaks] = useState(() => readBreaks(editor))
  const [editable, setEditable] = useState(() => editor.isEditable())

  useEffect(() => editor.registerUpdateListener(() => setBreaks(readBreaks(editor))), [editor])
  useEffect(() => editor.registerEditableListener(setEditable), [editor])

  function updateBreak(key: NodeKey, kind?: PageBreakKind) {
    if (!editor.isEditable()) {
      return
    }
    editor.update(() => {
      const node = $getNodeByKey(key)
      if ($isPageBreakNode(node)) {
        if (kind) {
          node.setKind(kind)
        } else {
          node.remove()
        }
      }
    })
  }

  function updateSection(key: NodeKey, patch?: Partial<NoteLayout>) {
    if (!editor.isEditable()) {
      return
    }
    editor.update(
      () => {
        const node = $getNodeByKey(key)
        if (!$isPageBreakNode(node) || !isSectionBreak(node.getKind())) {
          return
        }
        const current = node.getSectionLayout() ?? loadNoteLayout(noteUuid)
        node.setSectionLayout(patch ? { ...current, ...patch } : undefined)
      },
      { tag: HISTORY_PUSH_TAG },
    )
  }

  if (breaks.length === 0) {
    return (
      <p className="text-passive-1 p-2 text-sm">{t('layoutNoBreaks', { defaultValue: 'This note has no breaks.' })}</p>
    )
  }

  return (
    <ol className="srn-ribbon-fields max-h-[50vh] space-y-2 overflow-auto p-1">
      {breaks.map(({ key, kind, section }, index) => (
        <li key={key} className="border-border flex flex-wrap items-center justify-between gap-2 rounded border p-2">
          <label className="flex flex-wrap items-center gap-2 text-sm">
            {t('layoutBreakNumber', { defaultValue: 'Break {{number, number}}', number: index + 1 })}
            <select
              value={kind}
              disabled={!editable}
              onChange={(event) => updateBreak(key, event.currentTarget.value as PageBreakKind)}
              className="border-border bg-default text-text rounded border px-2 py-1"
            >
              {Object.entries(PAGE_BREAK_KINDS).map(([value, text]) => (
                <option key={value} value={value}>
                  {t(`layoutBreak_${value}`, { defaultValue: text })}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            disabled={!editable}
            aria-label={t('layoutRemoveBreakNumber', {
              defaultValue: 'Remove break {{number, number}}',
              number: index + 1,
            })}
            className="text-danger hover:bg-danger-faded rounded px-2 py-1 text-sm"
            onClick={() => updateBreak(key)}
          >
            {t('layoutRemoveBreakAction', { defaultValue: 'Remove' })}
          </button>
          {isSectionBreak(kind) && (
            <details className="border-border w-full border-t pt-2">
              <summary className="cursor-pointer text-sm font-medium">{t('sectionLayoutTitle')}</summary>
              <fieldset disabled={!editable} className="mt-2 flex flex-col gap-3">
                <p className="text-passive-1 text-xs">{t('sectionLayoutHelp')}</p>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={Boolean(section)}
                    onChange={(event) => updateSection(key, event.currentTarget.checked ? {} : undefined)}
                  />
                  {t('sectionLayoutIndependent')}
                </label>
                {section && (
                  <PageLayoutFields
                    section
                    layout={sectionLayoutForFields(section)}
                    onChange={(patch) => updateSection(key, patch)}
                  />
                )}
              </fieldset>
            </details>
          )}
        </li>
      ))}
    </ol>
  )
}
