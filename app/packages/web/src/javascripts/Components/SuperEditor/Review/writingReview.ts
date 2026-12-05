import { $getNodeByKey, $getRoot, $isElementNode, $isTextNode, type LexicalNode, type TextNode } from 'lexical'

type IssueKind = 'grammar' | 'style' | 'accessibility'
export type WritingBlock = { key: string; text: string }
export type WritingIssue = {
  key: string
  kind: IssueKind
  code: string
  message?: string
  source?: string
  replacement?: string
  blockText?: string
}

const isProse = (node: TextNode) => {
  for (let parent = node.getParent(); parent; parent = parent.getParent()) {
    if (['code', 'math', 'inline-math'].includes(parent.getType())) {
      return false
    }
  }
  return !node.hasFormat('code')
}

export function $readWritingBlocks(): WritingBlock[] {
  return $getRoot()
    .getAllTextNodes()
    .filter(isProse)
    .flatMap((node) => {
      const text = node.getTextContent()
      return text.trim() ? [{ key: node.getKey(), text }] : []
    })
}

export function localWritingIssues(blocks: readonly WritingBlock[], grammar: boolean, style: boolean) {
  const issues: WritingIssue[] = []
  for (const { key, text } of blocks) {
    if (grammar) {
      const repeated = /\b([\p{L}]+) \1\b/iu.exec(text)
      if (
        repeated &&
        repeated.index === text.indexOf(repeated[0]) &&
        text.indexOf(repeated[0], repeated.index + 1) === -1
      ) {
        issues.push({
          key,
          kind: 'grammar',
          code: 'writingRepeatedWord',
          source: repeated[0],
          replacement: repeated[1],
          blockText: text,
        })
      }
    }
    if (style) {
      const long = text.match(/[^.!?]+[.!?]?/g)?.some((sentence) => sentence.trim().split(/\s+/).length > 32)
      if (long) {
        issues.push({ key, kind: 'style', code: 'writingLongSentence' })
      }
      const run = text.match(/\S {2,}\S/)
      if (run && text.indexOf(run[0]) === text.lastIndexOf(run[0])) {
        issues.push({
          key,
          kind: 'style',
          code: 'writingExtraSpaces',
          source: run[0],
          replacement: run[0].replace(/ {2,}/g, ' '),
          blockText: text,
        })
      }
    }
  }
  return issues
}

export function readProviderIssues(
  response: string,
  blocks: readonly WritingBlock[],
  grammar: boolean,
  style: boolean,
) {
  const payload = JSON.parse(
    response
      .trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, ''),
  ) as unknown
  if (!Array.isArray(payload)) {
    throw new Error('Expected structured suggestions.')
  }
  const issues: WritingIssue[] = []
  const seen = new Set<string>()
  for (const entry of payload.slice(0, 60)) {
    if (!entry || !Number.isInteger(entry.block) || !['grammar', 'style'].includes(entry.kind)) {
      continue
    }
    const enabled = entry.kind === 'grammar' ? grammar : style
    const block = blocks[entry.block - 1]
    if (
      !enabled ||
      !block ||
      typeof entry.source !== 'string' ||
      typeof entry.replacement !== 'string' ||
      typeof entry.reason !== 'string' ||
      !entry.reason.trim() ||
      !entry.source ||
      entry.source === entry.replacement ||
      /[\r\n]/.test(entry.replacement) ||
      entry.replacement.length > 1000 ||
      entry.source.length > 1000
    ) {
      continue
    }
    const start = block.text.indexOf(entry.source)
    const fingerprint = JSON.stringify([block.key, entry.source, entry.replacement])
    if (start < 0 || block.text.lastIndexOf(entry.source) !== start || seen.has(fingerprint)) {
      continue
    }
    seen.add(fingerprint)
    issues.push({
      key: block.key,
      kind: entry.kind,
      code: 'writingProviderSuggestion',
      message: entry.reason.slice(0, 300),
      source: entry.source,
      replacement: entry.replacement,
      blockText: block.text,
    })
  }
  return issues
}

export function $applyWritingIssue(issue: WritingIssue) {
  const node = $getNodeByKey(issue.key)
  if (
    !$isTextNode(node) ||
    !issue.source ||
    issue.replacement === undefined ||
    node.getTextContent() !== issue.blockText ||
    !isProse(node)
  ) {
    return false
  }
  const offset = node.getTextContent().indexOf(issue.source)
  if (offset < 0 || node.getTextContent().lastIndexOf(issue.source) !== offset) {
    return false
  }
  node.spliceText(offset, issue.source.length, issue.replacement)
  return true
}

export function $readAccessibilityIssues(elementForKey: (key: string) => HTMLElement | null): WritingIssue[] {
  const issues: WritingIssue[] = []
  let headingLevel = 0
  const visit = (node: LexicalNode) => {
    const type = node.getType()
    const key = node.getKey()
    const add = (code: string) => issues.push({ key, kind: 'accessibility', code })
    if (type === 'heading') {
      const { tag } = node.exportJSON() as { tag?: string }
      const next = Number(tag?.slice(1))
      if (next > headingLevel + 1) {
        add('writingHeadingJump')
      }
      if (next) {
        headingLevel = next
      }
      if (!node.getTextContent().trim()) {
        add('writingEmptyHeading')
      }
    }
    if (type === 'link') {
      if (
        /^(?:click here|here|more|read more|link|clique aqui|aqui|saiba mais|ler mais|ligação|)$/i.test(
          node.getTextContent().trim(),
        )
      ) {
        add('writingLinkLabel')
      }
    }
    if (type === 'table' && $isElementNode(node)) {
      const firstRow = node.getFirstChild()
      if (
        $isElementNode(firstRow) &&
        !firstRow.getChildren().some((cell) => {
          const { headerState } = cell.exportJSON() as { headerState?: number }
          return Boolean((headerState ?? 0) & 1)
        })
      ) {
        add('writingTableHeaders')
      }
    }
    if (['unencrypted-image', 'remote-image', 'inline-file', 'snfile'].includes(type)) {
      const element = elementForKey(key)
      const image = element instanceof HTMLImageElement ? element : element?.querySelector('img')
      if (image && !image.alt.trim()) {
        add('writingImageAlt')
      }
    }
    if ($isElementNode(node)) {
      node.getChildren().forEach(visit)
    }
  }
  visit($getRoot())
  return issues
}
