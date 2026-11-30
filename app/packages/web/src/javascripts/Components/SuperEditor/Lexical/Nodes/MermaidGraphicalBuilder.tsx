import * as React from 'react'
import { memo, useEffect, useRef, useState } from 'react'
import Icon from '@/Components/Icon/Icon'
import { detectMermaidDiagramType, MERMAID_DIAGRAM_TYPE_LABELS, sanitizeNodeId } from './MermaidGraphBuilder'
import MermaidFlowBuilderGroups from './MermaidFlowBuilderGroups'
import MermaidFlowBuilderClasses from './MermaidFlowBuilderClasses'
import {
  addMermaidFlowLink,
  addMermaidFlowNode,
  deleteMermaidFlowNode,
  duplicateMermaidFlowNode,
  isMermaidFlowBracketShape,
  mermaidFlowLabelForEditing,
  mermaidFlowLinkLookOf,
  MERMAID_FLOW_BRACKET_SHAPES,
  MERMAID_FLOW_DIRECTIONS,
  MERMAID_FLOW_LINK_ENDS,
  MERMAID_FLOW_LINK_STROKES,
  moveMermaidFlowNode,
  nextMermaidFlowId,
  relabelMermaidFlowNode,
  removeMermaidFlowLink,
  renameMermaidFlowNode,
  reshapeMermaidFlowNode,
  restyleMermaidFlowLink,
  retargetMermaidFlowLink,
  setMermaidFlowDirection,
  setMermaidFlowNodeClasses,
  type MermaidFlowDirection,
  type MermaidFlowLinkEnds,
  type MermaidFlowLinkStroke,
} from './MermaidFlowEdits'
import { useMermaidFlowBuilder } from './useMermaidFlowBuilder'

const field = 'border-border bg-default text-foreground min-w-0 rounded border px-1.5 py-1 focus:border-info'
const button = 'border-border hover:bg-contrast rounded border px-2 py-1 disabled:opacity-50'
const row = 'border-border flex min-w-0 flex-col gap-1 rounded border px-1.5 py-1'
const iconButton = 'hover:bg-contrast rounded p-1'

function DraftField({
  value,
  label,
  multiline,
  commit,
}: {
  value: string
  label: string
  multiline?: boolean
  commit: (text: string) => Promise<boolean>
}) {
  const [draft, setDraft] = useState(value)
  const saving = useRef(false)
  useEffect(() => setDraft(value), [value])

  const save = async () => {
    if (saving.current || draft === value) {
      return
    }
    saving.current = true
    try {
      if (!(await commit(draft))) {
        setDraft((current) => (current === draft ? value : current))
      }
    } finally {
      saving.current = false
    }
  }
  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.nativeEvent.isComposing) {
      return
    }
    if (event.key === 'Escape' && draft !== value) {
      event.stopPropagation()
      setDraft(value)
    }
    if (event.key === 'Enter' && (!multiline || event.ctrlKey || event.metaKey)) {
      event.preventDefault()
      event.stopPropagation()
      void save()
    }
  }

  return multiline ? (
    <textarea
      className={field + ' w-full resize-y'}
      rows={Math.max(2, Math.min(5, draft.split('\n').length))}
      aria-label={label}
      value={draft}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => void save()}
      onKeyDown={onKeyDown}
    />
  ) : (
    <input
      className={field + ' w-full'}
      aria-label={label}
      value={draft}
      spellCheck={false}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => void save()}
      onKeyDown={onKeyDown}
    />
  )
}

