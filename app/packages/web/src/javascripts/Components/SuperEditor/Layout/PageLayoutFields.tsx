import { useEffect, useState, ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import {
  columnWidthsMm,
  CUSTOM_MARGIN_ID,
  CUSTOM_PAGE_SIZE_ID,
  HEADER_FOOTER_ALIGNS,
  HEADER_FOOTER_FONTS,
  HeaderFooter,
  MAX_COLUMNS,
  MAX_COLUMN_GAP_MM,
  MAX_COLUMN_WEIGHT,
  MAX_HF_FONT_PT,
  MAX_PAGE_DIMENSION_MM,
  MAX_PAGE_START,
  MIN_HF_FONT_PT,
  MIN_COLUMN_WEIGHT,
  MIN_PAGE_DIMENSION_MM,
  MARGIN_PRESETS,
  loadNoteLayout,
  NoteLayout,
  PAGE_NUMBER_FORMATS,
  regionalPageSizeOptions,
  parsePageMargins,
  resolveMargin,
  resolvePageDimensionsMm,
} from './layoutSettings'
import Dropdown from '@/Components/Dropdown/Dropdown'
import type { DropdownItem } from '@/Components/Dropdown/DropdownItem'
import { WatermarkFields } from './WatermarkFields'

const COLUMN_PRESETS = [
  { id: 'columnsOne', count: 1, weights: [] },
  { id: 'columnsTwo', count: 2, weights: [] },
  { id: 'columnsThree', count: 3, weights: [] },
  { id: 'columnsNarrowStart', count: 2, weights: [1, 2] },
  { id: 'columnsNarrowEnd', count: 2, weights: [2, 1] },
  { id: 'columnsWideCenter', count: 3, weights: [1, 2, 1] },
] as const

export function PageColumnFields({
  layout,
  onChange,
  showPresetOptions = false,
}: {
  layout: NoteLayout
  onChange: (patch: Partial<NoteLayout>) => void
  showPresetOptions?: boolean
}) {
  const { t, i18n } = useTranslation('editor')
  const { columns, columnSizing } = layout
  const preset = COLUMN_PRESETS.find(
    (option) =>
      option.count === columns &&
      option.weights.length === columnSizing.weights.length &&
      option.weights.every((weight, index) => weight === columnSizing.weights[index]),
  )
  const margins = parsePageMargins(resolveMargin(layout))!
  const printable = resolvePageDimensionsMm(layout).widthMm - margins.left - margins.right
  const widths = columnWidthsMm(printable, columns, columnSizing.gapMm, columnSizing.weights)
  const validWidths = widths.every((width) => width > 0)
  const format = new Intl.NumberFormat(i18n.resolvedLanguage, { maximumFractionDigits: 2 })
  const weights = columnSizing.weights.length ? columnSizing.weights : Array.from({ length: columns }, () => 1)
  const updateSizing = (patch: Partial<NoteLayout['columnSizing']>) =>
    onChange({ columnSizing: { ...columnSizing, ...patch } })
  const presetOptions = [
    ...COLUMN_PRESETS.map((option) => ({ value: option.id, label: t(option.id) })),
    { value: 'custom', label: t('columnsCustom') },
  ]
  const selectedPreset = preset?.id ?? 'custom'
  const selectPreset = (value: string) => {
    const selected = COLUMN_PRESETS.find((option) => option.id === value)
    if (selected) {
      onChange({ columns: selected.count, columnSizing: { ...columnSizing, weights: [...selected.weights] } })
    } else {
      updateSizing({ weights })
    }
  }

  return (
    <div className="flex min-w-0 flex-col gap-3">
      {showPresetOptions ? (
        <div className="grid grid-cols-2 gap-1.5" role="group" aria-label={t('columnPreset')}>
          {presetOptions.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              aria-pressed={selectedPreset === value}
              className="border-border bg-default text-text aria-pressed:bg-info-backdrop aria-pressed:border-info rounded-md border px-2 py-2 text-start text-sm"
              onClick={() => selectPreset(value)}
            >
              {label}
            </button>
          ))}
        </div>
      ) : (
        <LayoutChoice label={t('columnPreset')} value={selectedPreset} items={presetOptions} onChange={selectPreset} />
      )}
      <div className="grid grid-cols-2 gap-2">
        <LayoutNumberField
          label={t('columnCount')}
          value={columns}
          min={1}
          max={MAX_COLUMNS}
          onChange={(count) => {
            if (count !== undefined) {
              const next = Math.round(count)
              if (next !== columns) onChange({ columns: next, columnSizing: { ...columnSizing, weights: [] } })
            }
          }}
        />
        {columns > 1 && (
          <LayoutNumberField
            label={t('columnGapMm')}
            value={columnSizing.gapMm}
            min={0}
            max={MAX_COLUMN_GAP_MM}
            onChange={(gapMm) => updateSizing({ gapMm })}
          />
        )}
      </div>
      {columns > 1 && (
        <>
          <Toggle
            label={t('columnSeparator')}
            value={columnSizing.separator}
            onChange={(separator) => updateSizing({ separator })}
          />
          {validWidths ? (
            <div aria-hidden="true" className="bg-contrast border-border flex h-10 overflow-hidden rounded border p-1">
              {widths.map((width, index) => (
                <div
                  key={index}
                  className="bg-info/30"
                  style={{
                    width: `${(width / printable) * 100}%`,
                    marginInlineEnd: index === columns - 1 ? 0 : `${(columnSizing.gapMm / printable) * 100}%`,
                  }}
                />
              ))}
            </div>
          ) : (
            <p role="alert" className="text-danger text-xs">
              {t('columnsDoNotFit')}
            </p>
          )}
          <div className="grid grid-cols-2 gap-2">
            {weights.map((weight, index) => (
              <LayoutNumberField
                key={index}
                label={
                  t('columnWidthWeight', { number: index + 1 }) +
                  (validWidths ? ` (${format.format(widths[index])} mm)` : '')
                }
                value={weight}
                min={MIN_COLUMN_WEIGHT}
                max={MAX_COLUMN_WEIGHT}
                onChange={(next) => {
                  if (next !== undefined && next !== weight) {
                    const updated = [...weights]
                    updated[index] = next
                    updateSizing({ weights: updated })
                  }
                }}
              />
            ))}
          </div>
          <p className="text-passive-1 text-xs">{t('columnExportSupport')}</p>
        </>
      )}
    </div>
  )
}

