import {
  $createRangeSelection,
  $getNodeByKey,
  $getSelection,
  $isElementNode,
  $isLineBreakNode,
  $isRangeSelection,
  $isTextNode,
  $setSelection,
  type ElementNode,
  type LexicalNode,
  type PointType,
  type RangeSelection,
} from 'lexical'

/** Local offsets within one editable text block survive text-run splits, merges and formatting. */
export type CursorRange = { block: string; start: number; end: number; format: number; style: string }
export type CursorEdit = { kind: 'type' | 'paste'; text: string } | { kind: 'back' | 'delete' | 'enter' | 'break' }

function $blockOf(node: LexicalNode) {
  for (let current: LexicalNode | null = node; current; current = current.getParent()) {
    if ($isElementNode(current) && !current.isInline()) {
      return current
    }
  }
  return null
}

function $index(block: ElementNode) {
  const leaves: { node: LexicalNode; start: number; end: number }[] = []
  const positions = new Map<string, { start: number; end: number }>()
  let length = 0
  let supported = true
  function visit(node: LexicalNode) {
    const start = length
    if (
      ($isTextNode(node) && !node.isToken() && !node.isSegmented() && !node.isTextEntity()) ||
      $isLineBreakNode(node)
    ) {
      length += node.getTextContentSize()
      leaves.push({ node, start, end: length })
    } else if ($isElementNode(node) && (node.is(block) || node.isInline())) {
      node.getChildren().forEach(visit)
    } else {
      supported = false
    }
    positions.set(node.getKey(), { start, end: length })
  }
  visit(block)
  return { block, leaves, positions, length, supported }
}

type BlockIndex = ReturnType<typeof $index>

function $offset(point: PointType, index: BlockIndex) {
  const interval = index.positions.get(point.key)
  if (!interval) {
    return undefined
  }
  if (point.type === 'text') {
    return interval.start + point.offset
  }
  const child = point.getNode().getChildAtIndex(point.offset)
  return child ? index.positions.get(child.getKey())?.start : interval.end
}

export function $captureRange(selection: RangeSelection): CursorRange | null {
  const node = selection.anchor.getNode()
  const block = $blockOf(node)
  if (!block || block.getType() === 'root' || !$blockOf(selection.focus.getNode())?.is(block)) {
    return null
  }
  const index = $index(block)
  if (!index.supported) {
    return null
  }
  const start = $offset(selection.anchor, index),
    end = $offset(selection.focus, index)
  if (start === undefined || end === undefined) {
    return null
  }
  return {
    block: block.getKey(),
    start: Math.min(start, end),
    end: Math.max(start, end),
    format: selection.format,
    style: selection.style,
  }
}

function $place(point: PointType, offset: number, index: BlockIndex, format: number, style: string) {
  const candidates = index.leaves.filter((leaf) => leaf.start <= offset && leaf.end >= offset)
  const leaf =
    candidates.find(({ node }) => $isTextNode(node) && node.getFormat() === format && node.getStyle() === style) ??
    candidates[0]
  if (!leaf) {
    point.set(index.block.getKey(), 0, 'element')
  } else if ($isTextNode(leaf.node)) {
    point.set(leaf.node.getKey(), offset - leaf.start, 'text')
  } else {
    point.set(
      leaf.node.getParentOrThrow().getKey(),
      leaf.node.getIndexWithinParent() + Number(offset > leaf.start),
      'element',
    )
  }
}

export function $rangeSelection(range: CursorRange, index?: BlockIndex) {
  const block = $getNodeByKey(range.block)
  if (!$isElementNode(block)) {
    return null
  }
  const layout = index ?? $index(block)
  if (!layout.supported || range.end > layout.length || range.start < 0) {
    return null
  }
  const selection = $createRangeSelection()
  selection.format = range.format
  selection.style = range.style
  $place(selection.anchor, range.start, layout, range.format, range.style)
  $place(selection.focus, range.end, layout, range.format, range.style)
  return selection
}

export const sameRange = (a: CursorRange, b: CursorRange) =>
  a.block === b.block && a.start === b.start && a.end === b.end

