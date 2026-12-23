/**
 * Standard Red Notes: per-note document "Layout" settings for the Super editor.
 *
 * These drive the page layout used when PRINTING / EXPORTING a note: page size,
 * orientation, margins, and the number of text columns the note content flows
 * into. They are web-local (unsynced) and stored in localStorage under a single
 * versioned key as a `{ [noteUuid]: NoteLayout }` map, mirroring the other
 * `*Settings.ts` modules. snjs models are intentionally left untouched.
 *
 * Never throws — malformed storage falls back to the defaults.
 */

/** A selectable page-size option. `cssSize` is the CSS `@page size` keyword/dimensions. */
export type PageSizeOption = {
  /** Stable id persisted per note. */
  id: string
  /** Human-readable label shown in the dropdown. */
  label: string
  /**
   * The portrait-orientation CSS dimensions for `@page { size: <cssSize> }`.
   * For named sizes CSS understands (A3/A4/A5/Letter/Legal) we emit the keyword;
   * for sizes without a CSS keyword we emit explicit dimensions. Orientation is
   * appended separately (e.g. `A4 landscape`).
   */
  cssSize: string
}

/** Portrait dimensions in millimetres, shared by editing and exports. */
const paperDimensions: Record<string, [number, number]> = {
  a4: [210, 297],
  a3: [297, 420],
  a5: [148, 210],
  a6: [105, 148],
  a2: [420, 594],
  a1: [594, 841],
  a0: [841, 1189],
  b4: [250, 353],
  b5: [176, 250],
  'jis-b4': [257, 364],
  'jis-b5': [182, 257],
  letter: [215.9, 279.4],
  legal: [215.9, 355.6],
  tabloid: [279.4, 431.8],
  statement: [139.7, 215.9],
  executive: [184.15, 266.7],
  folio: [215.9, 330.2],
  quarto: [215, 275],
  'envelope-dl': [110, 220],
  'envelope-c5': [162, 229],
  'envelope-c6': [114, 162],
}

const paperLabels: Record<string, string> = {
  b4: 'ISO B4',
  b5: 'ISO B5',
  'jis-b4': 'JIS B4',
  'jis-b5': 'JIS B5',
  'envelope-dl': 'DL envelope',
  'envelope-c5': 'C5 envelope',
  'envelope-c6': 'C6 envelope',
}
const namedPaperSizes: Record<string, string> = {
  a3: 'A3',
  a4: 'A4',
  a5: 'A5',
  a6: 'A6',
  letter: 'letter',
  legal: 'legal',
}

export const PAGE_SIZE_OPTIONS: PageSizeOption[] = Object.entries(paperDimensions).map(([id, [width, height]]) => ({
  id,
  label: paperLabels[id] ?? (/^a\d$/u.test(id) ? id.toUpperCase() : id[0].toUpperCase() + id.slice(1)),
  cssSize: namedPaperSizes[id] ?? `${width}mm ${height}mm`,
}))

export function regionalPageSizeOptions(interfaceLocale: string, browserLocale?: string): PageSizeOption[] {
  let region: string | undefined
  try {
    const locale = new Intl.Locale(interfaceLocale)
    // A language-only selection such as English should respect a matching device region.
    const deviceLocale = browserLocale ? new Intl.Locale(browserLocale) : locale
    region =
      locale.region ??
      (deviceLocale.language === locale.language ? deviceLocale.region : undefined) ??
      locale.maximize().region
  } catch {
    // Unexpected locale strings use the international sizes.
  }
  const preferred =
    region === 'JP'
      ? ['a4', 'jis-b5', 'jis-b4', 'a3', 'a5']
      : region && ['US', 'CA', 'MX', 'PH'].includes(region)
        ? ['letter', 'legal', 'tabloid', 'statement', 'executive', 'a4']
        : ['a4', 'a3', 'a5', 'a6', 'b5']
  const rank = new Map(preferred.map((id, index) => [id, index]))
  return [...PAGE_SIZE_OPTIONS].sort(
    (left, right) => (rank.get(left.id) ?? preferred.length) - (rank.get(right.id) ?? preferred.length),
  )
}

