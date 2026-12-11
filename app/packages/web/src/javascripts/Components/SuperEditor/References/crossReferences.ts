import { $createLinkNode, $isLinkNode, LinkNode } from '@lexical/link'
import {
  $createTextNode,
  $getNodeByKey,
  $getSelection,
  $getState,
  $isRangeSelection,
  $isElementNode,
  $isTextNode,
  $nodesOfType,
  $setState,
  createState,
  type LexicalNode,
  type NodeKey,
} from 'lexical'
import type { Bookmark } from '@/Bookmarks/bookmarks'
import { SUPPORTED_LOCALE_CODES } from '@/Internationalization/Locales'
import { $identifyCaption, $readCaptionRows, type CaptionKind } from '../Captions/captionIndex'
import { BookmarkAnchorNode } from '../Lexical/Nodes/BookmarkAnchorNode'
import { $identifyHeading, $readTocHeadings } from '../Lexical/Utils/tableOfContentsOutline'

export type ReferenceKind = 'heading' | 'bookmark' | CaptionKind
export type ReferenceTarget = {
  kind: ReferenceKind
  key: NodeKey
  id: string
  text: string
  number?: number
}

type CrossReference = {
  kind: ReferenceKind
  id: string
  labelPrefix: string
  missingTitle: string
  labelLocale?: string
}

const kinds: readonly ReferenceKind[] = ['heading', 'bookmark', 'figure', 'table', 'equation']
const ID = /^[A-Za-z0-9_-]{1,128}$/
const URL_PREFIX = '#srn-reference-'
const referenceState = createState('srnCrossReference', {
  parse(value: unknown): CrossReference | null {
    if (!value || typeof value !== 'object') {
      return null
    }
    const data = value as Partial<CrossReference>
    return data.kind && kinds.includes(data.kind) && typeof data.id === 'string' && ID.test(data.id)
      ? {
          kind: data.kind,
          id: data.id,
          labelPrefix: typeof data.labelPrefix === 'string' ? data.labelPrefix.slice(0, 80) : '',
          missingTitle: typeof data.missingTitle === 'string' ? data.missingTitle.slice(0, 160) : '',
          ...(typeof data.labelLocale === 'string' && SUPPORTED_LOCALE_CODES.includes(data.labelLocale)
            ? { labelLocale: data.labelLocale }
            : {}),
        }
      : null
  },
})

const urlFor = ({ kind, id }: Pick<CrossReference, 'kind' | 'id'>) => `${URL_PREFIX}${kind}-${id}`

export function $readReferenceTargets(bookmarks: readonly Bookmark[]): ReferenceTarget[] {
  const headings = $readTocHeadings().flatMap(({ key, id }): ReferenceTarget[] => {
    const node = $getNodeByKey(key)
    const text = node && $staticTargetText(node).trim()
    return text ? [{ key, id, text, kind: 'heading' }] : []
  })
  const counts = { figure: 0, table: 0, equation: 0 }
  const captions = $readCaptionRows($staticTargetText)
    .filter((row) => row.caption.trim())
    .map(({ key, id, kind, caption }): ReferenceTarget => ({
      key,
      id,
      kind,
      text: caption,
      number: ++counts[kind],
    }))
  const anchors = new Map(
    $nodesOfType(BookmarkAnchorNode)
      .filter((node) => node.isAttached())
      .map((node) => [node.getBookmarkId(), node.getKey()]),
  )
  const bookmarkTargets = bookmarks.flatMap(({ anchor, label }): ReferenceTarget[] => {
    if (anchor.kind !== 'super') {
      return []
    }
    const key = anchors.get(anchor.bookmarkId)
    if (!key || !ID.test(anchor.bookmarkId)) {
      return []
    }
    return [{ key, id: anchor.bookmarkId, kind: 'bookmark', text: label }]
  })
  return [...headings, ...captions, ...bookmarkTargets]
}

function $staticTargetText(node: LexicalNode): string {
  if ($isLinkNode(node) && $getCrossReference(node)) {
    return ''
  }
  if ($isElementNode(node)) {
    return node.getChildren().map($staticTargetText).join('')
  }
  return node.getTextContent()
}

export function $getCrossReference(node: LinkNode) {
  return $getState(node, referenceState)
}

function referenceLabel(target: ReferenceTarget, { labelPrefix, labelLocale }: CrossReference): string {
  if (!target.number || !labelPrefix) {
    return target.text
  }
  const number = labelLocale ? target.number.toLocaleString(labelLocale) : String(target.number)
  return `${labelPrefix} ${number}`
}

export function $insertCrossReference(
  target: ReferenceTarget,
  labelPrefix: string,
  missingTitle: string,
  locale?: string,
): boolean {
  const selection = $getSelection()
  if (!$isRangeSelection(selection)) {
    return false
  }
  const anchor = selection.anchor.getNode()
  if ($isLinkNode(anchor) || $isLinkNode(anchor.getParent())) {
    return false
  }

  const id =
    target.kind === 'heading'
      ? $identifyHeading(target.key)
      : target.kind === 'bookmark'
        ? target.id
        : $identifyCaption(target.key)
  if (!ID.test(id)) {
    return false
  }

  const labelLocale = locale && labelPrefix && SUPPORTED_LOCALE_CODES.includes(locale) ? locale : undefined
  const state: CrossReference = {
    kind: target.kind,
    id,
    labelPrefix,
    missingTitle,
    ...(labelLocale && { labelLocale }),
  }
  const link = $createLinkNode(urlFor(state), { title: target.text })
  $setState(link, referenceState, state)
  link.append($createTextNode(referenceLabel(target, state)).setMode('token'))
  selection.insertNodes([link])
  link.selectEnd()
  return true
}

export function $refreshCrossReferences(bookmarks: readonly Bookmark[], links = $nodesOfType(LinkNode)) {
  const references = links.flatMap((link) => {
    const data = $getCrossReference(link)
    return link.isAttached() && data ? [{ link, data }] : []
  })
  if (references.length === 0) {
    return { updated: 0, missing: 0 }
  }
  const targets = new Map(
    $readReferenceTargets(bookmarks)
      .filter(({ id }) => id)
      .map((target) => [urlFor(target), target]),
  )
  let updated = 0
  let missing = 0
  for (const { link, data } of references) {
    const url = urlFor(data)
    const target = targets.get(url)
    if (!target) {
      if (link.getTitle() !== data.missingTitle) {
        link.setTitle(data.missingTitle)
      }
      missing++
      continue
    }

    const text = referenceLabel(target, data)
    if (link.getTextContent() !== text) {
      const child = link.getFirstChild()
      if ($isTextNode(child) && link.getChildrenSize() === 1) {
        child.setTextContent(text)
      } else {
        link.clear().append($createTextNode(text).setMode('token'))
      }
      updated++
    }
    if (link.getTitle() !== target.text) {
      link.setTitle(target.text)
    }
    if (link.getURL() !== url) {
      link.setURL(url)
    }
  }
  return { updated, missing }
}

export function $crossReferenceTargetAtUrl(url: string, bookmarks: readonly Bookmark[]): NodeKey | undefined {
  if (!url.startsWith(URL_PREFIX)) {
    return undefined
  }
  return $readReferenceTargets(bookmarks).find((target) => !!target.id && urlFor(target) === url)?.key
}

export const isCrossReferenceUrl = (url: string) => url.startsWith(URL_PREFIX)
