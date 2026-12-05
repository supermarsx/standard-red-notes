import * as React from 'react'
import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import mermaidUi from '@/Internationalization/Resources/en/mermaidUi'
import Icon from '@/Components/Icon/Icon'
import { MermaidWidthSection } from './MermaidBlockControls'
import {
  keepEditorFocus as keepFocus,
  MERMAID_GROUP_CLASS as GROUP_CLASS,
  MERMAID_SELECT_CLASS as SELECT_CLASS,
  mermaidSegmentClass as segmentClass,
} from './MermaidControlStyles'
import { MermaidCustomiseButton, MermaidEffectiveThemeSelect, type MermaidStyleEdit } from './MermaidCustomisePanel'
import {
  addMermaidFlowLink,
  addMermaidFlowNode,
  MERMAID_FLOW_DIRECTIONS,
  nextMermaidFlowId,
  setMermaidFlowDirection,
  type MermaidFlowDirection,
} from './MermaidFlowEdits'
import { detectMermaidDiagramType, MERMAID_DIAGRAM_TYPE_LABELS } from './MermaidGraphBuilder'
import { mermaidDiagramKind } from './mermaidUiCopy'
import type { MermaidFlowEdit } from './MermaidOracle'
import { useMermaidFlowBuilder } from './useMermaidFlowBuilder'
import {
  MERMAID_ALIGNMENTS,
  MERMAID_BACKGROUNDS,
  MERMAID_FIT_MODES,
  MERMAID_MAX_HEIGHT_NONE,
  MERMAID_VIEW_MODES,
  MermaidAlignment,
  MermaidBackground,
  MermaidFitMode,
  MermaidMaxHeight,
  MermaidSettings,
  MermaidViewMode,
  MAX_MERMAID_MAX_HEIGHT_PX,
  MIN_MERMAID_MAX_HEIGHT_PX,
  normalizeMermaidMaxHeight,
} from './MermaidSettings'
import { type MermaidConfigRefusal } from './MermaidSourceConfig'

/**
 * Standard Red Notes — the Mermaid diagram's configuration controls.
 *
 * Each control is ONE exported component, and the surface that exposes mermaid
 * configuration mounts those same components:
 *
 *   - the editor toolbar's dedicated "Mermaid" contextual section — the clusters
 *     directly inside its captioned segments, plus this same panel with
 *     `variant: 'panel'` inside its settings popover (ToolbarPlugin).
 *
 * `variant: 'bar'` is the OTHER arrangement, the one the chart container used to
 * mount on its own top bar. t119 unmounted that surface — the user asked not to
 * be offered the same controls twice — and this file deliberately kept it: the
 * control LIST is the single ordered `mermaidSettingsControls` either way, both
 * arrangements are still built and still tested, so restoring the chart surface,
 * or a chosen subset of it, is a matter of mounting this component again. What
 * must never come back is a second, hand-written copy of a control.
 *
 * Mirrored, never forked. There is no per-surface copy of a control's markup, its
 * labels or its write rule: the labels come from MermaidSettings.ts, the write is
 * the caller's `onChange`, and the panel itself is assembled from the very same
 * exported clusters the toolbar's inline segments use.
 *
 * Pure: state arrives as props, every change leaves as a callback. Nothing here
 * touches the editor, the application or a preference store, so the whole render
 * path is exercisable directly in jsdom (the `ChecklistSubsection` model).
 *
 * The WIDTH control is not reimplemented: it delegates to the existing
 * `MermaidWidthSection`, so the width field, its presets and its validation keep
 * exactly one implementation.
 */

/** Alignment glyph names, mapped explicitly so no unmapped icon name can leak. */
const FLOW_DIRECTION_KEYS = {
  TD: 'mermaidFlowTopToBottom',
  TB: 'mermaidFlowTopToBottom',
  BT: 'mermaidFlowBottomToTop',
  LR: 'mermaidFlowLeftToRight',
  RL: 'mermaidFlowRightToLeft',
} as const

const ALIGNMENT_ICONS: Record<MermaidAlignment, 'align-left' | 'align-center' | 'align-right'> = {
  left: 'align-left',
  center: 'align-center',
  right: 'align-right',
}