export const DEFAULT_PAGE_SIZE_ID = 'a4'
export const CUSTOM_PAGE_SIZE_ID = 'custom'
export const MIN_PAGE_DIMENSION_MM = 10
export const MAX_PAGE_DIMENSION_MM = 2000

export type PageOrientation = 'portrait' | 'landscape'

/** Built-in margin presets (the value is a CSS length applied to all four sides). */
export type MarginPreset = {
  id: string
  label: string
  /** CSS length used for `@page { margin: <value> }`. */
  value: string
}

export const MARGIN_PRESETS: MarginPreset[] = [
  { id: 'normal', label: 'Normal', value: '1.5cm' },
  { id: 'narrow', label: 'Narrow', value: '0.5cm' },
  { id: 'wide', label: 'Wide', value: '2.5cm' },
  { id: 'none', label: 'None', value: '0' },
]

export const DEFAULT_MARGIN_ID = 'normal'

/** Sentinel id used when the user typed their own margin value. */
export const CUSTOM_MARGIN_ID = 'custom'

export const MIN_COLUMNS = 1
export const MAX_COLUMNS = 6
export const DEFAULT_COLUMN_GAP_MM = 5
export const MAX_COLUMN_GAP_MM = 100
export const MIN_COLUMN_WEIGHT = 0.01
export const MAX_COLUMN_WEIGHT = 1000

export type ColumnSizing = {
  gapMm: number
  separator: boolean
  /** Relative text widths in reading order. An empty array means equal widths. */
  weights: number[]
}

export function validColumnWeights(weights: unknown, count: number): weights is number[] {
  return (
    Array.isArray(weights) &&
    weights.length === count &&
    weights.every(
      (weight: unknown) => typeof weight === 'number' && weight >= MIN_COLUMN_WEIGHT && weight <= MAX_COLUMN_WEIGHT,
    )
  )
}

export function columnWidthsMm(printableWidth: number, count: number, gapMm: number, weights: readonly number[]) {
  const available = printableWidth - (count - 1) * gapMm
  if (weights.length === 0) {
    return Array.from({ length: count }, () => available / count)
  }
  const total = weights.reduce((sum, weight) => sum + weight, 0)
  return weights.map((weight) => (available * weight) / total)
}

/** Highest start-at page number we accept (guards against absurd persisted values). */
export const MAX_PAGE_START = 100000

/** How a page number is rendered in the paginated (docx/odt/pdf) output. */
export type PageNumberFormat = 'n' | 'n-of-total' | 'page-n' // "1" | "1 / 8" | "Page 1"
/** Horizontal placement of header/footer/page-number content. */
export type HeaderFooterAlign = 'left' | 'center' | 'right'

/**
 * Portable font-family choice for header/footer text. Deliberately a tiny generic
 * whitelist (not arbitrary names) so every output format — docx, ODF, and the
 * react-pdf standard-14 set (no font registration) — maps it to a concrete font
 * that renders predictably. `default` means "no font override" (format default).
 */
export type HeaderFooterFontId = 'default' | 'serif' | 'sans' | 'mono'
export const HEADER_FOOTER_FONTS: { id: HeaderFooterFontId; label: string }[] = [
  { id: 'default', label: 'Default' },
  { id: 'serif', label: 'Serif' },
  { id: 'sans', label: 'Sans-serif' },
  { id: 'mono', label: 'Monospace' },
]
export const HEADER_FOOTER_FONT_IDS: HeaderFooterFontId[] = HEADER_FOOTER_FONTS.map((f) => f.id)

/** Inclusive bounds for a header/footer font size (points). */
export const MIN_HF_FONT_PT = 6
export const MAX_HF_FONT_PT = 72

export const WATERMARK_TEXT_MAX = 160
export const WATERMARK_FONT_MIN_PT = 8
export const WATERMARK_FONT_MAX_PT = 144
export const WATERMARK_FONTS = ['sans', 'serif', 'mono'] as const

export type WatermarkSettings = {
  enabled: boolean
  text: string
  font: (typeof WATERMARK_FONTS)[number]
  fontSizePt: number
  bold: boolean
  italic: boolean
  color?: string
  opacityPercent: number
  rotation: number
  /** Physical horizontal and vertical percentages of the complete sheet. */
  positionX: number
  positionY: number
  showOnScreen: boolean
  showInPrint: boolean
}

