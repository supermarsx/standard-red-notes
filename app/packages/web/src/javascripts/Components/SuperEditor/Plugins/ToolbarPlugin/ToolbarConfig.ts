/**
 * Standard Red Notes: declarative description of the Super editor toolbar so it
 * can be driven from a persisted, user-customizable config instead of hardcoded
 * JSX. The actual button JSX still lives in ToolbarPlugin.tsx (it closes over a
 * lot of editor state); this module only owns the *identity, grouping, labels,
 * and ordering* of buttons plus the pure logic that applies a saved config.
 *
 * Stable string ids are the contract between the persisted config and the
 * rendered buttons — never rename an existing id, only add/deprecate.
 */

import type editorLabels from '@/Internationalization/Resources/en/editor'

export type RibbonLabelKey = keyof typeof editorLabels

/** Stable group ids, in their default left-to-right order. */
export enum ToolbarGroupId {
  Clipboard = 'clipboard',
  History = 'history',
  BlockStyle = 'blockStyle',
  ColorFont = 'colorFont',
  ParagraphList = 'paragraphList',
  /** Standard Red Notes: bulk completion actions for checklists. */
  Checklist = 'checklist',
  /** Standard Red Notes: one-click insert for diagram blocks (Mermaid). */
  Diagram = 'diagram',
  Insert = 'insert',
  AI = 'ai',
  Find = 'find',
  Selection = 'selection',
  TableOfContents = 'tableOfContents',
  FormatPainter = 'formatPainter',
  Toolbar = 'toolbar',
  /** Standard Red Notes: per-note page layout (size, orientation, margins, columns). */
  Page = 'page',
  PageFlow = 'pageFlow',
  PageDisplay = 'pageDisplay',
}

/** Stable button ids. Keep in sync with the render map in ToolbarPlugin.tsx. */
export enum ToolbarButtonId {
  // Clipboard
  Cut = 'cut',
  Copy = 'copy',
  Paste = 'paste',
  // History
  Undo = 'undo',
  Redo = 'redo',
  Print = 'print',
  // Selection (in-note find / replace / select)
  TableOfContents = 'tableOfContents',
  InsertTableOfContents = 'insertTableOfContents',
  FormatTableOfContents = 'formatTableOfContents',
  Search = 'search',
  FindReplace = 'findReplace',
  FindNext = 'findNext',
  SelectAll = 'selectAll',
  SelectAllText = 'selectAllText',
  Deselect = 'deselect',
  // Block style
  BlockStyle = 'blockStyle',
  /** Typography-profile preview-square gallery (Standard Red Notes). */
  TypographyGallery = 'typographyGallery',
  // Text style
  Bold = 'bold',
  Italic = 'italic',
  Underline = 'underline',
  Strikethrough = 'strikethrough',
  Subscript = 'subscript',
  Superscript = 'superscript',
  InlineCode = 'inlineCode',
  Link = 'link',
  FormatPainter = 'formatPainter',
  TextStyleMenu = 'textStyleMenu',
  // Color / font
  TextColor = 'textColor',
  HighlightColor = 'highlightColor',
  DecreaseFontSize = 'decreaseFontSize',
  IncreaseFontSize = 'increaseFontSize',
  /** Combined A-/A+ stepper that keeps decrease + increase on one line. */
  FontSizeStepper = 'fontSizeStepper',
  FontWeight = 'fontWeight',
  FontFamily = 'fontFamily',
  FontSize = 'fontSize',
  /** @deprecated kept for back-compat; replaced by the individual controls below. */
  Typography = 'typography',
  Emphasis = 'emphasis',
  Outline = 'outline',
  Kerning = 'kerning',
  WordSpacing = 'wordSpacing',
  ClearTypography = 'clearTypography',
  // Paragraph / list
  BulletedList = 'bulletedList',
  NumberedList = 'numberedList',
  MultiLevelList = 'multiLevelList',
  Quote = 'quote',
  CodeBlock = 'codeBlock',
  ChangeCase = 'changeCase',
  SortLines = 'sortLines',
  /** @deprecated single alignment dropdown; replaced by the four toggles below. */
  Alignment = 'alignment',
  AlignLeft = 'alignLeft',
  AlignCenter = 'alignCenter',
  AlignRight = 'alignRight',
  AlignJustify = 'alignJustify',
  Indent = 'indent',
  Outdent = 'outdent',
  ParagraphLayout = 'paragraphLayout',
  ListStyle = 'listStyle',
  FormattingMarks = 'formattingMarks',
  // Checklist bulk completion (Standard Red Notes)
  CompleteAllChecklistItems = 'completeAllChecklistItems',
  CompleteSelectedChecklistItems = 'completeSelectedChecklistItems',
  UncompleteSelectedChecklistItems = 'uncompleteSelectedChecklistItems',
  IndentChecklistItems = 'indentChecklistItems',
  OutdentChecklistItems = 'outdentChecklistItems',
  ChecklistTotal = 'checklistTotal',
  /**
   * Standard Red Notes: opens the Checklists subsection — the three bulk actions
   * above plus the controls that had no home in the toolbar at all (move-completed,
   * restore, and the two synced recurrence-generation settings with "Generate
   * now"). See ChecklistSubsection.tsx.
   */
  ChecklistSettings = 'checklistSettings',
  /**
   * Standard Red Notes: insert a Mermaid diagram block. Runs the SAME insertion
   * path as the Insert-tab catalog entry and the slash picker
   * (`MermaidBlock.onSelect` in Plugins/Blocks/Mermaid.tsx) — there is exactly
   * one way a Mermaid node is created.
   */
  InsertMermaid = 'insertMermaid',
  // Insert
  // @deprecated The general Insert dropdown and its quick-insert siblings were
  // replaced by always-visible catalog sections (see the Insert group config +
  // the Insert special-case in ToolbarPlugin). These enum values are retained
  // only so any persisted user config referencing them stays parseable; they are
  // no longer part of the default Insert group and have no renderer.
  InsertMenu = 'insertMenu',
  InsertTable = 'insertTable',
  InsertImageFile = 'insertImageFile',
  InsertDrawing = 'insertDrawing',
  InsertEquation = 'insertEquation',
  InsertFootnote = 'insertFootnote',
  NoteFromSelection = 'noteFromSelection',
  Dictation = 'dictation',
  // AI
  AI = 'ai',
  // Page layout (Standard Red Notes)
  PageSize = 'pageSize',
  PagedEditing = 'pagedEditing',
  PagePreview = 'pagePreview',
  PageOrientation = 'pageOrientation',
  PageMargins = 'pageMargins',
  PageBreaks = 'pageBreaks',
  PageColumns = 'pageColumns',
  /** Combined page numbering + header + footer popover (drives the paginated exports). */
  PageHeaderFooter = 'pageHeaderFooter',
  // Toolbar
  CustomizeToolbar = 'customizeToolbar',
  /**
   * Layout-only sentinel: a thin vertical rule inside a group `layout` row. It is
   * NOT a real button (no descriptor, not customizable, not hideable); the row
   * renderer turns it into a divider. Kept here so `layout` arrays are typed.
   */
  Divider = 'divider',
}