/** Whether the mermaid SOURCE is shown beside the diagram, and in what form. */
export const MermaidViewModeGroup: React.FunctionComponent<{
  viewMode: MermaidViewMode
  onChange: (next: MermaidViewMode) => void
  compact?: boolean
}> = ({ viewMode, onChange, compact }) => {
  const { t } = useTranslation('editor')
  return compact ? (
    <div role="group" aria-label={t('mermaidUiViewMode')}>
      <select
        className={SELECT_CLASS}
        aria-label={t('mermaidUiSourceView')}
        value={viewMode}
        onChange={(event) => onChange(event.target.value as MermaidViewMode)}
      >
        {MERMAID_VIEW_MODES.map((mode) => (
          <option key={mode} value={mode}>
            {t(`mermaidUiView_${mode}`)}
          </option>
        ))}
      </select>
    </div>
  ) : (
    <div className={GROUP_CLASS} role="group" aria-label={t('mermaidUiViewMode')}>
      {MERMAID_VIEW_MODES.map((mode) => (
        <button
          key={mode}
          type="button"
          className={segmentClass(viewMode === mode)}
          aria-pressed={viewMode === mode}
          onMouseDown={keepFocus}
          onClick={() => onChange(mode)}
        >
          {t(`mermaidUiView_${mode}`)}
        </button>
      ))}
    </div>
  )
}

/** How the diagram is fitted to its container. */
export const MermaidFitModeGroup: React.FunctionComponent<{
  fitMode: MermaidFitMode
  onChange: (next: MermaidFitMode) => void
  compact?: boolean
}> = ({ fitMode, onChange, compact }) => {
  const { t } = useTranslation('editor')
  return compact ? (
    <div role="group" aria-label={t('mermaidUiFitMode')}>
      <select
        className={SELECT_CLASS}
        aria-label={t('mermaidUiFitMode')}
        value={fitMode}
        onChange={(event) => onChange(event.target.value as MermaidFitMode)}
      >
        {MERMAID_FIT_MODES.map((mode) => (
          <option key={mode} value={mode}>
            {t(`mermaidUiFit_${mode}`)}
          </option>
        ))}
      </select>
    </div>
  ) : (
    <div className={GROUP_CLASS} role="group" aria-label={t('mermaidUiFitMode')}>
      {MERMAID_FIT_MODES.map((mode) => (
        <button
          key={mode}
          type="button"
          className={segmentClass(fitMode === mode)}
          aria-pressed={fitMode === mode}
          title={t(`mermaidUiFit_${mode}`)}
          onMouseDown={keepFocus}
          onClick={() => onChange(mode)}
        >
          {t(`mermaidUiFit_${mode}`)}
        </button>
      ))}
    </div>
  )
}

/** Where a block narrower than the note column sits within it. */
export const MermaidAlignmentGroup: React.FunctionComponent<{
  alignment: MermaidAlignment
  onChange: (next: MermaidAlignment) => void
}> = ({ alignment, onChange }) => {
  const { t } = useTranslation('editor')
  return (
    <div className={GROUP_CLASS} role="group" aria-label={t('mermaidUiAlignment')}>
      {MERMAID_ALIGNMENTS.map((candidate) => (
        <button
          key={candidate}
          type="button"
          className={
            'flex px-1.5 py-1 ' + (alignment === candidate ? 'bg-info text-info-contrast' : 'hover:bg-contrast')
          }
          aria-pressed={alignment === candidate}
          aria-label={t(`mermaidUiAlign_${candidate}`)}
          title={t(`mermaidUiAlign_${candidate}`)}
          onMouseDown={keepFocus}
          onClick={() => onChange(candidate)}
        >
          <Icon type={ALIGNMENT_ICONS[candidate]} size="small" />
        </button>
      ))}
    </div>
  )
}

/** How the maximum-height setting is being expressed. */
export type MermaidMaxHeightMode = 'window' | 'none' | 'fixed'