export const DEFAULT_WATERMARK: WatermarkSettings = {
  enabled: false,
  text: '',
  font: 'sans',
  fontSizePt: 48,
  bold: true,
  italic: false,
  opacityPercent: 16,
  rotation: -35,
  positionX: 50,
  positionY: 50,
  showOnScreen: true,
  showInPrint: true,
}

/** Page numbering config carried in the paginated output (default OFF). */
export type PageNumbering = {
  enabled: boolean
  format: PageNumberFormat
  align: HeaderFooterAlign
  /** Where the number sits — in the running header or footer. */
  location: 'header' | 'footer'
  /** First page's displayed number (clamped >= 1). */
  startAt: number
}

/**
 * A running header/footer line (default OFF). `text` is free text that may embed
 * the `{page}` / `{total}` tokens, substituted with the live page-number /
 * page-count field by each generator (docx field, ODF `<text:page-number>`,
 * PDF `render`). Without a token it is static text.
 */
export type HeaderFooter = {
  enabled: boolean
  text: string
  align: HeaderFooterAlign
  /**
   * Optional per-band text style. ALL optional and absent by default — a legacy
   * record or the default carries NONE of these keys, so it maps to the minimal
   * options shape and exports byte-identically. Each generator omits its output
   * for an absent field (⇒ format default).
   */
  fontId?: HeaderFooterFontId
  /** Font size in points, clamped to MIN_HF_FONT_PT..MAX_HF_FONT_PT. */
  fontSizePt?: number
  bold?: boolean
  italic?: boolean
  underline?: boolean
  /** Validated lowercase `#rrggbb`; any invalid value is dropped, never emitted. */
  color?: string
}

/**
 * On-screen navigation sidebar (Word-style document outline) settings.
 *
 * This is a PURELY ON-SCREEN affordance — it drives a live outline of the note's
 * headings + bookmarks rendered beside the editor content, and has NOTHING to do
 * with print/export. It lives on `NoteLayout` only because that is the note's
 * per-note web-local settings bag the Layout popover already owns; the export
 * mapper (`noteLayoutToPageLayoutOptions`) deliberately IGNORES it so exported
 * docx/odt/pdf output stays byte-identical whether the sidebar is on or off.
 */
export type NavigationSettings = {
  /** Whether the outline sidebar is shown beside the editor (default OFF). */
  visible: boolean
  /** Whether the sidebar also lists the note's bookmarks (default ON). */
  showBookmarks: boolean
}

export type NoteLayout = {
  /** Screen-only guides and positioning. */
  showRuler: boolean
  showGridlines: boolean
  pageMovement: 'horizontal' | 'vertical'
  pageZoom: number
  readingZoom: number
  /** Screen-only paper editing and live page preview, independent of export content. */
  pagedEditing: boolean
  pagePreview: boolean
  /** Screen-only visual line gutter and document minimap; exports ignore both. */
  lineNumbers: boolean
  minimap: boolean
  /** Id from PAGE_SIZE_OPTIONS. */
  pageSizeId: string
  /** Portrait page dimensions in millimetres, used for the custom size. */
  customPageWidthMm: number
  customPageHeightMm: number
  orientation: PageOrientation
  /** Id from MARGIN_PRESETS, or CUSTOM_MARGIN_ID when `customMargin` is used. */
  marginId: string
  /** Free-text CSS length used when `marginId === CUSTOM_MARGIN_ID`. */
  customMargin: string
  /** Number of text columns the note content flows into (1 == single column). */
  columns: number
  columnSizing: ColumnSizing
  /**
   * Page numbering / header / footer for the paginated exports (docx/odt/pdf).
   * ALL default OFF, so an un-opted-in note exports byte-identically to before —
   * `normalizeNoteLayout` back-fills these onto legacy records (no migration).
   * Browser print cannot honor them (CSS `@page` margin boxes are unsupported);
   * see applyPrintLayout.ts.
   */
  pageNumbering: PageNumbering
  header: HeaderFooter
  footer: HeaderFooter
  watermark: WatermarkSettings
  /**
   * On-screen navigation sidebar (outline of headings + bookmarks). Defaults to
   * hidden. This is NOT an export band — the export mapper ignores it entirely.
   * `normalizeNoteLayout` back-fills it onto legacy records (no migration).
   */
  navigation: NavigationSettings
}