/** Layout-only ids that may appear in a `layout` row but are not real buttons. */
export const LAYOUT_SENTINEL_IDS: ReadonlySet<ToolbarButtonId> = new Set([ToolbarButtonId.Divider])

/** True when an id is a layout-only sentinel (e.g. a divider), not a button. */
export const isLayoutSentinel = (id: ToolbarButtonId): boolean => LAYOUT_SENTINEL_IDS.has(id)

export type ToolbarButtonDescriptor = {
  id: ToolbarButtonId
  /** Translation key for the customizer. IDs stay stable when the display language changes. */
  labelKey: string
  group: ToolbarGroupId
}

export type ToolbarGroupDescriptor = {
  id: ToolbarGroupId
  labelKey: RibbonLabelKey
  /** Short title shown beneath the group in the toolbar (Office-ribbon style). */
  captionKey?: RibbonLabelKey
  buttons: ToolbarButtonDescriptor[]
  /**
   * How many rows the group's buttons may wrap onto (1–3). Set by the user's
   * per-group `groupRows` config; `applyToolbarConfig` populates it. When unset
   * the toolbar treats the group as a single row (default).
   */
  rows?: number
  /**
   * Explicit row layout: each inner array is a row of button ids, rendered in
   * order. When present it overrides the automatic `rows`/`splitIntoRows`
   * packing so the group lays out exactly as specified. Hidden (filtered-out)
   * ids are skipped at render time.
   */
  layout?: ToolbarButtonId[][]
}

/** Minimum / maximum / default rows a group may wrap its buttons onto. */
export const MIN_GROUP_ROWS = 1
export const MAX_GROUP_ROWS = 3
export const DEFAULT_GROUP_ROWS = 1
export function defaultGroupRows(group: string): number {
  return group === ToolbarGroupId.Page || group === ToolbarGroupId.PageFlow || group === ToolbarGroupId.PageDisplay
    ? 3
    : DEFAULT_GROUP_ROWS
}

/**
 * The full, default toolbar definition. Order here IS the default order
 * (groups top-to-bottom, buttons within each group left-to-right).
 */