export function mermaidMaxHeightModeOf(maxHeight: MermaidMaxHeight | undefined): MermaidMaxHeightMode {
  if (maxHeight === MERMAID_MAX_HEIGHT_NONE) {
    return 'none'
  }
  return typeof maxHeight === 'number' ? 'fixed' : 'window'
}

/** A fixed maximum to pre-fill with when the user switches to "Fixed". */
export const SUGGESTED_FIXED_MERMAID_MAX_HEIGHT_PX = 600

/**
 * The ceiling on the preview box's height — the configurable maximum that
 * replaced the hardcoded 480. "Follow window" is the default; "No limit" is what
 * makes a width-fit span the container at any aspect ratio.
 */
export const MermaidMaxHeightControl: React.FunctionComponent<{
  maxHeight: MermaidMaxHeight | undefined
  onChange: (next: MermaidMaxHeight | undefined) => void
}> = ({ maxHeight, onChange }) => {
  const { t } = useTranslation('editor')
  const mode = mermaidMaxHeightModeOf(maxHeight)
  const setMode = useCallback(
    (next: MermaidMaxHeightMode) => {
      if (next === 'none') {
        onChange(MERMAID_MAX_HEIGHT_NONE)
      } else if (next === 'fixed') {
        onChange(SUGGESTED_FIXED_MERMAID_MAX_HEIGHT_PX)
      } else {
        onChange(undefined)
      }
    },
    [onChange],
  )

  return (
    <div className="flex items-center gap-1">
      <select
        className={SELECT_CLASS}
        value={mode}
        aria-label={t('mermaidUiMaxHeightField')}
        onChange={(event) => setMode(event.target.value as MermaidMaxHeightMode)}
      >
        {(['window', 'none', 'fixed'] as MermaidMaxHeightMode[]).map((candidate) => (
          <option key={candidate} value={candidate}>
            {t(`mermaidUiMaxHeight_${candidate}`)}
          </option>
        ))}
      </select>
      {mode === 'fixed' ? (
        <input
          type="number"
          className="border-border bg-default text-foreground focus:border-info w-20 rounded border px-1 py-0.5 outline-none"
          min={MIN_MERMAID_MAX_HEIGHT_PX}
          max={MAX_MERMAID_MAX_HEIGHT_PX}
          step={20}
          value={typeof maxHeight === 'number' ? maxHeight : SUGGESTED_FIXED_MERMAID_MAX_HEIGHT_PX}
          aria-label={t('mermaidUiMaxHeightPixels')}
          onChange={(event) => {
            const parsed = normalizeMermaidMaxHeight(event.target.value)
            if (parsed !== undefined) {
              onChange(parsed)
            }
          }}
        />
      ) : null}
    </div>
  )
}

/**
 * Whether the preview box paints a surface behind the diagram.
 *
 * A SELECT over `MERMAID_BACKGROUNDS`, not a toggle. It used to be a two-state
 * button that flipped `themed`/`transparent`, which was a latent bug the moment
 * the setting grew a third value: from `auto` the toggle could reach the other
 * two and never return, so the default was a value the control could not
 * express. Rendering the shared list means a value added there appears here
 * untouched, and every value is reachable from every value in one action —
 * which a cycle button would not give either.
 *
 * The labels come from `MERMAID_BACKGROUND_LABELS`, as before: this file owns no
 * vocabulary of its own.
 */
export const MermaidBackgroundSelect: React.FunctionComponent<{
  background: MermaidBackground
  onChange: (next: MermaidBackground) => void
}> = ({ background, onChange }) => {
  const { t } = useTranslation('editor')
  return (
    <select
      className={SELECT_CLASS}
      value={background}
      aria-label={t('mermaidUiBackgroundField')}
      title={t('mermaidUiBackgroundHelp')}
      onChange={(event) => onChange(event.target.value as MermaidBackground)}
    >
      {MERMAID_BACKGROUNDS.map((candidate) => (
        <option key={candidate} value={candidate}>
          {t(`mermaidUiBackground_${candidate}`)}
        </option>
      ))}
    </select>
  )
}

