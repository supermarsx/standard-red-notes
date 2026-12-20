import { useTranslation } from 'react-i18next'
import {
  DEFAULT_WATERMARK,
  WATERMARK_FONTS,
  WATERMARK_FONT_MAX_PT,
  WATERMARK_FONT_MIN_PT,
  WATERMARK_TEXT_MAX,
  type NoteLayout,
  type WatermarkSettings,
} from './layoutSettings'
import { WatermarkLayer } from './WatermarkLayer'

const textPresets = [
  { label: 'watermarkDraft', color: undefined, rotation: -35 },
  { label: 'watermarkConfidential', color: '#911d24', rotation: -35 },
  { label: 'watermarkDoNotCopy', color: '#911d24', rotation: 0 },
  { label: 'watermarkSample', color: '#174279', rotation: -35 },
] as const

const positions = [
  { label: 'watermarkTopLeft', x: 18, y: 18 },
  { label: 'watermarkTopCenter', x: 50, y: 18 },
  { label: 'watermarkTopRight', x: 82, y: 18 },
  { label: 'watermarkMiddleLeft', x: 18, y: 50 },
  { label: 'watermarkCenter', x: 50, y: 50 },
  { label: 'watermarkMiddleRight', x: 82, y: 50 },
  { label: 'watermarkBottomLeft', x: 18, y: 82 },
  { label: 'watermarkBottomCenter', x: 50, y: 82 },
  { label: 'watermarkBottomRight', x: 82, y: 82 },
] as const

const fontLabels = {
  sans: 'watermarkFontSans',
  serif: 'watermarkFontSerif',
  mono: 'watermarkFontMono',
} as const

const fieldClass = 'flex min-w-0 flex-col gap-1 text-xs'
const inputClass = 'border-border bg-default text-text min-w-0 rounded border px-2 py-1 text-sm'
const buttonClass = 'border-border bg-default text-text hover:bg-contrast rounded border px-2 py-1 text-xs'

function WatermarkRange({
  label,
  value,
  display,
  min,
  max,
  onChange,
}: {
  label: string
  value: number
  display: string
  min: number
  max: number
  onChange: (value: number) => void
}) {
  return (
    <label className={fieldClass}>
      <span className="flex justify-between gap-1">
        <span>{label}</span>
        <span aria-hidden="true" className="text-passive-1">
          {display}
        </span>
      </span>
      <input
        className="w-full"
        type="range"
        min={min}
        max={max}
        value={value}
        aria-valuetext={display}
        onChange={(event) => onChange(event.target.valueAsNumber)}
      />
    </label>
  )
}

