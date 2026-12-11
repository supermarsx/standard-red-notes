import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import Icon from '@/Components/Icon/Icon'
import { createSearchNormalizer } from '@/Utils/normalizeSearchText'
import { MermaidFlowDirectionOptions } from './MermaidFlowDirectionOptions'
import type { MermaidFlowDocument, MermaidFlowGroupReading, MermaidFlowReading } from './MermaidFlowDoc'
import {
  addMermaidFlowGroup,
  mermaidFlowLabelForEditing,
  nextMermaidFlowId,
  removeMermaidFlowGroup,
  retitleMermaidFlowGroup,
  setMermaidFlowGroupDirection,
  type MermaidFlowDirection,
} from './MermaidFlowEdits'
import type { MermaidFlowEdit } from './MermaidOracle'

type Props = {
  reading: MermaidFlowReading
  document: MermaidFlowDocument
  disabled: boolean
  query: string
  edit: (operation: MermaidFlowEdit) => void
}

const fieldClass = 'border-border bg-default text-foreground min-w-0 rounded border px-1.5 py-0.5 text-xs'
const buttonClass = 'border-border hover:bg-contrast rounded border px-2 py-0.5 disabled:opacity-50'
const iconClass = 'hover:bg-contrast rounded p-1 disabled:opacity-50'

const namedOption = (id: string, title?: string) => (title && title !== id ? `${title} (${id})` : id)

type GroupRow = { group: MermaidFlowGroupReading; title: string; parent?: string; depth: number }

function GroupItem({ group, title, parent, depth, disabled, edit }: GroupRow & Pick<Props, 'disabled' | 'edit'>) {
  const { t } = useTranslation(['editor', 'common'])
  const [draft, setDraft] = useState<string | null>(null)
  const save = () => {
    if (disabled || !draft?.trim()) {
      return
    }
    if (draft !== title) {
      edit(retitleMermaidFlowGroup(group.id, draft))
    } else {
      setDraft(null)
    }
  }
  return (
    <li
      className="border-border min-w-0 rounded border p-1.5"
      style={{ marginInlineStart: Math.min(depth, 4) * 8 }}
      aria-label={t('mermaidFlowGroupById', { id: group.id })}
    >
      <div className="flex min-w-0 flex-wrap items-center gap-1">
        {draft === null ? (
          <>
            <span className="min-w-0 flex-1 font-medium break-words">
              {title || group.id}
              {title && title !== group.id && <code className="text-passive-1 ms-1 font-normal">{group.id}</code>}
            </span>
            <button
              type="button"
              className={iconClass}
              aria-label={t('mermaidFlowRenameGroupById', { id: group.id })}
              title={t('mermaidFlowRenameGroup')}
              disabled={disabled}
              onClick={() => setDraft(title || group.id)}
            >
              <Icon type="pencil" size="small" />
            </button>
          </>
        ) : (
          <>
            <textarea
              autoFocus
              rows={Math.min(4, draft.split('\n').length)}
              className={`${fieldClass} flex-1`}
              aria-label={t('mermaidFlowTitleOfGroup', { id: group.id })}
              value={draft}
              disabled={disabled}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault()
                  event.stopPropagation()
                  save()
                } else if (event.key === 'Escape') {
                  event.stopPropagation()
                  setDraft(null)
                }
              }}
            />
            <button type="button" className={buttonClass} disabled={disabled || !draft.trim()} onClick={save}>
              {t('common:save')}
            </button>
            <button type="button" className={buttonClass} onClick={() => setDraft(null)}>
              {t('common:cancel')}
            </button>
          </>
        )}
        <button
          type="button"
          className={iconClass}
          aria-label={t('mermaidFlowRemoveGroupById', { id: group.id })}
          title={t('mermaidFlowRemoveGroupHelp')}
          disabled={disabled}
          onClick={() => edit(removeMermaidFlowGroup(group.id))}
        >
          <Icon type="trash" size="small" />
        </button>
      </div>
      <div className="mt-1 flex flex-wrap items-center justify-between gap-1">
        <span className="text-passive-1 min-w-0 break-words">
          {parent && <>{t('mermaidFlowInGroup', { parent })} · </>}
          {t('mermaidFlowGroupMemberCount', { count: group.nodes.length })}
        </span>
        <label className="flex items-center gap-1">
          {t('mermaidFlowGroupDirection')}
          <select
            className={fieldClass}
            aria-label={t('mermaidFlowDirectionOfGroup', { id: group.id })}
            value={group.dir ?? ''}
            disabled={disabled}
            onChange={(event) =>
              edit(setMermaidFlowGroupDirection(group.id, (event.target.value || null) as MermaidFlowDirection | null))
            }
          >
            <option value="">{t('mermaidFlowInheritDirection')}</option>
            <MermaidFlowDirectionOptions />
          </select>
        </label>
      </div>
    </li>
  )
}

