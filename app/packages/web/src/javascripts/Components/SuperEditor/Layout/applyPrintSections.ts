import { normalizeSectionLayout, sectionLayoutForFields } from './sectionLayout'
import {
  parsePageMargins,
  resolveMargin,
  resolvePageCssSize,
  resolvePageDimensionsMm,
  type NoteLayout,
} from './layoutSettings'

const SECTION_DATA = 'data-srn-section-print'
const WRAPPER = 'data-srn-printed-section'
const SECTION_SELECTOR = '[data-page-break="true"][data-break-kind^="section-"]'
const COLUMN_BREAK = ':is([data-break-kind="column"], [data-break-kind="section-column"])'

function readOverride(raw: string | null): NoteLayout | undefined {
  if (!raw) {
    return undefined
  }
  try {
    const section = normalizeSectionLayout(JSON.parse(raw))
    if (section) {
      return sectionLayoutForFields(section)
    }
  } catch {
    // A malformed marker uses the document layout.
  }
  return undefined
}

function sectionMarker(child: Node): HTMLElement | null {
  if (!(child instanceof HTMLElement)) {
    return null
  }
  return child.matches(SECTION_SELECTOR) ? child : child.querySelector(`:scope > ${SECTION_SELECTOR}`)
}

function wrapPrintSections(body: HTMLElement) {
  const children = Array.from(body.childNodes)
  if (!children.some((child) => readOverride(sectionMarker(child)?.getAttribute(SECTION_DATA) ?? null))) {
    return
  }

  const sections = body.ownerDocument.createDocumentFragment()
  let wrapper = body.ownerDocument.createElement('section')
  let index = 0
  function appendWrapper() {
    if (!wrapper.hasChildNodes()) {
      return
    }
    wrapper.setAttribute(WRAPPER, String(index++))
    sections.append(wrapper)
  }

  for (const child of children) {
    const marker = sectionMarker(child)
    const serialized = marker?.getAttribute(SECTION_DATA) ?? null
    const layout = readOverride(serialized)
    if (marker && (layout || wrapper.hasAttribute(SECTION_DATA))) {
      appendWrapper()
      wrapper = body.ownerDocument.createElement('section')
      if (layout && serialized) {
        wrapper.setAttribute(SECTION_DATA, serialized)
      }
      wrapper.setAttribute('data-break-kind', marker.getAttribute('data-break-kind') ?? '')
      child.parentNode?.removeChild(child)
    } else {
      wrapper.append(child)
    }
  }
  appendWrapper()
  body.append(sections)
}

/** Apply named pages to the detached print snapshot only. Browsers start a new page when its name changes. */
export function preparePrintSectionStyles(body: HTMLElement, baseLayout: NoteLayout): string | undefined {
  if (!body.querySelector(`:scope > [${WRAPPER}]`)) {
    wrapPrintSections(body)
  }
  const wrappers = Array.from(body.querySelectorAll(`:scope > [${WRAPPER}]`))
  if (!wrappers.length) {
    return undefined
  }

  return wrappers
    .map((element, index) => {
      const override = readOverride(element.getAttribute(SECTION_DATA))
      const layout = override ?? baseLayout
      const selector = `#${body.id} > [${WRAPPER}="${index}"]`
      const pageName = `srn-section-${index}`
      const margin = resolveMargin(layout)
      const { top, bottom } = parsePageMargins(margin)!
      const height = resolvePageDimensionsMm(layout).heightMm
      const breakKind = element.getAttribute('data-break-kind')
      const pageBreak = breakKind === 'section-even' ? 'left' : breakKind === 'section-odd' ? 'right' : 'page'

      return [
        override ? `@page ${pageName} { size: ${resolvePageCssSize(layout)}; margin: ${margin}; }` : '',
        `${selector} {
        ${override ? `page: ${pageName};` : ''}
        ${breakKind ? `break-before: ${pageBreak};` : ''}
        column-count: ${layout.columns}; column-gap: ${layout.columnSizing.gapMm}mm;
        ${layout.columnSizing.separator ? 'column-rule: 1px solid currentColor;' : ''}
      }`,
        `${selector} img[data-srn-print-diagram] { max-height: calc(${height}mm - ${top + bottom}mm) !important; }`,
        `${selector} ${COLUMN_BREAK} { break-after: ${layout.columns > 1 ? 'column' : 'page'} !important; }`,
      ].join('\n')
    })
    .join('\n')
}