export const DEFAULT_TOOLBAR_GROUPS: ToolbarGroupDescriptor[] = [
  {
    id: ToolbarGroupId.Clipboard,
    labelKey: 'ribbonGroup_clipboard',
    buttons: [
      { id: ToolbarButtonId.Cut, labelKey: 'cut', group: ToolbarGroupId.Clipboard },
      { id: ToolbarButtonId.Copy, labelKey: 'copy', group: ToolbarGroupId.Clipboard },
      { id: ToolbarButtonId.Paste, labelKey: 'paste', group: ToolbarGroupId.Clipboard },
    ],
  },
  {
    id: ToolbarGroupId.History,
    labelKey: 'ribbonGroup_history',
    buttons: [
      { id: ToolbarButtonId.Undo, labelKey: 'undo', group: ToolbarGroupId.History },
      { id: ToolbarButtonId.Redo, labelKey: 'redo', group: ToolbarGroupId.History },
      { id: ToolbarButtonId.Print, labelKey: 'ribbonPrint', group: ToolbarGroupId.History },
    ],
  },
  {
    id: ToolbarGroupId.BlockStyle,
    labelKey: 'ribbonGroup_blockStyle',
    captionKey: 'ribbonCaption_blockStyle',
    buttons: [
      // Standard Red Notes: the responsive inline block-style gallery bar is the
      // single authoritative "set block type (+ apply active profile's style)"
      // control in the main toolbar. The former plain block-type dropdown
      // ("Formatting options") was a duplicate way to set the block type and was
      // removed from this group; it survives only on the floating selection
      // mini-toolbar. ToolbarButtonId.BlockStyle is retained for that surface.
      { id: ToolbarButtonId.TypographyGallery, labelKey: 'ribbonStyleGallery', group: ToolbarGroupId.BlockStyle },
    ],
  },
  {
    id: ToolbarGroupId.ColorFont,
    labelKey: 'ribbonGroup_colorFont',
    buttons: [
      { id: ToolbarButtonId.FontFamily, labelKey: 'fontFamily', group: ToolbarGroupId.ColorFont },
      { id: ToolbarButtonId.FontWeight, labelKey: 'styleEditorWeight', group: ToolbarGroupId.ColorFont },
      { id: ToolbarButtonId.FontSize, labelKey: 'fontSize', group: ToolbarGroupId.ColorFont },
      { id: ToolbarButtonId.FontSizeStepper, labelKey: 'ribbonFontSizeStepper', group: ToolbarGroupId.ColorFont },
      { id: ToolbarButtonId.Bold, labelKey: 'bold', group: ToolbarGroupId.ColorFont },
      { id: ToolbarButtonId.Italic, labelKey: 'italic', group: ToolbarGroupId.ColorFont },
      { id: ToolbarButtonId.Underline, labelKey: 'underline', group: ToolbarGroupId.ColorFont },
      { id: ToolbarButtonId.Strikethrough, labelKey: 'strikethrough', group: ToolbarGroupId.ColorFont },
      { id: ToolbarButtonId.Subscript, labelKey: 'subscript', group: ToolbarGroupId.ColorFont },
      { id: ToolbarButtonId.Superscript, labelKey: 'superscript', group: ToolbarGroupId.ColorFont },
      // Highlight precedes Font color (Word-like ordering).
      { id: ToolbarButtonId.HighlightColor, labelKey: 'highlightColor', group: ToolbarGroupId.ColorFont },
      { id: ToolbarButtonId.TextColor, labelKey: 'textColor', group: ToolbarGroupId.ColorFont },
      { id: ToolbarButtonId.Emphasis, labelKey: 'emphasisMarks', group: ToolbarGroupId.ColorFont },
      // Inline code sits immediately after emphasis marks (its standalone group was dissolved).
      { id: ToolbarButtonId.InlineCode, labelKey: 'checklistInlineCode', group: ToolbarGroupId.ColorFont },
      { id: ToolbarButtonId.Outline, labelKey: 'outlineTextStroke', group: ToolbarGroupId.ColorFont },
      { id: ToolbarButtonId.Kerning, labelKey: 'letterSpacingKerning', group: ToolbarGroupId.ColorFont },
      { id: ToolbarButtonId.WordSpacing, labelKey: 'wordSpacing', group: ToolbarGroupId.ColorFont },
      { id: ToolbarButtonId.ClearTypography, labelKey: 'clearTypography', group: ToolbarGroupId.ColorFont },
    ],
    layout: [
      [
        ToolbarButtonId.FontFamily,
        ToolbarButtonId.FontWeight,
        ToolbarButtonId.FontSize,
        ToolbarButtonId.FontSizeStepper,
      ],
      [
        ToolbarButtonId.Bold,
        ToolbarButtonId.Italic,
        ToolbarButtonId.Underline,
        ToolbarButtonId.Strikethrough,
        ToolbarButtonId.Divider,
        ToolbarButtonId.Subscript,
        ToolbarButtonId.Superscript,
        // Visual separator between superscript and the highlighter control.
        ToolbarButtonId.Divider,
        // Highlight precedes Font color (Word-like ordering).
        ToolbarButtonId.HighlightColor,
        // Font color moved onto the 2nd row, beside its sibling highlight control.
        ToolbarButtonId.TextColor,
      ],
      [
        ToolbarButtonId.Emphasis,
        ToolbarButtonId.InlineCode,
        ToolbarButtonId.Outline,
        ToolbarButtonId.Kerning,
        ToolbarButtonId.WordSpacing,
        ToolbarButtonId.ClearTypography,
      ],
    ],
  },
  {
    id: ToolbarGroupId.ParagraphList,
    labelKey: 'ribbonGroup_paragraphList',
    captionKey: 'ribbonCaption_paragraphList',
    buttons: [
      { id: ToolbarButtonId.BulletedList, labelKey: 'contextBulletedList', group: ToolbarGroupId.ParagraphList },
      { id: ToolbarButtonId.NumberedList, labelKey: 'contextNumberedList', group: ToolbarGroupId.ParagraphList },
      { id: ToolbarButtonId.MultiLevelList, labelKey: 'multilevelList', group: ToolbarGroupId.ParagraphList },
      { id: ToolbarButtonId.Quote, labelKey: 'quote', group: ToolbarGroupId.ParagraphList },
      { id: ToolbarButtonId.CodeBlock, labelKey: 'codeBlock', group: ToolbarGroupId.ParagraphList },
      { id: ToolbarButtonId.ChangeCase, labelKey: 'changeCase', group: ToolbarGroupId.ParagraphList },
      { id: ToolbarButtonId.SortLines, labelKey: 'sortAndDedupeLines', group: ToolbarGroupId.ParagraphList },
      { id: ToolbarButtonId.AlignLeft, labelKey: 'alignLeft', group: ToolbarGroupId.ParagraphList },
      { id: ToolbarButtonId.AlignCenter, labelKey: 'alignCenter', group: ToolbarGroupId.ParagraphList },
      { id: ToolbarButtonId.AlignRight, labelKey: 'alignRight', group: ToolbarGroupId.ParagraphList },
      { id: ToolbarButtonId.AlignJustify, labelKey: 'justify', group: ToolbarGroupId.ParagraphList },
      { id: ToolbarButtonId.Indent, labelKey: 'settings:shortcutSettingsIndent', group: ToolbarGroupId.ParagraphList },
      {
        id: ToolbarButtonId.Outdent,
        labelKey: 'settings:shortcutSettingsOutdent',
        group: ToolbarGroupId.ParagraphList,
      },
      {
        id: ToolbarButtonId.ParagraphLayout,
        labelKey: 'paragraphLayoutTitle',
        group: ToolbarGroupId.ParagraphList,
      },
      { id: ToolbarButtonId.ListStyle, labelKey: 'listStyle', group: ToolbarGroupId.ParagraphList },
      { id: ToolbarButtonId.FormattingMarks, labelKey: 'formattingMarks', group: ToolbarGroupId.ParagraphList },
    ],
    layout: [
      [
        ToolbarButtonId.BulletedList,
        ToolbarButtonId.NumberedList,
        ToolbarButtonId.MultiLevelList,
        ToolbarButtonId.Divider,
        // Whole-line text transforms, in the same divider-delimited segment and
        // the same order as this group's `buttons`. Change case was listed in
        // `buttons` and had a renderer but was missing from this row, so it never
        // reached the toolbar while still appearing in Customize Toolbar as a
        // button you could show or hide — see the layout-coverage guard in
        // ToolbarConfig.spec.ts, which now holds for every group.
        ToolbarButtonId.ChangeCase,
        ToolbarButtonId.SortLines,
        ToolbarButtonId.Divider,
        ToolbarButtonId.FormattingMarks,
      ],
      [
        ToolbarButtonId.Quote,
        ToolbarButtonId.CodeBlock,
        ToolbarButtonId.Divider,
        // Increase / decrease indent, then a divider and the paragraph-layout
        // dropdown (line spacing + space before/after + shading) and list-style
        // picker, per the Standard Red Notes paragraph-formatting row.
        ToolbarButtonId.Indent,
        ToolbarButtonId.Outdent,
        ToolbarButtonId.Divider,
        ToolbarButtonId.ParagraphLayout,
        ToolbarButtonId.ListStyle,
      ],
      [
        ToolbarButtonId.AlignLeft,
        ToolbarButtonId.AlignCenter,
        ToolbarButtonId.AlignRight,
        ToolbarButtonId.AlignJustify,
      ],
    ],
  },
  {
    // Standard Red Notes: bulk completion actions for checklists. Deliberately
    // its own group rather than extra buttons inside the Block-style group's
    // hand-written first row: every button here is renderer-backed (it has an
    // entry in `buttonRenderers`), so it satisfies the "drop groups with nothing
    // renderable" filter in ToolbarPlugin on its own and needs no unconditional
    // keep — the exact shape that has made special-cased-only groups silently
    // vanish from this toolbar before.
    id: ToolbarGroupId.Checklist,
    labelKey: 'ribbonGroup_checklist',
    buttons: [
      {
        id: ToolbarButtonId.CompleteAllChecklistItems,
        labelKey: 'completeAllChecklistItems',
        group: ToolbarGroupId.Checklist,
      },
      {
        id: ToolbarButtonId.CompleteSelectedChecklistItems,
        labelKey: 'completeSelectedChecklistItems',
        group: ToolbarGroupId.Checklist,
      },
      {
        id: ToolbarButtonId.UncompleteSelectedChecklistItems,
        labelKey: 'uncompleteSelectedChecklistItems',
        group: ToolbarGroupId.Checklist,
      },
      {
        id: ToolbarButtonId.IndentChecklistItems,
        labelKey: 'checklistIncreaseLevel',
        group: ToolbarGroupId.Checklist,
      },
      {
        id: ToolbarButtonId.OutdentChecklistItems,
        labelKey: 'checklistDecreaseLevel',
        group: ToolbarGroupId.Checklist,
      },
      {
        id: ToolbarButtonId.ChecklistTotal,
        labelKey: 'checklistTotalInsert',
        group: ToolbarGroupId.Checklist,
      },
      {
        id: ToolbarButtonId.ChecklistSettings,
        labelKey: 'checklistSettings',
        group: ToolbarGroupId.Checklist,
      },
    ],
    // One explicit row: without a `layout` the generic group renderer packs into
    // three rows of one button each, which would read as a thin column. Every
    // button declared above MUST appear here — a button in `buttons` but not in
    // `layout` renders nowhere while Customize Toolbar still offers to hide it
    // (the layout-coverage guard in ToolbarConfig.spec.ts holds this for every
    // group; it is the half of the vanish bug that tsc and logic tests miss).
    layout: [
      [
        ToolbarButtonId.CompleteAllChecklistItems,
        ToolbarButtonId.Divider,
        ToolbarButtonId.CompleteSelectedChecklistItems,
        ToolbarButtonId.UncompleteSelectedChecklistItems,
        ToolbarButtonId.Divider,
        ToolbarButtonId.IndentChecklistItems,
        ToolbarButtonId.OutdentChecklistItems,
        ToolbarButtonId.Divider,
        ToolbarButtonId.ChecklistTotal,
        ToolbarButtonId.ChecklistSettings,
      ],
    ],
  },
  {
    // Standard Red Notes: diagram blocks reachable in one click from the default
    // (Home) tab instead of only via the Insert tab's catalog section or the
    // slash picker. Its single button is renderer-backed (it has an entry in
    // `buttonRenderers`), so it survives the "drop groups with nothing
    // renderable" filter in ToolbarPlugin on its own — the exact shape that has
    // made special-cased-only groups silently vanish from this toolbar before.
    id: ToolbarGroupId.Diagram,
    labelKey: 'ribbonGroup_diagram',
    buttons: [{ id: ToolbarButtonId.InsertMermaid, labelKey: 'blockMermaidDiagram', group: ToolbarGroupId.Diagram }],
    // Explicit single row: a `layout`-less one-button group packs identically
    // today, but stating the row keeps this group inside the layout-coverage
    // guard in ToolbarConfig.spec.ts, so a second diagram button added later
    // cannot be declared in `buttons` and forgotten here.
    layout: [[ToolbarButtonId.InsertMermaid]],
  },
  {
    id: ToolbarGroupId.Insert,
    labelKey: 'ribbonGroup_insert',
    // Standard Red Notes: the general Insert dropdown (InsertMenu) and its
    // quick-insert siblings (InsertTable / InsertImageFile / InsertDrawing /
    // InsertEquation / InsertFootnote) were replaced by always-visible captioned
    // catalog sections (Basic / Lists / Media / Data & tables / Diagrams &
    // charts / Finance / Others) rendered by the dedicated Insert special-case in
    // the group renderer (driven by blockCatalog.ts, like the BlockStyle
    // gallery). Those section items are catalog-driven and intentionally not
    // per-item customizable. The three remaining buttons are the non-catalog
    // Insert actions surfaced (renderer-backed) in the trailing "Others" section;
    // keeping at least one renderer-backed button here also satisfies the
    // "drop groups with nothing renderable" filter (see ToolbarPlugin
    // resolvedGroups) alongside the unconditional Insert keep there.
    buttons: [
      { id: ToolbarButtonId.Link, labelKey: 'link', group: ToolbarGroupId.Insert },
      { id: ToolbarButtonId.NoteFromSelection, labelKey: 'createNoteFromSelectionTitle', group: ToolbarGroupId.Insert },
      { id: ToolbarButtonId.Dictation, labelKey: 'ribbonDictate', group: ToolbarGroupId.Insert },
    ],
  },
  {
    id: ToolbarGroupId.AI,
    labelKey: 'ribbonGroup_ai',
    buttons: [{ id: ToolbarButtonId.AI, labelKey: 'ribbonAITools', group: ToolbarGroupId.AI }],
  },
  {
    id: ToolbarGroupId.FormatPainter,
    labelKey: 'ribbonGroup_formatPainter',
    captionKey: 'ribbonCaption_formatPainter',
    buttons: [
      { id: ToolbarButtonId.FormatPainter, labelKey: 'ribbonGroup_formatPainter', group: ToolbarGroupId.FormatPainter },
    ],
  },
  {
    id: ToolbarGroupId.Find,
    labelKey: 'ribbonGroup_find',
    buttons: [
      { id: ToolbarButtonId.Search, labelKey: 'notes:findInNote', group: ToolbarGroupId.Find },
      { id: ToolbarButtonId.FindReplace, labelKey: 'ribbonFindReplaceNote', group: ToolbarGroupId.Find },
      { id: ToolbarButtonId.FindNext, labelKey: 'ribbonFindNext', group: ToolbarGroupId.Find },
    ],
  },
  {
    id: ToolbarGroupId.Selection,
    labelKey: 'ribbonGroup_selection',
    buttons: [
      { id: ToolbarButtonId.SelectAll, labelKey: 'selectAll', group: ToolbarGroupId.Selection },
      { id: ToolbarButtonId.SelectAllText, labelKey: 'selectAllText', group: ToolbarGroupId.Selection },
      { id: ToolbarButtonId.Deselect, labelKey: 'deselectAll', group: ToolbarGroupId.Selection },
    ],
    layout: [
      [ToolbarButtonId.SelectAll],
      // Row 1: the new text-only select, beside Deselect.
      [ToolbarButtonId.SelectAllText, ToolbarButtonId.Deselect],
    ],
  },
  {
    id: ToolbarGroupId.TableOfContents,
    labelKey: 'ribbonGroup_tableOfContents',
    buttons: [
      {
        id: ToolbarButtonId.InsertTableOfContents,
        labelKey: 'tocInsert',
        group: ToolbarGroupId.TableOfContents,
      },
      { id: ToolbarButtonId.TableOfContents, labelKey: 'tocNavigateHeadings', group: ToolbarGroupId.TableOfContents },
      {
        id: ToolbarButtonId.FormatTableOfContents,
        labelKey: 'tocFormat',
        group: ToolbarGroupId.TableOfContents,
      },
    ],
  },
  {
    id: ToolbarGroupId.Page,
    labelKey: 'ribbonGroup_page',
    buttons: [
      { id: ToolbarButtonId.PageSize, labelKey: 'layoutPageSize', group: ToolbarGroupId.Page },
      { id: ToolbarButtonId.PageOrientation, labelKey: 'layoutOrientation', group: ToolbarGroupId.Page },
      { id: ToolbarButtonId.PageMargins, labelKey: 'layoutMargins', group: ToolbarGroupId.Page },
    ],
  },
  {
    id: ToolbarGroupId.PageFlow,
    labelKey: 'ribbonGroup_pageFlow',
    buttons: [
      { id: ToolbarButtonId.PageColumns, labelKey: 'columns', group: ToolbarGroupId.PageFlow },
      { id: ToolbarButtonId.PageBreaks, labelKey: 'layoutBreaks', group: ToolbarGroupId.PageFlow },
    ],
  },
  {
    id: ToolbarGroupId.PageDisplay,
    labelKey: 'ribbonGroup_pageDisplay',
    buttons: [
      { id: ToolbarButtonId.PagedEditing, labelKey: 'layoutEditOnPages', group: ToolbarGroupId.PageDisplay },
      { id: ToolbarButtonId.PagePreview, labelKey: 'layoutPagePreview', group: ToolbarGroupId.PageDisplay },
      { id: ToolbarButtonId.PageHeaderFooter, labelKey: 'layoutPageBands', group: ToolbarGroupId.PageDisplay },
    ],
  },
  {
    id: ToolbarGroupId.Toolbar,
    labelKey: 'ribbonGroup_toolbar',
    buttons: [{ id: ToolbarButtonId.CustomizeToolbar, labelKey: 'ribbonCustomize', group: ToolbarGroupId.Toolbar }],
  },
]