/** Wheel-zoom / drag-pan / pinch, and the zoom cluster over the diagram. */
export const MermaidZoomPanToggle: React.FunctionComponent<{
  zoomPan: boolean
  onChange: (next: boolean) => void
}> = ({ zoomPan, onChange }) => {
  const { t } = useTranslation('editor')
  return (
    <button
      type="button"
      className={
        'border-border rounded border px-1.5 py-0.5 text-xs ' +
        (zoomPan ? 'bg-info text-info-contrast' : 'hover:bg-contrast')
      }
      aria-pressed={zoomPan}
      aria-label={t('mermaidUiPanZoomField')}
      onMouseDown={keepFocus}
      onClick={() => onChange(!zoomPan)}
      title={t('mermaidUiPanZoomHelp')}
    >
      {t(zoomPan ? 'common:on' : 'common:off')}
    </button>
  )
}

/**
 * THE BUILD ACTIONS — the operator asked to build a diagram visually "using the
 * editor bar", so adding a node, adding a link and setting the direction are
 * ribbon controls, not controls buried inside the chart.
 *
 * It is a cluster like every other one here: state in, callback out, no editor
 * and no Lexical. The mermaid SOURCE is the state, and the whole write is
 * `analyze -> mutate the model -> regenerate`, which is the same pure pipeline
 * the chart's own builder pane runs. There is no second code path that could
 * emit different source.
 *
 * It DEGRADES VISIBLY rather than silently: when the source is not a flowchart
 * the builder can model, every action is disabled and says why in its tooltip.
 * An enabled "+ Node" over a sequence diagram is how a diagram gets destroyed in
 * one click.
 */
export const MermaidBuildActions: React.FunctionComponent<{
  compact?: boolean
  code: string
  onCodeChange: (next: string) => void
  viewMode: MermaidViewMode
  onViewModeChange: (next: MermaidViewMode) => void
}> = ({ code, onCodeChange, viewMode, onViewModeChange, compact }) => {
  const { t, i18n } = useTranslation('editor')
  const { inspection, editing, error, edit } = useMermaidFlowBuilder(code, onCodeChange)
  const reading = inspection?.reading
  const disabled = editing || !inspection?.ok
  const diagramType = detectMermaidDiagramType(code)
  const isEnglish = i18n.language?.startsWith('en')
  const blockedReason =
    inspection?.ok === false
      ? diagramType === 'flowchart'
        ? isEnglish
          ? inspection.reason
          : t('mermaidFlowBlocked')
        : isEnglish
          ? `Open this ${MERMAID_DIAGRAM_TYPE_LABELS[diagramType] ?? 'diagram'} in the source editor.`
          : `${mermaidDiagramKind(diagramType, t)}. ${t('mermaidFlowUseSource')}`
      : undefined
  const apply = async (operation: MermaidFlowEdit) => {
    if ((await edit(operation)) && viewMode !== 'graphical') {
      onViewModeChange('graphical')
    }
  }

  return (
    <div
      className={compact ? 'super-mermaid-build-actions' : 'flex items-center gap-1'}
      data-mermaid-build-actions="true"
    >
      <button
        type="button"
        className="border-border hover:bg-contrast rounded border px-1.5 py-0.5 text-xs disabled:opacity-50"
        onMouseDown={keepFocus}
        onClick={() => {
          if (reading) {
            void apply(addMermaidFlowNode({ label: nextMermaidFlowId(reading) }))
          }
        }}
        disabled={disabled}
        title={blockedReason ?? t('mermaidUiAddNode')}
        aria-label={t('mermaidUiAddNode')}
      >
        <span className="flex items-center gap-1">
          <Icon type="add" size="small" />
          {t('mermaidUiNode')}
        </span>
      </button>
      <button
        type="button"
        className="border-border hover:bg-contrast rounded border px-1.5 py-0.5 text-xs disabled:opacity-50"
        onMouseDown={keepFocus}
        onClick={() => {
          const nodes = reading?.nodes ?? []
          const last = nodes[nodes.length - 1]
          if (last) {
            void apply(addMermaidFlowLink((nodes[nodes.length - 2] ?? last).id, last.id))
          }
        }}
        disabled={disabled || !reading?.nodes.length}
        title={blockedReason ?? t('mermaidUiLinkRecent')}
        aria-label={t('mermaidUiAddLink')}
      >
        <span className="flex items-center gap-1">
          <Icon type="link" size="small" />
          {t('link')}
        </span>
      </button>
      <select
        className={SELECT_CLASS}
        value={reading?.direction ?? 'TD'}
        disabled={disabled}
        aria-label={t('mermaidFlowDirection')}
        title={blockedReason ?? t('mermaidFlowDirection')}
        onChange={(event) => {
          const direction = event.target.value as MermaidFlowDirection
          void apply(setMermaidFlowDirection(direction))
        }}
      >
        {MERMAID_FLOW_DIRECTIONS.map((direction) => (
          <option key={direction} value={direction}>
            {t(FLOW_DIRECTION_KEYS[direction])}
          </option>
        ))}
      </select>
      {error && (
        <span role="alert" className="text-danger text-xs">
          {isEnglish ? error : t('mermaidUiBuildFailed')}
        </span>
      )}
    </div>
  )
}

