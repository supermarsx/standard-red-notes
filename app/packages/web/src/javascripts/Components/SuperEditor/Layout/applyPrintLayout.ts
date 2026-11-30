/**
 * Standard Red Notes: bridge between a note's persisted `NoteLayout` and the
 * browser print pipeline. Right before `window.print()` we inject a single
 * dynamic `<style>` element into `<head>` that:
 *
 *   - sets `@page { size: <size> <orientation>; margin: <margin> }`, overriding
 *     the static `@page { margin: 1.5cm }` baked into `_print.scss`;
 *   - applies `column-count` (+ a column gap) to the isolated print body so the
 *     note content flows into the requested number of columns when printed;
 *   - turns the page-break decorator node into a hard `break-after: page`.
 *
 * The injected style id is fixed so a previous (un-removed) style is always
 * replaced rather than duplicated. `removePrintLayout()` cleans it up after.
 *
 * HONEST LIMITATION — page numbering / headers / footers (NoteLayout.pageNumbering
 * / header / footer, added in t48) are deliberately NOT applied here. Browsers do
 * not implement CSS `@page` margin boxes (`@bottom-center { content: counter(page) }`
 * et al.) — only print-specific engines (Prince, paged.js) do — and the browser's
 * own print dialog injects its own header/footer. Faking them with fixed-position
 * DOM would overlap content and repeat on the wrong pages. Those features are
 * honored only in the paginated EXPORTS (DOCX/ODT/PDF via NoteExportUtils →
 * DocxGenerator/OdtGenerator/PDFWorker); steer users there for real running
 * headers/footers and page numbers.
 */
import {
  loadNoteLayout,
  parsePageMargins,
  resolveMargin,
  resolvePageCssSize,
  resolvePageDimensionsMm,
} from './layoutSettings'

/** Stable id of the injected <style>, and the class the page-break node carries. */
export const PRINT_LAYOUT_STYLE_ID = 'srn-print-layout-style'
export const PAGE_BREAK_CLASS = 'srn-page-break'
export const PRINT_BODY_ID = 'srn-print-body'

function buildPrintLayoutCss(noteUuid: string | undefined): string {
  const layout = loadNoteLayout(noteUuid)
  const size = resolvePageCssSize(layout)
  const margin = resolveMargin(layout)
  const { top, bottom } = parsePageMargins(margin)!
  // `printActiveNote` renders an isolated, sanitized snapshot. Target that
  // snapshot rather than the live editor tree so layout settings cannot depend
  // on app chrome remaining visible during printing.
  const editorContent = `#${PRINT_BODY_ID}`

  // Only emit the column rule when the user actually wants multiple columns so
  // single-column notes keep the default flow exactly.
  const columnRule =
    layout.columns > 1
      ? `@media print { ${editorContent} { column-count: ${layout.columns} !important; column-gap: ${layout.columnSizing.gapMm}mm !important;${layout.columnSizing.separator ? ' column-rule: 1px solid currentColor !important;' : ''} } }`
      : ''

  return [
    `@media print { @page { size: ${size}; margin: ${margin}; } }`,
    `@media print { ${editorContent} img[data-srn-print-diagram] { max-height: calc(${resolvePageDimensionsMm(layout).heightMm}mm - ${top + bottom}mm) !important; object-fit: contain !important; } }`,
    columnRule,
    // The page-break node renders a divider on screen; for print/export it must
    // force a hard page break after itself (and never show its own chrome).
    `@media print {
      .${PAGE_BREAK_CLASS} { break-after: page !important; height: 0 !important; margin: 0 !important; border: none !important; visibility: hidden !important; }
      .${PAGE_BREAK_CLASS}:is([data-break-kind="column"], [data-break-kind="section-column"]) { break-after: ${layout.columns > 1 ? 'column' : 'page'} !important; }
      .${PAGE_BREAK_CLASS}:is([data-break-kind="section-continuous"], [data-break-kind="text-wrap"]) { break-after: auto !important; }
      .${PAGE_BREAK_CLASS}[data-break-kind="text-wrap"] { clear: both; }
      .${PAGE_BREAK_CLASS}[data-break-kind="section-even"] { break-after: left !important; }
      .${PAGE_BREAK_CLASS}[data-break-kind="section-odd"] { break-after: right !important; }
    }`,
  ]
    .filter(Boolean)
    .join('\n')
}

/**
 * Inject (or replace) the dynamic print-layout `<style>` for the given note.
 * Returns the element so callers can keep a handle if they prefer.
 */
export function applyPrintLayout(noteUuid: string | undefined): HTMLStyleElement {
  removePrintLayout()
  const style = document.createElement('style')
  style.id = PRINT_LAYOUT_STYLE_ID
  style.textContent = buildPrintLayoutCss(noteUuid)
  document.head.appendChild(style)
  return style
}

/** Remove the dynamic print-layout `<style>` if present. */
export function removePrintLayout(): void {
  const existing = document.getElementById(PRINT_LAYOUT_STYLE_ID)
  if (existing) {
    existing.remove()
  }
}
