import { numericValue } from './DataTableCellTypes'

export function columnLetter(index: number): string {
  let name = ''
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    name = String.fromCharCode(65 + ((n - 1) % 26)) + name
  }
  return name
}

export function address(token: string) {
  const match = /^([A-Z]+)([1-9]\d*)$/.exec(token)
  if (!match) throw new Error('#REF!')
  const col = [...match[1]].reduce((n, ch) => 26 * n + ch.charCodeAt(0) - 64, 0) - 1
  return { col, row: Number(match[2]) - 1 }
}

// Only the small grammar below is executable. Never evaluate arbitrary note text.
export function calculatedRows(rows: string[][]): string[][] {
  const memo = new Map<string, string>()
  const pending = new Set<string>()
  let budget = 1000000
  function read(row: number, col: number): string {
    const raw = rows[row]?.[col]
    if (raw === undefined) throw new Error('#REF!')
    if (!raw.startsWith('=')) return raw
    const key = row + ',' + col
    const cached = memo.get(key)
    if (cached !== undefined) return cached
    if (pending.has(key)) throw new Error('#CYCLE!')
    if (pending.size >= 128 || raw.length > 2048) return '#LIMIT!'
    pending.add(key)
    try {
      const expression = raw.slice(1).trim().toUpperCase()
      if (/^[A-Z]+\d+$/.test(expression)) {
        const cell = address(expression)
        const result = read(cell.row, cell.col)
        memo.set(key, result)
        return result
      }
      const sum = /^SUM\(([^()]*)\)$/.exec(expression)
      let total = 0
      for (const token of sum ? sum[1].split(',') : expression.split('+')) {
        if (/^-?(?:\d+(?:\.\d*)?|\.\d+)$/.test(token.trim())) {
          total += Number(token)
          continue
        }
        const parts = token.trim().split(':')
        if (parts.length > (sum ? 2 : 1)) throw new Error('#VALUE!')
        const first = address(parts[0].trim())
        const last = parts.length === 2 ? address(parts[1].trim()) : first
        if (last.row < first.row || last.col < first.col || !rows[last.row] || last.col >= rows[last.row].length)
          throw new Error('#REF!')
        for (let r = first.row; r <= last.row; r++) {
          for (let c = first.col; c <= last.col; c++) {
            if (--budget < 0) throw new Error('#LIMIT!')
            const value = read(r, c).trim()
            if (!value) continue
            if (/^#(REF|CYCLE|LIMIT|VALUE)!$/.test(value)) throw new Error(value)
            const number = numericValue(value, 'number')
            if (!Number.isFinite(number)) throw new Error('#VALUE!')
            total += number
          }
        }
      }
      if (!Number.isFinite(total)) throw new Error('#VALUE!')
      const result = String(Number(total.toPrecision(15)))
      memo.set(key, result)
      return result
    } catch (error) {
      const message = error instanceof Error ? error.message : '#VALUE!'
      memo.set(key, message)
      return message
    } finally {
      pending.delete(key)
    }
  }
  return rows.map((row, r) => row.map((_, c) => read(r, c)))
}
