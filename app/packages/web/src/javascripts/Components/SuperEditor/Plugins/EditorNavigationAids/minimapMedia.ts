type Media = {
  source: SVGSVGElement | HTMLCanvasElement | HTMLImageElement
  left: number
  top: number
  width: number
  height: number
}

// Measure only document media. Toolbar icons, resize handles and buttons are
// decorations, not document content. Do not feed these bounds into line numbering.
export function collectMinimapMedia(root: HTMLElement): Media[] {
  const origin = root.getBoundingClientRect()
  const media: Media[] = []
  const elements = root.querySelectorAll<Media['source']>(
    '[data-mermaid-svg-host] > svg, [data-chart-frame] svg, img, canvas',
  )
  for (const source of elements) {
    if (source.closest('button,[role="button"],[hidden],[data-srn-print-exclude],svg svg')) {
      continue
    }
    const box = source.getBoundingClientRect()
    if (box.width < 24 || box.height < 12 || getComputedStyle(source).visibility === 'hidden') {
      continue
    }
    media.push({
      source,
      left: box.left - origin.left + root.scrollLeft,
      top: box.top - origin.top + root.scrollTop,
      width: box.width,
      height: box.height,
    })
  }
  return media
}

export type DiagramCache = WeakMap<
  SVGSVGElement,
  { markup: string; width: number; height: number; image: HTMLImageElement }
>

export function paintMinimapMedia(
  context: CanvasRenderingContext2D,
  media: Media[],
  scaleX: number,
  scaleY: number,
  diagrams?: DiagramCache,
) {
  const pending = new Map<HTMLImageElement, string>()
  const release = (image: HTMLImageElement) => {
    const url = pending.get(image)
    if (url) {
      URL.revokeObjectURL(url)
    }
    pending.delete(image)
    image.onload = image.onerror = null
  }
  for (const { source, left, top, width, height } of media) {
    const x = left * scaleX + 2,
      y = top * scaleY
    const w = Math.max(1, width * scaleX),
      h = Math.max(2, height * scaleY)
    const draw = (image: CanvasImageSource) => {
      try {
        context.drawImage(image, x, y, w, h)
      } catch {
        // A detached canvas or an undecodable image can disappear mid-render.
      }
    }
    context.save()
    context.globalAlpha = 0.1
    context.fillRect(x, y, w, h)
    context.restore()
    if (!(source instanceof SVGSVGElement)) {
      if (!(source instanceof HTMLImageElement) || source.naturalWidth) {
        draw(source)
      }
      continue
    }
    // Text edits can move a diagram without changing its content. Check the
    // markup too, as chart updates can modify paths or labels in place.
    const markup = diagrams ? source.outerHTML : ''
    const cached = diagrams?.get(source)
    if (cached && cached.width === width && cached.height === height && cached.markup === markup) {
      draw(cached.image)
      continue
    }
    // Rasterize the existing diagram as an inert image. Keep SVG definitions,
    // paths and labels without invoking Mermaid or mounting a second editor.
    const svg = source.cloneNode(true) as SVGSVGElement
    svg.style.maxWidth = 'none'
    svg.style.width = 'auto'
    svg.style.height = 'auto'
    svg.setAttribute('width', String(Math.ceil(width)))
    svg.setAttribute('height', String(Math.ceil(height)))
    const blob = new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' })
    const image = new Image()
    const url = URL.createObjectURL(blob)
    pending.set(image, url)
    image.onload = () => {
      diagrams?.set(source, { markup, width, height, image })
      draw(image)
      release(image)
    }
    image.onerror = () => release(image)
    image.src = url
  }
  return () => {
    for (const image of pending.keys()) {
      release(image)
    }
  }
}
