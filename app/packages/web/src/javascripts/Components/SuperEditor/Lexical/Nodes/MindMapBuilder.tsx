import { useState, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { parseMindMap, topicDetails, branchEnd, editMindMap, shapes, type Shape, type Edit } from './mindMap'

const button = 'border-border hover:bg-contrast rounded border px-2 py-1 disabled:opacity-40'
const field = 'bg-default border-border min-w-0 rounded border px-2 py-1'
type Props = { code: string; onCodeChange: (source: string) => void }

export default function MindMapBuilder({ code, onCodeChange }: Props) {
  const { t } = useTranslation('editor')
  const map = useMemo(() => parseMindMap(code), [code])
  const [selection, select] = useState(0)
  const [confirm, setConfirm] = useState(false)
  const [draft, setDraft] = useState<{ code: string; label: string; shape: Shape; icon: string; classes: string }>()
  if (!map) {
    return (
      <p role="status" className="p-3 text-xs">
        {t('mindMapSourceOnly', {
          defaultValue: 'This mind map uses syntax that requires the source editor. Your source is unchanged.',
        })}
      </p>
    )
  }
  const { topics } = map
  const index = Math.max(0, Math.min(selection, topics.length - 1))
  const node = topics[index]
  const end = node ? branchEnd(topics, index) : 0
  const details = topicDetails(node)
  const editing =
    draft?.code === code ? draft : { code, ...details, label: node?.label ?? '', shape: node?.shape ?? 'plain' }
  const dirty =
    editing.icon !== details.icon ||
    editing.classes !== details.classes ||
    editing.label !== (node?.label ?? '') ||
    editing.shape !== (node?.shape ?? 'plain')
  const focus = (i: number) => {
    select(i)
    setConfirm(false)
    setDraft(undefined)
  }
  const update = editMindMap(map, index, node ? 'update' : 'child', editing.label, editing.shape, editing)
  const act = (action: Edit) => {
    const next =
      action === 'update'
        ? update
        : editMindMap(map, index, action, t('mindMapNew', { defaultValue: 'New topic' }), 'plain')
    if (!next) {
      return
    }
    focus(next.selected)
    onCodeChange(next.code)
  }
  const names = {
    child: t('mindMapChild', { defaultValue: 'Add child' }),
    sibling: t('mindMapSibling', { defaultValue: 'Add sibling' }),
    up: t('mindMapUp', { defaultValue: 'Move up' }),
    down: t('mindMapDown', { defaultValue: 'Move down' }),
    indent: t('mindMapIndent', { defaultValue: 'Indent' }),
    outdent: t('mindMapOutdent', { defaultValue: 'Outdent' }),
  }
  return (
    <section
      data-mermaid-graphical="mindmap"
      data-srn-print-exclude="true"
      className="flex min-w-0 flex-col gap-2 p-2 text-xs"
    >
      <strong>
        {t('mermaidUiKind_mindmap')} · {topics.length}
      </strong>
      <div className="border-border flex max-h-56 flex-col overflow-auto rounded border py-1">
        {topics.map((topic, i) => (
          <button
            type="button"
            key={i}
            aria-pressed={i === index}
            disabled={dirty}
            onClick={() => focus(i)}
            style={{ paddingInlineStart: 8 + topic.depth * 15 }}
            className="hover:bg-contrast aria-pressed:bg-info-backdrop aria-pressed:text-info min-w-max shrink-0 py-1 pe-3 text-start"
          >
            {topic.depth > 0 && (
              <span aria-hidden="true" className="text-passive-1 me-1">
                └
              </span>
            )}
            {topic.label}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-1">
        <input
          className={field + ' flex-1'}
          aria-label={t('mindMapLabel', { defaultValue: 'Topic label' })}
          value={editing.label}
          onChange={(event) => {
            setConfirm(false)
            setDraft({ ...editing, label: event.target.value })
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
              event.preventDefault()
              act('update')
            }
            if (event.key === 'Escape') {
              focus(index)
            }
          }}
        />
        <select
          className={field}
          aria-label={t('mindMapShape', { defaultValue: 'Topic shape' })}
          value={editing.shape}
          onChange={(event) => {
            setConfirm(false)
            setDraft({ ...editing, shape: event.target.value as Shape })
          }}
        >
          {(Object.keys(shapes) as Shape[]).map((shape) => (
            <option key={shape} value={shape}>
              {t('mindMapShape_' + shape, { defaultValue: shape.charAt(0).toUpperCase() + shape.slice(1) })}
            </option>
          ))}
        </select>
        <details className="w-full">
          <summary className="text-passive-0 cursor-pointer">
            {t('mindMapDetails', { defaultValue: 'Icon and CSS classes' })}
          </summary>
          <div className="mt-1 grid grid-cols-2 gap-1">
            <label className="flex flex-col">
              {t('mindMapIcon', { defaultValue: 'Icon' })}
              <input
                className={field}
                placeholder="fa fa-book"
                value={editing.icon}
                onChange={(event) => {
                  setConfirm(false)
                  setDraft({ ...editing, icon: event.target.value })
                }}
              />
            </label>
            <label className="flex flex-col">
              {t('mindMapClass', { defaultValue: 'Classes' })}
              <input
                className={field}
                placeholder="important"
                value={editing.classes}
                onChange={(event) => {
                  setConfirm(false)
                  setDraft({ ...editing, classes: event.target.value })
                }}
              />
            </label>
          </div>
        </details>
        <button type="button" className={button} disabled={!dirty || !update} onClick={() => act('update')}>
          {node ? t('mindMapApply', { defaultValue: 'Apply' }) : t('mindMapRoot', { defaultValue: 'Add root' })}
        </button>
        {dirty && (
          <button type="button" className={button} onClick={() => focus(index)}>
            {t('mermaidFlowReplaceCancel')}
          </button>
        )}
      </div>
      {dirty && !update && (
        <div role="alert">
          {t('mindMapInvalid', { defaultValue: 'Use a nonempty label without Mermaid delimiters.' })}
        </div>
      )}
      {node && (
        <div className="flex flex-wrap gap-1">
          {(Object.keys(names) as (keyof typeof names)[]).map((action) => (
            <button
              type="button"
              key={action}
              className={button}
              disabled={
                dirty ||
                (action !== 'child' && !index) ||
                (action === 'up' || action === 'indent'
                  ? topics[index - 1]?.depth < node.depth
                  : action === 'down'
                    ? topics[end]?.depth !== node.depth
                    : action === 'outdent'
                      ? node.depth < 2
                      : false)
              }
              onClick={() => act(action)}
            >
              {names[action]}
            </button>
          ))}
          {index > 0 && (
            <button
              type="button"
              className={button + ' text-danger'}
              disabled={dirty}
              onClick={() => (confirm ? act('delete') : setConfirm(true))}
            >
              {confirm
                ? t('mindMapConfirm', { defaultValue: 'Confirm removal ({{count}})', count: end - index })
                : t('mindMapRemove', { defaultValue: 'Remove branch' })}
            </button>
          )}
          {confirm && (
            <button type="button" className={button} onClick={() => setConfirm(false)}>
              {t('mermaidFlowReplaceCancel')}
            </button>
          )}
        </div>
      )}
    </section>
  )
}
