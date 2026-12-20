import { useEffect, useRef, useState, type ReactNode, type Ref, type PointerEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { RibbonGroup } from './ObjectRibbon'

export type ObjectLayout = {
  width?: number
  height?: number
  fit?: 'full' | 'content' | 'fixed'
  align?: 'start' | 'center' | 'end'
}

type LayoutProps = {
  layout?: ObjectLayout
  onChange: (layout: ObjectLayout) => void
  label: string
  disabled?: boolean
  minWidth?: number
  minHeight?: number
}

const limit = 8192
function dimension(value: number | undefined, min: number) {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(limit, Math.max(min, Math.round(value)))
    : undefined
}

function normalized({ layout = {}, minWidth = 160, minHeight = 96 }: LayoutProps): ObjectLayout {
  const width = dimension(layout?.width, minWidth)
  return {
    width,
    height: dimension(layout?.height, minHeight),
    fit:
      layout?.fit === 'content' || layout?.fit === 'full'
        ? layout.fit
        : layout?.fit === 'fixed' || width
          ? 'fixed'
          : 'full',
    align: layout?.align === 'center' || layout?.align === 'end' ? layout.align : 'start',
  }
}

export function ObjectLayoutControls(props: LayoutProps) {
  const { t } = useTranslation('editor')
  const { onChange, label, disabled, minWidth = 160, minHeight = 96 } = props
  const layout = normalized(props)
  const fixedWidth = dimension(layout.width ?? 640, minWidth)
  function size(axis: 'width' | 'height', min: number) {
    const value = axis === 'height' ? layout.height : layout.fit === 'fixed' ? fixedWidth : undefined
    const name = t(axis === 'width' ? 'objectWidth' : 'objectHeight')
    return (
      <label>
        {name}
        <input
          type="number"
          className="w-20"
          min={min}
          max={limit}
          disabled={disabled}
          key={axis + value}
          defaultValue={value ?? ''}
          aria-label={label + ' · ' + name}
          placeholder={t('objectAuto')}
          onKeyDown={(event) => {
            event.stopPropagation()
            if (event.key === 'Escape') {
              event.currentTarget.value = String(value ?? '')
            }
            if (event.key === 'Enter' || event.key === 'Escape') {
              event.preventDefault()
              event.currentTarget.blur()
            }
          }}
          onBlur={(event) => {
            if (disabled) {
              return
            }
            const next = dimension(event.currentTarget.valueAsNumber, min)
            event.currentTarget.value = String(next ?? '')
            if (next === value) {
              return
            }
            onChange(
              axis === 'height'
                ? { ...layout, height: next }
                : { ...layout, width: next, fit: next ? 'fixed' : 'full' },
            )
          }}
        />
      </label>
    )
  }
  return (
    <RibbonGroup label={label}>
      {size('width', minWidth)}
      {size('height', minHeight)}
      <button type="button" disabled={disabled} onClick={() => onChange({})}>
        {t('objectReset')}
      </button>
      <label>
        {t('objectFit')}
        <select
          disabled={disabled}
          value={layout.fit}
          onChange={(event) => {
            const fit = event.target.value as ObjectLayout['fit']
            onChange({ ...layout, fit, width: fit === 'fixed' ? fixedWidth : layout.width })
          }}
        >
          <option value="full">{t('objectFull')}</option>
          <option value="content">{t('objectContent')}</option>
          <option value="fixed">{t('objectFixed')}</option>
        </select>
      </label>
      <label>
        {t('objectAlign')}
        <select
          disabled={disabled}
          value={layout.align}
          onChange={(event) => onChange({ ...layout, align: event.target.value as ObjectLayout['align'] })}
        >
          <option value="start">{t('objectStart')}</option>
          <option value="center">{t('objectCenter')}</option>
          <option value="end">{t('objectEnd')}</option>
        </select>
      </label>
    </RibbonGroup>
  )
}

type Drag = {
  id: number
  x: number
  y: number
  width: number
  height: number
  factor: number
  scaleX: number
  scaleY: number
}

export function ObjectFrame(
  props: LayoutProps & {
    children: ReactNode
    className?: string
    chart?: boolean
    defaultHeight?: number
    contentClassName?: string
    contentRef?: Ref<HTMLDivElement>
    contentWidth?: number
  },
) {
  const { t } = useTranslation('editor')
  const { label, children, className, disabled, onChange, minWidth = 160, minHeight = 96, defaultHeight } = props
  const frame = useRef<HTMLDivElement>(null)
  const drag = useRef<Drag | null>(null)
  const [preview, setPreview] = useState<ObjectLayout>()
  const layout = normalized(props)
  const { width, height, fit, align } = (!disabled && preview) || layout
  const end = align === 'end'
  useEffect(() => {
    if (disabled) {
      cancel()
    }
  }, [disabled])
  function cancel() {
    drag.current = null
    setPreview(undefined)
  }
  function resize(start: Drag, dx: number, dy: number): ObjectLayout {
    return {
      ...layout,
      ...(dx ? { fit: 'fixed' as const, width: dimension(start.width + dx * start.factor, minWidth) } : {}),
      ...(dy ? { height: dimension(start.height + dy, minHeight) } : {}),
    }
  }
  function startAt(id: number, x: number, y: number) {
    const element = frame.current!
    const rect = element.getBoundingClientRect()
    // Pointer coordinates are viewport pixels, while persisted sizes use unscaled CSS pixels.
    const width = element.offsetWidth || rect.width
    const height = element.offsetHeight || rect.height
    const rtl = getComputedStyle(element).direction === 'rtl'
    return {
      id,
      x,
      y,
      width,
      height,
      scaleX: rect.width ? width / rect.width : 1,
      scaleY: rect.height ? height / rect.height : 1,
      factor: (rtl ? -1 : 1) * (end ? -1 : align === 'center' ? 2 : 1),
    }
  }
  function update(event: PointerEvent<HTMLButtonElement>, finish: boolean) {
    const start = drag.current
    if (!start || event.pointerId !== start.id) {
      return
    }
    const dx = (event.clientX - start.x) * start.scaleX
    const dy = (event.clientY - start.y) * start.scaleY
    const next = resize(start, dx, dy)
    if (finish) {
      cancel()
      if (!disabled && (dx || dy)) {
        onChange(next)
      }
    } else {
      setPreview(next)
    }
  }
  const title = t('objectResize', { label })
  return (
    <div
      ref={frame}
      data-object-frame={label}
      data-chart-frame={props.chart ? 'true' : undefined}
      className={'relative max-w-full min-w-0 ' + (className ?? '')}
      style={{
        width: fit === 'content' ? 'fit-content' : fit === 'fixed' ? (width ?? 640) : '100%',
        height: height ?? defaultHeight,
        marginInlineStart: align === 'start' ? 0 : 'auto',
        marginInlineEnd: end ? 0 : 'auto',
      }}
    >
      {props.contentClassName ? (
        <div
          ref={props.contentRef}
          className={props.contentClassName}
          style={{ width: fit === 'content' ? props.contentWidth : undefined }}
        >
          {children}
        </div>
      ) : (
        children
      )}
      {!disabled && (
        <button
          type="button"
          data-chart-resize={props.chart ? 'true' : undefined}
          title={title}
          aria-label={title}
          data-srn-print-exclude="true"
          className="bg-default text-info border-border hover:bg-contrast absolute bottom-0 z-10 flex h-5 w-5 touch-none items-center justify-center rounded border"
          style={{
            insetInlineEnd: end ? undefined : 0,
            insetInlineStart: end ? 0 : undefined,
            cursor: end ? 'nesw-resize' : 'nwse-resize',
          }}
          onPointerDown={(event) => {
            if (event.button !== 0 || drag.current) {
              return
            }
            event.stopPropagation()
            event.preventDefault()
            event.currentTarget.focus({ preventScroll: true })
            event.currentTarget.setPointerCapture?.(event.pointerId)
            drag.current = startAt(event.pointerId, event.clientX, event.clientY)
          }}
          onPointerMove={(event) => update(event, false)}
          onPointerUp={(event) => update(event, true)}
          onLostPointerCapture={cancel}
          onPointerCancel={cancel}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              cancel()
              return
            }
            if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) {
              return
            }
            event.preventDefault()
            event.stopPropagation()
            const step = event.shiftKey ? 1 : 10
            onChange(
              resize(
                startAt(0, 0, 0),
                event.key === 'ArrowRight' ? step : event.key === 'ArrowLeft' ? -step : 0,
                event.key === 'ArrowDown' ? step : event.key === 'ArrowUp' ? -step : 0,
              ),
            )
          }}
        >
          <svg
            aria-hidden
            width="14"
            height="14"
            viewBox="0 0 16 16"
            style={{ transform: end ? 'scaleX(-1)' : undefined }}
          >
            <path d="M2 14 14 2M8 14l6-6" fill="none" stroke="currentColor" strokeWidth="2" />
          </svg>
        </button>
      )}
    </div>
  )
}