const inputClass = 'border-border bg-default text-text min-w-0 rounded border px-2 py-1 text-sm'
function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-1 text-sm">
      <span>{label}</span>
      {children}
    </label>
  )
}
function LayoutChoice({
  label,
  value,
  items,
  onChange,
}: {
  label: string
  value: string
  items: DropdownItem[]
  onChange: (value: string) => void
}) {
  return (
    <Dropdown
      label={label}
      value={value}
      items={items}
      onChange={onChange}
      showLabel
      fullWidth
      popoverPlacement="bottom-start"
      classNameOverride={{
        wrapper: 'flex min-w-0 flex-col gap-1 text-sm',
        button: '!min-w-0 !px-2',
        popover: 'shadow-lg',
      }}
    />
  )
}

function Choice({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: string
  options: readonly string[]
  onChange: (value: string) => void
}) {
  return (
    <LayoutChoice
      label={label}
      value={value}
      onChange={onChange}
      items={options.map((option) => ({ label: option, value: option }))}
    />
  )
}
function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (value: boolean) => void }) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" checked={value} onChange={(event) => onChange(event.target.checked)} />
      {label}
    </label>
  )
}

export function LayoutNumberField({
  label,
  value,
  min,
  max,
  onChange,
  optional = false,
}: {
  label: string
  value: number | undefined
  min: number
  max: number
  onChange: (value: number | undefined) => void
  optional?: boolean
}) {
  const [draft, setDraft] = useState(value?.toString() ?? '')
  const [error, setError] = useState(false)
  useEffect(() => {
    setDraft(value?.toString() ?? '')
    setError(false)
  }, [value])
  return (
    <Field label={label}>
      <input
        className={inputClass}
        type="number"
        min={min}
        max={max}
        step="any"
        value={draft}
        aria-invalid={error || undefined}
        onChange={(event) => {
          setDraft(event.target.value)
          setError(false)
        }}
        onBlur={() => {
          if (optional && draft.trim() === '') {
            onChange(undefined)
            return
          }
          const number = Number(draft)
          if (!draft.trim() || !Number.isFinite(number) || number < min || number > max) {
            setError(true)
            return
          }
          onChange(number)
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            event.currentTarget.blur()
          }
        }}
      />
      {error && (
        <span role="alert" className="text-danger text-xs">
          Enter a value from {min} to {max}.
        </span>
      )}
    </Field>
  )
}