/**
 * Office-ribbon "super groups": the top-level tabs that each contain a set of the
 * segmented groups above. Only the active super group's groups render at once, so
 * the toolbar fits without horizontal scrolling unless a single tab is very tight.
 */
export enum ToolbarSuperGroupId {
  Home = 'home',
  Insert = 'insert',
  Checklist = 'checklistTab',
  Review = 'review',
  Layout = 'layout',
  AI = 'aiTab',
  Tools = 'tools',
}

export type ToolbarSuperGroupDescriptor = {
  id: ToolbarSuperGroupId
  labelKey: RibbonLabelKey
  /** The segmented groups (by id) shown when this tab is active, in order. */
  groups: ToolbarGroupId[]
}

/**
 * Default tab → groups mapping. Any group not listed here is appended to the
 * first (Home) tab so nothing can ever be orphaned/hidden.
 */
export const DEFAULT_SUPER_GROUPS: ToolbarSuperGroupDescriptor[] = [
  {
    id: ToolbarSuperGroupId.Home,
    labelKey: 'ribbonTab_home',
    groups: [
      ToolbarGroupId.Clipboard,
      ToolbarGroupId.History,
      ToolbarGroupId.BlockStyle,
      ToolbarGroupId.ColorFont,
      ToolbarGroupId.ParagraphList,
      ToolbarGroupId.Diagram,
    ],
  },
  { id: ToolbarSuperGroupId.Insert, labelKey: 'ribbonTab_insert', groups: [ToolbarGroupId.Insert] },
  { id: ToolbarSuperGroupId.Review, labelKey: 'ribbonTab_review', groups: [ToolbarGroupId.TableOfContents] },
  { id: ToolbarSuperGroupId.Checklist, labelKey: 'ribbonTab_checklistTab', groups: [ToolbarGroupId.Checklist] },
  {
    id: ToolbarSuperGroupId.Layout,
    labelKey: 'ribbonTab_layout',
    groups: [ToolbarGroupId.Page, ToolbarGroupId.PageFlow, ToolbarGroupId.PageDisplay],
  },
  { id: ToolbarSuperGroupId.AI, labelKey: 'ribbonTab_ai', groups: [ToolbarGroupId.AI] },
  {
    id: ToolbarSuperGroupId.Tools,
    labelKey: 'ribbonTab_tools',
    groups: [ToolbarGroupId.Find, ToolbarGroupId.Selection, ToolbarGroupId.FormatPainter, ToolbarGroupId.Toolbar],
  },
]