export const PAGE_ZOOM_PRESETS = [0, 0.5, 0.75, 1, 1.25, 1.5]

export const DEFAULT_NOTE_LAYOUT: NoteLayout = {
  showRuler: false,
  showGridlines: false,
  pageMovement: 'horizontal',
  pageZoom: 0,
  readingZoom: 1,
  pagedEditing: false,
  pagePreview: false,
  lineNumbers: false,
  minimap: false,
  pageSizeId: DEFAULT_PAGE_SIZE_ID,
  customPageWidthMm: 210,
  customPageHeightMm: 297,
  orientation: 'portrait',
  marginId: DEFAULT_MARGIN_ID,
  customMargin: '1cm',
  columns: 1,
  columnSizing: { gapMm: DEFAULT_COLUMN_GAP_MM, separator: false, weights: [] },
  pageNumbering: { enabled: false, format: 'page-n', align: 'center', location: 'footer', startAt: 1 },
  header: { enabled: false, text: '', align: 'center' },
  footer: { enabled: false, text: '', align: 'center' },
  watermark: DEFAULT_WATERMARK,
  navigation: { visible: false, showBookmarks: true },
}

export const PAGE_NUMBER_FORMATS: PageNumberFormat[] = ['n', 'n-of-total', 'page-n']
export const HEADER_FOOTER_ALIGNS: HeaderFooterAlign[] = ['left', 'center', 'right']

const STORAGE_KEY = 'standardnotes.note.layout.v1'
const DEFAULTS_STORAGE_KEY = 'standardnotes.note.layout.defaults.v1'
export const NOTE_LAYOUT_SETTINGS_CHANGED_EVENT = 'srn-note-layout-settings-changed'

const clampInt = (value: unknown, min: number, max: number, fallback: number): number => {
  const n = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(n)) {
    return fallback
  }
  return Math.min(max, Math.max(min, Math.round(n)))
}

const asString = (value: unknown, fallback: string): string => (typeof value === 'string' ? value : fallback)

const asEnum = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T => {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value) ? (value as T) : fallback
}

/** Coerce a persisted value into a safe PageNumbering. Never throws. */
function normalizePageNumbering(raw: unknown): PageNumbering {
  const c = (raw && typeof raw === 'object' ? raw : {}) as Partial<PageNumbering>
  return {
    enabled: c.enabled === true,
    format: asEnum(c.format, PAGE_NUMBER_FORMATS, DEFAULT_NOTE_LAYOUT.pageNumbering.format),
    align: asEnum(c.align, HEADER_FOOTER_ALIGNS, DEFAULT_NOTE_LAYOUT.pageNumbering.align),
    location: c.location === 'header' ? 'header' : 'footer',
    startAt: clampInt(c.startAt, 1, MAX_PAGE_START, DEFAULT_NOTE_LAYOUT.pageNumbering.startAt),
  }
}

/** Clamp a persisted header/footer font size into range, or omit when not a finite number. */
const normalizeHfFontSize = (value: unknown): number | undefined => {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return undefined
  }
  return Math.min(MAX_HF_FONT_PT, Math.max(MIN_HF_FONT_PT, Math.round(value)))
}