export function CustomPageSizeFields({
  layout,
  onChange,
}: {
  layout: NoteLayout
  onChange: (patch: Partial<NoteLayout>) => void
}) {
  return (
    <div className="flex flex-col gap-2" onMouseDown={(event) => event.stopPropagation()}>
      <p className="text-passive-1 text-xs">
        Dimensions in millimetres, before orientation is applied ({MIN_PAGE_DIMENSION_MM}–{MAX_PAGE_DIMENSION_MM} mm).
      </p>
      <div className="grid grid-cols-2 gap-2">
        <LayoutNumberField
          label="Page width (mm)"
          value={layout.customPageWidthMm}
          min={MIN_PAGE_DIMENSION_MM}
          max={MAX_PAGE_DIMENSION_MM}
          onChange={(value) => onChange({ pageSizeId: CUSTOM_PAGE_SIZE_ID, customPageWidthMm: value })}
        />
        <LayoutNumberField
          label="Page height (mm)"
          value={layout.customPageHeightMm}
          min={MIN_PAGE_DIMENSION_MM}
          max={MAX_PAGE_DIMENSION_MM}
          onChange={(value) => onChange({ pageSizeId: CUSTOM_PAGE_SIZE_ID, customPageHeightMm: value })}
        />
      </div>
    </div>
  )
}

export function CustomPageMarginFields({
  layout,
  onChange,
}: {
  layout: NoteLayout
  onChange: (patch: Partial<NoteLayout>) => void
}) {
  const edges = ['top', 'right', 'bottom', 'left'] as const
  const margins = parsePageMargins(resolveMargin(layout))!
  const size = resolvePageDimensionsMm(layout)
  return (
    <div className="grid grid-cols-2 gap-2" onMouseDown={(event) => event.stopPropagation()}>
      {edges.map((edge) => {
        const opposite = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' }[edge] as typeof edge
        const extent =
          edge === 'left' || edge === 'right'
            ? size.widthMm - layout.columnSizing.gapMm * (layout.columns - 1)
            : size.heightMm
        return (
          <LayoutNumberField
            key={edge}
            label={`${edge[0].toUpperCase()}${edge.slice(1)} margin (mm)`}
            value={Math.round(margins[edge] * 100) / 100}
            min={0}
            max={Math.max(0, Math.floor((extent - margins[opposite] - 1) * 100) / 100)}
            onChange={(value) => {
              if (value !== undefined) {
                const next = { ...margins, [edge]: value }
                onChange({ marginId: CUSTOM_MARGIN_ID, customMargin: edges.map((side) => `${next[side]}mm`).join(' ') })
              }
            }}
          />
        )
      })}
    </div>
  )
}

