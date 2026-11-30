import { writeFile } from 'node:fs/promises'
import { coverageColor, renderFlatSquareBadge } from './coverage.mjs'

const [baseUrl, output] = process.argv.slice(2)
if (!baseUrl || !output) {
  throw new Error('Pass the published Pages base URL and badge output file.')
}

try {
  const url = new URL(`${baseUrl.replace(/\/$/, '')}/assets/coverage.svg`)
  if (url.protocol !== 'https:' || url.username || url.password) {
    throw new Error('The Pages badge URL must use HTTPS.')
  }
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(10_000) })
  if (!response.ok) {
    throw new Error(`The published badge returned HTTP ${response.status}.`)
  }
  const source = await response.text()
  const value = /<title>(?:Last published: )?Normalized Jest-instrumented JS\/TS source coverage \(lines\): (\d{1,3}\.\d%)<\/title>/.exec(source)?.[1]
  const percent = Number.parseFloat(value)
  if (!value || percent > 100) {
    throw new Error('The published badge has no recognized coverage value.')
  }
  // Reconstruct the SVG locally. Only the numeric result crosses the boundary.
  await writeFile(output, renderFlatSquareBadge({
    label: 'Jest source',
    value,
    title: `Last published: Normalized Jest-instrumented JS/TS source coverage (lines): ${value}`,
    color: coverageColor(percent),
  }))
  console.log(`Retained the last published coverage value, ${value}.`)
} catch (error) {
  console.warn(`${error.message} Keeping the checked-in coverage badge.`)
}
