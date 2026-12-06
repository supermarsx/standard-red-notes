import * as React from 'react'
import { memo, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import Icon from '@/Components/Icon/Icon'
import { detectMermaidDiagramType, sanitizeNodeId } from './MermaidGraphBuilder'
import MermaidFlowBuilderGroups from './MermaidFlowBuilderGroups'
import MermaidFlowBuilderClasses from './MermaidFlowBuilderClasses'
import { MermaidFlowDirectionOptions } from './MermaidFlowDirectionOptions'
import {
  addMermaidFlowLink,
  addMermaidFlowNode,
  deleteMermaidFlowNode,
  duplicateMermaidFlowNode,
  isMermaidFlowBracketShape,
  mermaidFlowLabelForEditing,
  mermaidFlowLinkLookOf,
  MERMAID_FLOW_BRACKET_SHAPES,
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
  type MermaidFlowBracketShape,
  type MermaidFlowLinkEnds,
  type MermaidFlowLinkStroke,
} from './MermaidFlowEdits'
import { useMermaidFlowBuilder } from './useMermaidFlowBuilder'
import type { MermaidFlowDiagnostic } from './MermaidOracle'

const field = 'border-border bg-default text-foreground min-w-0 rounded border px-1.5 py-1 focus:border-info'
const button = 'border-border hover:bg-contrast rounded border px-2 py-1 disabled:opacity-50'
const row = 'border-border flex min-w-0 flex-col gap-1 rounded border px-1.5 py-1'
const iconButton = 'hover:bg-contrast rounded p-1'

const shapeLabels = {
  square: 'mermaidFlowShapeSquare',
  round: 'mermaidFlowShapeRound',
  stadium: 'mermaidFlowShapeStadium',
  subroutine: 'mermaidFlowShapeSubroutine',
  cylinder: 'mermaidFlowShapeCylinder',
  circle: 'mermaidFlowShapeCircle',
  diamond: 'mermaidFlowShapeDiamond',
  hexagon: 'mermaidFlowShapeHexagon',
  odd: 'mermaidFlowShapeOdd',
  lean_right: 'mermaidFlowShapeLeanRight',
  lean_left: 'mermaidFlowShapeLeanLeft',
  trapezoid: 'mermaidFlowShapeTrapezoid',
  inv_trapezoid: 'mermaidFlowShapeInverseTrapezoid',
  doublecircle: 'mermaidFlowShapeDoubleCircle',
} as const satisfies Record<MermaidFlowBracketShape, string>

const strokeLabels = {
  normal: 'mermaidFlowStrokeNormal',
  thick: 'mermaidFlowStrokeThick',
  dotted: 'mermaidFlowStrokeDotted',
  invisible: 'mermaidFlowStrokeInvisible',
} as const satisfies Record<MermaidFlowLinkStroke, string>

const endLabels = {
  none: 'mermaidFlowEndsNone',
  arrow: 'mermaidFlowEndsArrow',
  circle: 'mermaidFlowEndsCircle',
  cross: 'mermaidFlowEndsCross',
  'both-arrows': 'mermaidFlowEndsBothArrows',
  'both-circles': 'mermaidFlowEndsBothCircles',
  'both-crosses': 'mermaidFlowEndsBothCrosses',
} as const satisfies Record<MermaidFlowLinkEnds, string>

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

function FlowDiagnostic({ diagnostic, alert }: { diagnostic: MermaidFlowDiagnostic; alert?: boolean }) {
  const { t } = useTranslation('editor')
  const reason = diagnostic.copyKey === undefined ? diagnostic.reason : t(diagnostic.copyKey)

  return (
    <>
      <p role={alert ? 'alert' : undefined} data-mermaid-blockers={alert ? undefined : 'true'}>
        {diagnostic.line === undefined ? reason : t('mermaidFlowErrorAtLine', { line: diagnostic.line + 1, reason })}
      </p>
      {diagnostic.details.length > 0 && (
        <details className="mt-1">
          <summary className="cursor-pointer">{t('diagramTechnicalDetails')}</summary>
          <pre dir="ltr" className="mt-1 break-words whitespace-pre-wrap">
            {diagnostic.details.join('\n')}
          </pre>
        </details>
      )}
    </>
  )
}

function GraphicalBuilder({ code, onCodeChange }: { code: string; onCodeChange: (next: string) => void }) {
  const { t, i18n } = useTranslation('editor')
  const { inspection, editing, error, edit } = useMermaidFlowBuilder(code, onCodeChange)
  const [query, setQuery] = useState('')
  const [replacementSource, setReplacementSource] = useState<string>()
  const search = query.trim().toLowerCase()

  if (!inspection) {
    return (
      <div className="text-passive-1 p-2 text-xs" role="status">
        {t('mermaidFlowReading')}
      </div>
    )
  }

  if (!inspection.ok) {
    const diagramType = detectMermaidDiagramType(code)
    return (
      <div className="w-full p-2 text-xs" data-mermaid-graphical="blocked" data-srn-print-exclude="true">
        <div className="border-warning mb-2 flex items-start gap-2 rounded border p-2">
          <Icon type="warning" size="small" />
          <div>
            <strong>{t('mermaidFlowBlocked')}</strong>
            {diagramType !== 'unknown' && <code className="ms-2">{diagramType}</code>}
            {inspection.copyKey !== 'mermaidFlowUseSource' && <p>{t('mermaidFlowUseSource')}</p>}
            <FlowDiagnostic diagnostic={inspection} />
          </div>
        </div>
        {replacementSource === code ? (
          <div className="flex flex-wrap items-center gap-2">
            <span>{t('mermaidFlowReplaceHelp')}</span>
            <button
              type="button"
              className={button}
              onClick={() => {
                setReplacementSource(undefined)
                onCodeChange('graph TD\n  A["A"]')
              }}
            >
              {t('mermaidFlowReplaceConfirm')}
            </button>
            <button type="button" className={button} onClick={() => setReplacementSource(undefined)}>
              {t('mermaidFlowReplaceCancel')}
            </button>
          </div>
        ) : (
          <button type="button" className={button} onClick={() => setReplacementSource(code)}>
            {t('mermaidFlowReplace')}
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
  const fieldInItem = (item: string, field: string) => t('mermaidFlowFieldInItem', { item, field })
  const actionOnItem = (item: string, action: string) => t('mermaidFlowActionOnItem', { item, action })
  const numberFormat = new Intl.NumberFormat(i18n.resolvedLanguage)

  return (
    <div
      className="w-full min-w-0 overflow-x-auto p-2 text-xs"
      data-mermaid-graphical="true"
      data-srn-print-exclude="true"
    >
      <div className="mb-2 flex min-w-0 flex-wrap items-end gap-2">
        <label className="flex min-w-0 flex-1 flex-col gap-1">
          {t('mermaidFlowSearch')}
          <input
            type="search"
            className={field}
            aria-label={t('mermaidFlowSearch')}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1">
          {t('mermaidFlowDirection')}
          <select
            className={field}
            aria-label={t('mermaidFlowDirection')}
            disabled={editing}
            value={reading.direction ?? 'TD'}
            onChange={(event) => void edit(setMermaidFlowDirection(event.target.value as MermaidFlowDirection))}
          >
            <MermaidFlowDirectionOptions />
          </select>
        </label>
      </div>
      {error && (
        <div className="text-danger mb-2">
          <FlowDiagnostic diagnostic={error} alert />
        </div>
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
          <h3 className="font-semibold">{t('mermaidFlowNodes', { count: nodes.length })}</h3>
          <button
            type="button"
            className={button}
            disabled={editing}
            onClick={() => void edit(addMermaidFlowNode({ label: nextMermaidFlowId(reading) }))}
          >
            + {t('mermaidFlowAddNode')}
          </button>
        </div>
        <div className="flex flex-col gap-1">
          {nodes.map((node, index) => {
            const label = mermaidFlowLabelForEditing(node.text ?? node.id)
            const group = groupByNode.get(node.id) ?? ''
            if (!matches(node.id, label, ...node.classes, group)) {
              return null
            }
            const name = t('mermaidFlowNode', { number: index + 1 })
            const shape = node.type ?? 'square'
            return (
              <fieldset key={node.id} className={row} disabled={editing}>
                <legend className="sr-only">{name}</legend>
                <div className="grid grid-cols-2 gap-1">
                  <label className="grid min-w-0 gap-1">
                    {t('mermaidFlowId')}
                    <DraftField
                      label={fieldInItem(name, t('mermaidFlowId'))}
                      value={node.id}
                      commit={(id) => edit(renameMermaidFlowNode(node.id, id.trim() ? sanitizeNodeId(id) : ''))}
                    />
                  </label>
                  <label className="grid min-w-0 gap-1">
                    {t('mermaidFlowShape')}
                    <select
                      className={field}
                      aria-label={fieldInItem(name, t('mermaidFlowShape'))}
                      value={shape}
                      onChange={(event) => {
                        const next = event.target.value
                        if (isMermaidFlowBracketShape(next)) {
                          void edit(reshapeMermaidFlowNode(node.id, next))
                        }
                      }}
                    >
                      {!isMermaidFlowBracketShape(shape) && <option value={shape}>{shape}</option>}
                      {(Object.keys(MERMAID_FLOW_BRACKET_SHAPES) as MermaidFlowBracketShape[]).map((value) => (
                        <option key={value} value={value}>
                          {t(shapeLabels[value])}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <label className="grid min-w-0 gap-1">
                  {t('mermaidFlowLabel')}
                  <DraftField
                    multiline
                    label={fieldInItem(name, t('mermaidFlowLabel'))}
                    value={label}
                    commit={(text) => edit(relabelMermaidFlowNode(node.id, text))}
                  />
                </label>
                {groups.length > 0 && (
                  <label className="grid min-w-0 gap-1">
                    {t('mermaidFlowGroup')}
                    <select
                      className={field}
                      aria-label={fieldInItem(name, t('mermaidFlowGroup'))}
                      value={group}
                      onChange={(event) => void edit(moveMermaidFlowNode(node.id, event.target.value || null))}
                    >
                      <option value="">{t('mermaidFlowNoGroup')}</option>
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
                        {node.classes.length ? node.classes.join(', ') : t('mermaidFlowClasses')}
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
                      aria-label={actionOnItem(name, t('mermaidFlowDuplicateNode'))}
                      title={t('mermaidFlowDuplicateNode')}
                      data-localize-tooltip=""
                      onClick={() => void edit(duplicateMermaidFlowNode(node.id))}
                    >
                      <Icon type="copy" size="small" />
                    </button>
                    <button
                      type="button"
                      className={iconButton}
                      aria-label={actionOnItem(name, t('mermaidFlowRemoveNode'))}
                      title={t('mermaidFlowRemoveNode')}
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
          <h3 className="font-semibold">{t('mermaidFlowLinks', { count: edges.length })}</h3>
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
            + {t('mermaidFlowAddLink')}
          </button>
        </div>
        <div className="flex flex-col gap-1">
          {edges.map((edge, index) => {
            const label = mermaidFlowLabelForEditing(edge.text)
            if (!matches(edge.start, edge.end, label)) {
              return null
            }
            const name = t('mermaidFlowLink', { number: index + 1 })
            const look = mermaidFlowLinkLookOf(edge)
            return (
              <fieldset key={edge.id ?? index} className={row} disabled={editing}>
                <legend className="sr-only">{name}</legend>
                <div className="grid grid-cols-2 gap-1">
                  <label className="grid min-w-0 gap-1">
                    {t('mermaidFlowFrom')}
                    <select
                      className={field}
                      aria-label={fieldInItem(name, t('mermaidFlowFrom'))}
                      value={edge.start}
                      onChange={(event) => void edit(retargetMermaidFlowLink(index, { from: event.target.value }))}
                    >
                      {endpoints.map((id) => (
                        <option key={id}>{id}</option>
                      ))}
                    </select>
                  </label>
                  <label className="grid min-w-0 gap-1">
                    {t('mermaidFlowTo')}
                    <select
                      className={field}
                      aria-label={fieldInItem(name, t('mermaidFlowTo'))}
                      value={edge.end}
                      onChange={(event) => void edit(retargetMermaidFlowLink(index, { to: event.target.value }))}
                    >
                      {endpoints.map((id) => (
                        <option key={id}>{id}</option>
                      ))}
                    </select>
                  </label>
                  <label className="grid min-w-0 gap-1">
                    {t('mermaidFlowLineStyle')}
                    <select
                      className={field}
                      aria-label={fieldInItem(name, t('mermaidFlowLineStyle'))}
                      value={look?.stroke ?? ''}
                      onChange={(event) =>
                        void edit(
                          restyleMermaidFlowLink(index, { stroke: event.target.value as MermaidFlowLinkStroke }),
                        )
                      }
                    >
                      {!look && <option value="">{t('mermaidFlowCustom')}</option>}
                      {MERMAID_FLOW_LINK_STROKES.map((style) => (
                        <option key={style} value={style}>
                          {t(strokeLabels[style])}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="grid min-w-0 gap-1">
                    {t('mermaidFlowEnds')}
                    <select
                      className={field}
                      aria-label={fieldInItem(name, t('mermaidFlowEnds'))}
                      value={look?.ends ?? ''}
                      onChange={(event) =>
                        void edit(restyleMermaidFlowLink(index, { ends: event.target.value as MermaidFlowLinkEnds }))
                      }
                    >
                      {!look && <option value="">{t('mermaidFlowCustom')}</option>}
                      {MERMAID_FLOW_LINK_ENDS.map((ends) => (
                        <option key={ends} value={ends}>
                          {t(endLabels[ends])}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <label className="grid min-w-0 gap-1">
                  {t('mermaidFlowLabel')}
                  <DraftField
                    multiline
                    label={fieldInItem(name, t('mermaidFlowLabel'))}
                    value={label}
                    commit={(text) => edit(restyleMermaidFlowLink(index, { label: text }))}
                  />
                </label>
                {look && (
                  <label className="flex items-center gap-2">
                    {t('mermaidFlowMinimumLength')}
                    <select
                      className={field}
                      aria-label={fieldInItem(name, t('mermaidFlowMinimumLength'))}
                      value={look.length}
                      onChange={(event) =>
                        void edit(restyleMermaidFlowLink(index, { length: Number(event.target.value) }))
                      }
                    >
                      {Array.from({ length: 10 }, (_, offset) => offset + 1).map((length) => (
                        <option key={length} value={length}>
                          {numberFormat.format(length)}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <div className="flex flex-wrap justify-end">
                  <button
                    type="button"
                    className={iconButton}
                    aria-label={actionOnItem(name, t('mermaidFlowReverseLink'))}
                    title={t('mermaidFlowReverseLink')}
                    data-localize-tooltip=""
                    onClick={() => void edit(retargetMermaidFlowLink(index, { from: edge.end, to: edge.start }))}
                  >
                    ⇄
                  </button>
                  <button
                    type="button"
                    className={iconButton}
                    aria-label={actionOnItem(name, t('mermaidFlowDuplicateLink'))}
                    title={t('mermaidFlowDuplicateLink')}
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
                    aria-label={actionOnItem(name, t('mermaidFlowRemoveLink'))}
                    title={t('mermaidFlowRemoveLink')}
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