export default function MermaidFlowBuilderGroups({ reading, document, disabled, query, edit }: Props) {
  const { t, i18n } = useTranslation(['editor', 'common'])
  const [creating, setCreating] = useState(false)
  const [title, setTitle] = useState('')
  const [parent, setParent] = useState('')
  const [members, setMembers] = useState<string[]>([])
  const [submitted, setSubmitted] = useState<string | null>(null)
  const { rows, owners, nodeLabels, groupIds } = useMemo(() => {
    const groups = new Map(reading.groups.map((group) => [group.id, group]))
    const owners = new Map<string, string>()
    for (const group of reading.groups) {
      for (const member of group.nodes) {
        owners.set(member, group.id)
      }
    }
    const rows: GroupRow[] = []
    const depths = new Map<number, number>()
    for (const statement of document.statements) {
      if (statement.kind !== 'group') {
        continue
      }
      const group = groups.get(statement.id)
      if (!group) {
        continue
      }
      const enclosing = statement.parent === null ? undefined : document.statements[statement.parent]
      const depth = enclosing ? (depths.get(enclosing.index) ?? 0) + 1 : 0
      depths.set(statement.index, depth)
      rows.push({
        group,
        title: mermaidFlowLabelForEditing(group.title),
        parent: enclosing?.kind === 'group' ? enclosing.id : undefined,
        depth,
      })
      groups.delete(group.id)
    }
    const nodeLabels = new Map(reading.nodes.map((node) => [node.id, mermaidFlowLabelForEditing(node.text ?? node.id)]))
    return { rows, owners, nodeLabels, groupIds: new Set(reading.groups.map((group) => group.id)) }
  }, [reading, document])
  useEffect(() => {
    if (submitted && groupIds.has(submitted)) {
      setCreating(false)
      setSubmitted(null)
    }
  }, [groupIds, submitted])
  const normalize = createSearchNormalizer(i18n.resolvedLanguage ?? i18n.language)
  const search = normalize(query.trim())
  const matches = (label?: string) => label !== undefined && normalize(label).includes(search)
  const visible = !search
    ? rows
    : rows.filter(
        ({ group, title, parent }) =>
          [group.id, title, parent, ...group.nodes].some(matches) ||
          group.nodes.some((id) => matches(nodeLabels.get(id))),
      )
  const candidates = creating
    ? reading.nodes.filter((node) => !groupIds.has(node.id) && (owners.get(node.id) ?? '') === parent)
    : []
  const selected = new Set(members)
  const canCreate = !disabled && title.trim().length > 0 && (!parent || groupIds.has(parent))
  const create = () => {
    if (!canCreate) {
      return
    }
    const id = nextMermaidFlowId(reading, 'group')
    setSubmitted(id)
    edit(addMermaidFlowGroup({ id, title: title.trim(), members, parent: parent || null }))
  }
  return (
    <section aria-label={t('mermaidFlowGroups')} className="mb-3 min-w-0 text-xs">
      <div className="mb-1 flex flex-wrap items-center justify-between gap-1">
        <h3 className="font-semibold">{t('mermaidFlowGroupsCount', { count: rows.length })}</h3>
        {!creating && (
          <button
            type="button"
            className={buttonClass}
            disabled={disabled}
            onClick={() => {
              setTitle('')
              setParent('')
              setMembers([])
              setSubmitted(null)
              setCreating(true)
            }}
          >
            + {t('mermaidFlowAddGroup')}
          </button>
        )}
      </div>
      {creating && (
        <div className="border-border mb-1 grid gap-1.5 rounded border p-2">
          <label className="flex flex-col gap-0.5">
            {t('mermaidFlowGroupTitle')}
            <input
              autoFocus
              className={fieldClass}
              value={title}
              disabled={disabled}
              onChange={(event) => setTitle(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                  event.preventDefault()
                  event.stopPropagation()
                  create()
                }
              }}
            />
          </label>
          {(rows.length > 0 || parent) && (
            <label className="flex flex-col gap-0.5">
              {t('mermaidFlowParentGroup')}
              <select
                className={fieldClass}
                value={parent}
                disabled={disabled}
                onChange={(event) => {
                  setParent(event.target.value)
                  setMembers([])
                }}
              >
                <option value="">{t('mermaidFlowRoot')}</option>
                {parent && !groupIds.has(parent) && (
                  <option value={parent} disabled>
                    {t('mermaidFlowGroupRemoved', { id: parent })}
                  </option>
                )}
                {rows.map(({ group, title }) => (
                  <option key={group.id} value={group.id}>
                    {namedOption(group.id, title)}
                  </option>
                ))}
              </select>
            </label>
          )}
          {candidates.length > 0 && (
            <fieldset className="min-w-0" disabled={disabled}>
              <legend>{t('mermaidFlowIncludeNodes')}</legend>
              <div className="max-h-28 overflow-y-auto">
                {candidates.map((node) => (
                  <label key={node.id} className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={selected.has(node.id)}
                      onChange={(event) => {
                        const checked = event.target.checked
                        setMembers((previous) => {
                          return checked ? [...previous, node.id] : previous.filter((id) => id !== node.id)
                        })
                      }}
                    />
                    <span className="truncate">{namedOption(node.id, nodeLabels.get(node.id))}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          <div className="flex flex-wrap gap-1">
            <button type="button" className={buttonClass} disabled={!canCreate} onClick={create}>
              {t('mermaidFlowCreateGroup')}
            </button>
            <button type="button" className={buttonClass} onClick={() => setCreating(false)}>
              {t('common:cancel')}
            </button>
          </div>
        </div>
      )}
      {visible.length > 0 && (
        <ul className="m-0 list-none space-y-1 p-0">
          {visible.map((row) => (
            <GroupItem key={JSON.stringify([row.group.id, row.group.title])} {...row} edit={edit} disabled={disabled} />
          ))}
        </ul>
      )}
      {search && !visible.length && rows.length > 0 && (
        <p className="text-passive-1">{t('mermaidFlowNoMatchingGroups')}</p>
      )}
    </section>
  )
}