/**
 * Partition the resolved (ordered, filtered) groups into their super-group tabs,
 * dropping empty tabs. Groups not assigned to any tab are appended to the first
 * tab. Pure — safe to call in render.
 */
export function groupsBySuperGroup<T extends { id: ToolbarGroupId | string }>(
  groups: T[],
): { id: ToolbarSuperGroupId; labelKey: RibbonLabelKey; groups: T[] }[] {
  const byId = new Map(groups.map((group) => [group.id as string, group]))
  const assigned = new Set<string>()

  const tabs = DEFAULT_SUPER_GROUPS.map((superGroup) => {
    const tabGroups: T[] = []
    for (const groupId of superGroup.groups) {
      const group = byId.get(groupId)
      if (group) {
        tabGroups.push(group)
        assigned.add(groupId)
      }
    }
    return { id: superGroup.id, labelKey: superGroup.labelKey, groups: tabGroups }
  })

  // Append any unmapped groups to the first tab so they remain reachable.
  const leftovers = groups.filter((group) => !assigned.has(group.id as string))
  if (leftovers.length > 0 && tabs.length > 0) {
    tabs[0].groups.push(...leftovers)
  }

  return tabs.filter((tab) => tab.groups.length > 0)
}

/**
 * Persisted shape. `groupOrder` is a list of group ids (any not listed fall back
 * to their default position, appended in default order). `hiddenButtonIds` lists
 * buttons the user has turned off. Empty arrays == full default set (no-op).
 *
 * Kept as plain `string[]` to structurally match the `SuperToolbarConfig` local
 * pref declared in @standardnotes/services (which can't import these web-side
 * enums). Values are always one of the `ToolbarGroupId` / `ToolbarButtonId`
 * string literals; `normalizeToolbarConfig` guarantees that at runtime.
 */
