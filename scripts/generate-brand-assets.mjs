import { deflateSync } from 'node:zlib'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const SCRIPT_PATH = fileURLToPath(import.meta.url)
const FAVICON_DIR = join(ROOT, 'app', 'packages', 'web', 'src', 'favicon')

const PALETTES = {
  light: { tile: '#ffffff', letter: '#b81c42', fold: '#f25449' },
  dark: { tile: '#20191e', letter: '#f36c8f', fold: '#ff967f' },
}

// Both raster and vector assets use these outlines in the same 512-unit tile.
const LETTER = [
  ['M', 148, 118], ['L', 262, 118], ['L', 262, 153], ['L', 187, 153],
  ['L', 187, 266], ['L', 249, 266], ['C', 285, 266, 306, 240, 307, 202],
  ['L', 345, 202], ['C', 344, 244, 322, 281, 281, 294], ['L', 363, 394],
  ['L', 314, 394], ['L', 238, 301], ['L', 187, 301], ['L', 187, 394], ['L', 148, 394],
]
const FOLD = [['M', 274, 118], ['L', 347, 190], ['L', 274, 190]]

const crcTable = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n += 1) {
    let c = n
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    }
    table[n] = c >>> 0
  }
  return table
})()

export function crc32(buffer) {
  let c = 0xffffffff
  for (const byte of buffer) {
    c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8)
  }
  return (c ^ 0xffffffff) >>> 0
}

export function chunk(type, data) {
  const typeBuffer = Buffer.from(type, 'ascii')
  const out = Buffer.alloc(12 + data.length)
  out.writeUInt32BE(data.length, 0)
  typeBuffer.copy(out, 4)
  data.copy(out, 8)
  out.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 8 + data.length)
  return out
}