export type MermaidSettingsPanelProps = {
  /** Stack ribbon commands; settings popovers retain their full controls. */
  compact?: boolean
  /** Arrangement only — never which controls exist. */
  variant: 'bar' | 'panel'
  /** The node's resolved settings. */
  settings: MermaidSettings
  /** Applies a partial change to the node. */
  onSettingsChange: (patch: Partial<MermaidSettings>) => void
  /** The split-pane view mode, i.e. whether the source is shown. */
  viewMode: MermaidViewMode
  onViewModeChange: (next: MermaidViewMode) => void
  /**
   * The diagram's mermaid SOURCE, and the one way to change it. The build
   * actions need it: "add a node" is a change to the source, and routing it
   * through the same props object keeps the ribbon from growing its own write
   * path into the node.
   */
  code: string
  onCodeChange: (next: string) => void
  /**
   * A change to the diagram's STYLE: its new text and the block's theme, which
   * the caller must write in ONE editor update. A theme chosen here goes into
   * the diagram's own text and the block's stored theme follows it; two updates
   * would be two undo steps with a contradiction between them.
   */
  onStyleEdit: (edit: MermaidStyleEdit) => void
  /** Whether the Customise panel is open — its button then shows as pressed. */
  customiseOpen: boolean
  /**
   * Open the Customise panel, or close it when its own button is pressed again.
   * `anchor` is that button. A request with a `notice` and no anchor is a theme
   * choice that could not be written: the panel is where the reason has room.
   */
  onCustomise: (request: { anchor?: HTMLElement; notice?: MermaidConfigRefusal }) => void
  /** The Customise button's own element, for a caller that anchors a popover to it. */
  customiseButtonRef?: React.Ref<HTMLButtonElement>
  /** The block's stored width, already normalized, or undefined for "fit". */
  width: string | undefined
  onWidthChange: (next: string | undefined) => void
  /** The stored preview-box height (px), or undefined for "auto-fit". */
  height: number | undefined
  onHeightChange: (next: number | undefined) => void
  /**
   * Whether the width strip renders. The mount point decides; the toolbar surface
   * passes true, because reaching the Mermaid section already requires a selected
   * diagram. (It is a prop at all because the chart surface used to gate it on its
   * own selection state.)
   */
  showWidth: boolean
}

/**
 * THE control set, in order. Shared by both variants, so neither can be missing
 * one. Exported so the toolbar's captioned segments can be built from the exact
 * same list rather than a second hand-written one.
 */
