import { isContactDiscoveryAvatar } from './ContactDiscoveryAvatar'

const JPEG_PREFIX = 'data:image/jpeg;base64,'
const jpeg = (...segments: number[][]): string =>
  JPEG_PREFIX + Buffer.from([0xff, 0xd8, ...segments.flat(), 0xff, 0xd9]).toString('base64')

// Thumbnail frames with one component and explicit 8-bit precision.
const greyscaleFrame = (marker: number, width: number, height: number, precision = 8): number[] => [
  0xff,
  marker,
  0,
  11,
  precision,
  0,
  height,
  0,
  width,
  1,
  1,
  0x11,
  0,
]
const appSegment = [0xff, 0xe0, 0, 6, 0x4a, 0x46, 0x49, 0x46]

describe('contact discovery avatar validation', () => {
  it.each([0xc0, 0xc2])('accepts a bounded thumbnail frame (marker %i) after an APP segment', (marker) => {
    expect(isContactDiscoveryAvatar(jpeg(appSegment, greyscaleFrame(marker, 128, 128)))).toBe(true)
  })

  it.each([
    ['missing value', null],
    ['wrong media type', 'data:image/png;base64,AAAA'],
    ['over the encoded size limit', JPEG_PREFIX + 'A'.repeat(24 * 1024)],
    ['invalid base64 alphabet', JPEG_PREFIX + 'AA*A'],
    ['truncated base64 quartet', JPEG_PREFIX + 'AAA'],
    ['no JPEG envelope', JPEG_PREFIX + Buffer.alloc(20).toString('base64')],
    ['non-marker segment', jpeg([0, ...appSegment.slice(1)], greyscaleFrame(0xc0, 16, 16))],
    ['scan before the frame', jpeg([0xff, 0xda, 0, 6, 1, 1, 0, 0])],
    ['invalid segment length', jpeg([0xff, 0xe0, 0, 30, 0x4a, 0x46, 0x49, 0x46])],
    ['unsupported frame precision', jpeg(greyscaleFrame(0xc0, 16, 16, 12))],
    ['no supported frame', jpeg(appSegment)],
    ['zero width', jpeg(greyscaleFrame(0xc0, 0, 16))],
    ['oversized height', jpeg(greyscaleFrame(0xc0, 16, 129))],
  ])('rejects %s', (_description, value) => {
    expect(isContactDiscoveryAvatar(value)).toBe(false)
  })
})
