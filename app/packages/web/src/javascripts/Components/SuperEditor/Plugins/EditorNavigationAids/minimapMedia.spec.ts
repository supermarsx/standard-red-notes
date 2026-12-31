/** @jest-environment jsdom */
import { collectMinimapMedia, paintMinimapMedia } from './minimapMedia'
it('maps embedded diagram and canvas bounds independently of line numbers and omits button icons', () => {
  const root = document.createElement('div')
  root.innerHTML =
    '<div contenteditable="false"><div data-mermaid-svg-host><svg><rect/></svg></div><button><img/></button><canvas></canvas></div>'
  root.querySelectorAll('svg, img, canvas').forEach((element) => {
    element.getBoundingClientRect = () => ({ left: 10, top: 60, width: 400, height: 120 }) as DOMRect
  })
  const media = collectMinimapMedia(root)
  expect(media.map((m) => m.source.tagName)).toEqual(['svg', 'CANVAS'])
  const context = { save: jest.fn(), restore: jest.fn(), fillRect: jest.fn(), drawImage: jest.fn() }
  const create = URL.createObjectURL,
    revoke = URL.revokeObjectURL
  try {
    URL.createObjectURL = jest.fn().mockReturnValue('blob:test')
    URL.revokeObjectURL = jest.fn()
    const cleanup = paintMinimapMedia(context as unknown as CanvasRenderingContext2D, media, 0.1, 0.2)
    expect(context.drawImage).toHaveBeenCalledWith(media[1].source, 3, 12, 40, 24)
    cleanup()
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:test')
  } finally {
    URL.createObjectURL = create
    URL.revokeObjectURL = revoke
  }
})

it('reuses loaded diagrams at new coordinates and refreshes changed labels and dimensions', () => {
  const root = document.createElement('div')
  root.innerHTML = '<div data-mermaid-svg-host><svg><text>A</text></svg></div>'
  const source = root.querySelector('svg')!
  const diagram = { source, left: 10, top: 60, width: 400, height: 120 }
  const context = { save: jest.fn(), restore: jest.fn(), fillRect: jest.fn(), drawImage: jest.fn() }
  const cache = new WeakMap()
  const paint = () => paintMinimapMedia(context as unknown as CanvasRenderingContext2D, [diagram], 0.1, 0.2, cache)
  const create = URL.createObjectURL,
    revoke = URL.revokeObjectURL
  const images: HTMLImageElement[] = []
  const src = jest.spyOn(HTMLImageElement.prototype, 'src', 'set').mockImplementation(function (
    this: HTMLImageElement,
  ) {
    images.push(this)
  })
  try {
    URL.createObjectURL = jest.fn().mockReturnValue('blob:diagram')
    URL.revokeObjectURL = jest.fn()
    const cleanup = paint()
    images[0].dispatchEvent(new Event('load'))
    cleanup()
    diagram.top = 200
    paint()()
    expect(images).toHaveLength(1)
    expect(context.drawImage).toHaveBeenLastCalledWith(images[0], 3, 40, 40, 24)

    source.querySelector('text')!.textContent = 'B'
    const changed = paint()
    images[1].dispatchEvent(new Event('load'))
    changed()
    diagram.width = 500
    paint()()
    expect(images).toHaveLength(3)
    expect(images[2].onload).toBeNull()
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(3)
  } finally {
    src.mockRestore()
    URL.createObjectURL = create
    URL.revokeObjectURL = revoke
  }
})
