import * as React from 'react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { getLocaleDescriptor } from '@/Internationalization/Locales'
import type { MermaidAlignment } from './MermaidSettings'
import {
  formatMermaidWidth,
  MAX_MERMAID_WIDTH_PX,
  MIN_MERMAID_WIDTH_PX,
  MermaidWidthUnit,
  normalizeMermaidHeight,
  parseMermaidWidth,
  widthFromDrag,
} from './MermaidWidth'

/**
 * Standard Red Notes — the Mermaid diagram's size controls.
 *
 * TWO DIFFERENT HOMES since t119. `MermaidWidthSection` is a configuration
 * control, so it now renders only inside the editor toolbar's Mermaid settings
 * popover (through MermaidSettingsPanel), where `visible` is always true because
 * reaching that section already required a selected diagram. `MermaidResizeHandle`
 * is not a control panel but a corner grab point ON the chart, so it stays in the
 * block — and stays gated on the block being the real Lexical selection, which is
 * what `active` carries.
 *
 * SELECTION-GATING, mirroring the table's own selected-only control:
 * `Plugins/TableCellActionMenuPlugin/index.tsx` renders its chevron + action
 * menu only while a table cell is the current Lexical selection
 * (`index.tsx:448-493` reads `$getSelection()` inside an update listener;
 * `index.tsx:551-579` renders nothing at all when it resolves to no cell). The
 * decorator-node spelling of that same rule in this editor is
 * `useLexicalNodeSelection` + `CLICK_COMMAND`
 * (`Plugins/RemoteImagePlugin/RemoteImageComponent.tsx:109-130`), with the
 * resulting flag gating visibility exactly as
 * `Plugins/ImageTools/SuperEmbeddedImage.tsx:122-132` gates the image resizer
 * and toolbar. MermaidNode uses that, and passes the result here as `active`.
 *
 * FOCUS: every button carries `onMouseDown={e => e.preventDefault()}`, the
 * guard `Plugins/ImageTools/ImageToolbar.tsx:70,101,116,137` uses to keep the
 * caret in the editor when a control is clicked. The width FIELD deliberately
 * does not — a text input that refuses focus cannot be typed into — so the
 * guard sits on the buttons only, and the section stops click propagation so a
 * click inside it never re-enters Lexical's own click handling.
 */

const PRESETS = [25, 50, 75, 100]

export type MermaidWidthSectionProps = {
  /** Whether the strip renders at all; the mount point decides. */
  visible: boolean
  /** The node's stored width — already normalized, or undefined for "fit". */
  width: string | undefined
  onWidthChange: (next: string | undefined) => void
  /** The node's stored preview height (px), or undefined for "auto-fit". */
  height: number | undefined
  onHeightChange: (next: number | undefined) => void
}

/**
 * The width/size section of the diagram block. Accepts `50%`, `420px` or a
 * bare `420` (pixels — see MermaidWidth.ts). An unparseable entry is reported
 * on the field and NEVER applied: the block keeps the last good width rather
 * than being handed a string nothing validated.
 */
