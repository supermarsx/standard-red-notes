const svgNamespace = 'http://www.w3.org/2000/svg'
const drawingElements = new Set(
  'svg g defs symbol use path rect circle ellipse line polyline polygon text tspan textPath title desc marker clipPath mask pattern linearGradient radialGradient stop'.split(
    ' ',
  ),
)
const geometry = new Set(
  'id x y x1 y1 x2 y2 cx cy r rx ry fx fy fr dx dy rotate width height d points transform viewBox preserveAspectRatio pathLength textLength lengthAdjust startOffset markerUnits markerWidth markerHeight orient refX refY clipPathUnits maskUnits maskContentUnits gradientUnits gradientTransform spreadMethod offset patternUnits patternContentUnits patternTransform'.split(
    ' ',
  ),
)
const presentation = [
  'fill',
  'fill-opacity',
  'fill-rule',
  'stroke',
  'stroke-width',
  'stroke-opacity',
  'stroke-dasharray',
  'stroke-dashoffset',
  'stroke-linecap',
  'stroke-linejoin',
  'opacity',
  'color',
  'stop-color',
  'stop-opacity',
  'clip-path',
  'clip-rule',
  'mask',
  'marker-start',
  'marker-mid',
  'marker-end',
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'letter-spacing',
  'text-anchor',
  'dominant-baseline',
  'alignment-baseline',
  'baseline-shift',
  'paint-order',
  'vector-effect',
  'visibility',
  'display',
]
const localId = /^#[\w.:-]+$/
const localPaint = /^url\(["']?#[\w.:-]+["']?\)$/i

function check(condition: unknown): asserts condition {
  if (!condition) {
    throw new Error('Chart cannot be exported')
  }
}

export function chartSurface(target: Element | null): SVGSVGElement | HTMLCanvasElement | null {
  if (!target) {
    return null
  }
  const surfaces = target.matches('svg,canvas')
    ? [target]
    : Array.from(target.querySelectorAll('svg,canvas')).filter((node) => !node.parentElement?.closest('svg,canvas'))
  if (surfaces.length !== 1) {
    return null
  }
  const surface = surfaces[0]
  return surface instanceof SVGSVGElement || surface instanceof HTMLCanvasElement ? surface : null
}

// Never serialize a live subtree, arbitrary CSS, links or HTML. Capture only
// drawing primitives and their resolved paint, including local defs references.
function safePaint(value: string) {
  check(!/[\\{};<>@]|\/\*|(?:https?:|data:|javascript:|var\s*\()/i.test(value))
  check(!/url\s*\(/i.test(value) || localPaint.test(value))
  return value
}

function label(source: Element, doc: Document) {
  // Mermaid emits HTML labels by default. Replace passive, measured labels
  // with SVG text so exported images remain origin-clean and portable.
  for (const child of source.querySelectorAll('*')) {
    check(
      ['div', 'span', 'p', 'br', 'strong', 'em', 'b', 'i', 'code', 'small', 'sub', 'sup', 'u', 's'].includes(
        child.localName,
      ),
    )
    check(!child.getAttributeNames().some((name) => /^on/i.test(name)))
  }
  const node = doc.createElementNS(svgNamespace, 'text')
  const style = getComputedStyle(source.querySelector('span,p,div') ?? source)
  const size = parseFloat(style.fontSize) || 16
  const lines = (source.querySelector<HTMLElement>('div')?.innerText ?? source.textContent ?? '').trim().split(/\r?\n/)
  const number = (key: string) => parseFloat(source.getAttribute(key) ?? '') || 0
  const x = String(number('x') + number('width') / 2)
  const center = number('y') + number('height') / 2
  node.setAttribute('text-anchor', 'middle')
  node.setAttribute('dominant-baseline', 'central')
  node.setAttribute('font-size', String(size))
  node.setAttribute('font-family', safePaint(style.fontFamily || 'sans-serif'))
  node.setAttribute('fill', safePaint(style.color || 'currentColor'))
  if (source.hasAttribute('transform')) {
    node.setAttribute('transform', source.getAttribute('transform')!)
  }
  lines.forEach((line, index) => {
    const span = doc.createElementNS(svgNamespace, 'tspan')
    span.setAttribute('x', x)
    span.setAttribute('y', String(center + (index - (lines.length - 1) / 2) * size * 1.2))
    span.textContent = line
    node.append(span)
  })
  return node
}

function draw(source: Element, doc: Document, depth = 0): Element {
  check(depth < 100 && source.namespaceURI === svgNamespace)
  const name = source.localName
  check(!source.getAttributeNames().some((key) => /^on/i.test(key)))
  if (name === 'foreignObject') {
    return label(source, doc)
  }
  check(drawingElements.has(name))
  const node = doc.createElementNS(svgNamespace, name)
  for (const attr of source.attributes) {
    if (attr.localName === 'href') {
      check(localId.test(attr.value))
      node.setAttribute('href', attr.value)
    } else if (!attr.namespaceURI && geometry.has(attr.name)) {
      node.setAttribute(attr.name, attr.value)
    }
  }
  const style = getComputedStyle(source)
  for (const key of presentation) {
    const value =
      style.getPropertyValue(key) || (source as SVGElement).style.getPropertyValue(key) || source.getAttribute(key)
    if (value) {
      node.setAttribute(key, safePaint(value))
    }
  }
  for (const child of source.childNodes) {
    if (child.nodeType === Node.TEXT_NODE) {
      node.append(doc.createTextNode(child.textContent ?? ''))
    } else if (child instanceof Element && child.localName !== 'style' && child.localName !== 'filter') {
      node.append(draw(child, doc, depth + 1))
    }
  }
  return node
}

export function chartSvg(source: SVGSVGElement) {
  const box = source
    .getAttribute('viewBox')
    ?.trim()
    .split(/[\s,]+/)
    .map(Number)
  const rect = source.getBoundingClientRect()
  const dimension = (key: string, measured: number) => {
    const value = source.getAttribute(key) ?? ''
    return /^\d+(?:\.\d+)?(?:px)?$/.test(value) ? parseFloat(value) : measured
  }
  const width = box?.[2] ?? dimension('width', rect.width)
  const height = box?.[3] ?? dimension('height', rect.height)
  check(!box || (box.length === 4 && box.every(Number.isFinite)))
  check(Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0)
  const doc = document.implementation.createDocument(svgNamespace, 'svg', null)
  const svg = draw(source, doc)
  svg.setAttribute('width', String(width))
  svg.setAttribute('height', String(height))
  if (!box) {
    svg.setAttribute('viewBox', '0 0 ' + width + ' ' + height)
  }
  const viewport = source.closest('[data-mermaid-viewport]')
  const background = getComputedStyle(viewport ?? source).backgroundColor
  if (background && background !== 'rgba(0, 0, 0, 0)' && background !== 'transparent') {
    const surface = doc.createElementNS(svgNamespace, 'rect')
    surface.setAttribute('x', String(box?.[0] ?? 0))
    surface.setAttribute('y', String(box?.[1] ?? 0))
    surface.setAttribute('width', String(width))
    surface.setAttribute('height', String(height))
    surface.setAttribute('fill', safePaint(background))
    svg.prepend(surface)
  }
  const xml = new XMLSerializer().serializeToString(svg)
  return { blob: new Blob([xml], { type: 'image/svg+xml' }), width, height }
}

function png(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) => {
    check(canvas.width && canvas.height && canvas.width * canvas.height <= 32_000_000)
    canvas.toBlob(
      (blob) => (blob?.size && blob.type === 'image/png' ? resolve(blob) : reject(new Error('PNG unavailable'))),
      'image/png',
    )
  })
}

export async function chartPng(surface: HTMLCanvasElement | SVGSVGElement): Promise<Blob> {
  if (surface instanceof HTMLCanvasElement) {
    return png(surface)
  }
  const { blob, width, height } = chartSvg(surface)
  const scale = Math.min(2, 4096 / width, 4096 / height)
  const image = new Image()
  const url = URL.createObjectURL(blob)
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Chart image timeout')), 10000)
      image.onload = () => {
        clearTimeout(timer)
        resolve()
      }
      image.onerror = () => {
        clearTimeout(timer)
        reject(new Error('Chart image unavailable'))
      }
      image.src = url
    })
    const canvas = document.createElement('canvas')
    canvas.width = Math.ceil(width * scale)
    canvas.height = Math.ceil(height * scale)
    const context = canvas.getContext('2d')
    check(context)
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    return await png(canvas)
  } finally {
    URL.revokeObjectURL(url)
  }
}

export function downloadChart(blob: Blob, filename: string) {
  const name = filename
    .replace(/\.(svg|png)$/i, '')
    .replace(/[\p{Cc}\p{Cf}<>:"/\\|?*]/gu, '_')
    .replace(/^\.+/, '')
    .trim()
    .slice(0, 120)
  const link = document.createElement('a')
  const url = URL.createObjectURL(blob)
  try {
    link.download = (name || 'chart') + (blob.type === 'image/png' ? '.png' : '.svg')
    link.href = url
    document.body.append(link)
    link.click()
  } finally {
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
}
