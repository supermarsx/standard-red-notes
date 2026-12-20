import { readFileSync, writeFileSync } from 'node:fs'

const root = new URL('../', import.meta.url)
const versionFile = new URL('VERSION', root)
const current = readFileSync(versionFile, 'utf8').trim()
const next = process.argv[2]
const version = next ?? current

if (!/^1\.[1-9]\d\.[1-9]\d*$/.test(version) || process.argv.length > 3) {
  throw new Error('Expected product version 1.YY.N with a positive release number')
}

const manifests = ['package.json', 'app/package.json', 'app/packages/web/package.json', 'server/package.json']
const files = manifests.map((path) => {
  const url = new URL(path, root)
  const source = readFileSync(url, 'utf8')
  if (JSON.parse(source).version !== current) {
    throw new Error(`${path} must match VERSION (${current})`)
  }
  return { url, source }
})

if (next) {
  const [, year, sequence] = current.split('.').map(Number)
  const [, nextYear, nextSequence] = next.split('.').map(Number)
  if (nextYear < year || (nextYear === year && nextSequence <= sequence)) {
    throw new Error('The new product version must increase')
  }
  for (const { url, source } of files) {
    writeFileSync(url, source.replace(`"version": "${current}"`, `"version": "${version}"`))
  }
  writeFileSync(versionFile, version + '\n')
}
console.log(version)
