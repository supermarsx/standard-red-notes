import * as React from 'react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import {
  $getNodeByKey,
  CLICK_COMMAND,
  COMMAND_PRIORITY_LOW,
  DecoratorNode,
  DOMExportOutput,
  EditorConfig,
  LexicalEditor,
  LexicalNode,
  NodeKey,
  SerializedLexicalNode,
  Spread,
} from 'lexical'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { useLexicalEditable } from '@lexical/react/useLexicalEditable'
import { useLexicalNodeSelection } from '@lexical/react/useLexicalNodeSelection'
import Icon from '@/Components/Icon/Icon'
import { getTemplateSource, MERMAID_TEMPLATES, templateReplacesUserWork } from './MermaidGraphBuilder'
const GraphicalBuilder = React.lazy(() => import('./MermaidGraphicalBuilder'))
import { useMermaidTable } from './useMermaidTable'
import { MermaidTableLink, validTableLink } from './MermaidTableSource'
import MermaidTemplateGallery from './MermaidTemplateGallery'
import MermaidSvgViewport from './MermaidSvgViewport'
import { MermaidFlowDiagnosticMessage } from './MermaidFlowDiagnosticMessage'
import { MermaidResizeHandle } from './MermaidBlockControls'
import { MermaidWidthUnit, normalizeMermaidHeight, normalizeMermaidWidth, parseMermaidWidth } from './MermaidWidth'
import {
  DEFAULT_MERMAID_THEME_MODE,
  DEFAULT_MERMAID_VIEW_MODE,
  mermaidAlignmentStyle,
  type MermaidAppTheme,
  type MermaidLibraryTheme,
  MermaidMaxHeight,
  MERMAID_RENDER_ID_PREFIX,
  type MermaidRenderTheme,
  MermaidSettings,
  MermaidThemeMode,
  MermaidViewMode,
  migrateMermaidFitMode,
  migrateMermaidThemeMode,
  normalizeMermaidViewMode,
  resolveMermaidDrawnTheme,
  resolveMermaidMaxHeightPx,
  resolveMermaidRenderTheme,
  resolveMermaidSettings,
  resolveMermaidSurfaceColor,
} from './MermaidSettings'
import {
  readMermaidMeasurementContainer,
  useFontFacesLoadedToken,
  useMermaidAppTheme,
  useMermaidLabelFontFamily,
} from './MermaidAppTheme'
import MermaidCodePane from './MermaidCodePane'
import { renderMermaidDiagram } from './MermaidRuntime'
import { MermaidCollaboration } from './MermaidCollaboration'
import { useMermaidSourceHighlightingEnabled } from './MermaidSourceHighlightPreference'

const DEFAULT_MERMAID = 'graph TD\n  A[Start] --> B{Decision}\n  B -->|Yes| C[OK]\n  B -->|No| D[Rethink]'

/**
 * 1: code only. 2: + theme/viewMode. 3: + width/height (t113). 4: + the shared
 * settings set — fit mode, maximum height, alignment, background, pan/zoom — and
 * `theme` widened to accept `app` (follow the application's own light/dark
 * theme). See MermaidSettings.ts, which owns every one of those.
 *
 * 5 adds NO field. It exists only to date the `fitMode` default: version 4 wrote
 * `fitWidth` into every note whether or not the user chose it, so `fitWidth` at
 * version 4 cannot be read as a preference and `migrateMermaidFitMode` resolves
 * it to the `fitBoth` default. From 5 on, the stored value is a real choice.
 * Bumping the number IS the fix for already-saved diagrams; without it they keep
 * rendering at 247% whatever the default says.
 */
export const MERMAID_VERSION = 5

/** Debounce delay (ms) before re-rendering the preview while typing. */
const RENDER_DEBOUNCE_MS = 400

/**
 * Elements inside the block that own their own clicks. A click on one of these
 * must not be turned into a block selection, or the focus the user just asked
 * for would be taken away again.
 */
const INTERACTIVE_IN_BLOCK =
  'input, textarea, select, button, a, label, [data-mermaid-width-section="true"], [data-mermaid-settings]'

let renderSeq = 0