function GraphicalBuilder({ code, onCodeChange }: { code: string; onCodeChange: (next: string) => void }) {
  const { inspection, editing, error, edit } = useMermaidFlowBuilder(code, onCodeChange)
  const [query, setQuery] = useState('')
  const [replacementSource, setReplacementSource] = useState<string>()
  const search = query.trim().toLowerCase()

  if (!inspection) {
    return (
      <div className="text-passive-1 p-2 text-xs" role="status">
        Reading flowchart…
      </div>
    )
  }

  if (!inspection.ok) {
    const type = detectMermaidDiagramType(code)
    const typeLabel = MERMAID_DIAGRAM_TYPE_LABELS[type] ?? 'diagram'
    return (
      <div className="w-full p-2 text-xs" data-mermaid-graphical="blocked" data-srn-print-exclude="true">
        <div className="border-warning mb-2 flex items-start gap-2 rounded border p-2">
          <Icon type="warning" size="small" />
          <div>
            <strong>The visual builder cannot edit this diagram</strong>
            <p>Use the source editor to edit this {typeLabel}. The visual builder supports flowcharts.</p>
            <p data-mermaid-blockers="true">
              {inspection.line ? `Line ${inspection.line}: ` : ''}
              {inspection.reason}
            </p>
          </div>
        </div>
        {replacementSource === code ? (
          <div className="flex flex-wrap items-center gap-2">
            <span>This discards the current source. Undo restores it.</span>
            <button
              type="button"
              className={button}
              onClick={() => {
                setReplacementSource(undefined)
                onCodeChange('graph TD\n  A["A"]')
              }}
            >
              Discard and start a flowchart
            </button>
            <button type="button" className={button} onClick={() => setReplacementSource(undefined)}>
              Keep my diagram
            </button>
          </div>
        ) : (
          <button type="button" className={button} onClick={() => setReplacementSource(code)}>
            Replace it with a new flowchart…
          </button>
        )}
      </div>
    )
  }

  const { reading, document } = inspection
  const { nodes, edges, groups, classes } = reading
  const endpoints = [...new Set([...nodes.map(({ id }) => id), ...groups.map(({ id }) => id)])]
  const groupByNode = new Map(groups.flatMap(({ id, nodes: members }) => members.map((node) => [node, id] as const)))
  const matches = (...values: string[]) => values.join(' ').toLowerCase().includes(search)

  return (
    <div
      className="w-full min-w-0 overflow-x-auto p-2 text-xs"
      data-mermaid-graphical="true"
      data-srn-print-exclude="true"
    >
      <div className="mb-2 flex min-w-0 flex-wrap items-end gap-2">
        <label className="flex min-w-0 flex-1 flex-col gap-1">
          Find nodes, links or groups
          <input
            type="search"
            className={field}
            aria-label="Search diagram builder"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1">
          Direction
          <select
            className={field}
            aria-label="Flowchart direction"
            disabled={editing}
            value={reading.direction ?? 'TD'}
            onChange={(event) => void edit(setMermaidFlowDirection(event.target.value as MermaidFlowDirection))}
          >
            {MERMAID_FLOW_DIRECTIONS.map((direction) => (
              <option key={direction}>{direction}</option>
            ))}
          </select>
        </label>
      </div>
      {error && (
        <p className="text-danger mb-2" role="alert">
          {error}
        </p>
      )}

      <MermaidFlowBuilderGroups
        reading={reading}
        document={document}
        disabled={editing}
        query={search}
        edit={(operation) => void edit(operation)}
      />

      <MermaidFlowBuilderClasses classes={classes} disabled={editing} query={search} edit={edit} />

      <section className="mb-3">
        <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold">Nodes ({nodes.length})</h3>
          <button
            type="button"
            className={button}
            disabled={editing}
            onClick={() => void edit(addMermaidFlowNode({ label: nextMermaidFlowId(reading) }))}
          >
            + Add node
          </button>
        </div>
        <div className="flex flex-col gap-1">
          {nodes.map((node, index) => {
            const label = mermaidFlowLabelForEditing(node.text ?? node.id)
            const group = groupByNode.get(node.id) ?? ''
            if (!matches(node.id, label, ...node.classes, group)) {
              return null
            }
            const name = `Node ${index + 1}`
            const shape = node.type ?? 'square'
            return (
              <fieldset key={node.id} className={row} disabled={editing}>
                <legend className="sr-only">{name}</legend>
                <div className="grid grid-cols-2 gap-1">
                  <label className="grid min-w-0 gap-1">
                    ID
                    <DraftField
                      label={`${name} id`}
                      value={node.id}
                      commit={(id) => edit(renameMermaidFlowNode(node.id, id.trim() ? sanitizeNodeId(id) : ''))}
                    />
                  </label>
                  <label className="grid min-w-0 gap-1">
                    Shape
                    <select
                      className={field}
                      aria-label={`${name} shape`}
                      value={shape}
                      onChange={(event) => {
                        const next = event.target.value
                        if (isMermaidFlowBracketShape(next)) {
                          void edit(reshapeMermaidFlowNode(node.id, next))
                        }
                      }}
                    >
                      {!isMermaidFlowBracketShape(shape) && <option value={shape}>{shape}</option>}
                      {Object.keys(MERMAID_FLOW_BRACKET_SHAPES).map((value) => (
                        <option key={value}>{value}</option>
                      ))}
                    </select>
                  </label>
                </div>
                <label className="grid min-w-0 gap-1">
                  Label
                  <DraftField
                    multiline
                    label={`${name} label`}
                    value={label}
                    commit={(text) => edit(relabelMermaidFlowNode(node.id, text))}
                  />
                </label>
                {groups.length > 0 && (
                  <label className="grid min-w-0 gap-1">
                    Group
                    <select
                      className={field}
                      aria-label={`${name} group`}
                      value={group}
                      onChange={(event) => void edit(moveMermaidFlowNode(node.id, event.target.value || null))}
                    >
                      <option value="">No group</option>
                      {groups.map(({ id, title }) => (
                        <option key={id} value={id}>
                          {mermaidFlowLabelForEditing(title) || id}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <div className="flex flex-wrap items-start justify-between gap-1">
                  {classes.length > 0 && (
                    <details className="min-w-0">
                      <summary className="cursor-pointer break-words">
                        {node.classes.length ? node.classes.join(', ') : 'Classes'}
                      </summary>
                      {classes.map(({ id }) => (
                        <label key={id} className="flex items-center gap-1">
                          <input
                            type="checkbox"
                            checked={node.classes.includes(id)}
                            onChange={(event) => {
                              const next = event.target.checked
                                ? [...node.classes, id]
                                : node.classes.filter((value) => value !== id)
                              void edit(setMermaidFlowNodeClasses(node.id, next))
                            }}
                          />
                          {id}
                        </label>
                      ))}
                    </details>
                  )}
                  <div className="ml-auto flex flex-wrap">
                    <button
                      type="button"
                      className={iconButton}
                      aria-label={`Duplicate node ${index + 1}`}
                      title="Duplicate node"
                      data-localize-tooltip=""
                      onClick={() => void edit(duplicateMermaidFlowNode(node.id))}
                    >
                      <Icon type="copy" size="small" />
                    </button>
                    <button
                      type="button"
                      className={iconButton}
                      aria-label={`Remove node ${index + 1}`}
                      title="Remove node"
                      data-localize-tooltip=""
                      onClick={() => void edit(deleteMermaidFlowNode(node.id))}
                    >
                      <Icon type="close" size="small" />
                    </button>
                  </div>
                </div>
              </fieldset>
            )
          })}
        </div>
      </section>

      <section>
        <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold">Links ({edges.length})</h3>
          <button
            type="button"
            className={button}
            disabled={editing || nodes.length === 0}
            onClick={() => {
              const last = nodes[nodes.length - 1]
              const from = nodes[nodes.length - 2] ?? last
              void edit(addMermaidFlowLink(from.id, last.id))
            }}
          >
            + Add link
          </button>
        </div>
        <div className="flex flex-col gap-1">
          {edges.map((edge, index) => {
            const label = mermaidFlowLabelForEditing(edge.text)
            if (!matches(edge.start, edge.end, label)) {
              return null
            }
            const name = `Edge ${index + 1}`
            const look = mermaidFlowLinkLookOf(edge)
            return (
              <fieldset key={edge.id ?? index} className={row} disabled={editing}>
                <legend className="sr-only">{name}</legend>
                <div className="grid grid-cols-2 gap-1">
                  <label className="grid min-w-0 gap-1">
                    From
                    <select
                      className={field}
                      aria-label={`${name} from`}
                      value={edge.start}
                      onChange={(event) => void edit(retargetMermaidFlowLink(index, { from: event.target.value }))}
                    >
                      {endpoints.map((id) => (
                        <option key={id}>{id}</option>
                      ))}
                    </select>
                  </label>
                  <label className="grid min-w-0 gap-1">
                    To
                    <select
                      className={field}
                      aria-label={`${name} to`}
                      value={edge.end}
                      onChange={(event) => void edit(retargetMermaidFlowLink(index, { to: event.target.value }))}
                    >
                      {endpoints.map((id) => (
                        <option key={id}>{id}</option>
                      ))}
                    </select>
                  </label>
                  <label className="grid min-w-0 gap-1">
                    Line
                    <select
                      className={field}
                      aria-label={`${name} style`}
                      value={look?.stroke ?? ''}
                      onChange={(event) =>
                        void edit(
                          restyleMermaidFlowLink(index, { stroke: event.target.value as MermaidFlowLinkStroke }),
                        )
                      }
                    >
                      {!look && <option value="">Custom</option>}
                      {MERMAID_FLOW_LINK_STROKES.map((style) => (
                        <option key={style}>{style}</option>
                      ))}
                    </select>
                  </label>
                  <label className="grid min-w-0 gap-1">
                    Ends
                    <select
                      className={field}
                      aria-label={`${name} ends`}
                      value={look?.ends ?? ''}
                      onChange={(event) =>
                        void edit(restyleMermaidFlowLink(index, { ends: event.target.value as MermaidFlowLinkEnds }))
                      }
                    >
                      {!look && <option value="">Custom</option>}
                      {MERMAID_FLOW_LINK_ENDS.map((ends) => (
                        <option key={ends}>{ends}</option>
                      ))}
                    </select>
                  </label>
                </div>
                <label className="grid min-w-0 gap-1">
                  Label
                  <DraftField
                    multiline
                    label={`${name} label`}
                    value={label}
                    commit={(text) => edit(restyleMermaidFlowLink(index, { label: text }))}
                  />
                </label>
                {look && (
                  <label className="flex items-center gap-2">
                    Minimum link length
                    <select
                      className={field}
                      aria-label={`${name} length`}
                      value={look.length}
                      onChange={(event) =>
                        void edit(restyleMermaidFlowLink(index, { length: Number(event.target.value) }))
                      }
                    >
                      {Array.from({ length: 10 }, (_, offset) => offset + 1).map((length) => (
                        <option key={length}>{length}</option>
                      ))}
                    </select>
                  </label>
                )}
                <div className="flex flex-wrap justify-end">
                  <button
                    type="button"
                    className={iconButton}
                    aria-label={`Reverse edge ${index + 1}`}
                    title="Reverse link"
                    data-localize-tooltip=""
                    onClick={() => void edit(retargetMermaidFlowLink(index, { from: edge.end, to: edge.start }))}
                  >
                    ⇄
                  </button>
                  <button
                    type="button"
                    className={iconButton}
                    aria-label={`Duplicate edge ${index + 1}`}
                    title="Duplicate link"
                    data-localize-tooltip=""
                    disabled={!look}
                    onClick={() =>
                      void edit(addMermaidFlowLink(edge.start, edge.end, { label, look: look ?? undefined }))
                    }
                  >
                    <Icon type="copy" size="small" />
                  </button>
                  <button
                    type="button"
                    className={iconButton}
                    aria-label={`Remove edge ${index + 1}`}
                    title="Remove link"
                    data-localize-tooltip=""
                    onClick={() => void edit(removeMermaidFlowLink(index))}
                  >
                    <Icon type="close" size="small" />
                  </button>
                </div>
              </fieldset>
            )
          })}
        </div>
      </section>
    </div>
  )
}

export default memo(GraphicalBuilder)