export function pngEncode(width, height, rgba, opaque = false) {
  const channels = opaque ? 3 : 4
  const scanlines = Buffer.alloc((width * channels + 1) * height)
  for (let y = 0; y < height; y += 1) {
    const row = y * (width * channels + 1)
    if (opaque) {
      for (let x = 0; x < width; x += 1) {
        const pixel = (y * width + x) * 4
        rgba.copy(scanlines, row + 1 + x * 3, pixel, pixel + 3)
      }
    } else {
      rgba.copy(scanlines, row + 1, y * width * 4, (y + 1) * width * 4)
    }
  }

  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8
  ihdr[9] = opaque ? 2 : 6
  ihdr[10] = 0
  ihdr[11] = 0
  ihdr[12] = 0

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(scanlines, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

export function blend(base, color, alpha) {
  const a = (color[3] / 255) * alpha
  const inv = 1 - a
  return [
    Math.round(color[0] * a + base[0] * inv),
    Math.round(color[1] * a + base[1] * inv),
    Math.round(color[2] * a + base[2] * inv),
    Math.round(255 * (a + (base[3] / 255) * inv)),
  ]
}

export function drawPixel(buffer, width, x, y, color, alpha = 1) {
  if (x < 0 || y < 0 || x >= width || y >= width) return
  const offset = (y * width + x) * 4
  const base = [buffer[offset], buffer[offset + 1], buffer[offset + 2], buffer[offset + 3]]
  const next = blend(base, color, alpha)
  buffer[offset] = next[0]
  buffer[offset + 1] = next[1]
  buffer[offset + 2] = next[2]
  buffer[offset + 3] = next[3]
}

export function inRoundedRect(x, y, left, top, right, bottom, radius) {
  const cx = x < left + radius ? left + radius : x > right - radius ? right - radius : x
  const cy = y < top + radius ? top + radius : y > bottom - radius ? bottom - radius : y
  const dx = x - cx
  const dy = y - cy
  return dx * dx + dy * dy <= radius * radius
}

export function drawRoundedRect(buffer, width, rect, color) {
  const [left, top, right, bottom, radius] = rect
  for (let y = Math.floor(top); y <= Math.ceil(bottom); y += 1) {
    for (let x = Math.floor(left); x <= Math.ceil(right); x += 1) {
      if (inRoundedRect(x + 0.5, y + 0.5, left, top, right, bottom, radius)) {
        drawPixel(buffer, width, x, y, color)
      }
    }
  }
}

export function drawRect(buffer, width, left, top, right, bottom, color) {
  for (let y = Math.floor(top); y < Math.ceil(bottom); y += 1) {
    for (let x = Math.floor(left); x < Math.ceil(right); x += 1) {
      drawPixel(buffer, width, x, y, color)
    }
  }
}

function drawOutline(buffer, width, commands, color, zoom) {
  const points = []
  for (const [command, ...coords] of commands) {
    const scaled = coords.map((value) => ((value - 256) * zoom + 256) * width / 512)
    if (command === 'C') {
      const start = points.at(-1)
      for (let step = 1; step <= 64; step += 1) {
        const t = step / 64
        const u = 1 - t
        points.push(start.map((value, axis) =>
          u ** 3 * value + 3 * u ** 2 * t * scaled[axis] +
          3 * u * t ** 2 * scaled[axis + 2] + t ** 3 * scaled[axis + 4],
        ))
      }
    } else {
      points.push(scaled)
    }
  }
  const minY = Math.floor(Math.min(...points.map(([, y]) => y)))
  const maxY = Math.ceil(Math.max(...points.map(([, y]) => y)))
  for (let y = minY; y < maxY; y += 1) {
    const centerY = y + 0.5
    const intersections = []
    for (const [index, [x, fromY]] of points.entries()) {
      const [toX, toY] = points[(index + 1) % points.length]
      if ((fromY > centerY) !== (toY > centerY)) {
        intersections.push(x + (centerY - fromY) * (toX - x) / (toY - fromY))
      }
    }
    intersections.sort((a, b) => a - b)
    for (let index = 0; index < intersections.length; index += 2) {
      const left = Math.ceil(intersections[index] - 0.5)
      const right = Math.ceil(intersections[index + 1] - 0.5)
      drawRect(buffer, width, left, y, right, y + 1, color)
    }
  }
}

export function downsample(high, highSize, size, scale) {
  const out = Buffer.alloc(size * size * 4)
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const sums = [0, 0, 0, 0]
      for (let sy = 0; sy < scale; sy += 1) {
        for (let sx = 0; sx < scale; sx += 1) {
          const offset = (((y * scale + sy) * highSize + (x * scale + sx)) * 4)
          const alpha = high[offset + 3]
          sums[0] += high[offset] * alpha
          sums[1] += high[offset + 1] * alpha
          sums[2] += high[offset + 2] * alpha
          sums[3] += alpha
        }
      }
      const count = scale * scale
      const outOffset = (y * size + x) * 4
      if (sums[3]) {
        out[outOffset] = Math.round(sums[0] / sums[3])
        out[outOffset + 1] = Math.round(sums[1] / sums[3])
        out[outOffset + 2] = Math.round(sums[2] / sums[3])
      }
      out[outOffset + 3] = Math.round(sums[3] / count)
    }
  }
  return out
}

function rgba(hex) {
  return [1, 3, 5].map((offset) => Number.parseInt(hex.slice(offset, offset + 2), 16)).concat(255)
}

export function renderIcon(size, { theme = 'light', tile = 'rounded', zoom = 1, monochrome = false } = {}) {
  const scale = size > 512 ? 2 : 4
  const highSize = size * scale
  const buffer = Buffer.alloc(highSize * highSize * 4)
  const palette = PALETTES[theme]
  if (tile === 'square') {
    drawRect(buffer, highSize, 0, 0, highSize, highSize, rgba(palette.tile))
  } else if (tile === 'rounded') {
    const inset = highSize * 4 / 512
    drawRoundedRect(buffer, highSize, [inset, inset, highSize - inset, highSize - inset, highSize * 94 / 512], rgba(palette.tile))
  }
  drawOutline(buffer, highSize, LETTER, rgba(monochrome ? '#000000' : palette.letter), zoom)
  drawOutline(buffer, highSize, FOLD, rgba(monochrome ? '#000000' : palette.fold), zoom)
  return pngEncode(size, size, downsample(buffer, highSize, size, scale), tile === 'square')
}