export type SuperToolbarConfig = {
  groupOrder: string[]
  hiddenButtonIds: string[]
  /**
   * Per-group ordered button ids. A group key maps to the order its buttons
   * should appear in; ids not listed fall back to their default position
   * (appended in default order). Unknown groups/buttons are dropped.
   */
  buttonOrder?: Record<string, string[]>
  /** Per-group number of rows the buttons may wrap onto (clamped 1–3). */
  groupRows?: Record<string, number>
  /**
   * When true, the toolbar stays on a single line with horizontal scroll
   * (legacy behavior). Default/undefined == wrap onto multiple lines.
   */
  horizontalScroll?: boolean
}

export const DEFAULT_SUPER_TOOLBAR_CONFIG: SuperToolbarConfig = {
  groupOrder: [],
  hiddenButtonIds: [],
}

const ALL_GROUP_IDS = new Set<string>(DEFAULT_TOOLBAR_GROUPS.map((g) => g.id))
const ALL_BUTTON_IDS = new Set<string>(DEFAULT_TOOLBAR_GROUPS.flatMap((g) => g.buttons.map((b) => b.id)))
/** group id -> set of button ids that legitimately belong to that group. */
const BUTTON_IDS_BY_GROUP = new Map<string, Set<string>>(
  DEFAULT_TOOLBAR_GROUPS.map((g) => [g.id, new Set<string>(g.buttons.map((b) => b.id))]),
)

