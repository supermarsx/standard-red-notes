/**
 * Standard Red Notes — Feature #273: contextual toolbar groups for special
 * widgets.
 *
 * When the caret / selection is inside (or on) a "special widget" — a table, an
 * image, a link, a code block, or one of the decorator blocks (math / embed /
 * kanban / timeline / qr / etc.) — the toolbar grows an extra, dynamic group
 * with edit actions relevant to that widget (Word-style contextual ribbon tab).
 *
 * This module owns ONLY the pure mapping from an active Lexical node *type
 * string* (what `node.getType()` returns) to which contextual widget is active,
 * plus its human label. The actual button JSX + Lexical action wiring lives in
 * ToolbarPlugin.tsx (it closes over editor state). Keeping the mapping pure
 * makes it trivially unit-testable and decoupled from React/Lexical.
 *
 * NOTE: the decorator-block type strings below are the values returned by the
 * corresponding node classes' `static getType()` (e.g. MathNode -> 'math'). We
 * intentionally do NOT import those node classes here — the new-BLOCK-nodes
 * agent owns Lexical/Nodes/**; this is a string contract only, so adding a new
 * node type never forces a change here unless we want a tailored group for it.
 */

/** Stable kinds of contextual widget we render a tailored group for. */
export enum ContextualWidgetKind {
  Table = 'table',
  /**
   * Standard Red Notes: a Mermaid diagram block. Its own tailored section — the
   * dedicated "Mermaid" tab the user asked for — built on the same captioned
   * segment idiom as Table rather than the generic decorator-block bucket.
   */
  Mermaid = 'mermaid',
  Equation = 'equation',
  TableOfContents = 'table-of-contents',
  Image = 'image',
  Link = 'link',
  Code = 'code',
  /** A decorator/embedded block (math, embed, kanban, timeline, qr, …). */
  Block = 'block',
}

/**
 * Lexical `getType()` strings that identify each tailored widget kind.
 *
 * Tables/images/code/link are matched by their own dedicated detectors in
 * ToolbarPlugin (range vs. table selection, link ancestor, etc.); the type
 * strings here are used for the generic decorator-block bucket and to give the
 * contextual tab a precise label.
 */
export const IMAGE_NODE_TYPES = new Set<string>(['snfile', 'inline-file', 'unencrypted-image'])

export const CODE_NODE_TYPE = 'code'

export const LINK_NODE_TYPES = new Set<string>(['link', 'autolink'])

export const TABLE_NODE_TYPE = 'table'

/** Standard Red Notes: the Mermaid decorator node's own `getType()` string. */
export const MERMAID_NODE_TYPE = 'mermaid'

/**
 * Decorator / embedded block type -> friendly label. Anything in here gets the
 * generic "block" contextual group (move up/down, delete, zoom). The label is
 * shown on the contextual tab so the user knows what they're acting on.
 */
export const DECORATOR_BLOCK_LABEL_KEYS: Record<string, string> = {
  math: 'blockEquation',
  'inline-math': 'blockInlineEquation',
  embed: 'blockEmbed',
  'web-embed': 'blockEmbedWebsite',
  youtube: 'contextWidgetVideo',
  kanban: 'blockKanbanBoard',
  timeline: 'blockTimeline',
  calendar: 'blockCalendar',
  datatable: 'blockDataTable',
  callout: 'blockCallout',
  comment: 'blockComment',
  'qr-code': 'blockQrCode',
  excalidraw: 'blockDrawing',
  mermaid: 'blockMermaidDiagram',
  'sql-query': 'blockSqlQuery',
  'stock-chart': 'blockStockChart',
  tradingview: 'blockTradingViewChart',
  'file-export': 'contextWidgetFileExport',
  footnotes: 'contextWidgetFootnotes',
}

export type ContextualWidget = {
  kind: ContextualWidgetKind
  /** Editor catalog key for the contextual ribbon tab. */
  labelKey: string
}

const KIND_LABEL_KEYS: Record<ContextualWidgetKind, string> = {
  [ContextualWidgetKind.Table]: 'table',
  [ContextualWidgetKind.Mermaid]: 'contextWidgetMermaid',
  [ContextualWidgetKind.Equation]: 'blockEquation',
  [ContextualWidgetKind.TableOfContents]: 'tocName',
  [ContextualWidgetKind.Image]: 'contextWidgetImage',
  [ContextualWidgetKind.Link]: 'link',
  [ContextualWidgetKind.Code]: 'codeBlock',
  [ContextualWidgetKind.Block]: 'block',
}

/**
 * Pure resolver: given the set of relevant active node-type strings (as flagged
 * by the Lexical detectors in ToolbarPlugin), decide which single contextual
 * widget — if any — should be shown.
 *
 * Precedence (most specific first): table > image > link > code > generic
 * decorator block. Only ONE contextual group is shown at a time, matching
 * Word's single active contextual tab.
 *
 * `activeBlockType` is the top-level block's `getType()` (used both for the
 * generic decorator-block bucket and to label it precisely).
 */
export function resolveContextualWidget(input: {
  isTable: boolean
  /**
   * Standard Red Notes: a Mermaid diagram is the active widget. Passed explicitly
   * rather than inferred from `activeBlockType` alone, because a decorator node is
   * usually selected as a NODE selection, which the toolbar detects on its own
   * path — see the mermaid selection listener in ToolbarPlugin.
   */
  isMermaid?: boolean
  isImage: boolean
  isLink: boolean
  isCode: boolean
  activeBlockType: string | null
}): ContextualWidget | null {
  const { isTable, isMermaid, isImage, isLink, isCode, activeBlockType } = input

  if (isTable) {
    return { kind: ContextualWidgetKind.Table, labelKey: KIND_LABEL_KEYS[ContextualWidgetKind.Table] }
  }
  // Ahead of the generic decorator-block bucket (which would otherwise claim a
  // mermaid block and give it only the move/delete/zoom actions), and behind
  // Table so a diagram inside a table cell still edits the table.
  if (isMermaid === true || activeBlockType === MERMAID_NODE_TYPE) {
    return { kind: ContextualWidgetKind.Mermaid, labelKey: KIND_LABEL_KEYS[ContextualWidgetKind.Mermaid] }
  }
  if (activeBlockType === ContextualWidgetKind.TableOfContents) {
    return {
      kind: ContextualWidgetKind.TableOfContents,
      labelKey: KIND_LABEL_KEYS[ContextualWidgetKind.TableOfContents],
    }
  }
  if (isImage) {
    return { kind: ContextualWidgetKind.Image, labelKey: KIND_LABEL_KEYS[ContextualWidgetKind.Image] }
  }
  if (isLink) {
    return { kind: ContextualWidgetKind.Link, labelKey: KIND_LABEL_KEYS[ContextualWidgetKind.Link] }
  }
  if (isCode) {
    return { kind: ContextualWidgetKind.Code, labelKey: KIND_LABEL_KEYS[ContextualWidgetKind.Code] }
  }
  if (activeBlockType && isDecoratorBlockType(activeBlockType)) {
    return { kind: ContextualWidgetKind.Block, labelKey: DECORATOR_BLOCK_LABEL_KEYS[activeBlockType] }
  }

  return null
}

/** Convenience predicates kept here so detection stays declarative + testable. */
export function isImageNodeType(type: string): boolean {
  return IMAGE_NODE_TYPES.has(type)
}

export function isLinkNodeType(type: string): boolean {
  return LINK_NODE_TYPES.has(type)
}

export function isDecoratorBlockType(type: string): boolean {
  return Object.hasOwn(DECORATOR_BLOCK_LABEL_KEYS, type)
}
