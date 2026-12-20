import { useEffect, useState, ReactNode } from 'react'
import type { TFunction } from 'i18next'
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
import layoutExtras from '@/Internationalization/Resources/en/layoutExtras'

const COLUMN_PRESETS = [
  { id: 'columnsOne', count: 1, weights: [] },
  { id: 'columnsTwo', count: 2, weights: [] },
  { id: 'columnsThree', count: 3, weights: [] },
  { id: 'columnsNarrowStart', count: 2, weights: [1, 2] },
  { id: 'columnsNarrowEnd', count: 2, weights: [2, 1] },
  { id: 'columnsWideCenter', count: 3, weights: [1, 2, 1] },
] as const

export function pageNumberFormatSample(format: NoteLayout['pageNumbering']['format'], t: TFunction): string {
  const key = `layoutPageNumberSample_${format}` as const
  return t(key, { defaultValue: layoutExtras[key], number: 1, total: 5 })
}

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
  const widthFormatter = new Intl.NumberFormat(i18n.language, {
    style: 'unit',
    unit: 'millimeter',
    maximumFractionDigits: 2,
  })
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
              if (next !== columns) {
                onChange({ columns: next, columnSizing: { ...columnSizing, weights: [] } })
              }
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
                  (validWidths ? ` (${widthFormatter.format(widths[index])})` : '')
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
        wrapper: 'srn-ribbon-fields flex min-w-0 flex-col gap-1 text-sm',
        button: '!min-w-0 !px-2',
        popover: 'srn-ribbon-popup shadow-lg',
      }}
    />
  )
}