const clampRows = (value: number): number => Math.min(MAX_GROUP_ROWS, Math.max(MIN_GROUP_ROWS, Math.round(value)))

/**
 * Coerce an arbitrary (possibly malformed / partially-known) persisted value
 * into a safe SuperToolbarConfig. Unknown ids are dropped; missing fields fall
 * back to default. Never throws.
 */
export function normalizeToolbarConfig(raw: unknown): SuperToolbarConfig {
  if (!raw || typeof raw !== 'object') {
    return DEFAULT_SUPER_TOOLBAR_CONFIG
  }

  const candidate = raw as Partial<Record<keyof SuperToolbarConfig, unknown>>

  const groupOrder = Array.isArray(candidate.groupOrder)
    ? (candidate.groupOrder.filter(
        (id, index, arr) => typeof id === 'string' && ALL_GROUP_IDS.has(id) && arr.indexOf(id) === index,
      ) as ToolbarGroupId[])
    : []

  const hiddenButtonIds = Array.isArray(candidate.hiddenButtonIds)
    ? (candidate.hiddenButtonIds.filter(
        (id, index, arr) => typeof id === 'string' && ALL_BUTTON_IDS.has(id) && arr.indexOf(id) === index,
      ) as ToolbarButtonId[])
    : []

  const result: SuperToolbarConfig = { groupOrder, hiddenButtonIds }

  // buttonOrder: keep only known groups, and within each only that group's own
  // (unique) button ids. Empty / fully-invalid maps are dropped so the default
  // config stays a literal `{ groupOrder: [], hiddenButtonIds: [] }`.
  if (candidate.buttonOrder && typeof candidate.buttonOrder === 'object' && !Array.isArray(candidate.buttonOrder)) {
    const cleaned: Record<string, string[]> = {}
    const orders = candidate.buttonOrder as Record<string, unknown>
    for (const groupId of BUTTON_IDS_BY_GROUP.keys()) {
      // The former Page group held every Layout command. Its saved order still
      // applies within each new group until that group gets its own order.
      const ids =
        orders[groupId] ??
        (groupId === ToolbarGroupId.PageFlow || groupId === ToolbarGroupId.PageDisplay
          ? orders[ToolbarGroupId.Page]
          : undefined)
      const validIds = BUTTON_IDS_BY_GROUP.get(groupId)
      if (!validIds || !Array.isArray(ids)) {
        continue
      }
      const order = ids.filter(
        (id, index, arr) => typeof id === 'string' && validIds.has(id) && arr.indexOf(id) === index,
      ) as string[]
      if (order.length > 0) {
        cleaned[groupId] = order
      }
    }
    if (Object.keys(cleaned).length > 0) {
      result.buttonOrder = cleaned
    }
  }

  // groupRows: keep only known groups with a finite, clamped (1–3) row count
  // that differs from the default (DEFAULT_GROUP_ROWS), so a default config is a
  // literal no-op.
  if (candidate.groupRows && typeof candidate.groupRows === 'object' && !Array.isArray(candidate.groupRows)) {
    const cleaned: Record<string, number> = {}
    for (const [groupId, rows] of Object.entries(candidate.groupRows as Record<string, unknown>)) {
      if (!ALL_GROUP_IDS.has(groupId) || typeof rows !== 'number' || !Number.isFinite(rows)) {
        continue
      }
      const clamped = clampRows(rows)
      if (clamped !== defaultGroupRows(groupId)) {
        cleaned[groupId] = clamped
      }
    }
    if (Object.keys(cleaned).length > 0) {
      result.groupRows = cleaned
    }
  }

  // horizontalScroll: only retained when explicitly true (false == default).
  if (candidate.horizontalScroll === true) {
    result.horizontalScroll = true
  }

  return result
}

