/** @jest-environment jsdom */
import {
  CUSTOM_PAGE_SIZE_ID,
  DEFAULT_NOTE_LAYOUT,
  loadLayoutDefaults,
  loadNoteLayout,
  normalizeNoteLayout,
  resetNoteLayout,
  resolvePageCssSize,
  resolvePageDimensionsMm,
  saveLayoutDefaults,
  saveNoteLayout,
} from './layoutSettings'
import { applyPrintLayout, PRINT_BODY_ID, PRINT_WATERMARK_ID, removePrintLayout } from './applyPrintLayout'

beforeEach(() => localStorage.clear())
afterEach(removePrintLayout)

it('applies all configured defaults only to notes without explicit layout overrides', () => {
  const original = normalizeNoteLayout({ ...DEFAULT_NOTE_LAYOUT, pageSizeId: 'letter', columns: 2 })
  saveNoteLayout('existing', original)
  const defaults = normalizeNoteLayout({
    pageSizeId: CUSTOM_PAGE_SIZE_ID,
    customPageWidthMm: 180,
    customPageHeightMm: 240,
    orientation: 'landscape',
    marginId: 'custom',
    customMargin: '12mm',
    columns: 3,
    pageNumbering: { enabled: true, format: 'n-of-total', align: 'right', location: 'header', startAt: 5 },
    header: {
      enabled: true,
      text: 'Report {page}',
      align: 'left',
      fontId: 'serif',
      fontSizePt: 14,
      bold: true,
      italic: true,
      underline: true,
      color: '#123456',
    },
    footer: { enabled: true, text: 'Footer', align: 'right', fontId: 'mono', fontSizePt: 10, color: '#654321' },
    navigation: { visible: true, showBookmarks: false },
    lineNumbers: true,
    minimap: true,
  })
  expect(saveLayoutDefaults(defaults)).toBe(true)
  expect(loadLayoutDefaults()).toEqual(defaults)
  expect(loadNoteLayout('new-note')).toEqual(defaults)
  expect(loadNoteLayout(undefined)).toEqual(defaults)
  expect(loadNoteLayout('existing')).toEqual(original)
  resetNoteLayout('existing')
  expect(loadNoteLayout('existing')).toEqual(defaults)
})

it('preserves legacy per-note overrides when a field was added after the note was configured', () => {
  localStorage.setItem(
    'standardnotes.note.layout.v1',
    JSON.stringify({ legacy: { pageSizeId: 'a5', orientation: 'portrait' } }),
  )
  saveLayoutDefaults(
    normalizeNoteLayout({ pageSizeId: 'custom', customPageWidthMm: 120, header: { enabled: true, text: 'default' } }),
  )
  expect(loadNoteLayout('legacy')).toEqual(normalizeNoteLayout({ pageSizeId: 'a5', orientation: 'portrait' }))
})

it('rejects malformed persisted defaults and bounds custom dimensions', () => {
  localStorage.setItem('standardnotes.note.layout.defaults.v1', 'invalid-json')
  expect(loadLayoutDefaults()).toEqual(DEFAULT_NOTE_LAYOUT)
  const normalized = normalizeNoteLayout({ pageSizeId: 'custom', customPageWidthMm: -20, customPageHeightMm: 999999 })
  expect(resolvePageDimensionsMm(normalized)).toEqual({ widthMm: 10, heightMm: 2000 })
  expect(normalizeNoteLayout({ customPageWidthMm: NaN, customPageHeightMm: '20mm' })).toEqual(DEFAULT_NOTE_LAYOUT)
})

