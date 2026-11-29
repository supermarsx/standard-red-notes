import { documentImageBounds, portableImageBox } from './imageGeometry'

it('fits tall and wide PNG diagrams inside paper content while keeping their aspect ratio', () => {
  const png = (width: number, height: number) => {
    const bytes = new Uint8Array(24)
    bytes.set([137, 80, 78, 71, 13, 10, 26, 10])
    const view = new DataView(bytes.buffer)
    view.setUint32(16, width)
    view.setUint32(20, height)
    return btoa(String.fromCharCode(...bytes))
  }
  const bounds = documentImageBounds({ geometry: { widthMm: 210, heightMm: 297, marginMm: 15, columns: 2 } })
  const tall = portableImageBox(png(800, 10_000), bounds),
    wide = portableImageBox(png(10_000, 800), bounds)
  expect(tall.height).toBeLessThanOrEqual(bounds.height)
  expect(wide.width).toBeLessThanOrEqual(bounds.width)
  expect(tall.width / tall.height).toBeCloseTo(0.08)
  expect(wide.width / wide.height).toBeCloseTo(12.5)
})
