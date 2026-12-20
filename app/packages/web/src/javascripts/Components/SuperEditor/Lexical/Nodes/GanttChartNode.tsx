import * as React from 'react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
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
import Icon from '@/Components/Icon/Icon'
import i18n from '@/Internationalization/i18n'
import { getExportTranslator } from '../Utils/ExportLocale'
import englishGanttCopy from '@/Internationalization/Resources/en/ganttChart'
import MermaidSvgViewport, { parseSvgNaturalSize } from './MermaidSvgViewport'
import { MermaidFlowDiagnosticMessage } from './MermaidFlowDiagnosticMessage'
import {
  readMermaidMeasurementContainer,
  useFontFacesLoadedToken,
  useMermaidAppTheme,
  useMermaidLabelFontFamily,
} from './MermaidAppTheme'
import { renderMermaidDiagram } from './MermaidRuntime'
import { resolveMermaidRenderTheme, resolveMermaidSurfaceColor, type MermaidRenderTheme } from './MermaidSettings'

/**
 * Gantt-chart block. Reuses **mermaid** (already a dependency — see MermaidNode)
 * to render the chart. Instead of asking the user to hand-write mermaid `gantt`
 * syntax, this block provides a *structured* editor (title + a list of tasks,
 * each with a name, optional section, start date and duration); the structured
 * data is then compiled to mermaid `gantt` source via `buildGanttSource()` and
 * rendered. Parse/render errors are surfaced inline (the previous good render is
 * kept), mirroring MermaidNode.
 *
 * The node persists the STRUCTURED data (not the generated mermaid string) so it
 * stays editable; the mermaid source is derived on the fly.
 */

export const GANTT_VERSION = 1

export type GanttTask = {
  /** Task label shown in the chart. */
  name: string
  /** Optional section grouping. Empty string => no section. */
  section: string
  /**
   * Start date in YYYY-MM-DD. When empty, mermaid auto-chains the task after
   * the previous one (we emit `after <prevId>` / today for the first task).
   */
  start: string
  /** Duration token understood by mermaid, e.g. `3d`, `2w`, `1h`. */
  duration: string
}

export type GanttChartData = ChartNodeLayout & {
  version: number
  /** A null title uses the reader's localized default. */
  title: string | null
  tasks: GanttTask[]
}

const starterTasks = [
  { name: 'ganttStarterResearch', section: 'ganttStarterPhaseOne', start: '2024-01-01', duration: '5d' },
  { name: 'ganttStarterDesign', section: 'ganttStarterPhaseOne', start: '', duration: '4d' },
  { name: 'ganttStarterBuild', section: 'ganttStarterPhaseTwo', start: '', duration: '10d' },
  { name: 'ganttStarterLaunch', section: 'ganttStarterPhaseTwo', start: '', duration: '2d' },
] as const

function createGanttChartStarter(): GanttChartData {
  const copy = (key: (typeof starterTasks)[number]['name' | 'section']) => {
    const defaultValue = englishGanttCopy[key]
    return i18n.isInitialized ? i18n.t(key, { ns: 'editor', defaultValue }) : defaultValue
  }
  return {
    version: GANTT_VERSION,
    title: null,
    tasks: starterTasks.map(({ name, section, start, duration }) => ({
      name: copy(name),
      section: copy(section),
      start,
      duration,
    })),
  }
}

