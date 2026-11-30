import { type ElementNode, getTextDirection } from 'lexical'

export type TextDirection = 'ltr' | 'rtl'

/** Explicit block or container direction wins. Older notes may only carry the text itself. */
export function $exportTextDirection(node: ElementNode): TextDirection | undefined {
  for (let current: ElementNode | null = node; current; current = current.getParent()) {
    const explicit = current.getDirection()
    if (explicit) {
      return explicit
    }
  }
  return getTextDirection(node.getTextContent()) ?? undefined
}

export function $exportTextAlignment(node: ElementNode, direction: TextDirection | undefined) {
  const format = node.getFormatType()
  if (format === 'start') {
    return direction === 'rtl' ? 'right' : 'left'
  }
  if (format === 'end') {
    return direction === 'rtl' ? 'left' : 'right'
  }
  return format || undefined
}
