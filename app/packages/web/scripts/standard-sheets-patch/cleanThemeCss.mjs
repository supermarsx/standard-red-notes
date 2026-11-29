import postcss from 'postcss'

// These are literal, unexpanded theme placeholders in the upstream Fiori CSS.
const brokenThemeValues = new Map([
  ['border-color', ['false']],
  ['color', ['false']],
  ['background-color', ['false', 'nul']],
  ['background-image', ['linear-gradient(false)']],
  ['box-shadow', ['null']],
  ['padding', ['null null']],
  ['border-radius', ['-1']],
])

function isRedundantMozillaDeclaration(decl) {
  if (decl.prop !== '-moz-border-radius' && decl.prop !== '-moz-box-shadow') {
    return false
  }
  return decl.parent.nodes.some(
    (sibling) =>
      sibling.type === 'decl' &&
      sibling.prop === decl.prop.slice(5) &&
      sibling.value === decl.value &&
      sibling.important === decl.important,
  )
}

export function cleanThemeCss(css) {
  const parts = []
  let cursor = 0
  postcss.parse(css).walkDecls((decl) => {
    if (!brokenThemeValues.get(decl.prop)?.includes(decl.value) && !isRedundantMozillaDeclaration(decl)) {
      return
    }
    const start = decl.source.start.offset
    const end = decl.source.end.offset
    // Keep the shipped source map's line and column offsets intact.
    parts.push(css.slice(cursor, start), css.slice(start, end).replace(/[^\r\n]/g, ' '))
    cursor = end
  })
  return parts.join('') + css.slice(cursor)
}