function Choice({
  label,
  value,
  options,
  labelFor,
  onChange,
}: {
  label: string
  value: string
  options: readonly string[]
  labelFor: (value: string) => string
  onChange: (value: string) => void
}) {
  return (
    <LayoutChoice
      label={label}
      value={value}
      onChange={onChange}
      items={options.map((option) => ({ label: labelFor(option), value: option }))}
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
  const { t } = useTranslation('editor')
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
          {t('layoutNumberRange', { defaultValue: layoutExtras.layoutNumberRange, min, max })}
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
  const { t } = useTranslation('editor')
  return (
    <div className="flex flex-col gap-2" onMouseDown={(event) => event.stopPropagation()}>
      <p className="text-passive-1 text-xs">
        {t('layoutDimensionsHelp', {
          defaultValue: layoutExtras.layoutDimensionsHelp,
          min: MIN_PAGE_DIMENSION_MM,
          max: MAX_PAGE_DIMENSION_MM,
        })}
      </p>
      <div className="grid grid-cols-2 gap-2">
        <LayoutNumberField
          label={t('layoutPageWidthMm', { defaultValue: 'Page width (mm)' })}
          value={layout.customPageWidthMm}
          min={MIN_PAGE_DIMENSION_MM}
          max={MAX_PAGE_DIMENSION_MM}
          onChange={(value) => onChange({ pageSizeId: CUSTOM_PAGE_SIZE_ID, customPageWidthMm: value })}
        />
        <LayoutNumberField
          label={t('layoutPageHeightMm', { defaultValue: 'Page height (mm)' })}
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
  const { t } = useTranslation('editor')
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
            label={t(`layoutMargin_${edge}`, { defaultValue: layoutExtras[`layoutMargin_${edge}`] })}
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
  band,
  value,
  onChange,
}: {
  band: 'header' | 'footer'
  value: HeaderFooter
  onChange: (patch: Partial<HeaderFooter>) => void
}) {
  const { t } = useTranslation('editor')
  const label = (
    field: 'name' | 'enabled' | 'text' | 'align' | 'font' | 'size' | 'color' | 'bold' | 'italic' | 'underline',
  ) => {
    const key = `layoutBand_${band}_${field}` as const
    return t(key, { defaultValue: layoutExtras[key] })
  }
  return (
    <fieldset className="border-border flex flex-col gap-3 rounded border p-3">
      <legend className="px-1 text-sm font-semibold">{label('name')}</legend>
      <Toggle label={label('enabled')} value={value.enabled} onChange={(enabled) => onChange({ enabled })} />
      <Field label={label('text')}>
        <input
          type="text"
          className={inputClass}
          value={value.text}
          onChange={(event) => onChange({ text: event.target.value })}
        />
      </Field>
      <p className="text-passive-1 text-xs">
        {t('layoutBandTokens', { defaultValue: 'Use {page} and {total} for page numbers.' })}
      </p>
      <div className="grid grid-cols-2 gap-2">
        <Choice
          label={label('align')}
          value={value.align}
          options={HEADER_FOOTER_ALIGNS}
          labelFor={(value) => {
            const key = `layoutBandAlign_${value as HeaderFooter['align']}` as const
            return t(key, { defaultValue: layoutExtras[key] })
          }}
          onChange={(align) => onChange({ align: align as HeaderFooter['align'] })}
        />
        <LayoutChoice
          label={label('font')}
          value={value.fontId ?? 'default'}
          items={HEADER_FOOTER_FONTS.map((font) => ({
            value: font.id,
            label: t(`layoutBandFont_${font.id}`, { defaultValue: font.label }),
          }))}
          onChange={(fontId) => onChange({ fontId: fontId as HeaderFooter['fontId'] })}
        />
        <LayoutNumberField
          label={label('size')}
          value={value.fontSizePt}
          min={MIN_HF_FONT_PT}
          max={MAX_HF_FONT_PT}
          optional
          onChange={(fontSizePt) => onChange({ fontSizePt })}
        />
        <Field label={label('color')}>
          <span className="flex gap-2">
            <input
              type="color"
              aria-label={label('color')}
              value={value.color ?? '#000000'}
              onChange={(event) => onChange({ color: event.target.value })}
            />
            <button
              type="button"
              className="text-info text-xs underline"
              onClick={() => onChange({ color: undefined })}
            >
              {t('layoutBandAuto', { defaultValue: 'Automatic' })}
            </button>
          </span>
        </Field>
      </div>
      <div className="flex flex-wrap gap-3">
        {(['bold', 'italic', 'underline'] as const).map((style) => (
          <Toggle
            key={style}
            label={label(style)}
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
  const { t } = useTranslation('editor')
  const band = (key: 'header' | 'footer', patch: Partial<HeaderFooter>) =>
    onChange({ [key]: { ...layout[key], ...patch } })
  return (
    <>
      <fieldset className="border-border flex flex-col gap-3 rounded border p-3">
        <legend className="px-1 text-sm font-semibold">
          {t('layoutPageNumbering', { defaultValue: 'Page numbering' })}
        </legend>
        <Toggle
          label={t('layoutEnablePageNumbering', { defaultValue: 'Enable page numbering' })}
          value={layout.pageNumbering.enabled}
          onChange={(enabled) => onChange({ pageNumbering: { ...layout.pageNumbering, enabled } })}
        />
        <div className="grid grid-cols-2 gap-3">
          <Choice
            label={t('layoutPageNumberFormat', { defaultValue: 'Number format' })}
            value={layout.pageNumbering.format}
            options={PAGE_NUMBER_FORMATS}
            labelFor={(format) => pageNumberFormatSample(format as NoteLayout['pageNumbering']['format'], t)}
            onChange={(format) =>
              onChange({
                pageNumbering: { ...layout.pageNumbering, format: format as NoteLayout['pageNumbering']['format'] },
              })
            }
          />
          <Choice
            label={t('layoutPageNumberLocation', { defaultValue: 'Number location' })}
            value={layout.pageNumbering.location}
            options={['header', 'footer']}
            labelFor={(value) => {
              const key = `layoutBand_${value as 'header' | 'footer'}_name` as const
              return t(key, { defaultValue: layoutExtras[key] })
            }}
            onChange={(location) =>
              onChange({ pageNumbering: { ...layout.pageNumbering, location: location as 'header' | 'footer' } })
            }
          />
          <Choice
            label={t('layoutPageNumberAlignment', { defaultValue: 'Number alignment' })}
            value={layout.pageNumbering.align}
            options={HEADER_FOOTER_ALIGNS}
            labelFor={(value) => {
              const key = `layoutBandAlign_${value as HeaderFooter['align']}` as const
              return t(key, { defaultValue: layoutExtras[key] })
            }}
            onChange={(align) =>
              onChange({ pageNumbering: { ...layout.pageNumbering, align: align as HeaderFooter['align'] } })
            }
          />
          <LayoutNumberField
            label={t('layoutPageNumberStart', { defaultValue: 'Start at page' })}
            value={layout.pageNumbering.startAt}
            min={1}
            max={MAX_PAGE_START}
            onChange={(startAt) => onChange({ pageNumbering: { ...layout.pageNumbering, startAt: startAt ?? 1 } })}
          />
        </div>
      </fieldset>
      <BandFields band="header" value={layout.header} onChange={(patch) => band('header', patch)} />
      <BandFields band="footer" value={layout.footer} onChange={(patch) => band('footer', patch)} />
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
  const { t, i18n } = useTranslation('editor')
  const sizes = regionalPageSizeOptions(i18n.resolvedLanguage ?? 'en', navigator.language)
  return (
    <div className="flex flex-col gap-4">
      {!section && (
        <div className="flex flex-wrap gap-3">
          <Toggle
            label={t('layoutEditOnPages', { defaultValue: 'Edit on pages' })}
            value={layout.pagedEditing}
            onChange={(pagedEditing) => onChange({ pagedEditing })}
          />
          <Toggle
            label={t('layoutSidePreview', { defaultValue: 'Page preview beside editor' })}
            value={layout.pagePreview}
            onChange={(pagePreview) => onChange({ pagePreview })}
          />
        </div>
      )}
      <div className="grid grid-cols-2 gap-3">
        <LayoutChoice
          label={t('layoutPageSize', { defaultValue: 'Page size' })}
          value={layout.pageSizeId}
          items={[
            ...sizes.map((option) => ({
              value: option.id,
              label: t(`layoutPaper_${option.id}`, { defaultValue: option.label }),
            })),
            { value: CUSTOM_PAGE_SIZE_ID, label: t('layoutCustom', { defaultValue: 'Custom' }) },
          ]}
          onChange={(pageSizeId) => onChange({ pageSizeId })}
        />
        <LayoutChoice
          label={t('layoutOrientation', { defaultValue: 'Orientation' })}
          value={layout.orientation}
          items={[
            { value: 'portrait', label: t('layoutPortrait', { defaultValue: 'Portrait' }) },
            { value: 'landscape', label: t('layoutLandscape', { defaultValue: 'Landscape' }) },
          ]}
          onChange={(orientation) => onChange({ orientation: orientation as NoteLayout['orientation'] })}
        />
      </div>
      {layout.pageSizeId === CUSTOM_PAGE_SIZE_ID && <CustomPageSizeFields layout={layout} onChange={onChange} />}
      <div className="grid grid-cols-2 gap-3">
        <LayoutChoice
          label={t('layoutMargins', { defaultValue: 'Margins' })}
          value={layout.marginId}
          items={[
            ...MARGIN_PRESETS.map((preset) => ({
              value: preset.id,
              label: t(`layoutMarginPreset_${preset.id}`, { defaultValue: preset.label }),
            })),
            { value: CUSTOM_MARGIN_ID, label: t('layoutCustom', { defaultValue: 'Custom' }) },
          ]}
          onChange={(marginId) => onChange({ marginId })}
        />
      </div>
      {layout.marginId === CUSTOM_MARGIN_ID && <CustomPageMarginFields layout={layout} onChange={onChange} />}
      <fieldset className="border-border rounded border p-3">
        <legend className="px-1 text-sm font-semibold">
          {t('pageLayoutTextColumns', { defaultValue: 'Text columns' })}
        </legend>
        <PageColumnFields layout={layout} onChange={onChange} />
      </fieldset>
      <PageBandFields layout={layout} onChange={onChange} />
      {!section && (
        <>
          <fieldset className="border-border rounded border p-3">
            <legend className="px-1 text-sm font-semibold">{t('watermark')}</legend>
            <WatermarkFields layout={layout} onChange={onChange} />
          </fieldset>
          <fieldset className="border-border flex flex-col gap-2 rounded border p-3">
            <legend className="px-1 text-sm font-semibold">
              {t('layoutScreenNavigation', { defaultValue: 'On-screen navigation' })}
            </legend>
            <Toggle
              label={t('layoutShowLineNumbers', { defaultValue: 'Show line numbers' })}
              value={layout.lineNumbers}
              onChange={(lineNumbers) => onChange({ lineNumbers })}
            />
            <Toggle
              label={t('layoutShowMinimap', { defaultValue: 'Show minimap' })}
              value={layout.minimap}
              onChange={(minimap) => onChange({ minimap })}
            />
            <Toggle
              label={t('layoutShowOutline', { defaultValue: 'Show document outline' })}
              value={layout.navigation.visible}
              onChange={(visible) => onChange({ navigation: { ...layout.navigation, visible } })}
            />
            <Toggle
              label={t('layoutShowOutlineBookmarks', { defaultValue: 'Show bookmarks in outline' })}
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
