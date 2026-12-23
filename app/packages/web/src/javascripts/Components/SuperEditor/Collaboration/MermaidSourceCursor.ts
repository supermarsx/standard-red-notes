export type SourcePointer = {
  kind: 'mermaid'
  part: 'source'
  client: number
  clock: number
  anchor: number
  focus: number
  length: number
}

export const sourceSelector = 'textarea[data-mermaid-code-input="true"]'

// Measure offsets in the reader's own pane. Different wrapping, internal
// scroll, text zoom and syntax preferences make sender pixels meaningless.
export function sourceMarker(input: HTMLTextAreaElement, pointer: SourcePointer, color: string, name: string) {
  const box = input.getBoundingClientRect()
  if (
    !input.parentElement ||
    !box.width ||
    !box.height ||
    input.value.length !== pointer.length ||
    pointer.focus > pointer.length ||
    pointer.anchor > pointer.length
  ) {
    return
  }
  const doc = input.ownerDocument
  const mirror = doc.createElement('pre')
  mirror.className = 'MermaidCode__layer MermaidCode__underlay'
  mirror.dir = 'ltr'
  mirror.setAttribute('aria-hidden', 'true')
  mirror.style.visibility = 'hidden'
  mirror.style.width = input.clientWidth + 'px'
  const text = doc.createTextNode(input.value + '\u200b')
  mirror.append(text)
  input.parentElement.append(mirror)
  try {
    mirror.scrollTop = input.scrollTop
    mirror.scrollLeft = input.scrollLeft
    const range = doc.createRange()
    range.setStart(text, pointer.focus)
    range.collapse(true)
    const caret = range.getBoundingClientRect()
    if (
      !caret.height ||
      caret.bottom <= box.top ||
      caret.top >= box.bottom ||
      caret.left < box.left ||
      caret.left > box.right
    ) {
      return
    }
    const marker = doc.createElement('span')
    marker.dataset.mermaidSourcePeer = 'true'
    marker.style.cssText = 'position:absolute;overflow:hidden;pointer-events:none;'
    Object.assign(marker.style, {
      left: box.left + 'px',
      top: box.top + 'px',
      width: box.width + 'px',
      height: box.height + 'px',
    })
    const rect = (r: DOMRect, cursor = false) => {
      const el = doc.createElement('span')
      Object.assign(el.style, {
        position: 'absolute',
        backgroundColor: color,
        opacity: cursor ? '1' : '0.22',
        left: r.left - box.left + 'px',
        top: r.top - box.top + 'px',
        width: cursor ? '2px' : r.width + 'px',
        height: r.height + 'px',
      })
      marker.append(el)
    }
    if (pointer.anchor !== pointer.focus) {
      range.setStart(text, Math.min(pointer.anchor, pointer.focus))
      range.setEnd(text, Math.max(pointer.anchor, pointer.focus))
      let visible = 0
      for (const r of Array.from(range.getClientRects())) {
        if (r.top >= box.bottom || visible === 128) {
          break
        }
        if (r.width && r.bottom > box.top) {
          rect(r)
          visible++
        }
      }
    }
    rect(caret, true)
    const tag = doc.createElement('span')
    tag.textContent = name
    tag.style.cssText =
      'position:absolute;white-space:nowrap;max-width:min(160px,100%);overflow:hidden;text-overflow:ellipsis;color:white;font:11px/15px sans-serif;border-radius:3px;padding:0 4px;'
    Object.assign(tag.style, {
      backgroundColor: color,
      left: caret.left - box.left + 'px',
      top: (caret.top - box.top >= 16 ? caret.top - box.top - 16 : caret.bottom - box.top) + 'px',
      transform: caret.left > box.left + box.width / 2 ? 'translateX(-100%)' : 'none',
    })
    marker.append(tag)
    return marker
  } finally {
    mirror.remove()
  }
}