export function MermaidWidthSection({
  visible,
  width,
  onWidthChange,
  height,
  onHeightChange,
}: MermaidWidthSectionProps): React.JSX.Element | null {
  const { t, i18n } = useTranslation('editor')
  const locale = getLocaleDescriptor(i18n.language).code
  const formatPercent = useMemo(() => new Intl.NumberFormat(locale, { style: 'percent' }).format, [locale])
  const [draft, setDraft] = useState(width ?? '')
  const [invalid, setInvalid] = useState(false)

  // Follow the node when the width changes from the outside (undo/redo, a
  // drag on the handle, a collaborative edit).
  useEffect(() => {
    setDraft(width ?? '')
    setInvalid(false)
  }, [width])

  const commit = useCallback(
    (raw: string) => {
      if (raw.trim() === '') {
        setInvalid(false)
        onWidthChange(undefined)
        return
      }
      const parsed = parseMermaidWidth(raw)
      if (!parsed) {
        // Unparseable: say so, keep the text visible so it can be corrected,
        // and leave the applied width alone.
        setInvalid(true)
        return
      }
      setInvalid(false)
      const normalized = formatMermaidWidth(parsed)
      setDraft(normalized ?? '')
      onWidthChange(normalized)
    },
    [onWidthChange],
  )

  if (!visible) {
    return null
  }

  const fieldClass =
    'w-20 rounded border bg-default px-1.5 py-0.5 text-foreground outline-none focus:border-info ' +
    (invalid ? 'border-danger' : 'border-border')

  return (
    <div
      className="border-border text-passive-1 flex flex-wrap items-center gap-2 border-t px-2 py-1 text-xs"
      data-mermaid-width-section="true"
      data-srn-print-exclude="true"
      onClick={(event) => event.stopPropagation()}
    >
      <span className="font-semibold">{t('mermaidUiWidth')}</span>
      <input
        className={fieldClass}
        value={draft}
        spellCheck={false}
        placeholder={t('mermaidUiFit')}
        aria-label={t('mermaidUiWidthField')}
        dir="ltr"
        aria-invalid={invalid}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={(event) => commit(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            commit((event.target as HTMLInputElement).value)
          } else if (event.key === 'Escape') {
            event.preventDefault()
            setDraft(width ?? '')
            setInvalid(false)
          }
        }}
      />
      {invalid ? (
        <span className="text-danger" role="alert">
          {t('mermaidUiWidthInvalid')}
        </span>
      ) : (
        <span className="text-passive-2">{t('mermaidUiWidthHelp')}</span>
      )}

      <div
        className="border-border flex overflow-hidden rounded border"
        role="group"
        aria-label={t('mermaidUiWidthPresets')}
      >
        {PRESETS.map((preset) => (
          <button
            key={preset}
            type="button"
            className={'px-1.5 py-0.5 ' + (width === `${preset}%` ? 'bg-info text-info-contrast' : 'hover:bg-contrast')}
            aria-pressed={width === `${preset}%`}
            onClick={() => onWidthChange(`${preset}%`)}
            onMouseDown={(event) => event.preventDefault()}
          >
            {formatPercent(preset / 100)}
          </button>
        ))}
      </div>

      <button
        type="button"
        className="border-border hover:bg-contrast rounded border px-1.5 py-0.5 disabled:opacity-50"
        onClick={() => {
          onWidthChange(undefined)
          onHeightChange(undefined)
        }}
        onMouseDown={(event) => event.preventDefault()}
        disabled={width === undefined && height === undefined}
        title={t('mermaidUiFitContainerHelp')}
      >
        {t('mermaidUiFitContainer')}
      </button>

      {height !== undefined ? <span className="text-passive-2">{t('mermaidUiHeightValue', { height })}</span> : null}
    </div>
  )
}

export type MermaidResizeHandleProps = {
  /** Whether the block is the current selection. Nothing renders when false. */
  active: boolean
  /** The block element whose WIDTH is resized (and persisted as `width`). */
  widthTargetRef: React.RefObject<HTMLElement | null>
  /** The preview box whose HEIGHT is resized (and persisted as `height`). */
  heightTargetRef: React.RefObject<HTMLElement | null>
  /** Unit the block is currently sized in, so a `%` block stays responsive. */
  unit: MermaidWidthUnit
  alignment?: MermaidAlignment
  onPreviewHeightChange?: (height: number | undefined) => void
  /** Called once on drag end with the values to persist. */
  onResizeEnd: (width: string | undefined, height: number | undefined) => void
}

const clampPx = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

/** How far up the tree to look for a measurable container. */
const CONTAINER_SEARCH_DEPTH = 6

/**
 * The width a percentage should be measured against: the nearest ancestor that
 * actually has a box.
 *
 * The immediate parent is NOT usable. A Lexical decorator's own wrapper is
 * `display: contents` (MermaidNode.createDOM), and a `display: contents`
 * element generates no box at all, so `getBoundingClientRect()` on it returns
 * zero — which would quietly turn every percentage drag into a pixel one.
 * Exported so the arithmetic is testable without a layout engine.
 */
export function measureContainerWidth(element: HTMLElement | null, fallback: number, scale = 1): number {
  let candidate = element?.parentElement ?? null
  for (let depth = 0; candidate && depth < CONTAINER_SEARCH_DEPTH; depth++) {
    const width = candidate.getBoundingClientRect().width
    if (width > 0) {
      const style = getComputedStyle(candidate)
      const padding = (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0)
      return (candidate.clientWidth || width * scale) - padding
    }
    candidate = candidate.parentElement
  }
  return fallback
}

