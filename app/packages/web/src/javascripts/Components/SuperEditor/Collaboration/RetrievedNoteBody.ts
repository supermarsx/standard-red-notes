import { persistedJsonValuesEqual } from '@standardrednotes/utils'

type NodeJson = Record<string, unknown>

function record(value: unknown): value is NodeJson {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

const elements = new Set([
  'root',
  'paragraph',
  'heading',
  'quote',
  'list',
  'listitem',
  'link',
  'autolink',
  'code',
  'table',
  'tablerow',
  'tablecell',
  'mark',
])

// Only a plain, unannotated TextNode can be joined across a Yjs run boundary.
// In particular, keep tokens, entities, review state and styled spans intact.
function plainRun(node: NodeJson) {
  return node.type === 'text' && typeof node.text === 'string' && Object.keys(node).length === 2
}

// This mutates only the private JSON.parse result. Never descend into arbitrary
// widget data as if it were Lexical (a chart can also have a type and children).
function normalizeNode(node: unknown): node is NodeJson {
  if (!record(node) || typeof node.type !== 'string') {
    return false
  }
  if (node.type !== 'text' && !elements.has(node.type)) {
    return true
  }
  if (node.version === 1) {
    delete node.version
  }
  if (node.style === '') {
    delete node.style
  }
  if (record(node.$) && !Object.keys(node.$).length) {
    delete node.$
  }
  // Runtime node keys are local to a single composer. Persisted identities
  // (bookmarks, tasks, table links, etc.) and nonempty NodeState remain significant.
  delete node.__key
  if (node.type === 'text') {
    if (node.detail === 0) {
      delete node.detail
    }
    if (node.format === 0) {
      delete node.format
    }
    if (node.mode === 'normal') {
      delete node.mode
    }
    return typeof node.text === 'string'
  }
  if (!Array.isArray(node.children)) {
    return false
  }
  if (node.direction === null) {
    delete node.direction
  }
  if (node.format === '') {
    delete node.format
  }
  if (node.indent === 0) {
    delete node.indent
  }
  if (node.textFormat === 0) {
    delete node.textFormat
  }
  if (node.textStyle === '') {
    delete node.textStyle
  }
  const children: NodeJson[] = []
  for (const child of node.children) {
    if (!normalizeNode(child)) {
      return false
    }
    const previous = children[children.length - 1]
    if (plainRun(child)) {
      if (child.text === '') {
        continue
      }
      if (previous && plainRun(previous)) {
        previous.text = String(previous.text) + child.text
        continue
      }
    }
    children.push(child)
  }
  node.children = children
  return true
}

function body(text: string) {
  const value: unknown = JSON.parse(text)
  if (!record(value) || !record(value.root) || value.root.type !== 'root' || !normalizeNode(value.root)) {
    return undefined
  }
  delete value.selection
  delete value._selection
  delete value.root.__cachedText
  return value
}

/** Compare editor bodies only. Storage verification and identity gates still require exact payloads. */
export function retrievedNoteBodiesEqual(first: string, second: string): boolean {
  if (first === second) {
    return true
  }
  if (!/^\s*\{/.test(first) || !/^\s*\{/.test(second)) {
    return false
  }
  try {
    const left = body(first)
    return left !== undefined && persistedJsonValuesEqual(left, body(second))
  } catch {
    // Invalid or excessively deep input is never evidence for dropping a branch.
    return false
  }
}
