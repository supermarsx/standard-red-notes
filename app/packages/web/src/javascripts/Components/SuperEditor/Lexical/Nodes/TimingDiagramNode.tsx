import * as React from 'react'
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import {
  $getNodeByKey,
  DecoratorNode,
  EditorConfig,
  LexicalEditor,
  LexicalNode,
  NodeKey,
  SerializedLexicalNode,
  Spread,
} from 'lexical'
import { ChartExportActions } from './ChartExportActions'
import { ObjectFrame, ObjectLayoutControls } from './ObjectLayout'
import { chartLayoutFields, useChartLayout, type ChartNodeLayout } from './ChartNodeLayout'
import { ObjectRibbon, RibbonGroup } from './ObjectRibbon'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { useTranslation } from 'react-i18next'
import i18n from '@/Internationalization/i18n'

/**
 * Timing-diagram block for true HARDWARE / digital-signal timing (clocks, data
 * buses, enables, etc.).
 *
 * LIBRARY CHOICE — mermaid has NO hardware-timing/waveform chart type, so we use
 * **wavedrom** (lazy-loaded), the de-facto digital-waveform renderer. The user
 * writes a WaveJSON source (the same JSON wavedrom uses, e.g.
 * `{ "signal": [{ "name": "clk", "wave": "p....." }] }`) and we render it to an
 * inline SVG.
 *
 * HONEST LIMITATIONS:
 *  - WaveDrom renders into a detached container. We replace the visible diagram
 *    only once the renderer succeeds.
 *  - The source is WaveJSON (a JSON object), NOT WaveDrom's "tutorial" JS form
 *    (which allows JS expressions). We `JSON.parse` it ourselves and only pass a
 *    plain object to wavedrom, so no `eval` of user input occurs.
 *  - Invalid JSON or a wavedrom render failure is shown inline; the previous good
 *    render is kept.
 */

export const TIMING_VERSION = 1

export type TimingDiagramData = ChartNodeLayout & {
  version: number
  /** WaveJSON source as a string (parsed with JSON.parse before rendering). */
  source: string
}

function defaultTimingDiagramSource(): string {
  const label = (key: string, fallback: string) =>
    JSON.stringify(i18n.isInitialized ? i18n.t(`editor:${key}`, { defaultValue: fallback }) : fallback)
  return `{
  "signal": [
    { "name": ${label('timingDiagramStarterClock', 'clk')},  "wave": "p......" },
    { "name": ${label('timingDiagramStarterData', 'data')}, "wave": "x.34.5x", "data": ["A", "B", "C"] },
    { "name": ${label('timingDiagramStarterRequest', 'req')},  "wave": "0.1..0." }
  ]
}`
}

/**
 * Normalizes data from importJSON with backward-compatible defaults so old or
 * malformed data yields an editable block rather than throwing. Never throws.
 */
export function normalize(data: Partial<TimingDiagramData> | undefined | null): TimingDiagramData {
  return {
    ...chartLayoutFields(data?.layout),
    version: TIMING_VERSION,
    source: typeof data?.source === 'string' ? data.source : defaultTimingDiagramSource(),
  }
}

function clone(data: TimingDiagramData): TimingDiagramData {
  return { ...data }
}

// Lazily-loaded wavedrom singleton so the library is code-split and only fetched
// when a timing diagram is actually rendered.
type WaveDromModule = {
  renderWaveElement: (index: number, source: object, output: HTMLElement, skin: unknown) => void
  waveSkin: unknown
}
let wavedromPromise: Promise<WaveDromModule> | undefined
function loadWaveDrom(): Promise<WaveDromModule> {
  if (!wavedromPromise) {
    wavedromPromise = import('wavedrom').then(
      (m) => (m as { default?: WaveDromModule }).default ?? (m as unknown as WaveDromModule),
    )
  }
  return wavedromPromise
}

let renderSeq = 0

type TimingDiagramError =
  | { key: 'timingDiagramInvalidJson' | 'timingDiagramRenderFailed'; detail: string }
  | { key: 'timingDiagramInvalidShape'; detail?: undefined }

