import { DEFAULT_NOTE_LAYOUT } from '@/Components/SuperEditor/Layout/layoutSettings'
import { exportPreflight } from './exportPreflight'

const body = JSON.stringify({
  root: {
    children: [
      { type: 'form-field', field: { label: 'Date' } },
      { type: 'paragraph', children: [{ type: 'inline-math' }] },
      { type: 'page-break', sectionLayout: { orientation: 'landscape' } },
    ],
  },
})

test('describes the actual format trade-offs for the current note', () => {
  const layout = { ...DEFAULT_NOTE_LAYOUT, columns: 2, watermark: { ...DEFAULT_NOTE_LAYOUT.watermark, enabled: true } }
  expect(exportPreflight(body, layout, 'pdf')).toEqual({
    blockers: ['exportPreflightPdfColumns'],
    warnings: ['exportPreflightMathSource', 'exportPreflightNoSectionLayouts', 'exportPreflightWatermark'],
    preserved: ['exportPreflightFillable'],
  })
  expect(exportPreflight(body, layout, 'docx')).toEqual({
    blockers: [],
    warnings: ['exportPreflightNoFillable', 'exportPreflightWatermark'],
    preserved: ['exportPreflightEditableMath', 'exportPreflightSectionLayouts', 'exportPreflightColumns'],
  })
})

test('reports the PDF header and footer space error before exporting', () => {
  const layout = {
    ...DEFAULT_NOTE_LAYOUT,
    pageSizeId: 'custom',
    customPageHeightMm: 25,
    marginId: 'custom',
    customMargin: '10mm',
    pageNumbering: { ...DEFAULT_NOTE_LAYOUT.pageNumbering, enabled: true },
  }
  expect(exportPreflight('', layout, 'pdf').blockers).toEqual(['viewPdfHeaderFooterLeaveNoPage'])
  expect(exportPreflight('', layout, 'docx').blockers).toEqual([])
})