/** Validate + normalize a hex color to lowercase `#rrggbb`, or omit when invalid. */
const normalizeHexColor = (value: unknown): string | undefined => {
  if (typeof value !== 'string') {
    return undefined
  }
  const match = value.trim().match(/^#?([0-9a-fA-F]{6})$/)
  return match ? `#${match[1].toLowerCase()}` : undefined
}

/**
 * Coerce a persisted value into a safe HeaderFooter. Never throws.
 *
 * The optional style fields are set ONLY when validly present, so a legacy record
 * (and the default) keeps the minimal `{ enabled, text, align }` shape — that is
 * what keeps the mapper/export byte-identical with no migration. A `fontId` of
 * `default` is treated as "no font" and dropped for the same reason.
 */
function normalizeHeaderFooter(raw: unknown, fallback: HeaderFooter): HeaderFooter {
  const c = (raw && typeof raw === 'object' ? raw : {}) as Partial<HeaderFooter>
  const hf: HeaderFooter = {
    enabled: c.enabled === true,
    text: asString(c.text, fallback.text),
    align: asEnum(c.align, HEADER_FOOTER_ALIGNS, fallback.align),
  }
  if (
    typeof c.fontId === 'string' &&
    (HEADER_FOOTER_FONT_IDS as readonly string[]).includes(c.fontId) &&
    c.fontId !== 'default'
  ) {
    hf.fontId = c.fontId as HeaderFooterFontId
  }
  const fontSizePt = normalizeHfFontSize(c.fontSizePt)
  if (fontSizePt != null) {
    hf.fontSizePt = fontSizePt
  }
  if (c.bold === true) {
    hf.bold = true
  }
  if (c.italic === true) {
    hf.italic = true
  }
  if (c.underline === true) {
    hf.underline = true
  }
  const color = normalizeHexColor(c.color)
  if (color) {
    hf.color = color
  }
  return hf
}

/**
 * Coerce a persisted value into a safe NavigationSettings. Never throws.
 * `visible` defaults OFF (only strict `true` shows it); `showBookmarks` defaults
 * ON (only strict `false` disables it) so a legacy record without the field still
 * lists bookmarks once the sidebar is turned on.
 */
function normalizeNavigation(raw: unknown): NavigationSettings {
  const c = (raw && typeof raw === 'object' ? raw : {}) as Partial<NavigationSettings>
  return {
    visible: c.visible === true,
    showBookmarks: c.showBookmarks !== false,
  }
}

function normalizeWatermark(raw: unknown): WatermarkSettings {
  const c = (raw && typeof raw === 'object' ? raw : {}) as Partial<WatermarkSettings>
  const color = normalizeHexColor(c.color)
  const number = (value: unknown, min: number, max: number, fallback: number) => {
    return typeof value === 'number' ? clampInt(value, min, max, fallback) : fallback
  }
  return {
    enabled: c.enabled === true,
    text: asString(c.text, DEFAULT_WATERMARK.text).slice(0, WATERMARK_TEXT_MAX),
    font: asEnum(c.font, WATERMARK_FONTS, DEFAULT_WATERMARK.font),
    fontSizePt: number(c.fontSizePt, WATERMARK_FONT_MIN_PT, WATERMARK_FONT_MAX_PT, DEFAULT_WATERMARK.fontSizePt),
    bold: c.bold !== false,
    italic: c.italic === true,
    ...(color ? { color } : {}),
    opacityPercent: number(c.opacityPercent, 0, 100, DEFAULT_WATERMARK.opacityPercent),
    rotation: number(c.rotation, -180, 180, DEFAULT_WATERMARK.rotation),
    positionX: number(c.positionX, 0, 100, DEFAULT_WATERMARK.positionX),
    positionY: number(c.positionY, 0, 100, DEFAULT_WATERMARK.positionY),
    showOnScreen: c.showOnScreen !== false,
    showInPrint: c.showInPrint !== false,
  }
}

/** Coerce an arbitrary persisted value into a safe NoteLayout. Never throws. */
export function normalizeNoteLayout(raw: unknown): NoteLayout {
  if (!raw || typeof raw !== 'object') {
    return DEFAULT_NOTE_LAYOUT
  }
  const candidate = raw as Partial<NoteLayout>

  const pageSizeId =
    candidate.pageSizeId === CUSTOM_PAGE_SIZE_ID ||
    PAGE_SIZE_OPTIONS.some((option) => option.id === candidate.pageSizeId)
      ? (candidate.pageSizeId as string)
      : DEFAULT_NOTE_LAYOUT.pageSizeId

  const orientation: PageOrientation = candidate.orientation === 'landscape' ? 'landscape' : 'portrait'

  const isKnownMargin =
    candidate.marginId === CUSTOM_MARGIN_ID || MARGIN_PRESETS.some((preset) => preset.id === candidate.marginId)
  const marginId = isKnownMargin ? (candidate.marginId as string) : DEFAULT_NOTE_LAYOUT.marginId
  const columns = clampInt(candidate.columns, MIN_COLUMNS, MAX_COLUMNS, DEFAULT_NOTE_LAYOUT.columns)
  const sizing = candidate.columnSizing
  const gap = sizing?.gapMm

  return {
    pagedEditing: candidate.pagedEditing === true,
    pagePreview: candidate.pagePreview === true,
    showRuler: candidate.showRuler === true,
    showGridlines: candidate.showGridlines === true,
    pageMovement: candidate.pageMovement === 'vertical' ? 'vertical' : 'horizontal',
    readingZoom:
      typeof candidate.readingZoom === 'number' && Number.isFinite(candidate.readingZoom)
        ? Math.min(3, Math.max(0.5, candidate.readingZoom))
        : 1,
    pageZoom:
      typeof candidate.pageZoom === 'number' && PAGE_ZOOM_PRESETS.includes(candidate.pageZoom) ? candidate.pageZoom : 0,
    lineNumbers: candidate.lineNumbers === true,
    minimap: candidate.minimap === true,
    pageSizeId,
    customPageWidthMm: normalizePageDimension(candidate.customPageWidthMm, DEFAULT_NOTE_LAYOUT.customPageWidthMm),
    customPageHeightMm: normalizePageDimension(candidate.customPageHeightMm, DEFAULT_NOTE_LAYOUT.customPageHeightMm),
    orientation,
    marginId,
    customMargin: asString(candidate.customMargin, DEFAULT_NOTE_LAYOUT.customMargin),
    columns,
    columnSizing: {
      gapMm:
        typeof gap === 'number' && Number.isFinite(gap)
          ? Math.min(MAX_COLUMN_GAP_MM, Math.max(0, gap))
          : DEFAULT_COLUMN_GAP_MM,
      separator: sizing?.separator === true,
      weights: columns > 1 && validColumnWeights(sizing?.weights, columns) ? [...sizing.weights] : [],
    },
    pageNumbering: normalizePageNumbering(candidate.pageNumbering),
    header: normalizeHeaderFooter(candidate.header, DEFAULT_NOTE_LAYOUT.header),
    footer: normalizeHeaderFooter(candidate.footer, DEFAULT_NOTE_LAYOUT.footer),
    watermark: normalizeWatermark(candidate.watermark),
    navigation: normalizeNavigation(candidate.navigation),
  }
}

type LayoutMap = Record<string, NoteLayout>

function loadAllLayouts(): LayoutMap {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) {
      return {}
    }
    const parsed = JSON.parse(raw) as unknown
    if (!parsed || typeof parsed !== 'object') {
      return {}
    }
    const result: LayoutMap = {}
    for (const [uuid, value] of Object.entries(parsed as Record<string, unknown>)) {
      result[uuid] = normalizeNoteLayout(value)
    }
    return result
  } catch {
    return {}
  }
}

