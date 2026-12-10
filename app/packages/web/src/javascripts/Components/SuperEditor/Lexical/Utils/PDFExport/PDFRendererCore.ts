import { createElement, type ComponentType, type ReactNode } from 'react'
import type {
  ViewProps,
  LinkProps,
  PathProps,
  TextProps,
  SVGProps,
  ImageWithSrcProp,
  PageProps,
} from '@react-pdf/renderer'
import type { FontFamily } from './FontConfig'
import { PDF_BASE_FONT_SIZE, PDF_BLOCK_GAP, PDF_HEADER_FOOTER_RESERVE, PDF_PAGE_PADDING } from './PDFLayoutConstants'
import {
  hasBandAt,
  PAGE_TOKEN,
  TOTAL_TOKEN,
  pageStartOffset,
  resolveFont,
  millimetersToPoints,
  type HeaderFooterStyle,
  geometryMargins,
  type PageLayoutOptions,
} from '../DocExport/PageLayoutOptions'
import { formatPdfPageNumber, substitutePageTokens, validatePdfPageGeometry } from './pageLayoutRender'
import { MAX_FORM_VALUE_LENGTH, type FormField } from '../../../Form/formField'

/** Fixed-position font styling for the running header/footer bands. */
const PDF_HEADER_FOOTER_FONT_SIZE = 9
const PDF_HEADER_FOOTER_COLOR = '#555555'
const RTL_SCRIPT = /[\p{Script=Arabic}\p{Script=Hebrew}]/u
const ARABIC_INDIC_DIGITS = /[\u0660-\u0669\u06f0-\u06f9]/u

export type PDFPageNumberFonts = { label?: FontFamily; tokens?: FontFamily }

function pdfPageMargins(geometry: PageLayoutOptions['geometry']) {
  if (!geometry) {
    return { top: PDF_PAGE_PADDING, bottom: PDF_PAGE_PADDING, left: PDF_PAGE_PADDING, right: PDF_PAGE_PADDING }
  }
  const { top, bottom, left, right } = geometryMargins(geometry)
  return {
    top: millimetersToPoints(top),
    bottom: millimetersToPoints(bottom),
    left: millimetersToPoints(left),
    right: millimetersToPoints(right),
  }
}

export type PDFDataNode =
  | ((
      | ({ type: 'View' } & Omit<ViewProps, 'children'>)
      | ({ type: 'Text' } & Omit<TextProps, 'children'>)
      | ({ type: 'Link' } & Omit<LinkProps, 'children'>)
      | ({ type: 'Image' } & Omit<ImageWithSrcProp, 'children'>)
      | ({ type: 'Svg' } & Omit<SVGProps, 'children'>)
      | ({ type: 'Path' } & Omit<PathProps, 'children'>)
      | { type: 'FormField'; field: FormField; style?: undefined }
    ) & {
      children?: PDFDataNode[] | string
    })
  | null

type ReactPDFModule = typeof import('@react-pdf/renderer')

export type PDFRendererRuntime = Pick<
  ReactPDFModule,
  | 'Document'
  | 'Page'
  | 'View'
  | 'Text'
  | 'Link'
  | 'Image'
  | 'Svg'
  | 'Path'
  | 'TextInput'
  | 'Select'
  | 'Checkbox'
  | 'pdf'
>

const createRuntimeElement = (component: unknown, props: unknown, children?: ReactNode): ReactNode =>
  createElement(component as ComponentType<Record<string, unknown>>, props as Record<string, unknown>, children)

function renderFormField(runtime: PDFRendererRuntime, field: FormField, key: number, names: Set<string>) {
  // Periods delimit field hierarchies in PDF. ASCII control characters cannot be part of a field name.
  // eslint-disable-next-line no-control-regex
  const base = (field.name || field.label || 'Field').replace(/[.\u0000-\u001f\u007f]+/gu, '-')
  let name = base
  for (let occurrence = 2; names.has(name); occurrence++) {
    name = `${base}-${occurrence}`
  }
  names.add(name)
  const label = `${field.label || name}${field.required ? ' *' : ''}${field.kind === 'date' ? ' (YYYY-MM-DD)' : ''}`
  const style = {
    height: field.kind === 'multiline' ? 42 : 20,
    width: field.kind === 'checkbox' ? 20 : '100%',
    borderWidth: 0.6,
    borderColor: '#777777',
  }
  const common = { name, required: field.required, style }
  const value = { value: field.value, defaultValue: field.value }
  const input =
    field.kind === 'checkbox'
      ? createRuntimeElement(runtime.Checkbox, { ...common, checked: field.value === 'true', xMark: true })
      : field.kind === 'dropdown'
        ? createRuntimeElement(runtime.Select, { ...common, ...value, select: ['', ...field.choices], edit: false })
        : createRuntimeElement(runtime.TextInput, {
            ...common,
            ...value,
            multiline: field.kind === 'multiline',
            maxLength: field.kind === 'date' ? 10 : MAX_FORM_VALUE_LENGTH,
          })
  return createElement(
    runtime.View,
    { key, wrap: false, style: { gap: 3, maxWidth: 300, marginVertical: 3 } },
    createElement(runtime.Text, { style: { fontSize: 10 } }, label),
    input,
  )
}

