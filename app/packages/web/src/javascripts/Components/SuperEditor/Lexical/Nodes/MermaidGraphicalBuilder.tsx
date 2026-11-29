import * as React from 'react'
import { useCallback, useEffect, useMemo, useRef, useState, memo } from 'react'
import Icon from '@/Components/Icon/Icon'
import {
  analyzeMermaidSource,
  appendGraphEdge,
  appendGraphNode,
  buildFlowchartSource,
  commitGraphNodeId,
  createEmptyGraphModel,
  danglingExtras,
  DEFAULT_MERMAID_EDGE_KIND,
  DEFAULT_MERMAID_NODE_SHAPE,
  MERMAID_DIAGRAM_TYPE_LABELS,
  MERMAID_EDGE_KINDS,
  MERMAID_GRAPH_DIRECTIONS,
  MERMAID_NODE_SHAPE_LABELS,
  MERMAID_NODE_SHAPES,
  MermaidEdgeKind,
  MermaidGraphDirection,
  MermaidGraphEdge,
  MermaidGraphModel,
  MermaidGraphNode,
  MermaidNodeShape,
  removeGraphEdge,
  removeGraphNode,
} from './MermaidGraphBuilder'
/**
 * A node's id, typed freely and committed ONCE — on Enter, or when the field is
 * left. Escape puts back the id the node has.
 *
 * It holds its own draft because an id is not a value like a label is: every
 * intermediate spelling is a different node name, and one that another node
 * already has merges the two. Typing `A2` over `B` passes through `A`. So
 * nothing reaches the diagram until the user has finished, and what reaches it
 * then can be refused (`commitGraphNodeId`). `onCommit` answers with the id the
 * node has afterwards — the new one, sanitised, or the old one if the rename was
 * refused — and the field shows that, never a spelling the source does not have.
 */
function NodeIdField({
  id,
  label,
  className,
  onCommit,
}: {
  id: string
  label: string
  className: string
  onCommit: (typed: string) => string
}): React.JSX.Element {
  const [draft, setDraft] = useState(id)

  // The node's id changed from outside this field: undo, a hand edit in the
  // code pane, a row shifting up after a removal.
  useEffect(() => {
    setDraft(id)
  }, [id])

  const commit = () => {
    if (draft !== id) {
      setDraft(onCommit(draft))
    }
  }

  return (
    <input
      className={className}
      value={draft}
      spellCheck={false}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          commit()
        } else if (e.key === 'Escape') {
          setDraft(id)
        }
      }}
      placeholder="id"
      aria-label={label}
    />
  )
}

/**
 * The VISUAL flowchart builder: a form over the diagram's NODES and LINKS that
 * regenerates mermaid source as it changes, shown beside the live diagram (the
 * `graphical` view mode is a two-pane layout exactly as `split` is — a builder
 * you cannot see the result of is not a visual builder, and that is what this
 * pane used to be).
 *
 * THREE RULES, because the thing that goes wrong here is destroying someone's
 * diagram:
 *
 *  1. NOTHING IS DROPPED SILENTLY. Frontmatter, comments and styling statements
 *     round-trip verbatim through the model's `preamble`/`extras`; node shapes
 *     and link kinds are modelled rather than flattened. What is being preserved
 *     is listed in the pane, so the user can see it survived.
 *  2. WHAT IT CANNOT MODEL, IT REFUSES TO TOUCH. A sequence diagram, a subgraph,
 *     an unreadable statement — the builder renders no editing control at all,
 *     names the diagram type and the exact blocking lines, and offers one
 *     explicitly confirmed "replace" action. It used to start from an empty
 *     model, so a single click on "Add node" replaced a whole sequence diagram.
 *  3. A RENAME RENAMES EVERY REFERENCE. Renaming a node used to leave its links
 *     pointing at an id that no longer existed, and unknown links are dropped on
 *     generation — so correcting a name silently deleted the connections.
 */