function coerceString(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function coerceTask(value: unknown): GanttTask {
  const v = (value && typeof value === 'object' ? value : {}) as Partial<GanttTask>
  return {
    name: coerceString(v.name),
    section: coerceString(v.section),
    start: coerceString(v.start),
    duration: coerceString(v.duration) || '1d',
  }
}

/**
 * Normalizes data from importJSON with backward-compatible defaults so old or
 * malformed data yields an editable block rather than throwing. Never throws.
 */
export function normalize(data: Partial<GanttChartData> | undefined | null): GanttChartData {
  if (data == null || typeof data !== 'object') {
    return createGanttChartStarter()
  }
  const tasks = Array.isArray(data.tasks) ? data.tasks.map(coerceTask) : []
  return {
    ...chartLayoutFields(data?.layout),
    version: GANTT_VERSION,
    title: typeof data.title === 'string' ? data.title : null,
    tasks,
  }
}

function cloneData(data: GanttChartData): GanttChartData {
  return {
    ...chartLayoutFields(data.layout),
    version: data.version,
    title: data.title,
    tasks: data.tasks.map((t) => ({ ...t })),
  }
}

/** Mermaid task ids must be alphanumeric; derive a stable, safe id per task. */
function taskId(index: number): string {
  return `t${index}`
}

/** Escape characters that would break a mermaid gantt task line. */
function sanitizeLabel(label: string): string {
  // Mermaid treats `:` and `,` as field separators on a task line; strip them.
  return label.replace(/[:,\n]/g, ' ').trim()
}

/**
 * Compile the structured data into mermaid `gantt` source. Tasks with an empty
 * start date are chained `after` the previous task (or start today when first),
 * which is the idiomatic mermaid way to express sequential work.
 */
export function buildGanttSource(
  data: GanttChartData,
  labels?: { defaultTitle: string; untitledTaskName: (number: number) => string },
): string {
  const lines: string[] = ['gantt', 'dateFormat YYYY-MM-DD']
  const title = sanitizeLabel(data.title ?? labels?.defaultTitle ?? englishGanttCopy.ganttStarterTitle)
  if (title) {
    lines.push(`title ${title}`)
  }

  let currentSection: string | null = null
  data.tasks.forEach((task, index) => {
    const name =
      sanitizeLabel(task.name) || sanitizeLabel(labels?.untitledTaskName(index + 1) ?? '') || `Task ${index + 1}`
    const section = sanitizeLabel(task.section)
    if (section && section !== currentSection) {
      lines.push(`section ${section}`)
      currentSection = section
    } else if (!section && currentSection !== null) {
      // A task with no section after a sectioned one: mermaid keeps it in the
      // last section; that is acceptable and avoids an empty `section`.
    }

    const id = taskId(index)
    const duration = sanitizeLabel(task.duration) || '1d'
    const start = task.start.trim()
    let timing: string
    if (start) {
      timing = `${start}, ${duration}`
    } else if (index === 0) {
      timing = `${duration}`
    } else {
      timing = `after ${taskId(index - 1)}, ${duration}`
    }
    lines.push(`${name} :${id}, ${timing}`)
  })

  return lines.join('\n')
}

let renderSeq = 0

// Exported (not just used internally) so its render contract — specifically,
// that the preview goes through MermaidSvgViewport rather than a raw
// dangerouslySetInnerHTML div — is directly testable without a full Lexical
// composer harness; mirrors CommentView's export in CommentNode.tsx.
export function GanttChartComponent({ data, nodeKey }: { data: GanttChartData; nodeKey: NodeKey }): React.JSX.Element {
  const [editor] = useLexicalComposerContext()
  const { t } = useTranslation(['editor', 'common', 'notes'])
  const defaultTitle = t('ganttStarterTitle', { defaultValue: englishGanttCopy.ganttStarterTitle })
  const [editing, setEditing] = useState(data.tasks.length === 0)
  const [svg, setSvg] = useState<string>('')
  const [error, setError] = useState<string | null>(null)
  // The block's own element, and THE concrete font stack read off it. A gantt
  // chart is the diagram type this matters most to: its task names are `<text>`
  // elements measured through `calculateTextDimensions`, which appends a
  // throwaway `<svg>` to `document.body` and reads a `getBBox()` there, so
  // `fontFamily: 'inherit'` measured the chart in the BODY's font and drew it in
  // the editor's. See resolveMermaidLabelFontFamily in MermaidSettings.ts.
  const blockRef = useRef<HTMLDivElement>(null)
  const exports = (
    <ChartExportActions
      filename="gantt"
      target={() => blockRef.current?.querySelector('[data-mermaid-svg-host]') ?? null}
    />
  )
  const labelFontFamily = useMermaidLabelFontFamily(blockRef)
  // The element mermaid MEASURES in — see the comment on the element itself,
  // and readMermaidMeasurementContainer.
  const measureRef = useRef<HTMLDivElement>(null)
  // A font face finishing loading — see useFontFacesLoadedToken.
  const fontFacesToken = useFontFacesLoadedToken()

  const mutate = useCallback(
    (fn: (draft: GanttChartData) => void) => {
      editor.update(() => {
        const node = $getNodeByKey(nodeKey)
        if ($isGanttChartNode(node)) {
          const next = cloneData(node.getData())
          fn(next)
          node.setData(next)
        }
      })
    },
    [editor, nodeKey],
  )

  // The APPLICATION's live theme, through the same resolution the Mermaid block
  // uses. This block used to make its own, worse decision: a `prefersDark()`
  // that read `getComputedStyle(document.body).backgroundColor` — which reports
  // `rgba(0, 0, 0, 0)` on a body with no background of its own and therefore
  // claimed "dark" — and which nothing re-read, so the chart kept whichever
  // polarity it was first rendered with for the lifetime of the note. A gantt
  // chart is also the diagram type that suffers most from mermaid's coarse
  // `theme: 'dark'`: its section bands stay a hardcoded yellow and a near-white
  // `#EAE8D9` no matter what, which is why `resolveMermaidRenderTheme` renders
  // the app's palette through mermaid's `base` theme instead.
  const appTheme = useMermaidAppTheme()
  const activeTheme = resolveMermaidRenderTheme('app', appTheme)
  const activeThemeKey = JSON.stringify(activeTheme)
  const previewSource = useMemo(() => {
    return data.tasks.length
      ? buildGanttSource(data, { defaultTitle, untitledTaskName: (number) => t('ganttTaskRow', { number }) }).trim()
      : ''
  }, [data, defaultTitle, t])

  const render = useCallback(
    async (code: string, theme: MermaidRenderTheme, fontFamily: string) => {
      if (!code) {
        setSvg('')
        setError(null)
        return
      }
      try {
        const id = `gantt-${nodeKey}-${renderSeq++}`
        // Measure where the chart is drawn. `undefined` means mermaid's
        // `document.body` path, which is all there is when the block has no
        // layout (a collapsed foldable, a hidden pane).
        const measureIn = readMermaidMeasurementContainer(measureRef.current)
        // Through the shared runtime, as the Mermaid block does: the two share
        // mermaid's one global configuration, so a diagram in a Mermaid block
        // could otherwise leave this chart unable to draw. `fontFamily` is a
        // CONCRETE stack, never `inherit` — see the comment on `blockRef`.
        const { svg: rendered } = await renderMermaidDiagram({ id, text: code, theme, fontFamily, measureIn })
        setSvg(rendered)
        setError(null)
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e))
      }
    },
    [nodeKey],
  )

  // Re-renders on a LIVE theme change as well as on a data change: the SVG is
  // held in state with the previous theme's colours baked into its own <style>,
  // so nothing short of a new render restyles it.
  useEffect(() => {
    void render(previewSource, activeTheme, labelFontFamily)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewSource, activeThemeKey, labelFontFamily, fontFacesToken])

  const chart = useChartLayout(data, nodeKey, $isGanttChartNode)
  const setTitle = (title: string) => mutate((d) => (d.title = title))
  const setTaskField = (index: number, field: keyof GanttTask, value: string) =>
    mutate((d) => {
      if (d.tasks[index]) {
        d.tasks[index] = { ...d.tasks[index], [field]: value }
      }
    })
  const addTask = () => {
    const name = t('ganttNewTask')
    mutate((d) => d.tasks.push({ name, section: '', start: '', duration: '1d' }))
  }
  const removeTask = (index: number) => mutate((d) => d.tasks.splice(index, 1))
  const taskNameLabel = t('ganttTaskName')
  const taskSectionLabel = t('ganttTaskSection')
  const taskStartLabel = t('ganttTaskStart', { format: 'YYYY-MM-DD' })
  const taskDurationLabel = t('ganttTaskDuration', { example: '3d' })

  return (
    <div
      ref={blockRef}
      className="border-border bg-default my-2 rounded border"
      data-gantt-block="true"
      data-object-ribbon={nodeKey}
      data-object-label={t('mermaidUiKind_gantt')}
      data-super-widget-layout="canvas"
    >
      <ObjectRibbon editor={editor} nodeKey={nodeKey}>
        <ObjectLayoutControls {...chart} />
        <RibbonGroup label={t('notes:title')}>
          <input
            aria-label={t('notes:title')}
            value={data.title ?? defaultTitle}
            onChange={(event) => setTitle(event.target.value)}
          />
        </RibbonGroup>
        <RibbonGroup label={t('mermaidUiKind_gantt')}>
          <button type="button" aria-pressed={editing} onClick={() => setEditing(!editing)}>
            {t(editing ? 'common:done' : 'common:edit')}
          </button>
          <button
            type="button"
            onClick={() => {
              setEditing(true)
              addTask()
            }}
          >
            ＋ {t('ganttAddTask')}
          </button>
        </RibbonGroup>
        {svg && exports}
      </ObjectRibbon>
      <div className="border-border text-passive-1 flex items-center justify-between border-b px-2 py-1 text-xs">
        <span className="font-semibold">{t('mermaidUiKind_gantt')}</span>
        <button className="hover:bg-contrast rounded px-2 py-0.5" onClick={() => setEditing((e) => !e)} type="button">
          {t(editing ? 'common:done' : 'common:edit')}
        </button>
      </div>

      {editing ? (
        <div className="flex flex-col gap-2 p-2">
          <label className="text-passive-1 flex flex-col gap-1 text-xs">
            {t('notes:title')}
            <input
              className="border-border bg-default text-foreground focus:border-info rounded border px-2 py-1 text-sm outline-none"
              value={data.title ?? defaultTitle}
              dir="auto"
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
          <div className="flex flex-col gap-2">
            {data.tasks.map((task, index) => (
              <div
                key={index}
                role="group"
                aria-label={t('ganttTaskRow', { number: index + 1 })}
                className="border-border grid grid-cols-[1fr_1fr_auto] gap-1 rounded border p-1 sm:grid-cols-[2fr_1fr_1fr_1fr_auto]"
              >
                <input
                  className="border-border bg-default text-foreground focus:border-info rounded border px-2 py-1 text-sm outline-none"
                  placeholder={taskNameLabel}
                  aria-label={taskNameLabel}
                  dir="auto"
                  value={task.name}
                  onChange={(e) => setTaskField(index, 'name', e.target.value)}
                />
                <input
                  className="border-border bg-default text-foreground focus:border-info rounded border px-2 py-1 text-sm outline-none"
                  placeholder={taskSectionLabel}
                  aria-label={taskSectionLabel}
                  dir="auto"
                  value={task.section}
                  onChange={(e) => setTaskField(index, 'section', e.target.value)}
                />
                <input
                  className="border-border bg-default text-foreground focus:border-info rounded border px-2 py-1 text-sm outline-none"
                  placeholder={taskStartLabel}
                  aria-label={taskStartLabel}
                  dir="ltr"
                  value={task.start}
                  onChange={(e) => setTaskField(index, 'start', e.target.value)}
                />
                <input
                  className="border-border bg-default text-foreground focus:border-info rounded border px-2 py-1 text-sm outline-none"
                  placeholder={taskDurationLabel}
                  aria-label={taskDurationLabel}
                  dir="ltr"
                  value={task.duration}
                  onChange={(e) => setTaskField(index, 'duration', e.target.value)}
                />
                {/* The mark is decorative: it closes nothing and reports no
                    state, so the button carries the name and the glyph carries
                    nothing. Before this it had NO aria-label and its entire
                    content was one multiplication-sign character, which is what
                    the accessible name resolved to — so naming the button here is
                    a gain, not a swap. */}
                <button
                  type="button"
                  className="text-danger hover:bg-contrast flex rounded px-2 py-1"
                  title={t('ganttRemoveTask')}
                  aria-label={t('ganttRemoveTaskNumber', { number: index + 1 })}
                  onClick={() => removeTask(index)}
                >
                  <Icon type="close" size="small" />
                </button>
              </div>
            ))}
          </div>
          <button
            type="button"
            className="border-border hover:bg-contrast self-start rounded border px-2 py-1 text-xs"
            onClick={addTask}
          >
            {t('ganttAddTask')}
          </button>
        </div>
      ) : null}

      <div className="p-2">
        {svg ? (
          // `themed`, not transparent: a gantt chart's own alternating section
          // bands ARE a background, so the box has to agree with them or the
          // bands end at the chart's edge over a differently-coloured page.
          // The colour is the app's surface, resolved the same way the Mermaid
          // block resolves its own.
          <ObjectFrame
            {...chart}
            className="overflow-hidden"
            contentClassName="max-w-full"
            contentWidth={parseSvgNaturalSize(svg)?.width}
          >
            <MermaidSvgViewport
              fitMode={chart.layout?.fit === 'content' ? 'fitBoth' : 'fitWidth'}
              heightOverride={chart.layout?.height}
              svg={svg}
              background="themed"
              backgroundColor={resolveMermaidSurfaceColor('themed', 'app', appTheme)}
            />
          </ObjectFrame>
        ) : (
          !error && (
            <div className="text-passive-1 text-sm" data-srn-print-exclude="true">
              {t('ganttEmpty')}
            </div>
          )
        )}
        {error ? (
          <div className="text-danger mt-1 text-xs" data-srn-print-exclude="true">
            <MermaidFlowDiagnosticMessage
              diagnostic={{ reason: t('mermaidBlockRenderFailed'), details: [error] }}
              alert
            />
          </div>
        ) : null}
      </div>

      {/* WHERE MERMAID MEASURES — the same element the Mermaid block renders,
          for the same reason. A gantt chart's task names go through
          `calculateTextDimensions`, which measures in a throwaway `<svg>` of
          its own under `document.body` whatever is passed here; what this does
          change is the width the renderer sizes the chart from, which becomes
          the block's instead of the window's. See
          readMermaidMeasurementContainer. */}
      <div
        ref={measureRef}
        data-mermaid-measure-host="true"
        aria-hidden="true"
        data-srn-print-exclude="true"
        className="pointer-events-none invisible h-0 w-full"
      />
    </div>
  )
}