/**
 * The renderer-independent document builder is shared by the production worker
 * and artifact tests. Keeping the React-PDF runtime injectable lets Jest load
 * its ESM-only build natively without replacing the production layout logic.
 */
const renderDataNode = (
  runtime: PDFRendererRuntime,
  node: PDFDataNode,
  key: number,
  formNames: Set<string>,
  parentDirection?: 'ltr' | 'rtl',
): ReactNode => {
  if (!node) {
    return null
  }
  if (node.type === 'FormField') {
    return renderFormField(runtime, node.field, key, formNames)
  }

  const { type, children, ...props } = node
  // React-PDF inherits text alignment but silently resets direction to LTR on each nested
  // Text/Link run. Textkit takes the paragraph embedding level from its very first run.
  let direction = parentDirection
  if (node.type === 'Text' || node.type === 'Link') {
    const styles = node.style ? (Array.isArray(node.style) ? node.style : [node.style]) : []
    for (const style of styles) {
      if (style && 'direction' in style && (style.direction === 'rtl' || style.direction === 'ltr')) {
        direction = style.direction
      }
    }
    if (parentDirection && direction === parentDirection) {
      props.style = [{ direction }, ...styles]
    }
  }
  const renderedChildren =
    typeof children === 'string'
      ? children
      : children?.map((child, index) => renderDataNode(runtime, child, index, formNames, direction))

  switch (type) {
    case 'View':
      return createRuntimeElement(runtime.View, { ...props, key }, renderedChildren)
    case 'Text':
      return createRuntimeElement(runtime.Text, { ...props, key }, renderedChildren)
    case 'Link':
      return createRuntimeElement(runtime.Link, { ...props, key }, renderedChildren)
    case 'Image':
      return createRuntimeElement(runtime.Image, { ...props, key })
    case 'Svg':
      return createRuntimeElement(runtime.Svg, { ...props, key }, renderedChildren)
    case 'Path':
      return createRuntimeElement(runtime.Path, { ...props, key })
  }
}

/**
 * The react-pdf `<Text>` style a band's style contributes, overriding the band's
 * default font size / color. Font family resolves to a standard-14 name (no
 * registration); an absent field is omitted so the band inherits its default.
 */
const hfTextStyle = (style: HeaderFooterStyle): TextProps['style'] => {
  const resolved: Record<string, unknown> = {}
  const font = resolveFont(style.fontId).pdf
  if (font) {
    resolved.fontFamily = font
  }
  if (style.fontSizePt != null) {
    resolved.fontSize = style.fontSizePt
  }
  if (style.bold) {
    resolved.fontWeight = 'bold'
  }
  if (style.italic) {
    resolved.fontStyle = 'italic'
  }
  if (style.underline) {
    resolved.textDecoration = 'underline'
  }
  if (style.color) {
    resolved.color = style.color
  }
  return resolved as TextProps['style']
}