export function renderIconSvg({ theme = 'light', tile = true, adaptive = false, monochrome = false } = {}) {
  const palette = PALETTES[theme]
  const styles = adaptive
    ? `  <style>
    @media (prefers-color-scheme: dark) {
      .tile { fill: ${PALETTES.dark.tile}; }
      .letter { fill: ${PALETTES.dark.letter}; }
      .fold { fill: ${PALETTES.dark.fold}; }
    }
  </style>\n`
    : ''
  const background = tile
    ? `  <rect class="tile" x="4" y="4" width="504" height="504" rx="94" fill="${palette.tile}"/>\n`
    : ''
  const path = (name, commands) => {
    const outline = commands.map(([command, ...coords]) => command + coords.join(' ')).join('') + 'Z'
    return `  <path class="${name}" fill="${monochrome ? '#000000' : palette[name]}" d="${outline}"/>\n`
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
${styles}${background}${path('letter', LETTER)}${path('fold', FOLD)}</svg>
`
}

export function icoEncode(images) {
  const header = Buffer.alloc(6)
  header.writeUInt16LE(0, 0)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(images.length, 4)
  const entries = []
  let offset = 6 + images.length * 16
  for (const { size, data } of images) {
    const entry = Buffer.alloc(16)
    entry[0] = size >= 256 ? 0 : size
    entry[1] = size >= 256 ? 0 : size
    entry[2] = 0
    entry[3] = 0
    entry.writeUInt16LE(1, 4)
    entry.writeUInt16LE(32, 6)
    entry.writeUInt32LE(data.length, 8)
    entry.writeUInt32LE(offset, 12)
    entries.push(entry)
    offset += data.length
  }
  return Buffer.concat([header, ...entries, ...images.map((image) => image.data)])
}

function icnsEncode(images) {
  const entries = images.map(({ type, data }) => {
    const header = Buffer.alloc(8)
    header.write(type, 0, 'ascii')
    header.writeUInt32BE(8 + data.length, 4)
    return Buffer.concat([header, data])
  })
  const header = Buffer.alloc(8)
  header.write('icns')
  header.writeUInt32BE(8 + entries.reduce((sum, entry) => sum + entry.length, 0), 4)
  return Buffer.concat([header, ...entries])
}

export function generateBrandAssets() {
  const pngs = new Map()
  const png = (size, options = {}) => {
    const key = JSON.stringify([size, options])
    if (!pngs.has(key)) pngs.set(key, renderIcon(size, options))
    return pngs.get(key)
  }
  const write = (target, data) => {
    const path = resolve(ROOT, target)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, data)
  }
  const web = (filename, data) => write(join(FAVICON_DIR, filename), data)
  const ico = (sizes, options) => icoEncode(sizes.map((size) => ({ size, data: png(size, options) })))

  const compact = { zoom: 1.25 }
  const square = { tile: 'square' }
  const darkSquare = { theme: 'dark', ...square }
  web('favicon-16x16.png', png(16, compact))
  web('favicon-32x32.png', png(32, compact))
  web('favicon.ico', ico([16, 32, 48], compact))
  web('favicon.svg', renderIconSvg({ adaptive: true }))
  web('safari-pinned-tab.svg', renderIconSvg({ tile: false, monochrome: true }))
  web('mstile-150x150.png', png(150, square))
  web('apple-touch-icon.png', png(180, square))
  web('apple-touch-icon-dark.png', png(180, darkSquare))
  web('android-chrome-192x192.png', png(192, square))
  web('android-chrome-512x512.png', png(512, square))
  web('android-chrome-192x192-dark.png', png(192, darkSquare))
  web('android-chrome-512x512-dark.png', png(512, darkSquare))

  write('docs/assets/icon.svg', renderIconSvg({ adaptive: true }))
  for (const theme of ['light', 'dark']) {
    const svg = renderIconSvg({ theme })
    web(`brand/icon-${theme}.svg`, svg)
    write(`docs/assets/icon-${theme}.svg`, svg)
    for (const size of [16, 24, 32, 48, 64, 96, 128, 150, 180, 192, 256, 384, 512, 768, 1024]) {
      web(`brand/icon-${theme}-${size}.png`, png(size, { theme, zoom: size <= 48 ? compact.zoom : 1 }))
    }
    web(`brand/icon-${theme}.ico`, ico([16, 32, 48, 64, 128, 256], { theme, ...compact }))
  }

  const desktop = 'app/packages/desktop'
  for (const size of [256, 512]) {
    write(`${desktop}/app/icon/Icon-${size}x${size}.png`, png(size))
    write(`${desktop}/app/icon/Icon-${size}x${size}-dark.png`, png(size, { theme: 'dark' }))
  }
  write(`${desktop}/build/icon/512x512.png`, png(512))
  write(`${desktop}/build/icon.ico`, ico([16, 32, 48, 64, 128, 256], compact))
  write(`${desktop}/build/icon.icns`, icnsEncode(
    [[16, 'icp4'], [32, 'icp5'], [64, 'icp6'], [128, 'ic07'], [256, 'ic08'], [512, 'ic09'], [1024, 'ic10']]
      .map(([size, type]) => ({ type, data: png(size, size <= 64 ? compact : {}) })),
  ))

  const clipper = 'app/packages/clipper/images'
  for (const size of [16, 32, 48, 96, 128]) {
    write(`${clipper}/icon${size}.png`, png(size, compact))
  }
  for (const size of [16, 32]) {
    write(`${clipper}/icon${size}-dark.png`, png(size, { theme: 'dark', ...compact }))
  }

  const ios = 'app/packages/mobile/ios/StandardNotes/Images.xcassets/RedNotes.appiconset'
  write(`${ios}/AppIcon.png`, png(1024, square))
  write(`${ios}/AppIcon-dark.png`, png(1024, darkSquare))
  const android = 'app/packages/mobile/android/app/src/main/res'
  write(`${android}/drawable-nodpi/srn_launcher_foreground.png`, png(432, { tile: 'transparent' }))
  write(`${android}/drawable-night-nodpi/srn_launcher_foreground.png`, png(432, { tile: 'transparent', theme: 'dark' }))
  write(`${android}/drawable-nodpi/srn_launcher_monochrome.png`, png(432, { tile: 'transparent', monochrome: true }))
  for (const [density, size] of [['ldpi', 36], ['mdpi', 48], ['hdpi', 72], ['xhdpi', 96], ['xxhdpi', 144], ['xxxhdpi', 192]]) {
    write(`${android}/mipmap-${density}/ic_launcher.png`, png(size))
  }

  writeFileSync(
    join(FAVICON_DIR, 'site.webmanifest'),
    JSON.stringify(
      {
        name: 'Standard Red Notes',
        short_name: 'Red Notes',
        description: 'A self-hosted-first encrypted note-taking app for private notes, documents, and files.',
        icons: [
          { src: 'android-chrome-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'android-chrome-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
        ],
        theme_color: PALETTES.light.tile,
        background_color: PALETTES.light.tile,
        display: 'standalone',
      },
      null,
      2,
    ) + '\n',
  )

  writeFileSync(
    join(FAVICON_DIR, 'browserconfig.xml'),
    `<?xml version="1.0" encoding="utf-8"?>
<browserconfig>
  <msapplication>
    <tile>
      <square150x150logo src="favicon/mstile-150x150.png"/>
      <TileColor>${PALETTES.light.tile}</TileColor>
    </tile>
  </msapplication>
</browserconfig>
`,
  )

  console.log('Generated Standard Red Notes web, docs, desktop, mobile, and clipper brand assets')
}

if (process.argv[1] && resolve(process.argv[1]) === SCRIPT_PATH) {
  generateBrandAssets()
}
