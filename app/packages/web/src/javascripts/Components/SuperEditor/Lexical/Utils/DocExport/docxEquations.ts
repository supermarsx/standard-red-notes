import type { MathComponent } from 'docx'
import type { DocBlock, Inline, ListModel } from './DocModel'

type Docx = typeof import('docx')
type Katex = typeof import('katex').default
type MathXml = InstanceType<Docx['ImportedXmlComponent']>

const MATHML_NAMESPACE = 'http://www.w3.org/1998/Math/MathML'
const MAX_SOURCE_LENGTH = 16_000
const MAX_NODES = 8_000
const MAX_DEPTH = 64

const inlineHasEquation = (inline: Inline): boolean =>
  (inline.kind === 'text' && inline.equation !== undefined) ||
  (inline.kind === 'link' && inline.children.some(inlineHasEquation))

const listHasEquation = (list: ListModel): boolean =>
  list.items.some((item) => item.inlines.some(inlineHasEquation) || (!!item.children && listHasEquation(item.children)))

export function blockHasEquation(block: DocBlock): boolean {
  if ('inlines' in block) {
    return block.inlines.some(inlineHasEquation)
  }
  if (block.kind === 'code') {
    return block.equation !== undefined
  }
  if (block.kind === 'list') {
    return listHasEquation(block.list)
  }
  return block.kind === 'table' && block.rows.some((row) => row.some((cell) => cell.some(blockHasEquation)))
}

/** Translate presentation MathML from the offline renderer into editable Office Math objects. */
export function makeDocxEquation(docx: Docx, katex: Katex, source: string, display: boolean) {
  try {
    if (source.length > MAX_SOURCE_LENGTH) {
      return undefined
    }
    const markup = katex.renderToString(source, {
      displayMode: display,
      output: 'mathml',
      strict: 'ignore',
      throwOnError: true,
      trust: false,
      maxSize: 40,
      maxExpand: 1000,
    })
    const document = new DOMParser().parseFromString(markup, 'text/html')
    const math = document.getElementsByTagNameNS(MATHML_NAMESPACE, 'math')[0]
    if (!math) {
      return undefined
    }

    let remaining = MAX_NODES
    const xml = (
      tag: string,
      children: readonly (MathXml | MathComponent | string)[] = [],
      attrs?: Record<string, string>,
    ) => {
      const element = new docx.ImportedXmlComponent(`m:${tag}`, attrs)
      children.forEach((child) => element.push(child))
      return element
    }
    const text = (value: string, upright = false) =>
      xml('r', [...(upright ? [xml('rPr', [xml('nor')])] : []), xml('t', [value], { 'xml:space': 'preserve' })])

    const convert = (element: Element, depth: number): MathXml[] => {
      if (--remaining < 0 || depth > MAX_DEPTH || element.namespaceURI !== MATHML_NAMESPACE) {
        throw new Error('Equation structure exceeds the export boundary')
      }
      const nodes = Array.from(element.children)
      const converted = () => nodes.flatMap((child) => convert(child, depth + 1))
      const part = (key: string, index: number) => xml(key, nodes[index] ? convert(nodes[index], depth + 1) : [])

      switch (element.localName) {
        case 'math':
        case 'semantics':
        case 'mrow':
        case 'mstyle':
        case 'mpadded':
          return converted()
        case 'annotation':
        case 'annotation-xml':
          return []
        case 'mi':
        case 'mn':
        case 'mo':
        case 'mtext':
        case 'ms':
          return [text(element.textContent ?? '', ['mtext', 'ms'].includes(element.localName))]
        case 'mspace':
          return [text(' ')]
        case 'mfrac': {
          const noBar = /^0(?:\D|$)/.test(element.getAttribute('linethickness') ?? '')
          return [
            xml('f', [
              ...(noBar ? [xml('fPr', [xml('type', [], { 'm:val': 'noBar' })])] : []),
              part('num', 0),
              part('den', 1),
            ]),
          ]
        }
        case 'msqrt':
          return [xml('rad', [xml('radPr', [xml('degHide', [], { 'm:val': '1' })]), xml('deg'), xml('e', converted())])]
        case 'mroot':
          return [xml('rad', [part('deg', 1), part('e', 0)])]
        case 'msub':
          return [xml('sSub', [part('e', 0), part('sub', 1)])]
        case 'msup':
          return [xml('sSup', [part('e', 0), part('sup', 1)])]
        case 'msubsup':
          return [xml('sSubSup', [part('e', 0), part('sub', 1), part('sup', 2)])]
        case 'munder':
          return [xml('limLow', [part('e', 0), part('lim', 1)])]
        case 'mover':
          return element.getAttribute('accent') === 'true'
            ? [xml('acc', [xml('accPr', [xml('chr', [], { 'm:val': nodes[1]?.textContent ?? '' })]), part('e', 0)])]
            : [xml('limUpp', [part('e', 0), part('lim', 1)])]
        case 'munderover':
          return [xml('limUpp', [xml('e', [xml('limLow', [part('e', 0), part('lim', 1)])]), part('lim', 2)])]
        case 'mtable':
          return [xml('m', converted())]
        case 'mtr':
          return [xml('mr', converted())]
        case 'mtd':
          return [xml('e', converted())]
        default:
          throw new Error('Unsupported MathML element')
      }
    }
    const children = convert(math, 0)
    if (!children.length) {
      return undefined
    }
    const equation = new docx.Math({ children })
    // Paragraph accepts the library's branded inline Math component. Its XML
    // writer also accepts the standards-compliant display wrapper through the
    // same interface, though docx has no public oMathPara class for that case.
    return display ? (xml('oMathPara', [equation]) as unknown as InstanceType<Docx['Math']>) : equation
  } catch {
    return undefined
  }
}
