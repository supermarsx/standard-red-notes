export const shapes = {
  plain: ['', ''],
  square: ['[', ']'],
  rounded: ['(', ')'],
  circle: ['((', '))'],
  cloud: [')', '('],
  bang: ['))', '(('],
  hexagon: ['{{', '}}'],
} as const
export type Shape = keyof typeof shapes
export type Topic = {
  depth: number
  indent: string
  id: string
  label: string
  shape: Shape
  raw: string
  extras: string[]
}
export type MindMap = { header: string[]; topics: Topic[]; newline: string; trailing: boolean; step: string }

export function parseMindMap(code: string): MindMap | undefined {
  const newline = code.includes('\r\n') ? '\r\n' : '\n'
  const trailing = code.endsWith('\n')
  const lines = code.split(/\r?\n/)
  if (trailing) {
    lines.pop()
  }
  const headerEnd = lines.findIndex((line) => line.trim().toLowerCase() === 'mindmap')
  if (headerEnd < 0) {
    return
  }
  const header = lines.slice(0, headerEnd + 1)
  const topics: Topic[] = []
  const stack: string[] = []
  let step = '  '
  for (const raw of lines.slice(headerEnd + 1)) {
    const body = raw.trim()
    if (!body || body.startsWith('%%') || body.startsWith(':::') || /^::icon\([^)]*\)$/.test(body)) {
      if (!topics.length) {
        header.push(raw)
      } else {
        topics[topics.length - 1].extras.push(raw)
      }
      continue
    }
    const indent = raw.slice(0, raw.length - raw.trimStart().length)
    while (stack.length && stack[stack.length - 1].length >= indent.length) {
      stack.pop()
    }
    if (topics.length && (!stack.length || !indent.startsWith(stack[stack.length - 1]))) {
      return
    }
    const depth = stack.length
    if (topics.length === 1) {
      step = indent.slice(stack[0].length)
    }
    stack.push(indent)
    const match = /^([^()[\]{}]*?)(\(\(|\)\)|\{\{|\[|\(|\))/.exec(body)
    let shape: Shape = 'plain'
    let label = body
    let id = ''
    if (match) {
      const kind = (Object.keys(shapes) as Shape[]).find(
        (key) => shapes[key][0] === match[2] && body.endsWith(shapes[key][1]),
      )
      if (!kind) {
        return
      }
      shape = kind
      id = match[1].trim()
      label = body.slice(match[0].length, -shapes[shape][1].length)
    }
    if (
      !label.trim() ||
      body.startsWith('::') ||
      body.includes('%%') ||
      body.includes('::icon') ||
      body.includes(':::')
    ) {
      return
    }
    topics.push({ depth, indent, shape, label, id, raw, extras: [] })
  }
  return { header, topics, step, newline, trailing }
}

export function mindMapSource(map: MindMap) {
  return (
    [...map.header, ...map.topics.flatMap((t) => [t.raw, ...t.extras])].join(map.newline) +
    (map.trailing ? map.newline : '')
  )
}

export function branchEnd(topics: Topic[], i: number) {
  let j = i + 1
  while (j < topics.length && topics[j].depth > topics[i].depth) {
    j++
  }
  return j
}

export function topicDetails(node?: Topic) {
  const lines = node?.extras.map((line) => line.trim()) ?? []
  return {
    icon: lines.find((line) => line.startsWith('::icon('))?.slice(7, -1) ?? '',
    classes:
      lines
        .find((line) => line.startsWith(':::'))
        ?.slice(3)
        .trim() ?? '',
  }
}

export type Edit = 'child' | 'sibling' | 'up' | 'down' | 'indent' | 'outdent' | 'delete' | 'update'
export function editMindMap(
  map: MindMap,
  index: number,
  action: Edit,
  label: string,
  shape: Shape,
  details?: ReturnType<typeof topicDetails>,
) {
  const topics = map.topics.slice()
  const node = topics[index]
  const end = node ? branchEnd(topics, index) : 0
  let selected = index
  const result = () => ({ code: mindMapSource({ ...map, topics }), selected })
  if (action === 'update' || action === 'child' || action === 'sibling') {
    const text = label.trim()
    if (!text || /[\r\n]|%%|:::|::icon/.test(text)) {
      return
    }
    if (shape === 'plain' && /[()[\]{}]/.test(text)) {
      return
    }
    const [open, close] = shapes[shape]
    if (close && text.includes(close) && !(text.startsWith('"') && text.endsWith('"'))) {
      return
    }
    if (!node && (topics.length || action !== 'child')) {
      return
    }
    if (action === 'sibling' && !node.depth) {
      return
    }
    const update = action === 'update'
    const child = action === 'child'
    const depth = node ? node.depth + Number(child) : 0
    const indent = !node
      ? map.step
      : child
        ? topics[index + 1]?.depth === depth
          ? topics[index + 1].indent
          : node.indent + map.step
        : node.indent
    let id = update ? node.id : ''
    if (shape !== 'plain' && !id) {
      let num = topics.length + 1
      while (topics.some((t) => t.id === 'topic' + num || t.label === 'topic' + num)) {
        num++
      }
      id = 'topic' + num
    }
    if (shape === 'plain') {
      id = ''
    }
    let extras = update ? node.extras : []
    if (details) {
      const original = topicDetails(update ? node : undefined)
      for (const field of ['icon', 'classes'] as const) {
        if (original[field] === details[field]) {
          continue
        }
        const value = details[field].trim()
        if (!/^[a-zA-Z0-9_ -]*$/.test(value)) {
          return
        }
        const prefix = field === 'icon' ? '::icon(' : ':::'
        extras = extras.filter((line) => !line.trim().startsWith(prefix))
        if (value) {
          extras.unshift(indent + prefix + value + (field === 'icon' ? ')' : ''))
        }
      }
    }
    const raw = indent + id + open + text + close
    selected = update ? index : end
    topics.splice(selected, Number(update), {
      depth,
      indent,
      id,
      label: text,
      shape,
      raw,
      extras,
    })
    return result()
  }
  if (!node || !node.depth) {
    return
  }
  let prev = index - 1
  while (prev >= 0 && topics[prev].depth > node.depth) {
    prev--
  }
  const hasPrev = prev >= 0 && topics[prev].depth === node.depth
  if (action === 'delete') {
    topics.splice(index, end - index)
    selected = index - 1
  } else if (action === 'up' || action === 'down') {
    if (action === 'up' && !hasPrev) {
      return
    }
    if (action === 'down' && topics[end]?.depth !== node.depth) {
      return
    }
    selected = action === 'up' ? prev : branchEnd(topics, end) - (end - index)
    const branch = topics.splice(index, end - index)
    topics.splice(selected, 0, ...branch)
  } else {
    if (action === 'indent' && !hasPrev) {
      return
    }
    if (action === 'outdent' && node.depth < 2) {
      return
    }
    let parent = index - 1
    while (topics[parent].depth >= node.depth) {
      parent--
    }
    const delta = action === 'indent' ? 1 : -1
    const indent = delta === 1 ? topics[prev].indent + map.step : topics[parent].indent
    if (delta === -1) {
      selected = branchEnd(topics, parent) - (end - index)
    }
    const moved = topics.splice(index, end - index).map((t) => {
      const shift = (line: string) => (line.startsWith(node.indent) ? indent + line.slice(node.indent.length) : line)
      return { ...t, depth: t.depth + delta, indent: shift(t.indent), raw: shift(t.raw), extras: t.extras.map(shift) }
    })
    topics.splice(selected, 0, ...moved)
  }
  return result()
}
