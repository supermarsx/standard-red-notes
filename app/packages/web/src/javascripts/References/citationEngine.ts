import { Engine } from 'citeproc'
import { locales, styles } from './citationStyleAssets'
import type { CitationStyleId } from './citationStyles'
import type { ReferenceItem, ReferenceKind } from './references'

const sourceTypes: Record<ReferenceKind, string> = {
  article: 'article-journal',
  book: 'book',
  chapter: 'chapter',
  web: 'webpage',
  report: 'report',
  thesis: 'thesis',
  conference: 'paper-conference',
  newspaper: 'article-newspaper',
  magazine: 'article-magazine',
  dataset: 'dataset',
  software: 'software',
  preprint: 'article',
  patent: 'patent',
  case: 'legal_case',
  legislation: 'legislation',
  other: 'document',
}

function authorName(value: string) {
  if (value.startsWith('{') && value.endsWith('}')) {
    return { literal: value.slice(1, -1).trim() }
  }
  const separator = value.indexOf(',')
  if (separator > 0) {
    return { family: value.slice(0, separator).trim(), given: value.slice(separator + 1).trim() }
  }
  const space = value.lastIndexOf(' ')
  return space > 0 ? { given: value.slice(0, space), family: value.slice(space + 1) } : { literal: value }
}

function dateParts(value?: string, year?: number) {
  const parts = value?.match(/^(\d{4})-(\d{2})-(\d{2})$/u)
  if (parts) {
    const date = new Date(`${value}T00:00:00Z`)
    if (Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value) {
      return { 'date-parts': [parts.slice(1).map(Number)] }
    }
  }
  return year === undefined ? undefined : { 'date-parts': [[year]] }
}

function sourceUrl(value?: string): string | undefined {
  if (!value) {
    return undefined
  }
  try {
    const url = new URL(value)
    if (url.protocol === 'https:' || url.protocol === 'http:') {
      return url.href
    }
  } catch {
    return undefined
  }
}

function cslItem(item: ReferenceItem, annotate: boolean): Record<string, unknown> {
  const { metadata } = item
  return {
    id: item.uuid,
    title: item.title,
    type: sourceTypes[metadata.kind ?? 'other'],
    author: metadata.authors?.map(authorName),
    editor: metadata.editors
      ?.split(/[;\r\n]+/u)
      .map((name) => name.trim())
      .filter(Boolean)
      .map(authorName),
    issued: dateParts(metadata.publicationDate, metadata.year),
    accessed: dateParts(metadata.accessedDate),
    URL: sourceUrl(metadata.url),
    DOI: metadata.doi?.replace(/^https?:\/\/(?:dx\.)?doi\.org\/|^doi:\s*/iu, ''),
    ISBN: metadata.isbn,
    edition: metadata.edition,
    volume: metadata.volume,
    issue: metadata.issue,
    page: metadata.pages,
    number: metadata.number,
    authority: metadata.authority,
    jurisdiction: metadata.jurisdiction,
    version: metadata.version,
    publisher: metadata.publisher,
    'publisher-place': metadata.publisherPlace,
    'container-title': metadata.containerTitle,
    ...(annotate && metadata.notes ? { note: metadata.notes, annote: metadata.notes } : {}),
  }
}

function localeXml(locale: string): string {
  if (Object.hasOwn(locales, locale)) {
    return locales[locale]
  }
  const language = locale.split('-')[0]
  const regional = Object.keys(locales).find((candidate) => candidate.split('-')[0] === language)
  return locales[regional ?? 'en-US']
}

const allowedTags = new Set(['a', 'b', 'br', 'div', 'em', 'i', 's', 'small', 'span', 'strong', 'sub', 'sup', 'u'])
const allowedStyles = {
  'font-style': /^(italic|normal|oblique)$/,
  'font-variant': /^(normal|small-caps)$/,
  'font-weight': /^(normal|bold|[1-9]00)$/,
  'text-decoration': /^(underline|line-through|none)$/,
  'vertical-align': /^(baseline|sub|super)$/,
}

