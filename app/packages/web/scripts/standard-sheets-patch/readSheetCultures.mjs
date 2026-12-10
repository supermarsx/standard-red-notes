import { readdirSync, readFileSync } from 'node:fs'

export function readSheetCultures() {
  const directory = new URL('./cultures/', import.meta.url)
  // Use the regional files. Generic copies of the same cultures are kept in
  // source for reference, but the spreadsheet selects one regional locale.
  return readdirSync(directory)
    .filter((name) => /-[A-Z]{2}\.min\.js$/.test(name))
    .sort()
    .map((name) => readFileSync(new URL(name, directory), 'utf8'))
    .join(';\n')
}
