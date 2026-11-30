import { geometryMargins, validatedPageGeometry, type PageLayoutOptions } from './PageLayoutOptions'

export function documentImageBounds(options?: PageLayoutOptions) {
  const geometry = options?.geometry ? validatedPageGeometry(options.geometry) : undefined
  const band =
    (Number(!!options?.header || options?.pageNumber?.location === 'header') +
      Number(!!options?.footer || options?.pageNumber?.location === 'footer')) *
    32
  return geometry
    ? {
        width: Math.max(
          1,
          ((geometry.widthMm -
            geometryMargins(geometry).left -
            geometryMargins(geometry).right -
            5 * (geometry.columns - 1)) *
            96) /
            25.4 /
            geometry.columns,
        ),
        height: Math.max(
          1,
          ((geometry.heightMm - geometryMargins(geometry).top - geometryMargins(geometry).bottom) * 96) / 25.4 -
            band -
            12,
        ),
      }
    : { width: 400, height: 700 }
}
/** PNG IHDR dimensions are enough to size our diagram snapshots without another image decode. */
export function portableImageBox(dataB64: string, bounds = { width: 400, height: 700 }) {
  let width = 400,
    height = 300
  try {
    const bytes = Uint8Array.from(atob(dataB64.slice(0, 44)), (value) => value.charCodeAt(0))
    if (bytes.length >= 24 && [137, 80, 78, 71, 13, 10, 26, 10].every((value, index) => bytes[index] === value)) {
      const view = new DataView(bytes.buffer)
      const w = view.getUint32(16),
        h = view.getUint32(20)
      if (w > 0 && h > 0 && w <= 1_000_000 && h <= 1_000_000) {
        width = w
        height = h
      }
    }
  } catch {
    /* Unsupported image metadata retains the existing fallback ratio. */
  }
  const scale = Math.min(1, bounds.width / width, bounds.height / height)
  return { width: width * scale, height: height * scale }
}
