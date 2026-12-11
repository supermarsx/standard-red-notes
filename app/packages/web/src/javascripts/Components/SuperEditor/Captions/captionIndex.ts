import { $createListItemNode, $createListNode, $isListNode } from '@lexical/list'
import {
  $createParagraphNode,
  $createTextNode,
  $getNodeByKey,
  $getRoot,
  $getState,
  $isElementNode,
  $isParagraphNode,
  $setState,
  createState,
  type LexicalNode,
  type NodeKey,
} from 'lexical'
import { FileNode } from '../Plugins/EncryptedFilePlugin/Nodes/FileNode'
import { $isInlineFileNode } from '../Plugins/InlineFilePlugin/InlineFileNode'
import { $isRemoteImageNode } from '../Plugins/RemoteImagePlugin/RemoteImageNode'

export type CaptionKind = 'figure' | 'table' | 'equation'
export type CaptionRow = { key: NodeKey; kind: CaptionKind; label: string; caption: string; id: string }
export type CaptionLabels = Record<CaptionKind, string>

const targetId = createState('srnCaptionTarget', {
  parse: (value) => (typeof value === 'string' ? value : ''),
  resetOnCopyNode: true,
})
const captionFor = createState('srnCaptionFor', {
  parse: (value) => (typeof value === 'string' ? value : ''),
  resetOnCopyNode: true,
})
const captionIndex = createState('srnCaptionIndex', { parse: (value) => value === true, resetOnCopyNode: true })
const figureTypes = new Set(['mermaid', 'excalidraw', 'gantt-chart', 'timing-diagram', 'stock-chart', 'chart'])

function $isCaptionedFile(node: LexicalNode) {
  return node instanceof FileNode || $isRemoteImageNode(node) || $isInlineFileNode(node)
}

function $captionKind(node: LexicalNode): CaptionKind | undefined {
  if ($isCaptionedFile(node) || figureTypes.has(node.getType())) {
    return 'figure'
  }
  if (node.getType() === 'table') {
    return 'table'
  }
  if (node.getType() === 'math' || node.getType() === 'inline-math') {
    return 'equation'
  }
  return undefined
}

function $captionParagraph(id: string) {
  return id
    ? $getRoot()
        .getChildren()
        .find((node) => $isParagraphNode(node) && $getState(node, captionFor) === id)
    : undefined
}

export function $readCaptionRows(
  readText: (node: LexicalNode) => string = (node) => node.getTextContent(),
): CaptionRow[] {
  const rows: CaptionRow[] = []
  const stored = new Map<string, string>()
  for (const node of $getRoot().getChildren()) {
    const id = $isParagraphNode(node) && $getState(node, captionFor)
    if (id && !stored.has(id)) {
      stored.set(id, readText(node))
    }
  }
  const visit = (node: LexicalNode) => {
    const kind = $captionKind(node)
    if (kind) {
      const json = node.exportJSON() as { caption?: string; altText?: string }
      rows.push({
        key: node.getKey(),
        id: $getState(node, targetId),
        kind,
        label: json.altText?.trim().slice(0, 90) ?? '',
        caption: $isCaptionedFile(node) ? (json.caption ?? '') : (stored.get($getState(node, targetId)) ?? ''),
      })
    }
    if ($isElementNode(node)) {
      node.getChildren().forEach(visit)
    }
  }
  visit($getRoot())
  return rows
}

export function $setFigureCaption(key: NodeKey, value: string): boolean {
  const node = $getNodeByKey(key)
  if (!node || !$captionKind(node)) {
    return false
  }
  const text = value.trim().slice(0, 1000)
  if (node instanceof FileNode || $isRemoteImageNode(node) || $isInlineFileNode(node)) {
    if (text) {
      $identifyCaption(key)
    }
    node.setCaption(text || undefined)
    return true
  }
  const id = $getState(node, targetId)
  const existing = $captionParagraph(id)
  if (!text) {
    existing?.remove()
    return true
  }
  if (existing && $isParagraphNode(existing)) {
    existing.clear().append($createTextNode(text).toggleFormat('italic'))
    return true
  }
  const anchor = node.getParent()?.getType() === 'root' ? node : node.getTopLevelElement()
  if (!anchor) {
    return false
  }
  const identity = id || crypto.randomUUID()
  const caption = $createParagraphNode().append($createTextNode(text).toggleFormat('italic'))
  $setState(node, targetId, identity)
  $setState(caption, captionFor, identity)
  anchor.insertAfter(caption)
  return true
}

export function $identifyCaption(key: NodeKey): string {
  const node = $getNodeByKey(key)
  if (!node || !$captionKind(node)) {
    return ''
  }
  const existing = $getState(node, targetId)
  if (existing) {
    return existing
  }
  const id = crypto.randomUUID()
  $setState(node, targetId, id)
  return id
}

export function $buildCaptionIndex(
  kinds: readonly CaptionKind[],
  labels: CaptionLabels,
  formatNumber: (number: number) => string = String,
): boolean {
  const counters: Record<CaptionKind, number> = { figure: 0, table: 0, equation: 0 }
  const rows = $readCaptionRows().filter((row) => kinds.includes(row.kind) && row.caption.trim())
  if (!rows.length) {
    return false
  }
  const root = $getRoot()
  const existing = root.getChildren().find((node) => $isListNode(node) && $getState(node, captionIndex))
  const list = $isListNode(existing) ? existing : $createListNode('bullet')
  $setState(list, captionIndex, true)
  const entries = rows.map(({ kind, caption }) =>
    $createListItemNode().append($createTextNode(`${labels[kind]} ${formatNumber(++counters[kind])} — ${caption}`)),
  )
  list.splice(0, list.getChildrenSize(), entries)
  if (!existing) {
    root.append(list)
  }
  return true
}
