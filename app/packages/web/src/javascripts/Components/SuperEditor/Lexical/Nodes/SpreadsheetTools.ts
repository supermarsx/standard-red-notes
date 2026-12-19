export function formulaReferences(value: string) {
  return value.startsWith('=')
    ? (value
        .toUpperCase()
        .match(/[A-Z]+[1-9]\d*(?:\s*:\s*[A-Z]+[1-9]\d*)?/g)
        ?.map((s) => s.replace(/\s/g, '')) ?? [])
    : []
}