export type SerializedGanttChartNode = Spread<{ data: GanttChartData }, SerializedLexicalNode>

export class GanttChartNode extends DecoratorNode<React.JSX.Element> {
  __data: GanttChartData

  static getType(): string {
    return 'gantt-chart'
  }

  static clone(node: GanttChartNode): GanttChartNode {
    return new GanttChartNode(node.__data, node.__key)
  }

  constructor(data: GanttChartData, key?: NodeKey) {
    super(key)
    this.__data = data
  }

  static importJSON(serializedNode: SerializedGanttChartNode): GanttChartNode {
    return $createGanttChartNode(normalize(serializedNode.data))
  }

  exportJSON(): SerializedGanttChartNode {
    return { type: 'gantt-chart', version: 1, data: this.__data }
  }

  createDOM(): HTMLElement {
    const div = document.createElement('div')
    div.style.display = 'contents'
    return div
  }

  updateDOM(): false {
    return false
  }

  getData(): GanttChartData {
    return this.getLatest().__data
  }

  setData(data: GanttChartData): void {
    this.getWritable().__data = data
  }

  getTextContent(): string {
    const t = getExportTranslator('editor')
    const labels = t
      ? {
          defaultTitle: t('ganttStarterTitle', { defaultValue: englishGanttCopy.ganttStarterTitle }),
          untitledTaskName: (number: number) => t('ganttTaskRow', { number }),
        }
      : undefined
    return '```mermaid\n' + buildGanttSource(this.getData(), labels) + '\n```'
  }

  isInline(): false {
    return false
  }

  decorate(_editor: LexicalEditor, _config: EditorConfig): React.JSX.Element {
    return <GanttChartComponent data={this.__data} nodeKey={this.getKey()} />
  }
}

export function $createGanttChartNode(data: GanttChartData = createGanttChartStarter()): GanttChartNode {
  return new GanttChartNode(cloneData(data))
}

export function $isGanttChartNode(node: LexicalNode | null | undefined): node is GanttChartNode {
  return node instanceof GanttChartNode
}
