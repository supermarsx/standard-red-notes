const WORD_NAMESPACE = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
const MATH_NAMESPACE = 'http://schemas.openxmlformats.org/officeDocument/2006/math'
const MAIN_PART = 'word/document.xml'
const MAX_ENTRIES = 4_096
const MAX_DOCUMENT_XML = 16_000_000
const MAX_ARCHIVE_EXPANSION = 150_000_000
const MAX_EQUATIONS = 1_000

type EquationMarker = { source: string; display: boolean }
type MathImport = { arrayBuffer: ArrayBuffer; restore(html: string): string }

const escapeTexText = (text: string) =>
  text.replace(
    /[\\#$%&{}_~^]/g,
    (char) =>
      ({ '\\': '\\textbackslash{}', '~': '\\textasciitilde{}', '^': '\\textasciicircum{}' })[char] ?? `\\${char}`,
  )

function toLatex(root: Element): string {
  let budget = 8_000
  const child = (node: Element, name: string) =>
    Array.from(node.children).find((element) => element.namespaceURI === MATH_NAMESPACE && element.localName === name)
  const convert = (node: Element, depth: number): string => {
    if (--budget < 0 || depth > 64 || node.namespaceURI !== MATH_NAMESPACE) {
      throw new Error('Unsupported equation')
    }
    const kids = (name?: string) =>
      Array.from(node.children).filter(
        (element) => element.namespaceURI === MATH_NAMESPACE && (!name || element.localName === name),
      )
    const body = () =>
      kids()
        .filter((element) => !element.localName.endsWith('Pr'))
        .map((element) => convert(element, depth + 1))
        .join('')
    const part = (name: string) => {
      const element = child(node, name)
      return element ? convert(element, depth + 1) : ''
    }
    const setting = (properties: string, name: string) => {
      const parent = child(node, properties)
      return parent && child(parent, name)?.getAttributeNS(MATH_NAMESPACE, 'val')
    }
    switch (node.localName) {
      case 'oMath':
      case 'oMathPara':
      case 'e':
      case 'num':
      case 'den':
      case 'sub':
      case 'sup':
      case 'deg':
      case 'lim':
      case 'fName':
        return body()
      case 'r': {
        const content = child(node, 't')?.textContent ?? ''
        const props = child(node, 'rPr')
        return props && child(props, 'nor') ? `\\text{${escapeTexText(content)}}` : escapeTexText(content)
      }
      case 'f':
        return setting('fPr', 'type') === 'noBar'
          ? `{\\genfrac{}{}{0pt}{}{${part('num')}}{${part('den')}}}`
          : `\\frac{${part('num')}}{${part('den')}}`
      case 'rad': {
        const degree = part('deg')
        return `\\sqrt${degree && setting('radPr', 'degHide') !== '1' ? `[${degree}]` : ''}{${part('e')}}`
      }
      case 'sSub':
        return `{${part('e')}}_{${part('sub')}}`
      case 'sSup':
        return `{${part('e')}}^{${part('sup')}}`
      case 'sSubSup':
        return `{${part('e')}}_{${part('sub')}}^{${part('sup')}}`
      case 'limLow':
        return `\\underset{${part('lim')}}{${part('e')}}`
      case 'limUpp':
        return `\\overset{${part('lim')}}{${part('e')}}`
      case 'nary': {
        const op = escapeTexText(setting('naryPr', 'chr') || '∫')
        return `{${op}}_{${part('sub')}}^{${part('sup')}}${part('e')}`
      }
      case 'func':
        return `${part('fName')} ${part('e')}`
      case 'd': {
        const begin = setting('dPr', 'begChr') ?? '('
        const end = setting('dPr', 'endChr') ?? ')'
        return `${escapeTexText(begin)}${body()}${escapeTexText(end)}`
      }
      case 'm':
        return `\\begin{matrix}${kids('mr')
          .map((row) => convert(row, depth + 1))
          .join('\\\\')}\\end{matrix}`
      case 'mr':
        return kids('e')
          .map((cell) => convert(cell, depth + 1))
          .join('&')
      case 'eqArr':
        return `\\begin{aligned}${kids('e')
          .map((element) => convert(element, depth + 1))
          .join('\\\\')}\\end{aligned}`
      case 'bar':
        return `\\${setting('barPr', 'pos') === 'bot' ? 'underline' : 'overline'}{${part('e')}}`
      case 'acc':
        return `\\overset{${escapeTexText(setting('accPr', 'chr') ?? '^')}}{${part('e')}}`
      default:
        return `\\text{${escapeTexText(node.textContent ?? '')}}`
    }
  }
  try {
    return convert(root, 0).slice(0, 16_000)
  } catch {
    return `\\text{${escapeTexText((root.textContent ?? '').slice(0, 4_000))}}`
  }
}

function restoreMarkers(html: string, markers: ReadonlyMap<string, EquationMarker>): string {
  const document = new DOMParser().parseFromString(html, 'text/html')
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  const nodes: Text[] = []
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    nodes.push(node as Text)
  }

  const makeMath = (entry: EquationMarker) => {
    const element = document.createElement(entry.display ? 'div' : 'span')
    element.setAttribute('data-lexical-math', 'true')
    element.setAttribute('data-display-mode', String(entry.display))
    element.textContent = entry.source
    return element
  }

  const keys = new RegExp([...markers.keys()].join('|'), 'g')
  for (const node of nodes) {
    const direct = markers.get(node.data)
    if (direct?.display && node.parentElement?.localName === 'p' && node.parentElement.textContent === node.data) {
      node.parentElement.replaceWith(makeMath(direct))
      continue
    }
    const matches = [...node.data.matchAll(keys)]
    if (!matches.length) {
      continue
    }
    const fragment = document.createDocumentFragment()
    let position = 0
    for (const match of matches) {
      const index = match.index
      const marker = markers.get(match[0])
      if (!marker) {
        continue
      }
      fragment.append(node.data.slice(position, index), makeMath({ ...marker, display: false }))
      position = index + match[0].length
    }
    fragment.append(node.data.slice(position))
    node.replaceWith(fragment)
  }
  return document.body.innerHTML
}

