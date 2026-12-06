/** Flatten interactive pan/zoom into an isolated image before print sanitization removes SVG styles/IDs. */
export function projectDiagramsForPrint(body: HTMLElement, diagramAlt: string): void {
  body.querySelectorAll<HTMLElement>('[data-mermaid-viewport]').forEach((viewport) => {
    const original = viewport.querySelector('svg')
    if (!original) {
      return
    }
    const svg = original.cloneNode(true) as SVGSVGElement
    svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
    const box = (svg.getAttribute('viewBox') ?? '')
      .trim()
      .split(/[\s,]+/)
      .map(Number)
    if (box[2] > 0 && box[3] > 0) {
      svg.setAttribute('width', String(box[2]))
      svg.setAttribute('height', String(box[3]))
    }
    svg.style.removeProperty('max-width')
    svg.style.removeProperty('width')
    svg.style.removeProperty('height')
    svg.querySelectorAll('script,iframe,object,embed').forEach((element) => element.remove())
    svg.querySelectorAll('*').forEach((element) => {
      for (const attribute of [...element.attributes]) {
        if (attribute.name.toLowerCase().startsWith('on')) {
          element.removeAttribute(attribute.name)
        }
      }
    })
    const image = body.ownerDocument.createElement('img')
    image.alt = diagramAlt
    image.setAttribute('data-srn-print-diagram', 'true')
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(svg))}`
    image.style.cssText = 'display:block;max-width:100%;width:auto;height:auto;object-fit:contain;break-inside:avoid'
    viewport.replaceWith(image)
    const block = image.closest<HTMLElement>('[data-mermaid-block]')
    block?.querySelectorAll('[data-mermaid-code-pane], [data-mermaid-graphical]').forEach((element) => element.remove())
    // The interactive split/builder columns should not reserve half the paper.
    if (block) {
      block.style.width = '100%'
      block.style.maxWidth = '100%'
      block.querySelectorAll<HTMLElement>('*').forEach((element) => {
        element.classList.remove('md:w-1/2', 'md:flex-row', 'md:border-r')
      })
    }
  })
}
