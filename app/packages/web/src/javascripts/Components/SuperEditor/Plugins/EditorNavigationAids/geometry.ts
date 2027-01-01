export type VisualLine = { top: number; height: number; left: number; right: number }

/** Formatting splits DOM text into spans: merge rectangles on the same visual baseline. */
export function mergeVisualLines(rectangles: VisualLine[]): VisualLine[] {
  const result: VisualLine[] = []
  for (const rect of [...rectangles].sort((a, b) => a.top - b.top || a.left - b.left)) {
    if (!(rect.height > 0) || rect.right < rect.left) {
      continue
    }
    const last = result.at(-1)
    const overlap = last ? Math.min(last.top + last.height, rect.top + rect.height) - Math.max(last.top, rect.top) : 0
    if (last && overlap >= Math.min(last.height, rect.height) * 0.5) {
      const bottom = Math.max(last.top + last.height, rect.top + rect.height)
      last.top = Math.min(last.top, rect.top)
      last.height = bottom - last.top
      last.left = Math.min(last.left, rect.left)
      last.right = Math.max(last.right, rect.right)
    } else {
      result.push({ ...rect })
    }
  }
  return result
}

type BlockMeasurement = { width: number; height: number; top: number; left: number; lines: VisualLine[] }

// Never retain detached nodes. Only cache ordinary paragraph and heading
// runs; tables, inline widgets and fragmented page layouts are measured live.
export function createLineCache() {
  const blocks = new WeakMap<Node, BlockMeasurement>()
  return {
    blocks,
    plainLayout: undefined as { width: number; height: number; scrollHeight: number } | undefined,
    invalidate(node: Node | null) {
      for (let current = node; current; current = current.parentNode) {
        blocks.delete(current)
      }
    },
  }
}

export function collectVisualLines(
  root: HTMLElement,
  cache?: ReturnType<typeof createLineCache>,
  editedBlock?: HTMLElement,
): VisualLine[] {
  const origin = root.getBoundingClientRect()
  const rectangles: VisualLine[] = []
  const offsetY = root.scrollTop - origin.top
  const offsetX = root.scrollLeft - origin.left
  // Only a character-data edit in a single ordinary block can take this
  // path. Rewrapping or moving that block can shift every following line.
  const layout = cache?.plainLayout
  const old = editedBlock && cache?.blocks.get(editedBlock)
  const editedBox = old && editedBlock?.getBoundingClientRect()
  const reusePositions =
    layout &&
    old &&
    editedBox &&
    layout.width === origin.width &&
    layout.height === origin.height &&
    layout.scrollHeight === root.scrollHeight &&
    old.width === editedBox.width &&
    old.height === editedBox.height &&
    old.top === editedBox.top + offsetY &&
    old.left === editedBox.left + offsetX
  if (editedBlock) {
    cache?.invalidate(editedBlock)
  }
  let plain = true
  const append = (rect: DOMRect) => {
    if (rect.height > 0 && rect.width >= 0) {
      rectangles.push({
        top: rect.top + offsetY,
        height: rect.height,
        left: rect.left + offsetX,
        right: rect.right + offsetX,
      })
    }
  }
  const doc = root.ownerDocument
  const range = doc.createRange()
  const excluded = '[contenteditable="false"], [aria-hidden="true"], [hidden]'
  const filter = {
    acceptNode(node: Node) {
      if (node.nodeType === Node.ELEMENT_NODE && (node as Element).matches(excluded)) {
        return NodeFilter.FILTER_REJECT
      }
      return NodeFilter.FILTER_ACCEPT
    },
  }
  const measure = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      if (!node.nodeValue) {
        return
      }
      range.selectNodeContents(node)
    } else {
      const element = node as HTMLElement
      if (element.tagName === 'BR') {
        range.selectNode(element)
      } else {
        if (
          /^(P|LI|H[1-6]|BLOCKQUOTE)$/.test(element.tagName) &&
          !element.textContent?.trim() &&
          !element.querySelector('p,li,[contenteditable="false"]')
        ) {
          for (const rect of Array.from(element.getClientRects())) {
            append(rect)
          }
        }
        return
      }
    }
    for (const rect of Array.from(range.getClientRects())) {
      append(rect)
    }
  }
  for (let block = root.firstChild; block; block = block.nextSibling) {
    const stable = reusePositions && cache?.blocks.get(block)
    if (stable) {
      for (const line of stable.lines) {
        rectangles.push(line)
      }
      continue
    }
    if (block.nodeType === Node.TEXT_NODE) {
      plain = false
      measure(block)
      continue
    }
    if (block.nodeType !== Node.ELEMENT_NODE || (block as Element).matches(excluded)) {
      plain = false
      continue
    }
    const element = block as HTMLElement
    const box = cache && /^(P|H[1-6])$/.test(element.tagName) ? element.getBoundingClientRect() : undefined
    const previous = box && cache?.blocks.get(element)
    const top = (box?.top ?? 0) + offsetY
    const left = (box?.left ?? 0) + offsetX
    if (box && previous && previous.width === box.width && previous.height === box.height) {
      const start = rectangles.length
      for (const rect of previous.lines) {
        rectangles.push({
          ...rect,
          top: rect.top + top - previous.top,
          left: rect.left + left - previous.left,
          right: rect.right + left - previous.left,
        })
      }
      if (top !== previous.top || left !== previous.left) {
        cache?.blocks.set(element, { ...previous, top, left, lines: rectangles.slice(start) })
      }
      continue
    }
    const start = rectangles.length
    measure(block)
    const walker = doc.createTreeWalker(block, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, filter)
    let node: Node | null
    while ((node = walker.nextNode())) {
      measure(node)
    }
    if (
      box &&
      box.width &&
      element.getClientRects().length === 1 &&
      !element.querySelector('img,svg,canvas,[contenteditable="false"]')
    ) {
      cache?.blocks.set(element, { top, left, width: box.width, height: box.height, lines: rectangles.slice(start) })
    } else {
      plain = false
      cache?.blocks.delete(element)
    }
  }
  if (cache) {
    cache.plainLayout = plain
      ? { width: origin.width, height: origin.height, scrollHeight: root.scrollHeight }
      : undefined
  }
  return mergeVisualLines(rectangles)
}

export function visibleLineStart(lines: VisualLine[], top: number): number {
  let low = 0,
    high = lines.length
  while (low < high) {
    const middle = (low + high) >>> 1
    if (lines[middle].top + lines[middle].height < top) {
      low = middle + 1
    } else {
      high = middle
    }
  }
  return low
}

export function minimapScrollTarget(fraction: number, contentHeight: number, viewportHeight: number): number {
  return Math.max(
    0,
    Math.min(
      Math.max(0, contentHeight - viewportHeight),
      Math.max(0, Math.min(1, fraction)) * contentHeight - viewportHeight / 2,
    ),
  )
}