/**
 * Mammoth drops Office Math. Replace equation objects in the main document
 * part with neutral text tokens before conversion, then turn those tokens into
 * the same HTML math markers accepted by the normal Super importer.
 */
export async function prepareDocxEquations(arrayBuffer: ArrayBuffer): Promise<MathImport> {
  const unchanged = { arrayBuffer, restore: (html: string) => html }
  const { Uint8ArrayReader, Uint8ArrayWriter, TextReader, TextWriter, ZipReader, ZipWriter } =
    await import('@zip.js/zip.js')
  const reader = new ZipReader(new Uint8ArrayReader(new Uint8Array(arrayBuffer)))
  try {
    const entries = await reader.getEntries()
    if (entries.length > MAX_ENTRIES) {
      return unchanged
    }
    const main = entries.find((entry) => entry.filename === MAIN_PART)
    if (!main || main.directory || main.uncompressedSize > MAX_DOCUMENT_XML) {
      return unchanged
    }
    const source = await main.getData(new TextWriter())
    if (!source.includes(MATH_NAMESPACE) || /<!DOCTYPE/i.test(source)) {
      return unchanged
    }
    const document = new DOMParser().parseFromString(source, 'application/xml')
    if (document.getElementsByTagName('parsererror').length) {
      return unchanged
    }
    const candidates = Array.from(document.getElementsByTagNameNS(MATH_NAMESPACE, 'oMath'))
    if (!candidates.length || candidates.length > MAX_EQUATIONS) {
      return unchanged
    }
    if (entries.reduce((bytes, entry) => bytes + entry.uncompressedSize, 0) > MAX_ARCHIVE_EXPANSION) {
      return unchanged
    }

    const markers = new Map<string, EquationMarker>()
    const markerPrefix = `SRNMath${crypto.randomUUID().replace(/-/g, '')}X`
    const displays = new Set<Element>()
    for (const equation of candidates) {
      const parent = equation.parentElement
      const display = parent?.namespaceURI === MATH_NAMESPACE && parent.localName === 'oMathPara'
      const target = display ? parent : equation
      if (displays.has(target)) {
        continue
      }
      if (display) {
        displays.add(target)
      }

      const marker = `${markerPrefix}${markers.size}END`
      markers.set(marker, { source: toLatex(target), display })
      const run = document.createElementNS(WORD_NAMESPACE, 'w:r')
      const text = document.createElementNS(WORD_NAMESPACE, 'w:t')
      text.textContent = marker
      run.append(text)
      target.replaceWith(run)
    }

    const writer = new ZipWriter(new Uint8ArrayWriter())
    for (const entry of entries) {
      if (entry.directory) {
        continue
      }
      await writer.add(
        entry.filename,
        entry === main
          ? new TextReader(new XMLSerializer().serializeToString(document))
          : new Uint8ArrayReader(await entry.getData(new Uint8ArrayWriter())),
      )
    }
    const updated = new Uint8Array(await writer.close())
    return { arrayBuffer: updated.buffer, restore: (html) => restoreMarkers(html, markers) }
  } catch {
    // Keep the existing Mammoth input path for packages zip.js cannot rewrite.
    return unchanged
  } finally {
    await reader.close()
  }
}
