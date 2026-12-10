/**
 * Pure, framework-free helpers for rendering page numbers / header-footer text in
 * the PDF export. They live outside PDFWorker.worker.tsx (which can't be imported
 * in jest — it calls comlink `expose()` at module load and needs a Worker global)
 * so the numbering/format/token logic is unit-testable, while the worker just
 * consumes them inside its `<Text fixed render={...}>` callbacks.
 */
import type { PageNumberFormat } from '../../../Layout/layoutSettings'
import {
  geometryMargins,
  hasBandAt,
  millimetersToPoints,
  PageGeometryError,
  pageNumberPattern,
  validatedPageGeometry,
  type PageLayoutOptions,
} from '../DocExport/PageLayoutOptions'
import { PDF_HEADER_FOOTER_RESERVE } from './PDFLayoutConstants'

/** Validate before crossing the worker boundary so callers keep the error's translation key. */
export function validatePdfPageGeometry(options?: PageLayoutOptions): PageLayoutOptions['geometry'] {
  if (!options?.geometry) {
    return undefined
  }
  const geometry = validatedPageGeometry(options.geometry)
  if (geometry.columns > 1) {
    throw new PageGeometryError('viewPdfRequiresSingleColumn')
  }
  const { top, bottom } = geometryMargins(geometry)
  const bandCount = Number(hasBandAt(options, 'header')) + Number(hasBandAt(options, 'footer'))
  if (
    millimetersToPoints(geometry.heightMm) <=
    millimetersToPoints(top) + millimetersToPoints(bottom) + bandCount * PDF_HEADER_FOOTER_RESERVE
  ) {
    throw new PageGeometryError('viewPdfHeaderFooterLeaveNoPage')
  }
  return geometry
}

/** Format a (already offset) page number per the chosen format. */
export const formatPdfPageNumber = (
  format: PageNumberFormat,
  pageNumber: number,
  totalPages: number,
  label?: string,
  formatNumber?: (value: number) => string,
): string => substitutePageTokens(pageNumberPattern(format, label), pageNumber, totalPages, 0, formatNumber)

/**
 * Substitute `{page}` / `{total}` in a header/footer text. `offset` shifts the
 * displayed page number so it matches the docx/odt `startAt` semantics (page 1
 * shows `1 + offset`).
 */
export const substitutePageTokens = (
  text: string,
  pageNumber: number,
  totalPages: number,
  offset: number,
  formatNumber: (value: number) => string = String,
): string =>
  text.replace(/\{page\}/g, formatNumber(pageNumber + offset)).replace(/\{total\}/g, formatNumber(totalPages))

/** CSS `text-align` value for a header/footer alignment (identity, but typed). */
export const pdfTextAlign = (align: 'left' | 'center' | 'right'): 'left' | 'center' | 'right' => align
