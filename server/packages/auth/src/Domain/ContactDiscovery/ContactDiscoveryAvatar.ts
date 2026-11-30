const MAX_ENCODED_AVATAR_LENGTH = 24 * 1024
const MAX_AVATAR_EDGE = 128
const JPEG_PREFIX = 'data:image/jpeg;base64,'

/** Accept the bounded raster produced by the profile picture picker. */
export function isContactDiscoveryAvatar(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > MAX_ENCODED_AVATAR_LENGTH || !value.startsWith(JPEG_PREFIX)) {
    return false
  }

  const base64 = value.slice(JPEG_PREFIX.length)
  if (base64.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) {
    return false
  }
  const image = Buffer.from(base64, 'base64')
  if (image.length < 12 || image.readUInt16BE(0) !== 0xffd8 || image.readUInt16BE(image.length - 2) !== 0xffd9) {
    return false
  }

  for (let offset = 2; offset + 4 <= image.length;) {
    if (image[offset] !== 0xff) {
      return false
    }
    const marker = image[offset + 1]
    if (marker === 0xda || marker === 0xd9) {
      return false
    }
    const length = image.readUInt16BE(offset + 2)
    if (length < 2 || offset + length + 2 > image.length) {
      return false
    }
    if (marker === 0xc0 || marker === 0xc2) {
      if (length < 8 || image[offset + 4] !== 8) {
        return false
      }
      const height = image.readUInt16BE(offset + 5)
      const width = image.readUInt16BE(offset + 7)
      const components = image[offset + 9]
      return (
        (components === 1 || components === 3) &&
        length === 8 + 3 * components &&
        height > 0 &&
        height <= MAX_AVATAR_EDGE &&
        width > 0 &&
        width <= MAX_AVATAR_EDGE
      )
    }
    offset += length + 2
  }

  return false
}
