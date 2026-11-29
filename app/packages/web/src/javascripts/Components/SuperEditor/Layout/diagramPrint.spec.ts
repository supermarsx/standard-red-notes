/** @jest-environment jsdom */
import { sanitizePrintBody } from '@/Components/NoteView/Print/PrintNote'

it('prints the whole chart with isolated SVG styles and marker references instead of its zoomed editor viewport', () => {
  const source = document.createElement('div')
  source.innerHTML =
    '<div data-mermaid-block><div data-mermaid-code-pane>source editor</div><div data-mermaid-viewport><div style="height:50px;overflow:hidden"><div style="transform:scale(3)"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 1200"><style>#chart{fill:red}</style><defs><marker id="arrow" /></defs><path id="chart" marker-end="url(#arrow)" /></svg></div></div><button>Zoom</button></div></div>'
  const clone = sanitizePrintBody(source.cloneNode(true) as HTMLElement, source)
  const image = clone.querySelector('img[data-srn-print-diagram]')!
  const svg = decodeURIComponent(image.getAttribute('src')!.split(',').slice(1).join(','))
  expect(svg).toContain('marker-end="url(#arrow)"')
  expect(svg).toContain('<style>#chart{fill:red}</style>')
  expect(clone.textContent).not.toContain('source editor')
  expect(clone.querySelector('svg,button,[data-mermaid-viewport]')).toBeNull()
  expect(source.querySelector('svg')).not.toBeNull()
  expect(source.textContent).toContain('source editor')
})