export const rangeId = (range: CursorRange) => [range.block, range.start, range.end].join(':')

export function distinctRanges(ranges: CursorRange[]) {
  const seen = new Set<string>()
  return ranges.filter((range) => {
    const id = rangeId(range)
    if (seen.has(id)) {
      return false
    }
    seen.add(id)
    return true
  })
}

const segmenter =
  typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : undefined

/** A deletion never splits a surrogate pair; engines with Segmenter also preserve joined graphemes. */
export function nextCharacter(text: string, offset: number, back: boolean): number {
  if (back ? offset <= 0 : offset >= text.length) {
    return offset
  }
  const segment = segmenter?.segment(text).containing(back ? offset - 1 : offset)
  if (segment) {
    return back ? segment.index : segment.index + segment.segment.length
  }
  if (back) {
    return offset - (/[\uDC00-\uDFFF]/.test(text[offset - 1]) && /[\uD800-\uDBFF]/.test(text[offset - 2] ?? '') ? 2 : 1)
  }
  return offset + (text.codePointAt(offset)! > 0xffff ? 2 : 1)
}

/** Play edits left to right, measuring each following offset against the preceding edit's actual resulting caret. */
export function $editRanges(ranges: CursorRange[], edit: CursorEdit): CursorRange[] | null {
  const groups = new Map<string, { range: CursorRange; primary: boolean }[]>()
  const layouts = new Map<string, BlockIndex>()
  for (const [position, range] of ranges.entries()) {
    const block = $getNodeByKey(range.block)
    if (!$isElementNode(block)) {
      return null
    }
    const layout = layouts.get(range.block) ?? $index(block)
    layouts.set(range.block, layout)
    if (!layout.supported || range.start < 0 || range.end > layout.length) {
      return null
    }
    let { start, end } = range
    if (start === end && (edit.kind === 'back' || edit.kind === 'delete')) {
      const text = block.getTextContent()
      if (edit.kind === 'back') {
        start = nextCharacter(text, start, true)
      } else {
        end = nextCharacter(text, end, false)
      }
    }
    const list = groups.get(range.block) ?? []
    list.push({ range: { ...range, start, end }, primary: position === 0 })
    groups.set(range.block, list)
  }
  const result: CursorRange[] = []
  for (const [original, entries] of groups) {
    const distinct: typeof entries = []
    for (const entry of entries.sort((a, b) => a.range.start - b.range.start || b.range.end - a.range.end)) {
      const previous = distinct.at(-1)
      if (
        previous &&
        (previous.range.end > entry.range.start ||
          (previous.range.end === entry.range.start && entry.range.start === entry.range.end))
      ) {
        previous.range.end = Math.max(previous.range.end, entry.range.end)
        previous.primary ||= entry.primary
      } else {
        distinct.push(entry)
      }
    }
    let block = original,
      oldEnd = 0,
      newEnd = 0
    for (const { range, primary } of distinct) {
      const selection = $rangeSelection({
        ...range,
        block,
        start: newEnd + range.start - oldEnd,
        end: newEnd + range.end - oldEnd,
      })
      if (!selection) {
        throw new Error('An active multi-cursor position could not be resolved')
      }
      $setSelection(selection)
      if (edit.kind === 'type') {
        selection.insertText(edit.text)
      } else if (edit.kind === 'paste') {
        selection.insertRawText(edit.text)
      } else if (edit.kind === 'enter') {
        selection.insertParagraph()
      } else if (edit.kind === 'break') {
        selection.insertLineBreak()
      } else if (!selection.isCollapsed()) {
        selection.removeText()
      }
      const next = $getSelection()
      const after = $isRangeSelection(next) && $captureRange(next)
      if (!after) {
        throw new Error('A multi-cursor edit left its editable text block')
      }
      if (primary) {
        result.unshift(after)
      } else {
        result.push(after)
      }
      block = after.block
      oldEnd = range.end
      newEnd = after.end
    }
  }
  return distinctRanges(result)
}
