import * as ReactPDFRenderer from '@react-pdf/renderer'
import { getFontFamiliesFromText, registerPDFFonts, type FontFamily } from './FontConfig'
import { renderPDFWithRuntime, type PDFDataNode } from './PDFRendererCore'
import { PAGE_TOKEN, TOTAL_TOKEN, type PageLayoutOptions } from '../DocExport/PageLayoutOptions'

export type { PDFDataNode } from './PDFRendererCore'

function fontForPageNumberText(text: string): FontFamily | undefined {
  return /[^\u0020-\u007e\u00a0-\u00ff]/u.test(text) ? getFontFamiliesFromText(text)[0] : undefined
}

export const renderPDF = (
  nodes: PDFDataNode[],
  pageSize: ReactPDFRenderer.PageProps['size'],
  fontFamilies: FontFamily[],
  useCustomFonts: boolean = false,
  options?: PageLayoutOptions,
) => {
  const label = options?.pageNumber?.format === 'page-n' ? (options.pageNumberLabel ?? '') : ''
  // Sample all ten digits and any grouping separator that could occur across pages.
  const digits = options?.pageNumberLocale ? new Intl.NumberFormat(options.pageNumberLocale).format(1023456789) : ''
  const hasTokens = [options?.header, options?.footer].some(
    (band) => band?.text.includes(PAGE_TOKEN) || band?.text.includes(TOTAL_TOKEN),
  )
  const labelFont = options?.pageNumber ? fontForPageNumberText(label + digits) : undefined
  const tokenFont = hasTokens ? fontForPageNumberText(digits) : undefined
  const fontsToRegister = useCustomFonts ? [...fontFamilies] : []
  if (labelFont) {
    fontsToRegister.push(labelFont)
  }
  if (tokenFont) {
    fontsToRegister.push(tokenFont)
  }
  registerPDFFonts(fontsToRegister)
  return renderPDFWithRuntime(ReactPDFRenderer, nodes, pageSize, fontFamilies, useCustomFonts, options, {
    label: labelFont,
    tokens: tokenFont,
  })
}
