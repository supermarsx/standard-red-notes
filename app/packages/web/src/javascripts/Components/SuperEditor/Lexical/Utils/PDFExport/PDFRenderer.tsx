import * as ReactPDFRenderer from '@react-pdf/renderer'
import { getFontFamiliesFromText, registerPDFFonts, type FontFamily } from './FontConfig'
import { renderPDFWithRuntime, type PDFDataNode } from './PDFRendererCore'
import type { PageLayoutOptions } from '../DocExport/PageLayoutOptions'

export type { PDFDataNode } from './PDFRendererCore'

export const renderPDF = (
  nodes: PDFDataNode[],
  pageSize: ReactPDFRenderer.PageProps['size'],
  fontFamilies: FontFamily[],
  useCustomFonts: boolean = false,
  options?: PageLayoutOptions,
) => {
  const label = options?.pageNumberLabel
  const needsLabelFont =
    options?.pageNumber?.format === 'page-n' && label && /[^\u0020-\u007e\u00a0-\u00ff]/u.test(label)
  const labelFont = needsLabelFont ? getFontFamiliesFromText(label)[0] : undefined
  const fontsToRegister = useCustomFonts ? [...fontFamilies] : []
  if (labelFont) {
    fontsToRegister.push(labelFont)
  }
  registerPDFFonts(fontsToRegister)
  return renderPDFWithRuntime(ReactPDFRenderer, nodes, pageSize, fontFamilies, useCustomFonts, options, labelFont)
}