function BandFields({
  label,
  value,
  onChange,
}: {
  label: string
  value: HeaderFooter
  onChange: (patch: Partial<HeaderFooter>) => void
}) {
  return (
    <fieldset className="border-border flex flex-col gap-3 rounded border p-3">
      <legend className="px-1 text-sm font-semibold">{label}</legend>
      <Toggle
        label={`Enable ${label.toLowerCase()}`}
        value={value.enabled}
        onChange={(enabled) => onChange({ enabled })}
      />
      <Field label={`${label} text`}>
        <input
          type="text"
          className={inputClass}
          value={value.text}
          onChange={(event) => onChange({ text: event.target.value })}
        />
      </Field>
      <p className="text-passive-1 text-xs">
        Use {'{page}'} and {'{total}'} for page numbers.
      </p>
      <div className="grid grid-cols-2 gap-2">
        <Choice
          label={`${label} alignment`}
          value={value.align}
          options={HEADER_FOOTER_ALIGNS}
          onChange={(align) => onChange({ align: align as HeaderFooter['align'] })}
        />
        <LayoutChoice
          label={`${label} font`}
          value={value.fontId ?? 'default'}
          items={HEADER_FOOTER_FONTS.map((font) => ({ value: font.id, label: font.label }))}
          onChange={(fontId) => onChange({ fontId: fontId as HeaderFooter['fontId'] })}
        />
        <LayoutNumberField
          label={`${label} font size (pt, blank = automatic)`}
          value={value.fontSizePt}
          min={MIN_HF_FONT_PT}
          max={MAX_HF_FONT_PT}
          optional
          onChange={(fontSizePt) => onChange({ fontSizePt })}
        />
        <Field label={`${label} color`}>
          <span className="flex gap-2">
            <input
              type="color"
              aria-label={`${label} color`}
              value={value.color ?? '#000000'}
              onChange={(event) => onChange({ color: event.target.value })}
            />
            <button
              type="button"
              className="text-info text-xs underline"
              onClick={() => onChange({ color: undefined })}
            >
              Automatic
            </button>
          </span>
        </Field>
      </div>
      <div className="flex flex-wrap gap-3">
        {(['bold', 'italic', 'underline'] as const).map((style) => (
          <Toggle
            key={style}
            label={`${label} ${style}`}
            value={value[style] === true}
            onChange={(enabled) => onChange({ [style]: enabled })}
          />
        ))}
      </div>
    </fieldset>
  )
}

export function PageBandFields({
  layout,
  onChange,
}: {
  layout: NoteLayout
  onChange: (patch: Partial<NoteLayout>) => void
}) {
  const band = (key: 'header' | 'footer', patch: Partial<HeaderFooter>) =>
    onChange({ [key]: { ...layout[key], ...patch } })
  return (
    <>
      <fieldset className="border-border flex flex-col gap-3 rounded border p-3">
        <legend className="px-1 text-sm font-semibold">Page numbering</legend>
        <Toggle
          label="Enable page numbering"
          value={layout.pageNumbering.enabled}
          onChange={(enabled) => onChange({ pageNumbering: { ...layout.pageNumbering, enabled } })}
        />
        <div className="grid grid-cols-2 gap-3">
          <Choice
            label="Number format"
            value={layout.pageNumbering.format}
            options={PAGE_NUMBER_FORMATS}
            onChange={(format) =>
              onChange({
                pageNumbering: { ...layout.pageNumbering, format: format as NoteLayout['pageNumbering']['format'] },
              })
            }
          />
          <Choice
            label="Number location"
            value={layout.pageNumbering.location}
            options={['header', 'footer']}
            onChange={(location) =>
              onChange({ pageNumbering: { ...layout.pageNumbering, location: location as 'header' | 'footer' } })
            }
          />
          <Choice
            label="Number alignment"
            value={layout.pageNumbering.align}
            options={HEADER_FOOTER_ALIGNS}
            onChange={(align) =>
              onChange({ pageNumbering: { ...layout.pageNumbering, align: align as HeaderFooter['align'] } })
            }
          />
          <LayoutNumberField
            label="Start at page"
            value={layout.pageNumbering.startAt}
            min={1}
            max={MAX_PAGE_START}
            onChange={(startAt) => onChange({ pageNumbering: { ...layout.pageNumbering, startAt: startAt ?? 1 } })}
          />
        </div>
      </fieldset>
      <BandFields label="Header" value={layout.header} onChange={(patch) => band('header', patch)} />
      <BandFields label="Footer" value={layout.footer} onChange={(patch) => band('footer', patch)} />
    </>
  )
}

