import { normalizeFormField } from '../../Form/formField'
import { normalizeSectionLayout } from '../../Layout/sectionLayout'
// Pure Super note edits shared by the browser and the headless MCP bridge.
// Only the properties explicitly registered for each node may be changed.
type Json = Record<string, unknown>
type Block = Json & { type: string; version: number; children?: Block[] }
function check(value: unknown, message: string): asserts value {
  if (!value) throw new Error(message)
}
function object(value: unknown): value is Json {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}
function index(n: unknown, max: number): n is number {
  return typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 && n <= max
}
const marks = {
  bold: 1,
  italic: 2,
  strikethrough: 4,
  underline: 8,
  code: 16,
  subscript: 32,
  superscript: 64,
  highlight: 128,
  lowercase: 256,
  uppercase: 512,
  capitalize: 1024,
}
const inlineStyles = [
  'color',
  'background-color',
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'letter-spacing',
  'word-spacing',
  'text-decoration',
  'text-decoration-color',
  'text-decoration-style',
  'text-transform',
  'text-emphasis',
  '-webkit-text-stroke',
  'text-shadow',
  'vertical-align',
  'font-variant',
]
const blockStyles = [
  'background-color',
  'color',
  'line-height',
  'text-indent',
  'margin-top',
  'margin-bottom',
  'margin-left',
  'margin-right',
  'margin-inline-start',
  'margin-inline-end',
  'padding',
  'padding-left',
  'padding-right',
  'padding-top',
  'padding-bottom',
  'border',
  'border-left',
  'border-right',
  'border-top',
  'border-bottom',
  'border-radius',
  'break-before',
  'break-after',
  'break-inside',
  'text-align',
  'white-space',
  'list-style-type',
]
const shared = { alignment: 'left|right|center|justify|start|end|', direction: 'ltr|rtl|auto', indent: '0..20' }
const prose = {
  ...shared,
  blockType: 'paragraph|quote|heading',
  level: '1..6',
  styles: 'blockStyles',
  clear: 'boolean',
}
const rules: Record<string, Record<string, string>> = {
  text: {
    marks: 'marks',
    addMarks: 'marks',
    removeMarks: 'marks',
    styles: 'inlineStyles',
    clear: 'boolean',
    link: 'url',
    replacement: 'text',
  },
  paragraph: prose,
  quote: prose,
  heading: prose,
  'form-field': {
    kind: 'text|multiline|number|date|dropdown|checkbox',
    name: 'text',
    label: 'text',
    required: 'boolean',
    choices: 'strings',
    value: 'text',
  },
  list: {
    ...shared,
    marker:
      'disc|circle|square|dash|arrow|arrow-alt|triangle|diamond|star|chevron|tickbox|cross|none|decimal|lower-alpha|upper-alpha|lower-roman|upper-roman|lower-alpha-paren|decimal-paren|legal',
    start: '1..100000',
    listType: 'bullet|number|check',
  },
  listitem: { ...shared, checked: 'boolean', priority: 'high|normal|low', pinned: 'boolean' },
  link: { url: 'url', title: 'text', target: '_blank|_self' },
  code: { ...shared, language: 'language', theme: 'language' },
  table: {
    ...shared,
    rowStriping: 'boolean',
    frozenRowCount: '0..100',
    frozenColumnCount: '0..100',
    colWidths: 'widths',
  },
  tablerow: { height: '1..4000' },
  tablecell: { backgroundColor: 'color', verticalAlign: 'top|middle|bottom', headerState: '0..3', width: '1..4000' },
  mermaid: {
    theme: 'app|default|dark|forest|neutral|base',
    viewMode: 'split|preview|code|graphical',
    alignment: 'left|center|right',
    background: 'auto|transparent|themed',
    fitMode: 'fitBoth|fitWidth|actual',
    zoomPan: 'boolean',
    width: '80..4000',
    height: '80..4000',
    maxHeight: 'maxHeight',
    code: 'source',
  },
  datatable: {
    spreadsheet: 'boolean',
    rowsPerPage: '0..500',
    keyColumn: '0..255',
    columns: 'strings',
    columnTypes: 'types',
    chart: 'chart',
  },
  'table-of-contents': {
    maxLevel: '1..6',
    numbered: 'boolean',
    showTitle: 'boolean',
    title: 'text',
    subtitle: 'text',
    font: 'document|sans|serif|mono',
    alignment: 'start|center|end',
    titleSize: '8..72',
    subtitleSize: '8..72',
    entrySize: '8..72',
    titleWeight: 'normal|semibold|bold',
    titleItalic: 'boolean',
    uppercaseTitle: 'boolean',
    titleColor: 'color',
    subtitleColor: 'color',
    entryColor: 'color',
    indentation: '0..64',
    entrySpacing: '0..64',
    wrapEntries: 'boolean',
    appearance: 'card|plain',
    entryOrder: 'strings',
  },
  snfile: { caption: 'text', width: '16..4000', float: 'none|left|right', collapsed: 'boolean' },
  'inline-file': { caption: 'text', width: '16..4000', float: 'none|left|right' },
  'gantt-chart': { title: 'text' },
  timeline: { title: 'text' },
  kanban: { title: 'text' },
  'music-staff': { source: 'text' },
  'timing-diagram': { source: 'text' },
  'web-embed': { height: '120..2000' },
  'stock-chart': { range: '1D|1M|YTD|12M|60M|ALL' },
  tradingview: { interval: '1|5|15|30|60|240|D|W|M', theme: 'light|dark' },
  'shared-image': { caption: 'text', width: '16..4000', float: 'none|left|right' },
  'page-break': {
    sectionLayout: 'layout',
    breakKind: 'page|column|text-wrap|section-next|section-column|section-continuous|section-even|section-odd',
  },
  callout: { text: 'text', variant: 'info|success|warning|danger' },
  math: { equation: 'text' },
  'inline-math': { equation: 'text' },
  'qr-code': { text: 'text', size: '64..512', errorCorrection: 'L|M|Q|H' },
  'clock-widget': {
    timeZone: 'zone',
    hour24: 'boolean',
    showSeconds: 'boolean',
    showDate: 'boolean',
    worldClock: 'boolean',
    worldZones: 'zones',
  },
}
const inserts = [
  'paragraph',
  'heading',
  'quote',
  'code',
  'list',
  'table',
  'mermaid',
  'horizontalrule',
  'page-break',
  'table-of-contents',
  'math',
  'callout',
  'qr-code',
  'clock-widget',
  'music-staff',
  'timing-diagram',
]
const base = (node: Block) => node.type.replace(/-styled$/, '')
const color = /^(?:#[0-9a-f]{3,4}|#[0-9a-f]{6}|#[0-9a-f]{8}|[a-z]{3,24}|rgba?\([\d.,% /]+\)|hsla?\([\d.,% /]+\))$/i
function valid(rule: string, value: unknown): boolean {
  if (rule.includes('|')) return typeof value === 'string' && rule.split('|').includes(value)
  if (rule.includes('..')) {
    const [min, max] = rule.split('..').map(Number)
    return index(value, max) && value >= min
  }
  switch (rule) {
    case 'boolean':
      return typeof value === 'boolean'
    case 'text':
      return typeof value === 'string' && value.length <= 16384
    case 'language':
      return typeof value === 'string' && /^[a-z0-9_+#. -]{0,64}$/i.test(value)
    case 'source':
      return (
        typeof value === 'string' &&
        !!value.trim() &&
        value.length <= 16384 &&
        !/%%\s*\{|^\s*click\s|^\s*---|<\/?(?:script|iframe|object|embed)\b/im.test(value)
      )
    case 'layout':
      return (
        object(value) &&
        Object.keys(value).every((key) =>
          [
            'orientation',
            'pageSizeId',
            'customPageWidthMm',
            'customPageHeightMm',
            'marginId',
            'customMargin',
            'columns',
            'columnSizing',
            'pageNumbering',
            'header',
            'footer',
          ].includes(key),
        )
      )
    case 'maxHeight':
      return value === 'none' || valid('80..4000', value)
    case 'color':
      return typeof value === 'string' && color.test(value)
    case 'url': {
      if (typeof value !== 'string' || value.length > 2048) return false
      try {
        const u = new URL(value)
        return ['https:', 'http:', 'mailto:', 'tel:'].includes(u.protocol) && !u.username && !u.password
      } catch {
        return false
      }
    }
    case 'zone':
      try {
        if (typeof value !== 'string') return false
        if (value) new Intl.DateTimeFormat('en', { timeZone: value })
        return true
      } catch {
        return false
      }
    case 'chart':
      return value === null || object(value)
    case 'blockStyles':
    case 'inlineStyles':
      return object(value)
    default:
      if (!Array.isArray(value) || value.length > 256) return false
      return value.every((v) =>
        rule === 'marks'
          ? typeof v === 'string' && Object.hasOwn(marks, v)
          : rule === 'widths'
            ? valid('1..4000', v)
            : rule === 'types'
              ? valid('auto|text|number|currency|date|boolean', v)
              : rule === 'zones'
                ? valid('zone', v)
                : rule === 'strings' && typeof v === 'string' && v.length <= 256,
      )
  }
}
function styles(previous: unknown, patch: Json, allowed: string[]) {
  const declarations =
    typeof previous === 'string'
      ? previous
          .split(';')
          .map((d) => d.trim())
          .filter(Boolean)
      : []
  for (const [key, value] of Object.entries(patch)) {
    check(allowed.includes(key), 'Unsupported style ' + key)
    for (let i = declarations.length - 1; i >= 0; i--)
      if (declarations[i].split(':')[0].trim().toLowerCase() === key) declarations.splice(i, 1)
    if (value === null) continue
    check(
      typeof value === 'string' &&
        value.length <= 160 &&
        (/^[\p{L}\p{N}\s.,#%'"_-]+$/u.test(value) || color.test(value)) &&
        !/[\r\n]/.test(value),
      'Invalid CSS value for ' + key,
    )
    declarations.push(key + ': ' + value)
  }
  const result = declarations.join('; ')
  check(result.length <= 2048, 'Too much styling.')
  return result
}
function element(type: string, children: Block[] = []): Block {
  return { type, children, version: 1, direction: null, format: '', indent: 0 }
}
function leaf(text: string): Block {
  return { type: 'text', version: 1, text, style: '', detail: 0, format: 0, mode: 'normal' }
}
function applyText(node: Block, props: Json) {
  let mask = props.clear ? 0 : Number(node.format ?? 0)
  if (props.clear) node.style = ''
  for (const key of ['marks', 'removeMarks', 'addMarks']) {
    const names = props[key] as (keyof typeof marks)[] | undefined
    if (!names) continue
    const bits = names.reduce((n, name) => n | marks[name], 0)
    if (key === 'marks') mask = bits
    else if (key === 'removeMarks') mask &= ~bits
    else {
      if (bits & 96) mask &= ~96
      if (bits & 1792) mask &= ~1792
      mask |= bits
    }
  }
  check((mask & 96) !== 96 && [0, 256, 512, 1024].includes(mask & 1792), 'Conflicting script or case marks.')
  node.format = mask
  if (object(props.styles)) node.style = styles(node.style, props.styles, inlineStyles)
  if (props.replacement !== undefined) node.text = props.replacement
}
function configure(node: Block, props: Json, parent?: Block) {
  const kind = base(node)
  check(Object.hasOwn(rules, kind), 'Unsupported format target ' + kind)
  const schema = rules[kind]
  for (const [key, value] of Object.entries(props)) {
    check(Object.hasOwn(schema, key) && valid(schema[key], value), 'Invalid ' + kind + ' setting ' + key)
  }
  if (kind === 'text') {
    applyText(node, props)
    return
  }
  if (schema === prose) {
    if (props.clear) {
      node.style = ''
      node.indent = 0
      node.format = ''
      node.direction = null
    }
    const type = props.blockType ?? (props.level ? 'heading' : kind)
    check(!props.level || type === 'heading', 'level requires a heading.')
    node.type = String(type) + '-styled'
    if (type === 'heading') node.tag = props.level ? 'h' + props.level : (node.tag ?? 'h2')
    else delete node.tag
    if (object(props.styles)) node.style = styles(node.style, props.styles, blockStyles)
  }
  if (kind === 'mermaid' && props.code !== undefined)
    check(!node.tableLink, 'Unlink chart data before changing source.')
  if (kind === 'form-field') {
    check(object(node.field), 'Missing form field.')
    const next = normalizeFormField({ ...node.field, ...props })
    check(
      next.value === (props.value ?? node.field.value ?? ''),
      'The field value is incompatible with its type or choices.',
    )
    node.field = { ...node.field, ...next }
    return
  }
  if (kind === 'list' && typeof props.marker === 'string') {
    const state = object(node.$) ? node.$ : {}
    const native = [
      'disc',
      'circle',
      'square',
      'none',
      'decimal',
      'lower-alpha',
      'upper-alpha',
      'lower-roman',
      'upper-roman',
    ].includes(props.marker)
    node.$ = {
      ...state,
      srnListStyle: styles(
        state.srnListStyle,
        { '--sn-list-marker': props.marker, 'list-style-type': native ? props.marker : 'none' },
        ['--sn-list-marker', 'list-style-type'],
      ),
    }
  }
  if (kind === 'list' && props.listType !== undefined) {
    check(node.listType !== 'check' || props.listType === 'check', 'Keep checklist identities and schedules intact.')
    node.tag = props.listType === 'number' ? 'ol' : 'ul'
    if (props.listType === 'check') for (const child of node.children ?? []) child.checked ??= false
  }
  if (kind === 'listitem' && ['checked', 'priority', 'pinned'].some((k) => k in props)) {
    check(parent?.listType === 'check', 'Select a checklist item.')
    if ('priority' in props || 'pinned' in props) {
      const state = object(node.$) ? node.$ : {}
      node.$ = {
        ...state,
        srnChecklistFlags: {
          version: 1,
          priority: 'normal',
          pinned: false,
          ...(object(state.srnChecklistFlags) ? state.srnChecklistFlags : {}),
          ...('priority' in props ? { priority: props.priority } : {}),
          ...('pinned' in props ? { pinned: props.pinned } : {}),
        },
      }
    }
  }
  const targetKey =
    kind === 'table-of-contents'
      ? 'format'
      : [
            'datatable',
            'qr-code',
            'clock-widget',
            'callout',
            'kanban',
            'gantt-chart',
            'timeline',
            'music-staff',
            'timing-diagram',
            'web-embed',
            'stock-chart',
            'tradingview',
          ].includes(kind)
        ? 'data'
        : undefined
  if (targetKey && !object(node[targetKey])) node[targetKey] = {}
  const target = targetKey ? (node[targetKey] as Json) : node
  if (kind === 'datatable') {
    check(Array.isArray(target.columns), 'Invalid data table.')
    const width = target.columns.length
    for (const key of ['columns', 'columnTypes'])
      if (Array.isArray(props[key])) check(props[key].length === width, 'Match existing column count.')
    if ('keyColumn' in props) check(index(props.keyColumn, width - 1), 'Missing key column.')
    if (object(props.chart)) {
      const { type, xColumn, yColumns, targetColumn, categoryColumn } = props.chart
      check(
        Object.keys(props.chart).every((k) => ['type', 'xColumn', 'yColumns', 'targetColumn', 'categoryColumn'].includes(k)) &&
          valid('bar|line|pie|sankey', type) &&
          index(xColumn, width - 1) &&
          Array.isArray(yColumns) &&
          yColumns.length > 0 &&
          yColumns.every((c) => index(c, width - 1)) &&
          (type !== 'sankey' || index(targetColumn, width - 1)) &&
          (categoryColumn === undefined || (type === 'sankey' && index(categoryColumn,width-1) && ![xColumn,targetColumn,...yColumns].includes(categoryColumn))),
        'Use a chart type, xColumn, yColumns and a targetColumn for sankey. Use a separate categoryColumn to group flows.',
      )
    }
  }
  for (const [key, value] of Object.entries(props)) {
    if (['blockType', 'level', 'clear', 'styles', 'priority', 'pinned', 'marker'].includes(key)) continue
    if (key === 'sectionLayout' && object(value)) {
      check(String(props.breakKind ?? node.breakKind).startsWith('section-'), 'Use a section break for sectionLayout.')
      const previous = object(node.sectionLayout) ? node.sectionLayout : {}
      const merged = { ...previous, ...value }
      for (const field of ['header', 'footer', 'columnSizing', 'pageNumbering']) {
        const old = previous[field],
          patch = value[field]
        if (object(old) && object(patch)) merged[field] = { ...old, ...patch }
      }
      node.sectionLayout = normalizeSectionLayout(merged)
    } else if (key === 'alignment' && schema.alignment === shared.alignment) target.format = value
    else target[key] = key === 'direction' && value === 'auto' ? null : value
  }
}

function pathOf(input: unknown): number[] {
  check(
    Array.isArray(input) && input.length <= 64 && input.every((n) => index(n, 100000)),
    'Use a path returned by format.inspect.',
  )
  return input
}
function locate(root: Block, path: number[]) {
  let node = root
  for (const n of path) {
    const child: Block | undefined = node.children?.[n]
    check(child, 'No node at path ' + path.join('.'))
    node = child
  }
  return node
}
function applyEdit(root: Block, edit: unknown) {
  check(object(edit) && object(edit.settings) && Object.keys(edit.settings).length, 'Each edit needs settings.')
  const path = pathOf(edit.path)
  check(path.length, 'Target a block or text run.')
  const node = locate(root, path)
  const parent = locate(root, path.slice(0, -1))
  const settings = edit.settings
  if (edit.textRuns === true) {
    check(
      edit.expectedText === undefined && !('replacement' in settings) && !('link' in settings),
      'Bulk formatting accepts styles and marks only.',
    )
    let count = 0
    function applyRuns(child: Block) {
      if (child.type === 'text') {
        check(++count <= 1000, 'Select a smaller subtree with at most 1000 text runs.')
        configure(child, settings)
      } else child.children?.forEach(applyRuns)
    }
    applyRuns(node)
    check(count, 'This block contains no text runs.')
    return
  }
  if (node.type === 'link' && settings.unlink === true) {
    check(Object.keys(settings).length === 1 && node.children, 'Use unlink on its own.')
    parent.children!.splice(path[path.length - 1], 1, ...node.children)
    return
  }
  if (node.type !== 'text') {
    check(edit.expectedText === undefined, 'Target the text leaf to edit a substring.')
    configure(node, settings, parent)
    return
  }
  const raw = node.text
  check(typeof raw === 'string' && raw, 'Select a nonempty text run.')
  const expected = edit.expectedText ?? raw
  check(
    typeof expected === 'string' &&
      expected &&
      raw.includes(expected) &&
      raw.indexOf(expected) === raw.lastIndexOf(expected),
    'Select a unique expectedText in this run.',
  )
  check(!('replacement' in settings) || edit.expectedText !== undefined, 'Include expectedText for replacements.')
  const start = raw.indexOf(expected),
    end = start + expected.length
  const split = start > 0 || end < raw.length
  check(!split || !node.mode || node.mode === 'normal', 'Cannot split token text.')
  const part = { ...node, text: expected }
  configure(part, settings, parent)
  let changed: Block = part
  if (settings.link) {
    check(
      ['paragraph', 'heading', 'quote', 'listitem'].includes(base(parent)),
      'Select unlinked prose or edit the existing link.',
    )
    changed = { ...element('link', [part]), url: settings.link, rel: 'noopener noreferrer', target: null, title: null }
  }
  parent.children!.splice(
    path[path.length - 1],
    1,
    ...(start ? [{ ...node, text: raw.slice(0, start) }] : []),
    ...(part.text ? [changed] : []),
    ...(end < raw.length ? [{ ...node, text: raw.slice(end) }] : []),
  )
}
function newBlock(args: Json) {
  const type = args.blockType
  check(typeof type === 'string' && inserts.includes(type), 'Unsupported block type.')
  const settings = args.settings ?? {}
  check(object(settings), 'Expected settings object.')
  const text = args.text ?? ''
  check(typeof text === 'string' && text.length <= 16384, 'Expected bounded text.')
  const node: Block = { type, version: 1 }
  if (['paragraph', 'heading', 'quote', 'code'].includes(type))
    Object.assign(node, element(type, text ? [leaf(text)] : []))
  else if (type === 'list') {
    const items = args.items
    check(
      Array.isArray(items) && items.length > 0 && items.length <= 256 && items.every((t) => valid('text', t)),
      'Supply list items as strings.',
    )
    Object.assign(
      node,
      element(
        'list',
        items.map((s, i) => ({ ...element('listitem', [leaf(s)]), value: i + 1 })),
      ),
      { listType: 'bullet', tag: 'ul', start: 1 },
    )
  } else if (type === 'table') {
    const rows = args.values
    check(
      Array.isArray(rows) &&
        rows.length > 0 &&
        Array.isArray(rows[0]) &&
        rows[0].length &&
        rows.length * rows[0].length <= 1000 &&
        rows.every((r) => Array.isArray(r) && r.length === rows[0].length && r.every((t) => valid('text', t))),
      'Supply a rectangular string matrix up to 1000 cells.',
    )
    Object.assign(
      node,
      element(
        'table',
        rows.map((r: string[], i) =>
          element(
            'tablerow',
            r.map((s) => ({
              ...element('tablecell', [element('paragraph', s ? [leaf(s)] : [])]),
              colSpan: 1,
              rowSpan: 1,
              headerState: i === 0 ? 1 : 0,
            })),
          ),
        ),
      ),
    )
  } else if (type === 'mermaid') {
    check(valid('source', text), 'Supply Mermaid source as text.')
    node.version = 5
    node.code = text
  } else if (type === 'math') node.equation = text
  else if (type === 'callout') node.data = { text, variant: 'info' }
  else if (type === 'qr-code') node.data = { version: 1, text, size: 192, errorCorrection: 'M' }
  else if (type === 'music-staff' || type === 'timing-diagram') node.data = { version: 1, source: text }
  else if (type === 'clock-widget')
    node.data = {
      version: 1,
      timeZone: '',
      hour24: true,
      showSeconds: true,
      showDate: true,
      worldClock: false,
      worldZones: [],
    }
  if (type !== 'horizontalrule') configure(node, settings)
  else check(!Object.keys(settings).length, 'Rules have no settings.')
  return node
}
function inspect(root: Block, args: Json) {
  const path = pathOf(args.path ?? [])
  const rawOffset = args.offset ?? 0
  check(index(rawOffset, 100000), 'Invalid offset.')
  const offset = rawOffset
  const nodes: Json[] = []
  let count = 0
  function visit(node: Block, at: number[]) {
    if (count >= offset + 51) return
    if (count++ >= offset && nodes.length < 50) {
      const kind = base(node)
      const target =
        kind === 'table-of-contents' ? node.format : kind === 'form-field' ? node.field : (node.data ?? node)
      const settings: Json = {}
      if (object(target) && Object.hasOwn(rules, kind)) {
        for (const key of Object.keys(rules[kind]))
          if (Object.hasOwn(target, key))
            settings[key] = typeof target[key] === 'string' ? target[key].slice(0, 512) : target[key]
      }
      nodes.push({
        path: at,
        type: node.type,
        settings,
        style: node.style,
        listStyle: kind === 'list' && object(node.$) ? node.$.srnListStyle : undefined,
        flags: kind === 'listitem' && object(node.$) ? node.$.srnChecklistFlags : undefined,
        tag: node.tag,
        alignment: typeof node.format === 'string' ? node.format : undefined,
        marks:
          typeof node.format === 'number'
            ? Object.entries(marks)
                .filter(([, bit]) => (Number(node.format) & bit) !== 0)
                .map(([name]) => name)
            : undefined,
        text: typeof node.text === 'string' ? node.text.slice(0, 1024) : undefined,
        children: node.children?.length,
      })
    }
    if (at.length < 64) node.children?.forEach((child, i) => visit(child, [...at, i]))
  }
  visit(locate(root, path), path)
  return {
    nodes,
    nextOffset: count > offset + 50 ? offset + 50 : undefined,
    insertable: inserts,
    hints: {
      textRuns:
        'Pass textRuns:true alongside path and settings to style all text runs within one block, table or list.',
      unlink: 'Use {unlink:true} on a link node to keep its text.',
      layout:
        'Use sectionLayout on section breaks. Supports pageSizeId, orientation, marginId, columns, columnSizing, pageNumbering, header and footer.',
      chart: 'Use {type:bar|line|pie|sankey, xColumn, yColumns, targetColumn?, categoryColumn?} or null. Sankey supports From → Category → To.',
      types: 'One of auto, text, number, currency, date or boolean per column.',
    },
    settingsByType: rules,
    marks: Object.keys(marks),
    inlineStyles,
    blockStyles,
  }
}
export function runFormatting(
  name: string,
  text: string,
  args: Json,
  revision: string,
): { result: Json; nextText?: string } {
  const doc = JSON.parse(text) as { root: Block }
  check(doc?.root?.type === 'root' && Array.isArray(doc.root.children), 'Expected a Super document.')
  const root = doc.root
  const children = doc.root.children
  if (name === 'format.inspect') return { result: { revision, ...inspect(root, args) } }
  check(JSON.stringify(args).length <= 65536, 'Format requests are limited to 64 KiB.')
  if (name === 'format.apply') {
    check(Array.isArray(args.edits) && args.edits.length > 0 && args.edits.length <= 64, 'Supply 1 to 64 edits.')
    for (const edit of args.edits) applyEdit(root, edit)
  } else if (name === 'format.insert') {
    const position = args.position ?? children.length
    check(index(position, children.length), 'Select an insertion index in the root.')
    children.splice(position, 0, newBlock(args))
  } else {
    const path = pathOf(args.path)
    check(path.length === 1 && path[0] < children.length, 'Select one top-level block.')
    const [block] = children.splice(path[0], 1)
    if (name === 'format.move') {
      check(index(args.position, children.length), 'Choose a final zero-based index.')
      children.splice(args.position, 0, block)
    } else {
      check(name === 'format.delete' && args.blockType === block.type, 'Confirm exact blockType from format.inspect.')
      if (!children.length) children.push(element('paragraph'))
    }
  }
  return {
    result: { operation: name, count: Array.isArray(args.edits) ? args.edits.length : 1 },
    nextText: JSON.stringify(doc),
  }
}