function GraphicalBuilder({
  code,
  onCodeChange,
}: {
  code: string
  onCodeChange: (next: string) => void
}): React.JSX.Element {
  // Reuse the form model for our own writes. External edits are always parsed.
  const emitted = useRef<{ source: string; model: MermaidGraphModel } | null>(null)
  const analysis = useMemo(() => {
    if (emitted.current?.source === code) {
      return { type: 'flowchart' as const, model: emitted.current.model, blockers: [] }
    }
    return analyzeMermaidSource(code)
  }, [code])

  // The form's own model. Derived from the source, but held locally while the
  // user types: regenerating the source on every keystroke and re-seeding from
  // it would fight the fields (an emptied label is re-filled from the id on
  // generation, so it could never be cleared).
  const [model, setModel] = useState<MermaidGraphModel>(() => analysis.model ?? createEmptyGraphModel())
  const lastEmittedRef = useRef<string>('')
  const [confirmingReplace, setConfirmingReplace] = useState(false)
  const [query, setQuery] = useState('')
  const search = query.trim().toLocaleLowerCase()
  // The one refused rename on show: which node kept its id, and why. Cleared by
  // the next change of any kind, so it never outlives the state it describes.
  const [idRefusal, setIdRefusal] = useState<{ index: number; reason: string } | null>(null)

  // Re-seed when the source changes from the OUTSIDE — undo/redo, a template, a
  // hand edit in the code pane, a collaborative change. This is the source ->
  // builder half of the round trip.
  useEffect(() => {
    if (code === lastEmittedRef.current) {
      return
    }
    lastEmittedRef.current = ''
    emitted.current = null
    if (analysis.model) {
      setModel(analysis.model)
    }
    setConfirmingReplace(false)
    setIdRefusal(null)
  }, [code, analysis])

  const commit = useCallback(
    (next: MermaidGraphModel) => {
      setIdRefusal(null)
      setModel(next)
      const source = buildFlowchartSource(next)
      lastEmittedRef.current = source
      emitted.current = { source, model: next }
      onCodeChange(source)
    },
    [onCodeChange],
  )

  const addNode = useCallback(() => commit(appendGraphNode(model)), [model, commit])

  const updateNode = useCallback(
    (index: number, patch: Partial<Omit<MermaidGraphNode, 'id'>>) => {
      commit({ ...model, nodes: model.nodes.map((node, i) => (i === index ? { ...node, ...patch } : node)) })
    },
    [model, commit],
  )

  // An id change is a RENAME, not a field write: every link that referenced the
  // old id has to follow it. It arrives here ONCE, when the user has finished
  // typing (see NodeIdField), and `commitGraphNodeId` may refuse it. Returns the
  // id the node has now, which is what the field goes back to showing.
  const renameNode = useCallback(
    (index: number, typed: string): string => {
      const outcome = commitGraphNodeId(model, index, typed)
      if (outcome.refusal !== null) {
        setIdRefusal({ index, reason: outcome.refusal })
      } else if (outcome.model !== model) {
        commit(outcome.model)
      } else {
        setIdRefusal(null)
      }
      return outcome.model.nodes[index]?.id ?? typed
    },
    [model, commit],
  )

  const removeNode = useCallback((index: number) => commit(removeGraphNode(model, index)), [model, commit])

  const addEdge = useCallback(() => commit(appendGraphEdge(model)), [model, commit])

  const updateEdge = useCallback(
    (index: number, patch: Partial<MermaidGraphEdge>) => {
      commit({ ...model, edges: model.edges.map((e, i) => (i === index ? { ...e, ...patch } : e)) })
    },
    [model, commit],
  )

  // Through `removeGraphEdge`, never a bare filter: a `linkStyle 1 …` in the
  // preserved lines names a link by position, and has to move with it.
  const removeEdge = useCallback((index: number) => commit(removeGraphEdge(model, index)), [model, commit])

  const setDirection = useCallback(
    (direction: MermaidGraphDirection) => {
      commit({ ...model, direction })
    },
    [model, commit],
  )

  const replaceWithFlowchart = useCallback(() => {
    setConfirmingReplace(false)
    commit(appendGraphNode(createEmptyGraphModel()))
  }, [commit])

  const inputClass =
    'min-w-0 flex-1 rounded border border-border bg-default px-1 py-0.5 text-foreground outline-none focus:border-info'
  // `min-w-0` is load-bearing: a <select>'s intrinsic width is its widest
  // option, and these carry whole shape / edge-kind labels, so without it the
  // builder's rows cannot reflow into a narrow two-pane column.
  const selectClass =
    'min-w-0 rounded border border-border bg-default px-1 py-0.5 text-foreground outline-none focus:border-info'

  // RULE 2 — the source cannot be modelled, so the builder renders no editing
  // control whatsoever. There is nothing here that can overwrite the diagram by
  // accident; the only way forward is the confirmed replace below.
  if (analysis.model == null) {
    const typeLabel = MERMAID_DIAGRAM_TYPE_LABELS[analysis.type] ?? 'diagram'
    return (
      <div className="w-full p-2 text-sm" data-mermaid-graphical="blocked" data-srn-print-exclude="true">
        <div className="border-warning bg-contrast text-foreground mb-2 flex items-start gap-2 rounded border p-2 text-xs">
          <span aria-hidden="true" className="mt-px flex">
            <Icon type="warning" size="small" />
          </span>
          <div className="min-w-0">
            <div className="font-semibold">The visual builder cannot edit this diagram</div>
            <p className="mt-1">
              It models <strong>flowcharts</strong> — nodes, links, shapes and direction. This source is a{' '}
              <strong>{typeLabel}</strong>, so nothing here will touch it. Switch the Source control to{' '}
              <strong>code</strong> or <strong>split</strong> to edit it by hand.
            </p>
            <ul className="mt-1 list-disc pl-4" data-mermaid-blockers="true">
              {analysis.blockers.map((blocker, index) => (
                <li key={index}>{blocker}</li>
              ))}
            </ul>
          </div>
        </div>
        {confirmingReplace ? (
          <div className="border-danger bg-contrast flex flex-wrap items-center gap-2 rounded border p-2 text-xs">
            <span>
              This <strong>discards the current source</strong> and starts an empty flowchart. Undo restores it.
            </span>
            <button
              type="button"
              className="border-danger text-danger hover:bg-contrast rounded border px-2 py-0.5"
              onClick={replaceWithFlowchart}
            >
              Discard and start a flowchart
            </button>
            <button
              type="button"
              className="border-border hover:bg-contrast rounded border px-2 py-0.5"
              onClick={() => setConfirmingReplace(false)}
            >
              Keep my diagram
            </button>
          </div>
        ) : (
          <button
            type="button"
            className="border-border hover:bg-contrast rounded border px-2 py-0.5 text-xs"
            onClick={() => setConfirmingReplace(true)}
          >
            Replace it with a new flowchart…
          </button>
        )}
      </div>
    )
  }

  const preserved = [...(model.preamble ?? []), ...(model.extras ?? [])].filter((line) => line.trim().length > 0)
  const dangling = danglingExtras(model)

  return (
    <div className="w-full min-w-0 p-2 text-xs" data-mermaid-graphical="true" data-srn-print-exclude="true">
      <div className="mb-2 flex min-w-0 flex-wrap items-end gap-1">
        <label className="flex min-w-0 flex-1 flex-col gap-1 text-xs">
          Find nodes or links
          <input
            type="search"
            aria-label="Search diagram builder"
            placeholder="ID, label or link…"
            className={inputClass}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1 text-xs">
          Direction
          <select
            className={selectClass}
            value={model.direction}
            onChange={(e) => setDirection(e.target.value as MermaidGraphDirection)}
            aria-label="Flowchart direction"
          >
            {MERMAID_GRAPH_DIRECTIONS.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="mb-3">
        <div className="mb-1 flex flex-wrap items-center justify-between gap-1">
          <span className="font-semibold">Nodes ({model.nodes.length})</span>
          <button
            type="button"
            className="border-border hover:bg-contrast rounded border px-2 py-0.5"
            onClick={addNode}
          >
            + Add node
          </button>
        </div>
        {model.nodes.length === 0 ? (
          <div className="text-passive-1 text-xs" data-srn-print-exclude="true">
            No nodes yet.
          </div>
        ) : null}
        <div className="flex min-w-0 flex-col gap-1">
          {model.nodes
            .map((node, index) => ({ node, index }))
            .filter(({ node }) => !search || `${node.id} ${node.label}`.toLocaleLowerCase().includes(search))
            .map(({ node, index }) => (
              <fieldset
                key={index}
                className="border-border grid min-w-0 grid-cols-[3.5rem_minmax(0,1fr)_3.5rem] items-center gap-1 rounded border px-1.5 py-1"
              >
                <legend className="sr-only">Node {index + 1}</legend>
                <label className="flex min-w-0 flex-col gap-1 text-xs">
                  <span className="sr-only">ID</span>
                  <NodeIdField
                    className={inputClass + ' w-full'}
                    id={node.id}
                    label={`Node ${index + 1} id`}
                    onCommit={(typed) => renameNode(index, typed)}
                  />
                </label>
                <label className="col-span-2 flex min-w-0 flex-col">
                  <span className="sr-only">Label</span>
                  <input
                    className={inputClass}
                    value={node.label}
                    onChange={(e) => updateNode(index, { label: e.target.value })}
                    placeholder="Label"
                    aria-label={`Node ${index + 1} label`}
                  />
                </label>
                <label className="col-span-2 flex min-w-0 flex-col gap-1 text-xs">
                  <span className="sr-only">Shape</span>
                  {/* The SHAPE, which the builder used to flatten to a box on the
                  first edit — a decision rhombus silently became a rectangle. */}
                  <select
                    className={selectClass}
                    value={node.shape ?? DEFAULT_MERMAID_NODE_SHAPE}
                    onChange={(e) => updateNode(index, { shape: e.target.value as MermaidNodeShape })}
                    aria-label={`Node ${index + 1} shape`}
                  >
                    {MERMAID_NODE_SHAPES.map((shape) => (
                      <option key={shape} value={shape}>
                        {MERMAID_NODE_SHAPE_LABELS[shape]}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="flex justify-end gap-0.5">
                  <button
                    type="button"
                    className="hover:bg-contrast rounded p-1"
                    title="Duplicate node"
                    aria-label={`Duplicate node ${index + 1}`}
                    onClick={() => {
                      const next = appendGraphNode(model)
                      const copy = next.nodes[next.nodes.length - 1]
                      commit({ ...next, nodes: [...model.nodes, { ...node, id: copy.id }] })
                    }}
                  >
                    <Icon type="copy" size="small" />
                  </button>
                  <button
                    type="button"
                    className="text-danger hover:bg-contrast flex rounded p-1"
                    onClick={() => removeNode(index)}
                    aria-label={`Remove node ${index + 1}`}
                    title="Remove node"
                  >
                    {/* A real glyph rather than the bare cross character this used to
                    print. The accessible name is the aria-label above either way,
                    so the mark itself is decorative and belongs in the icon set. */}
                    <Icon type="close" size="small" />
                  </button>
                </div>
                {/* A refused rename SAYS it was refused, on the row it happened to.
                  Putting the old id back without a word would look like the
                  field had not taken the keystrokes. */}
                {idRefusal?.index === index ? (
                  <p
                    className="text-danger col-span-2 text-xs"
                    role="alert"
                    data-mermaid-id-refusal="true"
                    data-srn-print-exclude="true"
                  >
                    {idRefusal.reason}
                  </p>
                ) : null}
              </fieldset>
            ))}
        </div>
      </div>

      <div>
        <div className="mb-1 flex flex-wrap items-center justify-between gap-1">
          <span className="font-semibold">Links ({model.edges.length})</span>
          <button
            type="button"
            className="border-border hover:bg-contrast rounded border px-2 py-0.5 disabled:opacity-50"
            onClick={addEdge}
            disabled={model.nodes.length === 0}
          >
            + Add link
          </button>
        </div>
        {model.edges.length === 0 ? (
          <div className="text-passive-1 text-xs" data-srn-print-exclude="true">
            No links yet.
          </div>
        ) : null}
        <div className="flex min-w-0 flex-col gap-1">
          {model.edges
            .map((edge, index) => ({ edge, index }))
            .filter(
              ({ edge }) => !search || `${edge.from} ${edge.to} ${edge.label}`.toLocaleLowerCase().includes(search),
            )
            .map(({ edge, index }) => (
              <fieldset
                key={index}
                className="border-border grid min-w-0 grid-cols-[minmax(0,1fr)_4rem_minmax(0,1fr)] items-center gap-1 rounded border px-1.5 py-1"
              >
                <legend className="sr-only">Link {index + 1}</legend>
                <label className="flex min-w-0 flex-col gap-1 text-xs">
                  <span className="sr-only">From</span>
                  <select
                    className={selectClass}
                    value={edge.from}
                    onChange={(e) => updateEdge(index, { from: e.target.value })}
                    aria-label={`Edge ${index + 1} from`}
                  >
                    {model.nodes.map((n) => (
                      <option key={n.id} value={n.id}>
                        {n.id}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex min-w-0 flex-col gap-1 text-xs">
                  <span className="sr-only">Style</span>
                  {/* The link KIND — the half of the connector the builder used to
                  normalize to a plain arrow, turning a dotted or thick link into
                  a solid one on the first edit. */}
                  <select
                    className={selectClass}
                    value={edge.kind ?? DEFAULT_MERMAID_EDGE_KIND}
                    onChange={(e) => updateEdge(index, { kind: e.target.value as MermaidEdgeKind })}
                    aria-label={`Edge ${index + 1} style`}
                  >
                    {MERMAID_EDGE_KINDS.map((kind) => (
                      <option key={kind} value={kind}>
                        {kind}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex min-w-0 flex-col gap-1 text-xs">
                  <span className="sr-only">To</span>
                  <select
                    className={selectClass}
                    value={edge.to}
                    onChange={(e) => updateEdge(index, { to: e.target.value })}
                    aria-label={`Edge ${index + 1} to`}
                  >
                    {model.nodes.map((n) => (
                      <option key={n.id} value={n.id}>
                        {n.id}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="col-span-2 flex min-w-0 flex-col">
                  <span className="sr-only">Label</span>
                  <input
                    className={inputClass}
                    value={edge.label}
                    onChange={(e) => updateEdge(index, { label: e.target.value })}
                    placeholder="Label (optional)"
                    aria-label={`Edge ${index + 1} label`}
                  />
                </label>
                <div className="flex justify-end gap-0.5">
                  <button
                    type="button"
                    className="hover:bg-contrast rounded p-1"
                    aria-label={`Reverse edge ${index + 1}`}
                    title="Reverse link"
                    onClick={() => updateEdge(index, { from: edge.to, to: edge.from })}
                  >
                    <span aria-hidden="true">⇄</span>
                  </button>
                  <button
                    type="button"
                    className="hover:bg-contrast rounded p-1"
                    aria-label={`Duplicate edge ${index + 1}`}
                    title="Duplicate link"
                    onClick={() => commit({ ...model, edges: [...model.edges, { ...edge }] })}
                  >
                    <Icon type="copy" size="small" />
                  </button>
                  <button
                    type="button"
                    className="text-danger hover:bg-contrast flex rounded p-1"
                    onClick={() => removeEdge(index)}
                    aria-label={`Remove edge ${index + 1}`}
                    title="Remove edge"
                  >
                    <Icon type="close" size="small" />
                  </button>
                </div>
              </fieldset>
            ))}
        </div>
      </div>

      {/* RULE 1, made visible: the lines the builder keeps but does not model.
          Showing them is the difference between "preserved" and "you have to
          take our word for it". */}
      {preserved.length > 0 ? (
        <details
          className="border-border text-passive-1 mt-3 rounded border p-1.5 text-xs"
          data-mermaid-preserved="true"
        >
          <summary className="cursor-pointer">
            {preserved.length} line{preserved.length === 1 ? '' : 's'} kept exactly as written (comments, frontmatter,
            styling)
          </summary>
          <pre className="text-foreground mt-1 overflow-x-auto font-mono whitespace-pre">{preserved.join('\n')}</pre>
          {dangling.length > 0 ? (
            <p className="text-danger mt-1" data-mermaid-dangling="true">
              {dangling.length} of them name a node id that no longer exists. They are kept as written — rename the node
              back, or edit them in the code pane.
            </p>
          ) : null}
        </details>
      ) : null}

      <p className="text-passive-1 mt-2 text-xs" data-srn-print-exclude="true">
        Builds flowcharts. Other diagram types open read-only here — use the code pane for those.
      </p>
    </div>
  )
}

export default memo(GraphicalBuilder)