/** The complete local layout contract, shared by the discoverable defaults UI. */
export function PageLayoutFields({
  layout,
  onChange,
  section = false,
}: {
  layout: NoteLayout
  onChange: (patch: Partial<NoteLayout>) => void
  section?: boolean
}) {
  const { t, i18n } = useTranslation()
  const sizes = regionalPageSizeOptions(i18n.resolvedLanguage ?? 'en', navigator.language)
  return (
    <div className="flex flex-col gap-4">
      {!section && (
        <div className="flex flex-wrap gap-3">
          <Toggle
            label="Edit on pages"
            value={layout.pagedEditing}
            onChange={(pagedEditing) => onChange({ pagedEditing })}
          />
          <Toggle
            label="Page preview beside editor"
            value={layout.pagePreview}
            onChange={(pagePreview) => onChange({ pagePreview })}
          />
        </div>
      )}
      <div className="grid grid-cols-2 gap-3">
        <LayoutChoice
          label={t('editor:layoutPageSize', { defaultValue: 'Page size' })}
          value={layout.pageSizeId}
          items={[
            ...sizes.map((option) => ({ value: option.id, label: option.label })),
            { value: CUSTOM_PAGE_SIZE_ID, label: t('editor:layoutCustom', { defaultValue: 'Custom' }) },
          ]}
          onChange={(pageSizeId) => onChange({ pageSizeId })}
        />
        <LayoutChoice
          label={t('editor:layoutOrientation', { defaultValue: 'Orientation' })}
          value={layout.orientation}
          items={[
            { value: 'portrait', label: t('editor:layoutPortrait', { defaultValue: 'Portrait' }) },
            { value: 'landscape', label: t('editor:layoutLandscape', { defaultValue: 'Landscape' }) },
          ]}
          onChange={(orientation) => onChange({ orientation: orientation as NoteLayout['orientation'] })}
        />
      </div>
      {layout.pageSizeId === CUSTOM_PAGE_SIZE_ID && <CustomPageSizeFields layout={layout} onChange={onChange} />}
      <div className="grid grid-cols-2 gap-3">
        <LayoutChoice
          label={t('editor:layoutMargins', { defaultValue: 'Margins' })}
          value={layout.marginId}
          items={[
            ...MARGIN_PRESETS.map((preset) => ({ value: preset.id, label: preset.label })),
            { value: CUSTOM_MARGIN_ID, label: t('editor:layoutCustom', { defaultValue: 'Custom' }) },
          ]}
          onChange={(marginId) => onChange({ marginId })}
        />
      </div>
      {layout.marginId === CUSTOM_MARGIN_ID && <CustomPageMarginFields layout={layout} onChange={onChange} />}
      <fieldset className="border-border rounded border p-3">
        <legend className="px-1 text-sm font-semibold">
          {t('editor:pageLayoutTextColumns', { defaultValue: 'Text columns' })}
        </legend>
        <PageColumnFields layout={layout} onChange={onChange} />
      </fieldset>
      <PageBandFields layout={layout} onChange={onChange} />
      {!section && (
        <>
          <fieldset className="border-border rounded border p-3">
            <legend className="px-1 text-sm font-semibold">{t('editor:watermark')}</legend>
            <WatermarkFields layout={layout} onChange={onChange} />
          </fieldset>
          <fieldset className="border-border flex flex-col gap-2 rounded border p-3">
            <legend className="px-1 text-sm font-semibold">On-screen navigation</legend>
            <Toggle
              label="Show line numbers"
              value={layout.lineNumbers}
              onChange={(lineNumbers) => onChange({ lineNumbers })}
            />
            <Toggle label="Show minimap" value={layout.minimap} onChange={(minimap) => onChange({ minimap })} />
            <Toggle
              label="Show document outline"
              value={layout.navigation.visible}
              onChange={(visible) => onChange({ navigation: { ...layout.navigation, visible } })}
            />
            <Toggle
              label="Show bookmarks in outline"
              value={layout.navigation.showBookmarks}
              onChange={(showBookmarks) => onChange({ navigation: { ...layout.navigation, showBookmarks } })}
            />
          </fieldset>
        </>
      )}
    </div>
  )
}

export function NotePageLayoutSettings({
  noteUuid,
  onChange,
}: {
  noteUuid?: string
  onChange: (patch: Partial<NoteLayout>) => void
}) {
  const [layout, setLayout] = useState(() => loadNoteLayout(noteUuid))
  return (
    <div className="max-h-[65dvh] w-[min(34rem,75vw)] overflow-auto pe-2">
      <PageLayoutFields
        layout={layout}
        onChange={(patch) => {
          onChange(patch)
          setLayout(loadNoteLayout(noteUuid))
        }}
      />
    </div>
  )
}