/** Load a single note's layout (defaults when absent / unparseable). */
export function loadNoteLayout(noteUuid: string | undefined): NoteLayout {
  if (!noteUuid) {
    return loadLayoutDefaults()
  }
  const all = loadAllLayouts()
  return all[noteUuid] ? normalizeNoteLayout(all[noteUuid]) : loadLayoutDefaults()
}

/** Browser-local defaults apply only until a note receives its own layout. */
export function loadLayoutDefaults(): NoteLayout {
  try {
    return normalizeNoteLayout(JSON.parse(localStorage.getItem(DEFAULTS_STORAGE_KEY) ?? 'null'))
  } catch {
    return normalizeNoteLayout(undefined)
  }
}

export function saveLayoutDefaults(layout: NoteLayout): boolean {
  try {
    localStorage.setItem(DEFAULTS_STORAGE_KEY, JSON.stringify(normalizeNoteLayout(layout)))
    window.dispatchEvent(new Event(NOTE_LAYOUT_SETTINGS_CHANGED_EVENT))
    return true
  } catch {
    return false
  }
}

export function resetNoteLayout(noteUuid: string | undefined): void {
  if (!noteUuid) {
    return
  }
  try {
    const all = loadAllLayouts()
    delete all[noteUuid]
    localStorage.setItem(STORAGE_KEY, JSON.stringify(all))
    window.dispatchEvent(new Event(NOTE_LAYOUT_SETTINGS_CHANGED_EVENT))
  } catch {
    /* ignore quota / disabled storage */
  }
}