it('prints explicit custom dimensions with orientation applied once, without invalid orientation keywords', () => {
  saveNoteLayout(
    'custom',
    normalizeNoteLayout({
      pageSizeId: 'custom',
      customPageWidthMm: 120,
      customPageHeightMm: 180,
      orientation: 'landscape',
      columns: 2,
      columnSizing: { gapMm: 9.5, separator: true, weights: [1, 2] },
    }),
  )
  const css = applyPrintLayout('custom').textContent!
  expect(css).toContain('size: 180mm 120mm;')
  expect(css).not.toContain('180mm 120mm landscape')
  expect(css).toContain('column-count: 2')
  expect(css).toContain('column-gap: 9.5mm')
  expect(css).toContain('column-rule: 1px solid currentColor')
  expect(loadNoteLayout('custom').columnSizing).toEqual({ gapMm: 9.5, separator: true, weights: [1, 2] })
  expect(resolvePageCssSize(normalizeNoteLayout({ pageSizeId: 'tabloid', orientation: 'landscape' }))).toBe(
    '431.8mm 279.4mm',
  )
  expect(resolvePageCssSize(DEFAULT_NOTE_LAYOUT)).toBe('A4 portrait')
})

it('keeps screen navigation off by default, strictly validates persisted toggles, and excludes them from print', () => {
  expect(normalizeNoteLayout(undefined)).toMatchObject({ lineNumbers: false, minimap: false })
  expect(normalizeNoteLayout({ lineNumbers: 'true', minimap: 1 })).toMatchObject({ lineNumbers: false, minimap: false })
  saveNoteLayout('screen-tools', normalizeNoteLayout({ lineNumbers: true, minimap: true }))
  expect(loadNoteLayout('screen-tools')).toMatchObject({ lineNumbers: true, minimap: true })
  const on = applyPrintLayout('screen-tools').textContent
  const off = applyPrintLayout('no-tools').textContent
  expect(on).toEqual(off)
})

it('persists watermark appearance and bounds malformed style settings', () => {
  expect(loadNoteLayout('legacy-note').watermark.enabled).toBe(false)
  const layout = normalizeNoteLayout({
    watermark: { enabled: true, text: 'Draft', color: '#AB12EF', font: 'unsafe', opacityPercent: 110, rotation: -999 },
  })
  saveNoteLayout('draft-note', layout)
  expect(loadNoteLayout('draft-note').watermark).toMatchObject({
    enabled: true,
    text: 'Draft',
    color: '#ab12ef',
    font: 'sans',
    opacityPercent: 100,
    rotation: -180,
    showOnScreen: true,
    showInPrint: true,
  })
  expect(loadNoteLayout('legacy-note').watermark.enabled).toBe(false)
})

it('places a fixed plain-text watermark in the isolated print snapshot and removes it when print is disabled', () => {
  const layout = normalizeNoteLayout({
    pageSizeId: 'custom',
    customPageWidthMm: 180,
    customPageHeightMm: 120,
    marginId: 'custom',
    customMargin: '9mm 8mm 7mm 12mm',
    watermark: {
      enabled: true,
      text: '<img src=x>\nDraft',
      opacityPercent: 23,
      fontSizePt: 32,
      rotation: -25,
      positionX: 75,
      positionY: 30,
    },
  })
  saveNoteLayout('print-watermark', layout)
  const snapshot = document.createElement('article')
  const body = document.createElement('div')
  body.id = PRINT_BODY_ID
  snapshot.appendChild(body)
  document.body.appendChild(snapshot)
  try {
    applyPrintLayout('print-watermark')
    const mark = snapshot.querySelector<HTMLElement>(`#${PRINT_WATERMARK_ID}`)!
    expect(mark.textContent).toBe('<img src=x>\nDraft')
    expect(mark.childElementCount).toBe(0)
    expect(mark.style.position).toBe('fixed')
    expect(mark.style.left).toBe('123mm')
    expect(mark.style.top).toBe('27mm')
    expect(mark.style.opacity).toBe('0.23')
    expect(mark.style.fontSize).toBe('32pt')
    expect(mark.style.transform).toContain('rotate(-25deg)')
    saveNoteLayout('print-watermark', { ...layout, watermark: { ...layout.watermark, showInPrint: false } })
    applyPrintLayout('print-watermark')
    expect(snapshot.querySelector(`#${PRINT_WATERMARK_ID}`)).toBeNull()
  } finally {
    snapshot.remove()
  }
})