/**
 * A bottom corner drag handle that resizes the diagram block: the block's
 * width and the preview box's height. Those are the two values the node
 * persists, so the drag and the width field write the same state.
 *
 * Mirrors `Plugins/ImageTools/ImageResizer.tsx` — pointer events (so it works
 * on touch), window-level listeners for the duration of the drag, the live size
 * written straight to the elements for feedback and the final clamped value
 * committed once on pointerup — with one difference: an image's height follows
 * its aspect ratio, while this box's height is independent, so the handle drags
 * both axes.
 */
export function MermaidResizeHandle({
  active,
  widthTargetRef,
  heightTargetRef,
  unit,
  alignment = 'left',
  onPreviewHeightChange,
  onResizeEnd,
}: MermaidResizeHandleProps): React.JSX.Element | null {
  const { t } = useTranslation('editor')
  const cancelDrag = useRef<(() => void) | null>(null)
  useEffect(() => () => cancelDrag.current?.(), [active])

  const beginDrag = (event: React.PointerEvent) => {
    event.preventDefault()
    event.stopPropagation()
    const block = widthTargetRef.current
    const preview = heightTargetRef.current
    if (!block || !preview || cancelDrag.current || event.button !== 0) {
      return
    }

    const { pointerId, clientX, clientY } = event
    const originalWidth = block.style.width
    const originalHeight = preview.style.height
    const rect = block.getBoundingClientRect()
    const previewRect = preview.getBoundingClientRect()
    // Pointer deltas include editor zoom. Persist and preview in layout pixels.
    const scaleX = rect.width && block.offsetWidth ? block.offsetWidth / rect.width : 1
    const scaleY = previewRect.height && preview.offsetHeight ? preview.offsetHeight / previewRect.height : scaleX
    const startWidth = rect.width * scaleX
    const startHeight = previewRect.height * scaleY
    const basis = measureContainerWidth(block, startWidth, scaleX)
    const factor = alignment === 'right' ? -1 : alignment === 'center' ? 2 : 1

    const sizeAt = (pointer: PointerEvent) => {
      const width = clampPx(
        startWidth + (pointer.clientX - clientX) * scaleX * factor,
        MIN_MERMAID_WIDTH_PX,
        MAX_MERMAID_WIDTH_PX,
      )
      return {
        width: widthFromDrag(width, basis, unit),
        height: normalizeMermaidHeight(startHeight + (pointer.clientY - clientY) * scaleY),
      }
    }

    const move = (pointer: PointerEvent) => {
      if (pointer.pointerId !== pointerId) {
        return
      }
      const { width, height } = sizeAt(pointer)
      // Publish geometry synchronously for chart presence, then refit the SVG.
      block.style.width = width ?? ''
      preview.style.height = `${height}px`
      onPreviewHeightChange?.(height)
    }

    const finish = (pointer?: PointerEvent) => {
      if (pointer && pointer.pointerId !== pointerId) {
        return
      }
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', finish)
      window.removeEventListener('pointercancel', finish)
      cancelDrag.current = null
      preview.style.height = originalHeight
      onPreviewHeightChange?.(undefined)
      if (!pointer || pointer.type === 'pointercancel') {
        block.style.width = originalWidth
        return
      }
      const { width, height } = sizeAt(pointer)
      block.style.width = width ?? ''
      onResizeEnd(width, height)
    }

    cancelDrag.current = finish
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', finish)
    window.addEventListener('pointercancel', finish)
  }

  if (!active) {
    return null
  }

  return (
    <span
      role="presentation"
      aria-label={t('mermaidUiResize')}
      data-mermaid-resize-handle="true"
      data-chart-resize="true"
      data-srn-print-exclude="true"
      className={`border-info bg-default absolute -bottom-1 z-20 h-3.5 w-3.5 rounded-full border-2 ${alignment === 'right' ? '-left-1' : '-right-1'}`}
      style={{ cursor: alignment === 'right' ? 'nesw-resize' : 'nwse-resize', touchAction: 'none' }}
      onPointerDown={beginDrag}
      onClick={(event) => {
        event.preventDefault()
        event.stopPropagation()
      }}
    />
  )
}