export function WatermarkFields({
  layout,
  onChange,
}: {
  layout: NoteLayout
  onChange: (patch: Partial<NoteLayout>) => void
}) {
  const { t, i18n } = useTranslation('editor')
  const watermark = layout.watermark
  const { color, positionX, positionY } = watermark
  const position = positions.find((preset) => preset.x === positionX && preset.y === positionY)
  const update = (patch: Partial<WatermarkSettings>) => onChange({ watermark: { ...watermark, ...patch } })
  const percent = new Intl.NumberFormat(i18n.language, { style: 'percent' })
  const degrees = new Intl.NumberFormat(i18n.language, { style: 'unit', unit: 'degree', unitDisplay: 'narrow' })
  return (
    <div className="srn-ribbon-fields flex min-w-0 flex-col gap-3">
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={watermark.enabled}
          onChange={(event) => update({ enabled: event.target.checked })}
        />
        {t('watermarkEnabled')}
      </label>
      <p className="text-passive-1 text-xs">{t('watermarkHelp')}</p>
      <div className="flex flex-wrap gap-1" role="group" aria-label={t('watermarkPresets')}>
        {textPresets.map((preset) => (
          <button
            key={preset.label}
            type="button"
            className={buttonClass}
            onClick={() =>
              update({ text: t(preset.label), enabled: true, color: preset.color, rotation: preset.rotation })
            }
          >
            {t(preset.label)}
          </button>
        ))}
      </div>
      <label className={fieldClass}>
        {t('watermarkText')}
        <textarea
          className={inputClass + ' resize-y'}
          dir="auto"
          rows={2}
          maxLength={WATERMARK_TEXT_MAX}
          value={watermark.text}
          onChange={(event) => update({ text: event.target.value })}
        />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className={fieldClass}>
          {t('watermarkFont')}
          <select
            className={inputClass}
            value={watermark.font}
            onChange={(event) => {
              const font = WATERMARK_FONTS.find((choice) => choice === event.target.value)
              if (font) {
                update({ font })
              }
            }}
          >
            {WATERMARK_FONTS.map((font) => (
              <option key={font} value={font}>
                {t(fontLabels[font])}
              </option>
            ))}
          </select>
        </label>
        <div className="flex min-w-0 flex-col gap-1 text-xs">
          <label className="flex items-center gap-2">
            <input
              type="color"
              value={color ?? '#333333'}
              onChange={(event) => update({ color: event.target.value })}
            />
            {t('watermarkColor')}
          </label>
          <button
            type="button"
            className="text-info self-start underline"
            aria-pressed={!color}
            onClick={() => update({ color: undefined })}
          >
            {t('watermarkAutomaticColor')}
          </button>
        </div>
        <WatermarkRange
          label={t('watermarkFontSize')}
          min={WATERMARK_FONT_MIN_PT}
          max={WATERMARK_FONT_MAX_PT}
          value={watermark.fontSizePt}
          display={t('watermarkPoints', { size: watermark.fontSizePt })}
          onChange={(fontSizePt) => update({ fontSizePt })}
        />
        <WatermarkRange
          label={t('watermarkOpacity')}
          min={0}
          max={100}
          value={watermark.opacityPercent}
          display={percent.format(watermark.opacityPercent / 100)}
          onChange={(opacityPercent) => update({ opacityPercent })}
        />
        <WatermarkRange
          label={t('watermarkRotation')}
          min={-180}
          max={180}
          value={watermark.rotation}
          display={degrees.format(watermark.rotation)}
          onChange={(rotation) => update({ rotation })}
        />
        <div className="flex flex-col gap-1 text-xs">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={watermark.bold}
              onChange={(event) => update({ bold: event.target.checked })}
            />
            {t('bold')}
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={watermark.italic}
              onChange={(event) => update({ italic: event.target.checked })}
            />
            {t('italic')}
          </label>
        </div>
      </div>
      <label className={fieldClass}>
        {t('watermarkPlacement')}
        <select
          className={inputClass}
          value={position?.label ?? ''}
          onChange={(event) => {
            const preset = positions.find((choice) => choice.label === event.target.value)
            if (preset) {
              update({ positionX: preset.x, positionY: preset.y })
            }
          }}
        >
          <option value="" disabled>
            {t('watermarkCustomPlacement')}
          </option>
          {positions.map((preset) => (
            <option key={preset.label} value={preset.label}>
              {t(preset.label)}
            </option>
          ))}
        </select>
      </label>
      <div className="grid grid-cols-2 gap-3">
        <WatermarkRange
          label={t('watermarkHorizontalPosition')}
          min={0}
          max={100}
          value={positionX}
          display={percent.format(positionX / 100)}
          onChange={(positionX) => update({ positionX })}
        />
        <WatermarkRange
          label={t('watermarkVerticalPosition')}
          min={0}
          max={100}
          value={positionY}
          display={percent.format(positionY / 100)}
          onChange={(positionY) => update({ positionY })}
        />
        <label className="flex items-center gap-2 text-xs">
          <input
            type="checkbox"
            checked={watermark.showOnScreen}
            onChange={(event) => update({ showOnScreen: event.target.checked })}
          />
          {t('watermarkShowOnScreen')}
        </label>
        <label className="flex items-center gap-2 text-xs">
          <input
            type="checkbox"
            checked={watermark.showInPrint}
            onChange={(event) => update({ showInPrint: event.target.checked })}
          />
          {t('watermarkShowInPrint')}
        </label>
      </div>
      <div className="flex items-end justify-between gap-3">
        <figure aria-label={t('watermarkPreview')} className="m-0 min-w-0 text-xs">
          <figcaption className="text-passive-1 mb-1">{t('watermarkPreview')}</figcaption>
          <div className="border-border bg-default relative h-32 w-24 overflow-hidden rounded border">
            <WatermarkLayer watermark={{ ...watermark, showOnScreen: true }} fontScale={0.12} />
          </div>
        </figure>
        <button type="button" className={buttonClass} onClick={() => onChange({ watermark: DEFAULT_WATERMARK })}>
          {t('watermarkReset')}
        </button>
      </div>
    </div>
  )
}
