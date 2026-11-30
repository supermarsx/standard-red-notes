import type { CSSProperties } from 'react'
import type { WatermarkSettings } from './layoutSettings'

const fontFamilies: Record<WatermarkSettings['font'], string> = {
  sans: 'Arial, Helvetica, sans-serif',
  serif: 'Georgia, serif',
  mono: 'monospace',
}

export function watermarkTextStyle(watermark: WatermarkSettings, fontScale = 1): CSSProperties {
  return {
    transform: `translate(-50%, -50%) rotate(${watermark.rotation}deg)`,
    color: watermark.color ?? 'currentColor',
    opacity: watermark.opacityPercent / 100,
    fontFamily: fontFamilies[watermark.font],
    fontSize: `${watermark.fontSizePt * fontScale}pt`,
    fontWeight: watermark.bold ? 'bold' : 'normal',
    fontStyle: watermark.italic ? 'italic' : 'normal',
    lineHeight: '1.12',
    textAlign: 'center',
    whiteSpace: 'pre-wrap',
    overflowWrap: 'anywhere',
    width: 'max-content',
    pointerEvents: 'none',
    userSelect: 'none',
  }
}

export function WatermarkLayer({ watermark, fontScale = 1 }: { watermark: WatermarkSettings; fontScale?: number }) {
  if (!watermark.enabled || !watermark.showOnScreen || !watermark.text.trim()) {
    return null
  }
  return (
    <div
      aria-hidden="true"
      data-srn-print-exclude="true"
      className="srn-watermark-layer text-text pointer-events-none absolute inset-0 overflow-hidden"
    >
      <div
        dir="auto"
        style={{
          ...watermarkTextStyle(watermark, fontScale),
          position: 'absolute',
          maxWidth: '90%',
          left: `${watermark.positionX}%`,
          top: `${watermark.positionY}%`,
        }}
      >
        {watermark.text}
      </div>
    </div>
  )
}