/** Keep CSL typography while stripping all user-controlled active markup and attributes. */
function safeFormatting(html: string): string {
  const decoded = document.createElement('template')
  decoded.innerHTML = html
  const output = document.createElement('div')
  const copy = (source: Node, parent: HTMLElement) => {
    if (source.nodeType === Node.TEXT_NODE) {
      parent.append(document.createTextNode(source.textContent ?? ''))
      return
    }
    if (!(source instanceof Element) || !allowedTags.has(source.localName)) {
      return
    }
    const element = document.createElement(source.localName)
    const knownClasses = Array.from(source.classList).filter((name) =>
      /^csl-(entry|left-margin|right-inline|block|indent)$/u.test(name),
    )
    element.classList.add(...knownClasses)
    if (knownClasses.includes('csl-left-margin')) {
      element.style.display = 'inline-block'
      element.style.paddingInlineEnd = '0.55em'
    }
    if (knownClasses.includes('csl-right-inline')) {
      element.style.display = 'inline'
    }
    if (source.localName === 'a') {
      const href = sourceUrl(source.getAttribute('href') ?? undefined)
      if (href) {
        element.setAttribute('href', href)
        element.setAttribute('rel', 'noreferrer')
      }
    }
    if ('style' in source) {
      const style = (source as HTMLElement).style
      for (const [property, allowed] of Object.entries(allowedStyles)) {
        const value = style.getPropertyValue(property)
        if (allowed.test(value)) {
          element.style.setProperty(property, value)
        }
      }
    }
    source.childNodes.forEach((child) => copy(child, element))
    parent.append(element)
  }
  decoded.content.childNodes.forEach((node) => copy(node, output))
  return output.innerHTML
}

export type FormattedCitation = { html: string; text: string }
export type CitationLocator = { label: 'page' | 'chapter' | 'section' | 'paragraph'; value: string }

export function formatReferences(
  references: ReferenceItem[],
  style: CitationStyleId,
  language: string,
  locator?: CitationLocator,
): { reference: FormattedCitation; citation?: FormattedCitation } {
  if (references.length === 0) {
    return { reference: { html: '', text: '' } }
  }
  const annotate = style.includes('annotated')
  const items = new Map(references.map((item) => [item.uuid, cslItem(item, annotate)]))
  const ids = [...items.keys()]
  const engine = new Engine(
    { retrieveLocale: localeXml, retrieveItem: (id) => items.get(id) ?? { id, type: 'document' } },
    styles[style],
    language,
  )
  engine.updateItems(ids)
  const cite = { id: ids[0], ...(locator?.value.trim() ? { label: locator.label, locator: locator.value.trim() } : {}) }
  engine.setOutputFormat('html')
  const bibliography = engine.makeBibliography()
  const inline = ids.length === 1 ? safeFormatting(engine.makeCitationCluster([cite])) : undefined
  engine.setOutputFormat('text')
  const textBibliography = engine.makeBibliography()
  if (!bibliography || !textBibliography) {
    throw new Error('This style does not produce a bibliography.')
  }
  const [layout, entries] = bibliography
  const rowCss = layout.hangingindent ? 'padding-inline-start:1.5em;text-indent:-1.5em;' : ''
  const lineHeight = Math.max(1.25, Number(layout.linespacing) || 0)
  const spacing = Math.max(0, Number(layout.entryspacing) || 0)
  const body = entries
    .map(
      (entry) =>
        `<div style="${rowCss}line-height:${lineHeight};margin-block-end:${spacing}em">${safeFormatting(entry)}</div>`,
    )
    .join('')
  return {
    reference: { html: body, text: textBibliography[1].map((entry) => entry.trimEnd()).join('\n') },
    ...(inline === undefined ? {} : { citation: { html: inline, text: engine.makeCitationCluster([cite]) } }),
  }
}