const renderHeaderFooterBand = (
  runtime: PDFRendererRuntime,
  location: 'header' | 'footer',
  options: PageLayoutOptions,
  numberFonts: PDFPageNumberFonts,
  formatNumber?: (value: number) => string,
): ReactNode => {
  if (!hasBandAt(options, location)) {
    return null
  }
  const section = location === 'header' ? options.header : options.footer
  const pageNumber = options.pageNumber && options.pageNumber.location === location ? options.pageNumber : undefined
  const offset = pageStartOffset(options)
  const padding = pdfPageMargins(options.geometry)
  const edge = location === 'header' ? { top: padding.top / 2 } : { bottom: padding.bottom / 2 }
  const children: ReactNode[] = []
  const formatLeftToRight = formatNumber
    ? (value: number) => {
        const number = formatNumber(value)
        // Keep adjacent page and total fields in order in a left-to-right run.
        return ARABIC_INDIC_DIGITS.test(number) ? `\u200e${number}\u200e` : number
      }
    : undefined

  if (section) {
    const tokenFont =
      section.text.includes(PAGE_TOKEN) || section.text.includes(TOTAL_TOKEN) ? numberFonts.tokens : undefined
    children.push(
      createElement(runtime.Text, {
        fixed: true,
        style: {
          textAlign: section.align,
          width: '100%',
          ...hfTextStyle(section),
          ...(tokenFont ? { fontFamily: tokenFont } : {}),
        },
        render: ({ pageNumber: current, totalPages }) =>
          substitutePageTokens(
            section.text,
            current,
            totalPages,
            offset,
            RTL_SCRIPT.test(section.text) ? formatNumber : formatLeftToRight,
          ),
      }),
    )
  }
  if (pageNumber) {
    const rtlLabel = pageNumber.format === 'page-n' && RTL_SCRIPT.test(options.pageNumberLabel ?? '')
    children.push(
      createElement(runtime.Text, {
        fixed: true,
        style: {
          textAlign: pageNumber.align,
          width: '100%',
          ...(numberFonts.label ? { fontFamily: numberFonts.label } : {}),
          ...(rtlLabel ? { direction: 'rtl' as const } : {}),
        },
        render: ({ pageNumber: current, totalPages }) =>
          formatPdfPageNumber(
            pageNumber.format,
            current + offset,
            totalPages,
            options.pageNumberLabel,
            rtlLabel ? formatNumber : formatLeftToRight,
          ),
      }),
    )
  }

  return createElement(
    runtime.View,
    {
      fixed: true,
      style: {
        position: 'absolute',
        left: padding.left,
        right: padding.right,
        ...edge,
        fontSize: PDF_HEADER_FOOTER_FONT_SIZE,
        color: PDF_HEADER_FOOTER_COLOR,
        gap: 2,
      },
    },
    ...children,
  )
}

const createPDFDocument = (
  runtime: PDFRendererRuntime,
  nodes: PDFDataNode[],
  pageSize: PageProps['size'],
  options?: PageLayoutOptions,
  numberFonts: PDFPageNumberFonts = {},
) => {
  const geometry = validatePdfPageGeometry(options)
  const padding = pdfPageMargins(geometry)
  const hasHeader = options != null && hasBandAt(options, 'header')
  const hasFooter = options != null && hasBandAt(options, 'footer')
  const pageChildren: ReactNode[] = []

  if (options) {
    const formatNumber = options.pageNumberLocale ? new Intl.NumberFormat(options.pageNumberLocale).format : undefined
    pageChildren.push(renderHeaderFooterBand(runtime, 'header', options, numberFonts, formatNumber))
    pageChildren.push(renderHeaderFooterBand(runtime, 'footer', options, numberFonts, formatNumber))
  }
  const formNames = new Set<string>()
  pageChildren.push(...nodes.map((node, index) => renderDataNode(runtime, node, index, formNames)))

  return createElement(
    runtime.Document,
    null,
    createElement(
      runtime.Page,
      {
        size: geometry
          ? { width: millimetersToPoints(geometry.widthMm), height: millimetersToPoints(geometry.heightMm) }
          : pageSize,
        style: {
          paddingTop: padding.top + (hasHeader ? PDF_HEADER_FOOTER_RESERVE : 0),
          paddingBottom: padding.bottom + (hasFooter ? PDF_HEADER_FOOTER_RESERVE : 0),
          ...(padding.left === padding.right
            ? { paddingHorizontal: padding.left }
            : { paddingLeft: padding.left, paddingRight: padding.right }),
          fontSize: PDF_BASE_FONT_SIZE,
          gap: PDF_BLOCK_GAP,
        },
      },
      ...pageChildren,
    ),
  )
}

export const renderPDFWithRuntime = (
  runtime: PDFRendererRuntime,
  nodes: PDFDataNode[],
  pageSize: PageProps['size'],
  _fontFamilies: FontFamily[],
  _useCustomFonts: boolean = false,
  options?: PageLayoutOptions,
  numberFonts?: PDFPageNumberFonts,
): Promise<Blob> => runtime.pdf(createPDFDocument(runtime, nodes, pageSize, options, numberFonts)).toBlob()