function MermaidComponent({
  code,
  tableLink,
  settings,
  viewMode,
  width,
  height,
  nodeKey,
}: {
  code: string
  tableLink?: MermaidTableLink
  settings: MermaidSettings
  viewMode: MermaidViewMode
  width: string | undefined
  height: number | undefined
  nodeKey: NodeKey
}): React.JSX.Element {
  const [editor] = useLexicalComposerContext()
  const { t } = useTranslation('editor')
  // Local draft so typing in the textarea stays snappy; committed to the node
  // (and debounce-rendered) as it changes.
  const [draft, setDraft] = useState(code)
  const isEditable = useLexicalEditable()
  const { preview, controls, tracePoint, grid } = useMermaidTable(
    editor,
    nodeKey,
    draft,
    tableLink,
    isEditable,
    (link) => {
      editor.update(() => {
        const node = $getNodeByKey(nodeKey)
        if ($isMermaidNode(node)) {
          node.setTableLink(link)
        }
      })
    },
  )
  const [svg, setSvg] = useState<string>('')
  // The theme THAT svg was drawn in, when the diagram's own text chose one over
  // the block's. Set with the svg and only with it, so the page painted behind
  // the diagram always belongs to the picture on screen — including the last
  // good one, kept while a newer source fails.
  const [ownTheme, setOwnTheme] = useState<MermaidLibraryTheme | undefined>(undefined)
  // …and the page that text gave its theme, when it gave it one. Set with the
  // theme, for the same reason.
  const [ownSurface, setOwnSurface] = useState<string | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)
  // Incremented to force a re-render even when the source/theme are unchanged
  // (the Reload button).
  const [reloadToken, setReloadToken] = useState(0)
  // Guards against a late async render overwriting a newer one.
  const renderTokenRef = useRef(0)
  // The block's own element. Declared here rather than beside the selection
  // gating below because the render needs it: the font a label will be DRAWN in
  // is read off this element and handed to mermaid, so that the font it
  // MEASURES in is the same one. See useMermaidLabelFontFamily.
  const blockRef = useRef<HTMLDivElement>(null)
  // The element mermaid MEASURES in. A child of the block, so its inherited
  // text context is the one the SVG is drawn in; handed to `mermaid.render` as
  // its third argument so the reserved slot and the drawn label cannot be
  // computed under two different cascades. See readMermaidMeasurementContainer.
  const measureRef = useRef<HTMLDivElement>(null)

  // Keep the draft in sync when the node's code changes from the outside
  // (e.g. undo/redo, collaborative edits).
  useEffect(() => {
    setDraft(code)
  }, [code])

  // THE concrete font stack handed to mermaid, kept live: switching the Editor
  // Font preference re-renders the diagram, because the SVG now carries a
  // concrete family of its own instead of deferring to its parent.
  const labelFontFamily = useMermaidLabelFontFamily(blockRef)
  // A font face FINISHING loading. The family name does not change across a
  // `display: swap`, so only this can tell the diagram it was measured in the
  // fallback's metrics and is now being drawn in the webfont's.
  const fontFacesToken = useFontFacesLoadedToken()

  const render = useCallback(
    async (source: string, activeTheme: MermaidRenderTheme, fontFamily: string) => {
      const token = ++renderTokenRef.current
      const trimmed = source.trim()
      if (!trimmed) {
        setSvg('')
        setOwnTheme(undefined)
        setOwnSurface(undefined)
        setError(null)
        return
      }
      try {
        // The prefix is what the reduced-motion exception in
        // stylesheets/_animation.scss recognises a measuring `<svg>` by.
        const id = `${MERMAID_RENDER_ID_PREFIX}${nodeKey}-${renderSeq++}`
        // Measure where the diagram is drawn. `undefined` means mermaid's
        // `document.body` path, which is all there is when the block has no
        // layout (a collapsed foldable, a hidden pane).
        const measureIn = readMermaidMeasurementContainer(measureRef.current)
        // Through the shared runtime, never `mermaid.initialize` here: mermaid's
        // configuration is global, and MermaidRuntime.ts is what stops one
        // diagram's settings — or one diagram's error — reaching the next.
        const rendered = await renderMermaidDiagram({
          id,
          text: trimmed,
          theme: activeTheme,
          fontFamily,
          measureIn,
        })
        // Drop the result if a newer render started in the meantime.
        if (token !== renderTokenRef.current) {
          return
        }
        setSvg(rendered.svg)
        setOwnTheme(rendered.ownTheme)
        setOwnSurface(rendered.ownSurface)
        setError(null)
      } catch (e) {
        if (token !== renderTokenRef.current) {
          return
        }
        // Keep the last good diagram; show the error inline so a bad keystroke
        // never crashes the editor.
        setError(e instanceof Error ? e.message : String(e))
      }
    },
    [nodeKey],
  )

  // The APPLICATION's live theme — its polarity AND its palette — which is what
  // the default `app` theme mode follows. The subscription (a stylesheet
  // finishing load, `<head>` gaining or losing one, an inline-style palette, the
  // OS preference) lives in MermaidAppTheme.ts, whose header says why each of
  // those is needed and which one the previous observer was missing.
  const appTheme: MermaidAppTheme = useMermaidAppTheme()
  // The global preference, read live. Tolerates a missing ApplicationProvider,
  // which is the PUBLIC share page — see MermaidSourceHighlightPreference.ts.
  const highlightSource = useMermaidSourceHighlightingEnabled()

  const activeTheme = resolveMermaidRenderTheme(settings.themeMode, appTheme)
  // The identity of what reaches mermaid, so the render effect below re-runs on a
  // palette change and ONLY on one. `activeTheme` is a fresh object every
  // render, so it cannot be a dependency itself.
  const activeThemeKey = JSON.stringify(activeTheme)

  // Debounced render whenever the draft, resolved theme, label font, or reload
  // token changes.
  // THE live-theme path: a theme switch changes `activeThemeKey`, which
  // re-renders the diagram. Mermaid caches nothing across `render()` calls, but
  // this component does — `svg` is held in state and the viewport injects it
  // once per change — so without a new render the old SVG stays on screen with
  // the old theme's colours baked into its own `<style>`.
  //
  // `labelFontFamily` is in here for the same reason, and it is NOT optional:
  // the SVG now carries a concrete font family of its own, so a diagram that is
  // not re-rendered would keep the font it was measured in after the user
  // changed the Editor Font — which `inherit` used to track for free, at the
  // cost of being measured wrong.
  useEffect(() => {
    const handle = window.setTimeout(() => {
      void render(preview, activeTheme, labelFontFamily)
    }, RENDER_DEBOUNCE_MS)
    return () => window.clearTimeout(handle)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preview, activeThemeKey, labelFontFamily, fontFacesToken, reloadToken, render])

  // Invalidate any in-flight render when the component unmounts.
  useEffect(() => {
    return () => {
      renderTokenRef.current++
    }
  }, [])

  const persistCode = useCallback(
    (next: string) => {
      editor.update(() => {
        const node = $getNodeByKey(nodeKey)
        if ($isMermaidNode(node)) {
          node.setCode(next)
        }
      })
    },
    [editor, nodeKey],
  )

  const onCodeChange = useCallback(
    (next: string) => {
      setDraft(next)
      persistCode(next)
    },
    [persistCode],
  )

  const reload = useCallback(() => {
    setReloadToken((t) => t + 1)
  }, [])

  // --- Selection gating for the size controls -------------------------------
  // The table's own selected-only control (TableCellActionMenuPlugin) renders
  // nothing until the Lexical selection resolves to a table cell. This is the
  // decorator-node spelling of that rule, as RemoteImageComponent does it
  // (RemoteImageComponent.tsx:109-130), with two deliberate differences — see
  // the handler below. (`blockRef` itself is declared with the render state
  // above, because the render reads the label font off that element.)
  const previewRef = useRef<HTMLDivElement>(null)
  const [previewHeight, setPreviewHeight] = useState<number>()
  const [isSelected, setSelected] = useLexicalNodeSelection(nodeKey)

  useEffect(() => {
    return editor.registerCommand<MouseEvent>(
      CLICK_COMMAND,
      (event) => {
        const target = event.target as Element | null
        if (!target || !blockRef.current?.contains(target)) {
          return false
        }
        // (1) A click on one of the block's OWN controls changes no selection.
        // Unlike an image block, this one is full of real form fields — the
        // mermaid source textarea, the theme/template/view selects, the width
        // field — and moving the editor's selection on those clicks would pull
        // focus straight back out of whatever the user just clicked into. That
        // is also why nothing here calls `event.preventDefault()` or
        // `node.selectEnd()`: both would fight the focused field.
        const onOwnControl = typeof target.closest === 'function' && target.closest(INTERACTIVE_IN_BLOCK) !== null
        if (!onOwnControl) {
          // (2) Select, never toggle. The image block toggles, which would make
          // the controls vanish on a second click — exactly while being used.
          // Deferred to a macrotask so this nested update does not run inside
          // the command dispatch that is already updating the editor.
          setTimeout(() => setSelected(true))
        }
        // (3) Consume the click EITHER WAY. Handing it back to Lexical would let
        // its own click handling put a range selection in the editor, which both
        // dismisses these controls while they are being used and moves the caret
        // out of the field just clicked. Because `preventDefault` is never
        // called, the browser still focuses that field natively.
        return true
      },
      COMMAND_PRIORITY_LOW,
    )
  }, [editor, setSelected])

  const onResizeEnd = useCallback(
    (nextWidth: string | undefined, nextHeight: number | undefined) => {
      editor.update(() => {
        const node = $getNodeByKey(nodeKey)
        if ($isMermaidNode(node)) {
          node.setWidth(nextWidth)
          node.setHeight(nextHeight)
        }
      })
    },
    [editor, nodeKey],
  )

  const widthUnit: MermaidWidthUnit = parseMermaidWidth(width)?.unit ?? '%'

  const localTemplateSource = useCallback(
    (id: string) => getTemplateSource(id, (key, fallback) => t(key, { defaultValue: fallback })),
    [t],
  )
  const lastAppliedTemplate = useRef<string | undefined>(undefined)

  // Replace the entire source from the Templates dropdown.
  const applyTemplate = useCallback(
    (templateId: string) => {
      const source = localTemplateSource(templateId)
      if (source == null) {
        return
      }
      lastAppliedTemplate.current = source
      setDraft(source)
      persistCode(source)
    },
    [localTemplateSource, persistCode],
  )

  // The template that has been CHOSEN but not yet applied, because applying it
  // would discard a diagram somebody wrote. A template used to replace the whole
  // source the moment it was picked, with nothing asked — which is what the
  // builder's own "replace" has always refused to do without a second action.
  const [pendingTemplateId, setPendingTemplateId] = useState<string | null>(null)
  const pendingTemplate = MERMAID_TEMPLATES.find((t) => t.id === pendingTemplateId)

  const chooseTemplate = useCallback(
    (templateId: string) => {
      // Asked about the DRAFT, which is what is on screen and what would go.
      const starters = [
        DEFAULT_MERMAID,
        lastAppliedTemplate.current ?? '',
        ...MERMAID_TEMPLATES.map(({ id }) => localTemplateSource(id) ?? ''),
      ]
      if (templateReplacesUserWork(draft, starters)) {
        setPendingTemplateId(templateId)
        return
      }
      setPendingTemplateId(null)
      applyTemplate(templateId)
    },
    [draft, applyTemplate, localTemplateSource],
  )

  const confirmTemplate = useCallback(() => {
    if (pendingTemplateId !== null) {
      applyTemplate(pendingTemplateId)
    }
    setPendingTemplateId(null)
  }, [pendingTemplateId, applyTemplate])

  // --- The Build control ---------------------------------------------------
  // The builder had ONE way in: click the picture, which selects the block,
  // which makes a "Mermaid" tab appear on the editor toolbar, and press
  // "Builder" there. Nothing on the diagram said it existed; somebody typing
  // the diagram's text never selects the block at all (see the click handler
  // above); and a collapsed or floating toolbar hides that tab's commands. So
  // the block carries the door itself.
  //
  // It is a toggle on the SAME stored value the toolbar's Source cluster
  // writes — `viewMode` — so the two are one setting seen twice, not two
  // settings. Closing the builder from here goes back to the mode it was
  // opened from, which is the one thing a bare `viewMode` cannot say.
  //
  // Only in a note that can be edited: the builder is an editing surface, and
  // this button writes to the note. A locked note and the public share page
  // show the diagram and its text.

  const modeBeforeBuilderRef = useRef<MermaidViewMode>(DEFAULT_MERMAID_VIEW_MODE)
  useEffect(() => {
    if (viewMode !== 'graphical') {
      modeBeforeBuilderRef.current = viewMode
    }
  }, [viewMode])
  const toggleBuilder = useCallback(() => {
    const next: MermaidViewMode = viewMode === 'graphical' ? modeBeforeBuilderRef.current : 'graphical'
    editor.update(() => {
      const node = $getNodeByKey(nodeKey)
      if ($isMermaidNode(node)) {
        node.setViewMode(next)
      }
    })
  }, [editor, nodeKey, viewMode])

  const showCode = viewMode === 'split' || viewMode === 'code' || (!!tableLink && viewMode === 'graphical')
  // The BUILDER SHOWS THE DIAGRAM. `graphical` used to be the one mode with no
  // preview at all, so the "visual" builder was a blind form: you edited nodes
  // and links and saw nothing until you switched modes. It is a two-pane layout
  // exactly as `split` is — the editing surface on one side, the live diagram on
  // the other.
  const showPreview = viewMode === 'split' || viewMode === 'preview' || viewMode === 'graphical'
  const showGraphical = !tableLink && viewMode === 'graphical'
  const isTwoPane = viewMode === 'split' || viewMode === 'graphical'

  return (
    <div
      ref={blockRef}
      className="border-border bg-default my-2 rounded border"
      data-mermaid-block="true"
      data-super-widget-layout="canvas"
      // `width` is undefined unless the user set one — fitting is the DEFAULT,
      // not a stored number — and `maxWidth` means a stored pixel width can
      // never make the note scroll horizontally. The alignment margins only bite
      // on a block narrower than the column, which is the only case with slack.
      style={{ width, maxWidth: '100%', ...mermaidAlignmentStyle(settings.alignment) }}
    >
      {/* THE CHART'S OWN TOP BAR — the block's identity, plus the three actions
          on its SOURCE: build it instead of typing it, pick a template,
          re-render. No configuration. Every mermaid
          setting now has exactly ONE home, the editor toolbar's Mermaid section
          (ToolbarPlugin), which appears while the diagram is selected; the user
          asked for it not to be offered twice. The shared control definitions
          (MermaidSettingsPanel, and `mermaidSettingsControls`, which the toolbar
          renders from) are untouched, and its `bar` arrangement is still built
          and still tested — restoring this surface, or a chosen subset of it, is
          a matter of mounting that component again. */}
      <div
        className="border-border text-passive-1 flex flex-wrap items-center justify-between gap-2 border-b px-2 py-1 text-xs"
        data-mermaid-top-bar="true"
      >
        <span className="font-semibold">{t('blockMermaidDiagram')}</span>
        <MermaidCollaboration />
        <div className="flex flex-wrap items-center gap-2">
          {isEditable && !tableLink ? (
            <button
              type="button"
              className={
                'border-border flex items-center gap-1 rounded border px-2 py-0.5 ' +
                (showGraphical ? 'bg-info text-info-contrast' : 'text-foreground hover:bg-contrast')
              }
              data-mermaid-build-toggle="true"
              aria-pressed={showGraphical}
              onClick={toggleBuilder}
              title={t(showGraphical ? 'mermaidBlockCloseBuilder' : 'mermaidBlockOpenBuilder')}
            >
              <Icon type="draw" size="small" />
              {t('mermaidUiBuild')}
            </button>
          ) : null}
          {isEditable && !tableLink && <MermaidTemplateGallery choose={chooseTemplate} />}
          <button
            type="button"
            className="hover:bg-contrast rounded px-2 py-0.5"
            onClick={reload}
            title={t('mermaidBlockReloadHelp')}
          >
            {t('mermaidBlockReload')}
          </button>
        </div>
      </div>

      {controls}
      {!showCode && grid && (
        <details data-srn-print-exclude="true">
          <summary className="cursor-pointer px-2 text-xs">Linked data</summary>
          {grid}
        </details>
      )}
      {/* THE SECOND ACTION a template needs before it replaces somebody's
          diagram. Worded and styled as the builder's own confirmed replace is,
          because it is the same decision. Nothing is changed until "Replace" is
          pressed; "Keep my diagram" only dismisses this. */}
      {pendingTemplate ? (
        <div
          className="border-danger bg-contrast text-foreground flex flex-wrap items-center gap-2 border-b p-2 text-xs"
          data-mermaid-template-confirm="true"
          data-srn-print-exclude="true"
        >
          <span>
            <Trans t={t} i18nKey="mermaidBlockTemplateConfirm" values={{ template: t(pendingTemplate.labelKey) }} />{' '}
            {t('mermaidFlowReplaceHelp')}
          </span>
          <button
            type="button"
            className="border-danger text-danger hover:bg-contrast rounded border px-2 py-0.5"
            onClick={confirmTemplate}
          >
            {t('mermaidBlockReplace')}
          </button>
          <button
            type="button"
            className="border-border hover:bg-contrast rounded border px-2 py-0.5"
            onClick={() => setPendingTemplateId(null)}
          >
            {t('mermaidFlowReplaceCancel')}
          </button>
        </div>
      ) : null}

      {/* `min-w-0` on the row AND on every pane is load-bearing, not tidying.
          Standard Red Notes — bug fix: a flex item's `min-width` defaults to
          `auto`, i.e. it refuses to shrink below its own min-content width. The
          visual builder's form (inputs, selects, labels) has a wide min-content,
          so in `graphical` mode that demand propagated out of this block, up
          through BlocksEditor's `relative min-h-0 flex-grow` flex item — which
          has no `min-w-0` either — and widened the editor's own content box.
          Measured in headless Chrome at a 334px note column: the
          `.ContentEditable__root` grew to 468px and this block to 434px, and
          since `.editor` is `overflow-hidden` those 134px were clipped and
          unreachable. The preview then fitted itself to 201px of a column that
          did not exist. Flooring the panes at zero keeps the whole widget's
          min-content contribution at zero, so no container above it can be
          stretched by what is inside this block. */}
      <div className={'flex min-w-0 ' + (isTwoPane ? 'flex-col md:flex-row' : 'flex-col')}>
        {showGraphical ? (
          <div
            className={
              'border-border flex min-w-0 flex-col border-b md:border-b-0 ' +
              (isTwoPane ? 'md:w-1/2 md:border-e' : 'w-full')
            }
          >
            <React.Suspense
              fallback={
                <div role="status" className="p-3 text-sm">
                  {t('mermaidBlockOpeningBuilder')}
                </div>
              }
            >
              <GraphicalBuilder code={draft} onCodeChange={onCodeChange} />
            </React.Suspense>
          </div>
        ) : null}

        {showCode ? (
          <div className={'flex min-w-0 flex-col ' + (isTwoPane ? 'md:border-border md:w-1/2 md:border-e' : 'w-full')}>
            {/*
              The same `<textarea>` this pane has always been, now with an
              optional highlighted `<pre>` underlay behind it. MermaidCodePane
              owns both layers and the geometry that keeps them identical; the
              editing contract here is unchanged — the same controlled `value`
              and the same `onCodeChange`, so the local draft above still keeps
              typing snappy and native undo, selection, clipboard and IME are
              untouched.

              `highlightSource` is the global preference, read live: toggling it
              in Preferences adds or removes the underlay with no reload and
              without remounting the textarea, so the caret and the undo stack
              survive the switch.
            */}
            {tableLink ? (
              <>
                {grid}
                <details className="px-2 text-xs">
                  <summary className="cursor-pointer">{t('mermaidBlockSource')}</summary>
                  <MermaidCodePane value={preview} highlight={highlightSource} ariaLabel={t('mermaidBlockSource')} />
                </details>
              </>
            ) : (
              <MermaidCodePane
                value={draft}
                onChange={onCodeChange}
                highlight={highlightSource}
                placeholder={t('mermaidBlockSourcePlaceholder')}
                ariaLabel={t('mermaidBlockSource')}
              />
            )}
          </div>
        ) : null}

        {showPreview ? (
          <div className={'min-w-0 p-2 ' + (isTwoPane ? 'md:w-1/2' : 'w-full')}>
            {svg ? (
              // An unpadded wrapper so its measured height IS the preview box's
              // height; the resize handle's live feedback and the persisted
              // `height` then refer to the same box.
              <div
                ref={previewRef}
                data-chart-preview="true"
                onClickCapture={tableLink ? tracePoint : undefined}
                className={
                  tableLink
                    ? '[&_.bar-plot-0_rect]:cursor-pointer [&_.bar-plot-0_rect]:fill-[#d97706] [&_.line-plot-0_path]:stroke-[#d97706] [&_.line-plot-1_path]:stroke-[#0d9488] [&_.pieCircle]:cursor-pointer'
                    : undefined
                }
              >
                <MermaidSvgViewport
                  svg={svg}
                  heightOverride={previewHeight ?? height}
                  fitMode={settings.fitMode}
                  // THE configurable maximum that replaced the hardcoded 480:
                  // resolved from the node's own setting, `null` when the user
                  // chose "No limit", and otherwise a share of the window.
                  maxHeightPx={resolveMermaidMaxHeightPx(
                    settings.maxHeight,
                    typeof window === 'undefined' ? undefined : window.innerHeight,
                  )}
                  zoomPan={settings.zoomPan}
                  background={settings.background}
                  // WHICH surface `themed` paints. Not unconditionally the
                  // app's: a diagram pinned to one of mermaid's own themes does
                  // not follow the app, so painting the app's dark surface
                  // behind a light-pinned chart is the thing that made it
                  // unreadable. See resolveMermaidSurfaceColor. Asked about the
                  // theme the picture was DRAWN in, which is the diagram's own
                  // when its text names one: a Forest diagram inside an
                  // app-themed block needs Forest's page behind it just as a
                  // block pinned to Forest does. And when that text gave its
                  // theme a page of its own, that page, not the theme's stock
                  // one: a `base` diagram with a dark `background` is dark.
                  backgroundColor={resolveMermaidSurfaceColor(
                    settings.background,
                    resolveMermaidDrawnTheme(settings.themeMode, ownTheme),
                    appTheme,
                    ownSurface,
                  )}
                >
                  <MermaidResizeHandle
                    active={isSelected}
                    widthTargetRef={blockRef}
                    heightTargetRef={previewRef}
                    alignment={settings.alignment}
                    onPreviewHeightChange={setPreviewHeight}
                    unit={widthUnit}
                    onResizeEnd={onResizeEnd}
                  />
                </MermaidSvgViewport>
              </div>
            ) : (
              !error && (
                <div className="text-passive-1 text-sm" data-srn-print-exclude="true">
                  {t('mermaidBlockEmpty')}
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
        ) : null}
      </div>

      {/* WHERE MERMAID MEASURES. A child of the block, so every inherited text
          property a label is laid out under here is the one it will be drawn
          under there — the invariant by construction, rather than one property
          at a time. In flow and `h-0`, so it takes the block's own width and no
          vertical space; `invisible` rather than `hidden` or a zero size,
          because `visibility: hidden` is the only one of the three that still
          gives the subtree a full layout to measure (measured in headless
          Chrome: a `width: 0` measuring element turns a working `1280x172`
          gantt into negative rect widths and no viewBox). Mermaid clears it on
          entry and removes its own temporary subtree before returning
          (mermaid.core.mjs:1289, 1374), so it is empty between renders and
          nothing of ours ever lives in it. See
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

export type SerializedMermaidNode = Spread<
  {
    code: string
    tableLink?: MermaidTableLink
    /**
     * The theme MODE. Versions 2-3 stored one of mermaid's own theme names here;
     * version 4 widened it to include `app` (follow the application's theme) and
     * kept the field name.
     *
     * Reading it back is version-gated, and that is the whole of the backward
     * compatibility story: at versions below 4 the field was written as
     * mermaid's light `default` for every diagram the user never configured, so
     * at those versions that one value means "nobody ever asked" and resolves to
     * `app`. Every other name, and `default` from version 4 on, is a deliberate
     * choice and is kept exactly. See `migrateMermaidThemeMode`.
     */
    theme: MermaidThemeMode
    viewMode: MermaidViewMode
    /** Normalized CSS width (`"50%"`, `"420px"`); absent means "fit". */
    width?: string
    /** Preview-box height in px; absent means "auto-fit". */
    height?: number
    /** Version 4 — see MermaidSettings.ts. Absent fields take their defaults. */
    fitMode?: MermaidSettings['fitMode']
    /** A px number, or `"none"`. Absent means "follow the window". */
    maxHeight?: MermaidMaxHeight
    alignment?: MermaidSettings['alignment']
    background?: MermaidSettings['background']
    zoomPan?: boolean
  },
  SerializedLexicalNode
>

/** The version-4 settings a caller may seed, other than the theme mode. */
export type MermaidExtraSettings = Partial<Omit<MermaidSettings, 'themeMode'>>

export class MermaidNode extends DecoratorNode<React.JSX.Element> {
  __code: string
  __tableLink?: MermaidTableLink
  __viewMode: MermaidViewMode
  /**
   * Every configurable setting, already resolved: the ONE place the block's own
   * top bar and the editor toolbar's Mermaid section both read and write. The
   * theme mode lives in here too (it is a setting like any other); the SERIALIZED
   * field keeps its historical name `theme`.
   */
  __settings: MermaidSettings
  /** Normalized CSS width, or undefined for "fit the container". */
  __width: string | undefined
  /** Preview-box height in px, or undefined for "auto-fit". */
  __height: number | undefined

  static getType(): string {
    return 'mermaid'
  }

  static clone(node: MermaidNode): MermaidNode {
    return new MermaidNode(
      node.__code,
      node.__settings.themeMode,
      node.__viewMode,
      node.__width,
      node.__height,
      node.__settings,
      node.__key,
      node.__tableLink,
    )
  }

  constructor(
    code: string,
    themeMode: MermaidThemeMode = DEFAULT_MERMAID_THEME_MODE,
    viewMode: MermaidViewMode = DEFAULT_MERMAID_VIEW_MODE,
    width?: string,
    height?: number,
    settings?: MermaidExtraSettings,
    key?: NodeKey,
    tableLink?: MermaidTableLink,
  ) {
    super(key)
    this.__code = code
    this.__tableLink = validTableLink(tableLink)
    this.__viewMode = viewMode
    // THE single validation point for the settings, for exactly the reason the
    // size has one: every creation path funnels through here, and each field is a
    // SYNCED value an older build or a hand edit may have written. Anything
    // unparseable becomes its default rather than reaching a style attribute or
    // mermaid's own config.
    this.__settings = resolveMermaidSettings({ ...settings, themeMode })
    // THE single validation point for an incoming size, deliberately not
    // duplicated in importJSON: every creation path — $createMermaidNode,
    // clone(), importJSON — funnels through here, and a stored size is a SYNCED
    // value another client, an older build or a hand edit may have written. It
    // is re-parsed and re-clamped, and anything unparseable becomes `undefined`
    // (fit the container) rather than reaching a style attribute. The only other
    // way `__width`/`__height` can change is setWidth/setHeight, which normalize
    // the same way.
    this.__width = normalizeMermaidWidth(width)
    this.__height = normalizeMermaidHeight(height)
  }

  static importJSON(serializedNode: SerializedMermaidNode): MermaidNode {
    // Backward-compatible: old nodes (version 1) stored only `code`; theme and
    // viewMode are absent and fall back to defaults. Some very old serializations
    // may even be a bare string — guard against that too.
    const raw = serializedNode as unknown
    if (typeof raw === 'string') {
      return $createMermaidNode(raw)
    }
    const code = typeof serializedNode.code === 'string' ? serializedNode.code : DEFAULT_MERMAID
    const viewMode = normalizeMermaidViewMode(serializedNode.viewMode) ?? DEFAULT_MERMAID_VIEW_MODE
    // The stored size and settings are handed straight to the constructor, which
    // is the one place that parses and clamps them (see the comment there).
    // Normalizing here as well would be dead code that makes the real guard
    // untestable: with two layers, removing either one changes nothing
    // observable. The theme is passed through unvalidated for the same reason —
    // `resolveMermaidSettings` is what decides whether a stored theme is one it
    // recognizes, and what an unrecognized one falls back to.
    //
    // There are TWO version-gated migrations, and both exist for the same
    // reason: `exportJSON` writes every field unconditionally, so the default of
    // the day is in the note whether or not the user ever opened the control.
    //
    // The first is the theme's:
    // every build before version 4 wrote mermaid's light `default` theme into
    // the note whether or not the user had chosen anything, so an existing
    // diagram could never follow the app. `migrateMermaidThemeMode` turns that
    // one value, at those versions only, into `app`; every deliberate choice —
    // any other name, and `default` at version 4 or later, where `app` was on
    // offer — is handed through unchanged.
    //
    // The second is the fit mode's: version 4 wrote `fitWidth`, which drew a
    // 263x363 flowchart 650px wide and 897px tall in a 668px note column.
    // `migrateMermaidFitMode` turns that one value, at that version only, into
    // the `fitBoth` default; a `fitWidth` stored from version 5 on is a real
    // choice and is kept. See its comment in MermaidSettings.ts.
    return $createMermaidNode(
      code,
      migrateMermaidThemeMode(serializedNode.theme, serializedNode.version) as MermaidThemeMode,
      viewMode,
      serializedNode.width,
      serializedNode.height,
      {
        fitMode: migrateMermaidFitMode(serializedNode.fitMode, serializedNode.version) as MermaidSettings['fitMode'],
        maxHeight: serializedNode.maxHeight,
        alignment: serializedNode.alignment,
        background: serializedNode.background,
        zoomPan: serializedNode.zoomPan,
      },
      serializedNode.tableLink,
    )
  }

  exportJSON(): SerializedMermaidNode {
    return {
      type: 'mermaid',
      version: MERMAID_VERSION,
      code: this.__code,
      ...(this.__tableLink ? { tableLink: { ...this.__tableLink } } : {}),
      theme: this.__settings.themeMode,
      viewMode: this.__viewMode,
      width: this.__width,
      height: this.__height,
      fitMode: this.__settings.fitMode,
      // Written only when the user actually chose one: absent means "follow the
      // window", and writing the resolved pixel number would freeze today's
      // window height into the note.
      maxHeight: this.__settings.maxHeight,
      alignment: this.__settings.alignment,
      background: this.__settings.background,
      zoomPan: this.__settings.zoomPan,
    }
  }

  exportDOM(): DOMExportOutput {
    const element = document.createElement('pre')
    element.setAttribute('data-lexical-mermaid', 'true')
    const codeEl = document.createElement('code')
    codeEl.className = 'language-mermaid'
    codeEl.textContent = this.__code
    element.appendChild(codeEl)
    return { element }
  }

  createDOM(): HTMLElement {
    const div = document.createElement('div')
    div.style.display = 'contents'
    return div
  }

  updateDOM(): false {
    return false
  }

  getCode(): string {
    return this.getLatest().__code
  }

  setTableLink(link?: MermaidTableLink): void {
    this.getWritable().__tableLink = validTableLink(link)
  }

  setCode(code: string): void {
    this.getWritable().__code = code
  }

  /** The theme MODE (`app`, or one of mermaid's own theme names). */
  getTheme(): MermaidThemeMode {
    return this.getLatest().__settings.themeMode
  }

  setTheme(themeMode: MermaidThemeMode): void {
    this.setSettings({ themeMode })
  }

  /** Every setting, resolved. The shape the toolbar section renders from. */
  getSettings(): MermaidSettings {
    return this.getLatest().__settings
  }

  /**
   * Apply a partial settings change. Re-resolves the whole object, so a setter is
   * no more trusted than an import: this is the only other way `__settings` can
   * change, and it normalizes the same way the constructor does.
   */
  setSettings(patch: Partial<MermaidSettings>): void {
    const writable = this.getWritable()
    const merged = { ...writable.__settings, ...patch }
    writable.__settings = resolveMermaidSettings(merged)
  }

  getViewMode(): MermaidViewMode {
    return this.getLatest().__viewMode
  }

  setViewMode(viewMode: MermaidViewMode): void {
    this.getWritable().__viewMode = viewMode
  }

  getWidth(): string | undefined {
    return this.getLatest().__width
  }

  /** Normalizes on write, so `__width` is never a value nothing validated. */
  setWidth(width: string | undefined): void {
    this.getWritable().__width = normalizeMermaidWidth(width)
  }

  getHeight(): number | undefined {
    return this.getLatest().__height
  }

  setHeight(height: number | undefined): void {
    this.getWritable().__height = normalizeMermaidHeight(height)
  }

  getTextContent(): string {
    return '```mermaid\n' + this.__code + '\n```'
  }

  isInline(): false {
    return false
  }

  decorate(_editor: LexicalEditor, _config: EditorConfig): React.JSX.Element {
    return (
      <MermaidComponent
        code={this.__code}
        tableLink={this.__tableLink}
        settings={this.__settings}
        viewMode={this.__viewMode}
        width={this.__width}
        height={this.__height}
        nodeKey={this.getKey()}
      />
    )
  }
}

export function $createMermaidNode(
  code = DEFAULT_MERMAID,
  themeMode: MermaidThemeMode = DEFAULT_MERMAID_THEME_MODE,
  viewMode: MermaidViewMode = DEFAULT_MERMAID_VIEW_MODE,
  width?: string,
  height?: number,
  settings?: MermaidExtraSettings,
  tableLink?: MermaidTableLink,
): MermaidNode {
  return new MermaidNode(code, themeMode, viewMode, width, height, settings, undefined, tableLink)
}

export function $isMermaidNode(node: LexicalNode | null | undefined): node is MermaidNode {
  return node instanceof MermaidNode
}