/**
 * Apply a (already-normalized OR raw) config to the default group list,
 * producing the ordered, filtered groups to render. Groups left empty after
 * hiding their buttons are dropped so no dangling separators remain.
 *
 * Guarantees: a default/empty config returns the full default set in default
 * order (deep-equal to DEFAULT_TOOLBAR_GROUPS); malformed input falls back to
 * default; never mutates DEFAULT_TOOLBAR_GROUPS.
 */
export function applyToolbarConfig(
  rawConfig: unknown,
  groups: ToolbarGroupDescriptor[] = DEFAULT_TOOLBAR_GROUPS,
): ToolbarGroupDescriptor[] {
  const config = normalizeToolbarConfig(rawConfig)
  const hidden = new Set<string>(config.hiddenButtonIds)

  const byId = new Map(groups.map((g) => [g.id, g]))

  // Ordered group list: explicit order first, then any remaining default groups
  // in their default order.
  const orderedGroupIds: ToolbarGroupId[] = []
  const seen = new Set<string>()
  for (const rawId of config.groupOrder) {
    // normalizeToolbarConfig already dropped unknown ids, so this cast is safe.
    const id = rawId as ToolbarGroupId
    if (byId.has(id) && !seen.has(id)) {
      orderedGroupIds.push(id)
      seen.add(id)
    }
  }
  for (const group of groups) {
    if (!seen.has(group.id)) {
      orderedGroupIds.push(group.id)
      seen.add(group.id)
    }
  }

  const result: ToolbarGroupDescriptor[] = []
  for (const groupId of orderedGroupIds) {
    const group = byId.get(groupId)
    if (!group) {
      continue
    }

    // Apply per-group button ordering (explicit ids first, remaining defaults
    // appended in default order), then drop hidden buttons.
    let buttons = group.buttons
    const order = config.buttonOrder?.[groupId]
    if (order && order.length > 0) {
      const buttonById = new Map(group.buttons.map((b) => [b.id as string, b]))
      const ordered: typeof group.buttons = []
      const placed = new Set<string>()
      for (const id of order) {
        const btn = buttonById.get(id)
        if (btn && !placed.has(id)) {
          ordered.push(btn)
          placed.add(id)
        }
      }
      for (const btn of group.buttons) {
        if (!placed.has(btn.id)) {
          ordered.push(btn)
          placed.add(btn.id)
        }
      }
      buttons = ordered
    }

    buttons = buttons.filter((b) => !hidden.has(b.id))
    if (buttons.length === 0) {
      continue
    }

    // Only attach `rows` when the user overrode it, so a default config stays
    // deep-equal to DEFAULT_TOOLBAR_GROUPS (no stray `rows` key).
    const rows = config.groupRows?.[groupId]
    if (rows != null && rows !== defaultGroupRows(groupId)) {
      result.push({ ...group, buttons, rows })
    } else {
      result.push({ ...group, buttons })
    }
  }

  return result
}