/** Persist a single note's layout, merging into the shared map. */
export function saveNoteLayout(noteUuid: string | undefined, layout: NoteLayout): void {
  if (!noteUuid) {
    return
  }
  try {
    const all = loadAllLayouts()
    all[noteUuid] = normalizeNoteLayout(layout)
    localStorage.setItem(STORAGE_KEY, JSON.stringify(all))
    window.dispatchEvent(new Event(NOTE_LAYOUT_SETTINGS_CHANGED_EVENT))
  } catch {
    /* ignore quota / disabled storage */
  }
}

/** Resolve the CSS the print/export layout needs from a NoteLayout. */
export function resolvePageSize(layout: NoteLayout): PageSizeOption {
  if (layout.pageSizeId === CUSTOM_PAGE_SIZE_ID) {
    const normalized = normalizeNoteLayout(layout)
    return {
      id: CUSTOM_PAGE_SIZE_ID,
      label: 'Custom',
      cssSize: `${normalized.customPageWidthMm}mm ${normalized.customPageHeightMm}mm`,
    }
  }
  return PAGE_SIZE_OPTIONS.find((option) => option.id === layout.pageSizeId) ?? PAGE_SIZE_OPTIONS[0]
}

function normalizePageDimension(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.round(Math.max(MIN_PAGE_DIMENSION_MM, Math.min(MAX_PAGE_DIMENSION_MM, value)) * 100) / 100
    : fallback
}

/** Concrete oriented dimensions shared by print and paginated exports. */
export function resolvePageDimensionsMm(layout: NoteLayout): { widthMm: number; heightMm: number } {
  const normalized = normalizeNoteLayout(layout)
  const [width, height] =
    normalized.pageSizeId === CUSTOM_PAGE_SIZE_ID
      ? [normalized.customPageWidthMm, normalized.customPageHeightMm]
      : (paperDimensions[normalized.pageSizeId] ?? paperDimensions.a4)
  return normalized.orientation === 'landscape'
    ? { widthMm: height, heightMm: width }
    : { widthMm: width, heightMm: height }
}

export function resolvePageCssSize(layout: NoteLayout): string {
  if (!namedPaperSizes[layout.pageSizeId]) {
    const { widthMm, heightMm } = resolvePageDimensionsMm(layout)
    return `${widthMm}mm ${heightMm}mm`
  }
  return `${resolvePageSize(layout).cssSize} ${layout.orientation}`
}

export type PageMargins = { top: number; right: number; bottom: number; left: number }

/** Physical lengths and CSS's standard one-to-four-value margin shorthand. */
export function parsePageMargins(value: string): PageMargins | undefined {
  const values = value.trim().split(/\s+/u)
  if (values.length > 4) {
    return undefined
  }
  const factors: Record<string, number> = { mm: 1, cm: 10, in: 25.4, pt: 25.4 / 72, pc: 25.4 / 6, px: 25.4 / 96 }
  const millimetres = values.map((entry) => {
    const match = /^(\d+(?:\.\d+)?|\.\d+)(mm|cm|in|pt|pc|px)?$/iu.exec(entry)
    if (!match || (!match[2] && Number(match[1]) !== 0)) {
      return NaN
    }
    return Number(match[1]) * (factors[match[2]?.toLowerCase()] ?? 1)
  })
  if (millimetres.some((entry) => !Number.isFinite(entry))) {
    return undefined
  }
  const [top, right = top, bottom = top, left = right] = millimetres
  return { top, right, bottom, left }
}

/** Resolve only validated physical lengths before interpolating the print stylesheet. */
export function resolveMargin(layout: NoteLayout): string {
  if (layout.marginId === CUSTOM_MARGIN_ID) {
    const trimmed = layout.customMargin.trim()
    return parsePageMargins(trimmed) ? trimmed : DEFAULT_NOTE_LAYOUT.customMargin
  }
  const preset = MARGIN_PRESETS.find((item) => item.id === layout.marginId)
  return preset ? preset.value : '1.5cm'
}