export function mermaidSettingsControls(
  props: MermaidSettingsPanelProps,
  translate: (key: keyof typeof mermaidUi) => string = (key) => mermaidUi[key],
): {
  key: string
  caption: string
  node: React.ReactNode
}[] {
  const { settings, onSettingsChange, viewMode, onViewModeChange, code, onCodeChange } = props
  return [
    {
      key: 'source',
      caption: translate('mermaidUiSource'),
      node: <MermaidViewModeGroup viewMode={viewMode} onChange={onViewModeChange} compact={props.compact} />,
    },
    {
      key: 'builder',
      caption: translate('mermaidUiBuild'),
      node: (
        <MermaidBuildActions
          compact={props.compact}
          code={code}
          onCodeChange={onCodeChange}
          viewMode={viewMode}
          onViewModeChange={onViewModeChange}
        />
      ),
    },
    {
      key: 'fit',
      caption: translate('mermaidUiFit'),
      node: (
        <MermaidFitModeGroup
          fitMode={settings.fitMode}
          onChange={(fitMode) => onSettingsChange({ fitMode })}
          compact={props.compact}
        />
      ),
    },
    {
      key: 'maxHeight',
      caption: translate('mermaidUiMaxHeight'),
      node: (
        <MermaidMaxHeightControl
          maxHeight={settings.maxHeight}
          onChange={(maxHeight) => onSettingsChange({ maxHeight })}
        />
      ),
    },
    {
      key: 'alignment',
      caption: translate('mermaidUiAlign'),
      node: (
        <MermaidAlignmentGroup
          alignment={settings.alignment}
          onChange={(alignment) => onSettingsChange({ alignment })}
        />
      ),
    },
    {
      key: 'theme',
      caption: translate('mermaidUiTheme'),
      // The theme the diagram is DRAWN in — its own text's, when the text names
      // one — and a choice here is written into that text. See
      // MermaidEffectiveThemeSelect.
      node: (
        <MermaidEffectiveThemeSelect
          code={code}
          themeMode={settings.themeMode}
          onApply={props.onStyleEdit}
          onRefused={(notice) => props.onCustomise({ notice })}
        />
      ),
    },
    {
      key: 'background',
      caption: translate('mermaidUiBackground'),
      node: (
        <MermaidBackgroundSelect
          background={settings.background}
          onChange={(background) => onSettingsChange({ background })}
        />
      ),
    },
    {
      // The door to everything else about the diagram's look: presets, mermaid's
      // eleven themes, the hand-drawn look, text size, spacing, line style. One
      // entry in THIS list, so the settings popover holds it without being told
      // and the ribbon shows it by naming its key.
      key: 'customise',
      caption: translate('mermaidUiCustomise'),
      node: (
        <MermaidCustomiseButton
          open={props.customiseOpen}
          onToggle={(anchor) => props.onCustomise({ anchor })}
          buttonRef={props.customiseButtonRef}
        />
      ),
    },
    {
      key: 'zoomPan',
      caption: translate('mermaidUiPanZoom'),
      node: <MermaidZoomPanToggle zoomPan={settings.zoomPan} onChange={(zoomPan) => onSettingsChange({ zoomPan })} />,
    },
  ]
}

export const MermaidSettingsPanel: React.FunctionComponent<MermaidSettingsPanelProps> = (props) => {
  const { variant, width, onWidthChange, height, onHeightChange, showWidth } = props
  const { t } = useTranslation('editor')
  const controls = mermaidSettingsControls(props, t)

  const widthSection = (
    <MermaidWidthSection
      visible={showWidth}
      width={width}
      onWidthChange={onWidthChange}
      height={height}
      onHeightChange={onHeightChange}
    />
  )

  if (variant === 'bar') {
    return (
      <div data-mermaid-settings="bar" onClick={(event) => event.stopPropagation()}>
        <div className="text-passive-1 flex flex-wrap items-center gap-2 text-xs">
          {controls.map((control) => (
            <label key={control.key} className="flex items-center gap-1">
              {control.caption}
              {control.node}
            </label>
          ))}
        </div>
        {widthSection}
      </div>
    )
  }

  return (
    <div className="text-xs" data-mermaid-settings="panel" onClick={(event) => event.stopPropagation()}>
      {controls.map((control) => (
        <div key={control.key} className="mt-2 flex items-center justify-between gap-2 first:mt-0">
          <span className="text-passive-1">{control.caption}</span>
          {control.node}
        </div>
      ))}
      <div className="mt-2">{widthSection}</div>
    </div>
  )
}