function TimingDiagramComponent({ data, nodeKey }: { data: TimingDiagramData; nodeKey: NodeKey }): React.JSX.Element {
  const { t } = useTranslation(['editor', 'common'])
  const [editor] = useLexicalComposerContext()
  const chart = useChartLayout(data, nodeKey, $isTimingDiagramNode)
  const headingId = useId()
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(data.source)
  const [error, setError] = useState<TimingDiagramError | null>(null)
  const outputRef = useRef<HTMLDivElement | null>(null)
  const exports = <ChartExportActions filename="timing-diagram" target={() => outputRef.current} />

  useEffect(() => {
    setDraft(data.source)
  }, [data.source])

  const render = useCallback(async (source: string) => {
    const output = outputRef.current
    if (!output) {
      return
    }
    const trimmed = source.trim()
    if (!trimmed) {
      output.innerHTML = ''
      setError(null)
      return
    }
    let parsed: unknown
    try {
      parsed = JSON.parse(trimmed)
    } catch (e) {
      setError({ key: 'timingDiagramInvalidJson', detail: e instanceof Error ? e.message : String(e) })
      return
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      setError({ key: 'timingDiagramInvalidShape' })
      return
    }
    try {
      const wavedrom = await loadWaveDrom()
      const host = document.createElement('div')
      wavedrom.renderWaveElement(renderSeq++, parsed, host, wavedrom.waveSkin)
      output.replaceChildren(host)
      setError(null)
    } catch (e) {
      setError({ key: 'timingDiagramRenderFailed', detail: e instanceof Error ? e.message : String(e) })
    }
  }, [])

  useEffect(() => {
    void render(data.source)
  }, [data.source, render])

  const commit = useCallback(() => {
    setEditing(false)
    editor.update(() => {
      const node = $getNodeByKey(nodeKey)
      if ($isTimingDiagramNode(node)) {
        node.setData({ ...node.getData(), version: TIMING_VERSION, source: draft })
      }
    })
    void render(draft)
  }, [draft, editor, nodeKey, render])

  return (
    <div
      className="border-border bg-default my-2 rounded border"
      data-timing-block="true"
      data-object-ribbon={nodeKey}
      data-object-label={t('blockTimingDiagram')}
      data-super-widget-layout="canvas"
      role="group"
      aria-labelledby={headingId}
    >
      <ObjectRibbon editor={editor} nodeKey={nodeKey}>
        <ObjectLayoutControls {...chart} />
        <RibbonGroup label={t('mermaidUiSource')}>
          <button type="button" aria-pressed={editing} onClick={() => setEditing(true)}>
            {t('mermaidUiView_code')}
          </button>
          <button
            type="button"
            disabled={!editing}
            onClick={() => {
              setDraft(data.source)
              setEditing(false)
            }}
          >
            {t('common:cancel')}
          </button>
        </RibbonGroup>
        <RibbonGroup label={t('mermaidUiView_preview')}>
          <button type="button" onClick={() => (editing ? commit() : void render(data.source))}>
            {t(editing ? 'common:done' : 'mermaidUiView_preview')}
          </button>
        </RibbonGroup>
        {!editing && exports}
      </ObjectRibbon>
      <div className="border-border text-passive-1 flex items-center justify-between border-b px-2 py-1 text-xs">
        <span id={headingId} className="font-semibold">
          {t('blockTimingDiagram')}
        </span>
        <button
          className="hover:bg-contrast rounded px-2 py-0.5"
          onClick={() => (editing ? commit() : setEditing(true))}
          type="button"
          aria-expanded={editing}
        >
          {t(editing ? 'common:done' : 'common:edit')}
        </button>
      </div>

      {editing ? (
        <textarea
          className="bg-default text-foreground w-full resize-y p-2 font-mono text-sm outline-none"
          aria-label={t('timingDiagramSource')}
          dir="ltr"
          rows={Math.max(6, draft.split('\n').length + 1)}
          value={draft}
          spellCheck={false}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          autoFocus
        />
      ) : null}

      <div className="overflow-auto p-2">
        <ObjectFrame {...chart}>
          <div
            ref={outputRef}
            className="h-full max-w-full overflow-auto [&_svg]:block [&_svg]:h-full [&_svg]:w-full [&>div]:h-full"
          />
        </ObjectFrame>
        {error ? (
          <div className="text-danger mt-1 text-xs" data-srn-print-exclude="true">
            <p role="status">{t(error.key)}</p>
            {error.detail && (
              <details>
                <summary>{t('diagramTechnicalDetails')}</summary>
                <code dir="auto">{error.detail}</code>
              </details>
            )}
          </div>
        ) : null}
      </div>
    </div>
  )
}

export type SerializedTimingDiagramNode = Spread<{ data: TimingDiagramData }, SerializedLexicalNode>

export class TimingDiagramNode extends DecoratorNode<React.JSX.Element> {
  __data: TimingDiagramData

  static getType(): string {
    return 'timing-diagram'
  }

  static clone(node: TimingDiagramNode): TimingDiagramNode {
    return new TimingDiagramNode(node.__data, node.__key)
  }

  constructor(data: TimingDiagramData, key?: NodeKey) {
    super(key)
    this.__data = data
  }

  static importJSON(serializedNode: SerializedTimingDiagramNode): TimingDiagramNode {
    return $createTimingDiagramNode(normalize(serializedNode.data))
  }

  exportJSON(): SerializedTimingDiagramNode {
    return { type: 'timing-diagram', version: 1, data: this.__data }
  }

  createDOM(): HTMLElement {
    const div = document.createElement('div')
    div.style.display = 'contents'
    return div
  }

  updateDOM(): false {
    return false
  }

  getData(): TimingDiagramData {
    return this.getLatest().__data
  }

  setData(data: TimingDiagramData): void {
    this.getWritable().__data = data
  }

  getTextContent(): string {
    return this.__data.source
  }

  isInline(): false {
    return false
  }

  decorate(_editor: LexicalEditor, _config: EditorConfig): React.JSX.Element {
    return <TimingDiagramComponent data={this.__data} nodeKey={this.getKey()} />
  }
}

export function $createTimingDiagramNode(data: TimingDiagramData = normalize(undefined)): TimingDiagramNode {
  return new TimingDiagramNode(clone(data))
}

export function $isTimingDiagramNode(node: LexicalNode | null | undefined): node is TimingDiagramNode {
  return node instanceof TimingDiagramNode
}
