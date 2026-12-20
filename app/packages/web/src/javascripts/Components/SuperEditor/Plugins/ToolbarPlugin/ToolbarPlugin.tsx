import InsertGallery from './InsertGallery'
import { insertSheet } from '../Blocks/Dataview'
import ToolbarButton from './ToolbarButton'
import editorLabels from '@/Internationalization/Resources/en/editor'
import { recurringSubtasksEnabled } from '@/View/editorBehavior'
import { $insertTableColumnOnPhysicalSide } from '../TableCellActionMenuPlugin/tableDirection'
import './Ribbon.scss'
import { ChartExportActions } from '../../Lexical/Nodes/ChartExportActions'
import { useObjectRibbon } from '../../Lexical/Nodes/ObjectRibbon'
import TableOfContentsFormatButton from './TableOfContentsFormatButton'
import TableOfContentsRibbon from './TableOfContentsRibbon'
import ViewRibbon from '../../View/ViewRibbon'
import { FormRibbon } from '../../Form/FormRibbon'
import { useSelectedTableOfContents } from './useSelectedTableOfContents'
import { ReviewTools } from './ReviewTools'
import type { TrackedChangesControls } from '../../Review/useTrackedChanges'
import { TableOfContentsBlock } from '../Blocks/TableOfContents'
import Icon from '@/Components/Icon/Icon'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import useModal, { editorModalTitle } from '../../Lexical/Hooks/useModal'
import { InsertTableDialog } from '../TablePlugin'
import { getSelectedNode } from '../../Lexical/Utils/getSelectedNode'
import {
  $getSelection,
  $isRangeSelection,
  $setSelection,
  CAN_REDO_COMMAND,
  CAN_UNDO_COMMAND,
  COMMAND_PRIORITY_CRITICAL,
  COMMAND_PRIORITY_NORMAL,
  FORMAT_TEXT_COMMAND,
  HISTORY_PUSH_TAG,
  KEY_MODIFIER_COMMAND,
  REDO_COMMAND,
  SELECTION_CHANGE_COMMAND,
  UNDO_COMMAND,
  createCommand,
  $isRootOrShadowRoot,
  ElementFormatType,
  $isElementNode,
  COMMAND_PRIORITY_LOW,
  $createParagraphNode,
  $isTextNode,
  $getNodeByKey,
  $isParagraphNode,
  TextNode,
  BaseSelection,
  RangeSelection,
  type LexicalEditor,
  $isNodeSelection,
} from 'lexical'
import {
  mergeRegister,
  $findMatchingParent,
  $getNearestNodeOfType,
  $getNearestBlockElementAncestorOrThrow,
  $insertNodeToNearestRoot,
} from '@lexical/utils'
import { $isLinkNode, TOGGLE_LINK_COMMAND, LinkNode } from '@lexical/link'
import {
  $isListNode,
  ListNode,
  INSERT_ORDERED_LIST_COMMAND,
  INSERT_UNORDERED_LIST_COMMAND,
  REMOVE_LIST_COMMAND,
} from '@lexical/list'
import { $isHeadingNode, $isQuoteNode } from '@lexical/rich-text'
import { $patchStyleText, $getSelectionStyleValueForProperty, $setBlocksType } from '@lexical/selection'
import { $createCodeNode, $isCodeNode } from '@lexical/code'
import { Fragment, ReactNode, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { CenterAlignBlock, JustifyAlignBlock, LeftAlignBlock, RightAlignBlock } from '../Blocks/Alignment'
import { BulletedListBlock, ChecklistBlock, NumberedListBlock } from '../Blocks/List'
import { CodeBlock } from '../Blocks/Code'
import { H1Block, H2Block, H3Block } from '../Blocks/Headings'
import { IndentBlock, OutdentBlock } from '../Blocks/IndentOutdent'
import { ParagraphBlock } from '../Blocks/Paragraph'
import { QuoteBlock } from '../Blocks/Quote'
import { MutuallyExclusiveMediaQueryBreakpoints, useMediaQuery } from '@/Hooks/useMediaQuery'
import { LocalPrefKey, PrefKey, SNNote, SuperToolbarIconSize, classNames } from '@standardrednotes/snjs'
import { SUPER_TOGGLE_TOOLBAR } from '@standardrednotes/ui-services'
import {
  OPEN_SUPER_SEARCH_COMMAND,
  OPEN_SUPER_SEARCH_REPLACE_COMMAND,
  SUPER_SEARCH_GO_TO_NEXT_COMMAND,
} from '../SearchPlugin/searchCommands'
import { useApplication } from '@/Components/ApplicationProvider'
import { InsertRemoteImageDialog } from '../RemoteImagePlugin/RemoteImagePlugin'
import SymbolPickerDialog from '../SymbolPicker/SymbolPickerDialog'
import { copyTextToClipboard } from '@/Utils/copyTextToClipboard'
import { normalizeDecimalDigits } from '@/Utils/normalizeDecimalDigits'
import { OPEN_EQUATION_EDITOR_COMMAND } from '../../Lexical/Nodes/EquationView'
import { $convertEquation, EquationEditorDialog, readEquation, useSelectedEquation } from './EquationTools'
import StyledTooltip from '@/Components/StyledTooltip/StyledTooltip'
import { Toolbar, useToolbarStore } from '@ariakit/react'
import { URL_REGEX } from '@/Constants/Constants'
import Popover from '@/Components/Popover/Popover'
import { TableOfContentsPlugin } from '@lexical/react/LexicalTableOfContentsPlugin'
import Menu from '@/Components/Menu/Menu'
import MenuItem, { MenuItemProps } from '@/Components/Menu/MenuItem'
import { debounce, remToPx } from '@/Utils'
import LinkEditor, { $isLinkTextNode } from './LinkEditor'
import { LINE_DEDUPE_MODES, LINE_SORT_MODES, LineOperation } from './LineOperations'
import { $applyLineTransform, $transformSelectedLines } from './LineTransform'
import { multiKeySort, MultiKeySortOptions } from './LineSortMultiKey'
import MultiKeySortDialog from './MultiKeySortDialog'
import { $applyFontSizeToSelection, clampFontSize, FONT_SIZE_PRESETS, FONT_SIZE_STEP, parseFontSize } from './FontSize'
import { getSuperHistoryStore, HISTORY_DROPDOWN_LIMIT } from '../HistoryPlugin/SuperHistory'
import MenuItemSeparator from '@/Components/Menu/MenuItemSeparator'
import { useStateRef } from '@/Hooks/useStateRef'
import { getDOMRangeRect } from '../../Lexical/Utils/getDOMRangeRect'
import { getPositionedPopoverStyles } from '@/Components/Popover/GetPositionedPopoverStyles'
import usePreference, { useLocalPreference } from '@/Hooks/usePreference'
import { ownSuperEditorElement, superEditorPortalTarget } from '../../ownSuperEditorElements'
import { $isDecoratorBlockNode } from '@lexical/react/LexicalDecoratorBlockNode'
import LinkViewer from './LinkViewer'
import { OPEN_FILE_UPLOAD_MODAL_COMMAND } from '../EncryptedFilePlugin/FilePlugin'
import { CREATE_NOTE_FROM_SELECTION_COMMAND } from '../NoteFromSelectionPlugin'
import { AppPaneId } from '@/Components/Panes/AppPaneMetadata'
import { focusAssistantWindowIfOpen } from '@/Assistant/assistantWindow'
import SelectionTools from './SelectionTools'
import AssistantChangesToolbar from './AssistantChangesToolbar'
import {
  getChecklistAutoMoveEnabled,
  setChecklistAutoMoveEnabled,
  subscribeChecklistAutoMove,
} from '../CheckListAutoMovePlugin/autoMoveSetting'
import {
  CUSTOM_MARGIN_ID,
  HEADER_FOOTER_ALIGNS,
  HEADER_FOOTER_FONTS,
  HeaderFooter,
  HeaderFooterAlign,
  HeaderFooterFontId,
  MARGIN_PRESETS,
  MAX_HF_FONT_PT,
  MAX_PAGE_START,
  MIN_HF_FONT_PT,
  NavigationSettings,
  NoteLayout,
  regionalPageSizeOptions,
  PageNumberFormat,
  loadNoteLayout,
  CUSTOM_PAGE_SIZE_ID,
  NOTE_LAYOUT_SETTINGS_CHANGED_EVENT,
  normalizeNoteLayout,
  resetNoteLayout,
  resolvePageSize,
  saveNoteLayout,
} from '../../Layout/layoutSettings'
import { $createPageBreakNode, PAGE_BREAK_KINDS, type PageBreakKind } from '../../Lexical/Nodes/PageBreakNode'
import {
  CustomPageMarginFields,
  CustomPageSizeFields,
  NotePageLayoutSettings,
  PageColumnFields,
  pageNumberFormatSample,
} from '../../Layout/PageLayoutFields'
import LayoutRibbonButton from './LayoutRibbonButton'
import { ManagePageBreaks } from '../../Layout/ManagePageBreaks'
import { $reorderCheckList } from '../CheckListAutoMovePlugin/reorderCheckList'
import { $getOwningCheckList, $uncheckAllInList } from '../CheckListAutoMovePlugin/bulkUncheck'
import {
  $getSelectedCheckLists,
  $selectionHasChecklistItems,
  $setCheckedForAllInSelectedLists,
  $setCheckedForSelection,
} from '../../Checklist/ChecklistBulkCompletion'
import {
  applyToolbarConfig,
  groupsBySuperGroup,
  isLayoutSentinel,
  type RibbonLabelKey,
  ToolbarButtonId,
  ToolbarGroupId,
} from './ToolbarConfig'
import { selectNoteContents } from '../NoteSelectionPlugin'
import { READONLY_TOOLBAR_BUTTONS, readonlyToolbarGroups } from './readonlyTools'
import { useLexicalEditable } from '@lexical/react/useLexicalEditable'
import {
  findFontByCss,
  filterFonts,
  groupFontsByCategory,
  type FontCategory,
  type FontDefinition,
} from '../../fonts/fontCatalog'
import CustomizeToolbarDialog from './CustomizeToolbarDialog'
import { NavigationLayoutSubsection, applyNavigationPatch } from './NavigationLayoutSubsection'
import { ScreenNavigationControls } from '../../Layout/ScreenNavigationControls'
import { ChecklistSubsection } from './ChecklistSubsection'
import { ChecklistPanel } from '../../Checklist/ChecklistPanel'
import { InsertChecklistTotalButton } from '../../Checklist/ChecklistTotalsPlugin'
import { useEditorControlsState } from '../../EditorControlsContext'
import { resolveChecklistBackfillSettings } from '../../Checklist/checklistBackfill'
import {
  $generateMissedChecklistOccurrences,
  readChecklistBackfillSettings,
  CHECKLIST_AUTO_GENERATE_RECURRENCES_PREF,
  CHECKLIST_GENERATE_CAP_PREF,
  EMPTY_CHECKLIST_GENERATION_RESULT,
  type ChecklistGenerationResult,
} from '../../Checklist/checklistGeneration'
import { BlockCatalogContext, buildInsertSections, getFullBlockCatalog, InsertSectionId } from '../Blocks/blockCatalog'
import { translateBlockName } from '../Blocks/blockCatalogCopy'
// Standard Red Notes: the Diagram group's Mermaid button runs the SAME insertion
// path as the Insert-tab catalog entry and the slash picker, rather than a second
// mechanism — `MermaidBlock.onSelect` is the one way a Mermaid node is created.
import { MermaidBlock } from '../Blocks/Mermaid'
// Standard Red Notes: the dedicated "Mermaid" contextual section — since t119 the
// ONLY surface that configures a diagram. It drives the node's own setters and
// mounts MermaidSettingsPanel, which the chart container no longer does: the user
// asked not to be offered the same controls twice. See MermaidSettings.ts.
import { $isMermaidNode, type MermaidNode } from '../../Lexical/Nodes/MermaidNode'
import {
  MermaidSettingsPanel,
  type MermaidSettingsPanelProps,
  mermaidSettingsControls,
} from '../../Lexical/Nodes/MermaidSettingsPanel'
// Standard Red Notes: the Customise panel — presets, mermaid's eleven themes, the
// hand-drawn look, text size, spacing, line style. It writes into the diagram's own
// text, and keeps its own state: see the note on MERMAID_RIBBON_GROUPS.
import { MermaidCustomisePanel, type MermaidStyleEdit } from '../../Lexical/Nodes/MermaidCustomisePanel'
import { type MermaidConfigRefusal } from '../../Lexical/Nodes/MermaidSourceConfig'
import {
  DEFAULT_MERMAID_SETTINGS,
  DEFAULT_MERMAID_VIEW_MODE,
  MermaidSettings,
  MermaidViewMode,
} from '../../Lexical/Nodes/MermaidSettings'
import DictationButton from '@/Components/AudioRecorder/DictationButton'
import {
  $deleteTableColumnAtSelection,
  $deleteTableRowAtSelection,
  $getTableCellNodeFromLexicalNode,
  $getTableColumnIndexFromTableCellNode,
  $getTableNodeFromLexicalNodeOrThrow,
  $getTableRowIndexFromTableCellNode,
  $insertTableRowAtSelection,
  $isTableCellNode,
  $isTableNode,
  $isTableRowNode,
  TableCellHeaderStates,
} from '@lexical/table'
import {
  ContextualWidget,
  ContextualWidgetKind,
  DECORATOR_BLOCK_LABEL_KEYS,
  isDecoratorBlockType,
  isImageNodeType,
  resolveContextualWidget,
} from './ContextualToolbar'
import BlockZoomOverlay from './BlockZoomOverlay'
import {
  SUPER_TOOLBAR_AUTO_HIDE_PREF_KEY,
  isSuperToolbarAutoHideActive,
  normalizeSuperToolbarAutoHide,
} from './ToolbarAutoHidePreference'
import { useToolbarAutoHide } from './useToolbarAutoHide'
import { FORMAT_PAINTER_TOGGLE, useFormatPainter } from '../FormatPainterPlugin'
import { useFormattingMarks } from '../FormattingMarksPlugin/FormattingMarksPlugin'
import {
  pasteWithoutFormatting,
  pasteSafe,
  pasteKeepOrigin,
  pasteMergeFormatting,
  pasteAsImage,
  copyWithoutFormatting,
  copyTextOnly,
  copyImagesOnly,
  cutWithoutFormatting,
  cutTextOnly,
  cutImagesOnly,
} from './clipboardActions'
import {
  LINE_HEIGHT_PRESETS,
  SPACING_PRESETS,
  INDENT_STEP,
  TEXT_SHADING_PRESETS,
  $setLineHeight,
  $setBlockDirection,
  $setSpaceBefore,
  $setSpaceAfter,
  $setIndent,
  $setIndentRight,
  $setFirstLineIndent,
  $setTextShading,
} from './blockFormatting'
import {
  BULLET_STYLES,
  NUMBER_STYLES,
  listStylePresetLabel,
  $setListStyle,
  $setCustomListStyle,
  $getCustomListGlyph,
  $getListNodeFromSelection,
  sanitizeCustomGlyph,
  $setMultilevelListStyle,
  $getMultilevelListStyle,
  $getTopListNodeFromSelection,
  MultilevelStyleMap,
  ListStylePreset,
} from './listStyle'
import { useTranslation } from 'react-i18next'
import BlockStyleGalleryBar from './BlockStyleGallery'
import InsertSectionsBar from './InsertSectionsBar'
import InsertImagesButton from './InsertImagesButton'
import InsertAccordionButton from './InsertAccordionButton'
import TypographyStyleEditorModal from './TypographyStyleEditorModal'
import {
  GalleryBlockDescriptor,
  GALLERY_LEADING_INDICATOR_WIDTH,
  GALLERY_SQUARE_GAP,
  GALLERY_SQUARE_WIDTH,
  applyTypographyBlockToSelection,
  orderGalleryBlocks,
  resolveActiveGalleryKey,
} from './typographyGallery'
import { resolveActiveTypographyProfile } from '@/Utils/typographyProfiles'
import { printActiveNote } from '@/Components/NoteView/Print/PrintNote'

const TOGGLE_LINK_AND_EDIT_COMMAND = createCommand<string | null>('TOGGLE_LINK_AND_EDIT_COMMAND')

const blockTypeToLabelKey = {
  bullet: 'bulletedList',
  check: 'checkList',
  code: 'codeBlock',
  h1: 'contextHeadingNumber',
  h2: 'contextHeadingNumber',
  h3: 'contextHeadingNumber',
  h4: 'contextHeadingNumber',
  h5: 'contextHeadingNumber',
  h6: 'contextHeadingNumber',
  number: 'numberedList',
  paragraph: 'normal',
  quote: 'quote',
}

const blockTypeToIconName = {
  bullet: 'list-bulleted',
  check: 'list-check',
  code: 'code',
  h1: 'h1',
  h2: 'h2',
  h3: 'h3',
  h4: 'h4',
  h5: 'h5',
  h6: 'h6',
  number: 'list-numbered',
  paragraph: 'paragraph',
  quote: 'quote',
}

const COLOR_PRESETS = [
  { value: '#000000', label: 'editorColorBlack' },
  { value: '#5b5b5b', label: 'notes:paletteGray' },
  { value: '#e11d48', label: 'notes:paletteRed' },
  { value: '#ea580c', label: 'notes:paletteOrange' },
  { value: '#ca8a04', label: 'notes:paletteYellow' },
  { value: '#16a34a', label: 'notes:paletteGreen' },
  { value: '#0891b2', label: 'editorColorCyan' },
  { value: '#2563eb', label: 'notes:paletteBlue' },
  { value: '#7c3aed', label: 'notes:palettePurple' },
  { value: '#db2777', label: 'notes:palettePink' },
] as const

const TEXT_SHADING_COLOR_LABELS = {
  '#fff3a3': 'notes:paletteYellow',
  '#c2f5c2': 'notes:paletteGreen',
  '#bfe3ff': 'notes:paletteBlue',
  '#ffd1dc': 'notes:palettePink',
  '#e4d4ff': 'notes:palettePurple',
} as const satisfies Record<NonNullable<(typeof TEXT_SHADING_PRESETS)[number]>, string>

const fontCategoryKeys = {
  System: 'fontPickerSystem',
  'Sans-serif': 'fontPickerSans',
  Serif: 'fontPickerSerif',
  Monospace: 'fontPickerMonospace',
  Handwriting: 'fontPickerHandwriting',
} as const satisfies Record<FontCategory, string>

/** Diagonal "no color" slash used by the Auto text-color chip. */
const AUTO_COLOR_CHIP_STYLE = {
  backgroundImage: 'linear-gradient(to top right, transparent calc(50% - 1px), #dc2626, transparent calc(50% + 1px))',
}

/**
 * Standard Red Notes: CSS length applied to `--super-toolbar-icon-size` for each
 * SuperToolbarIconSize enum value. `Small` (the default) is a modest step down
 * from the previous 1rem/16px desktop default; `Medium` restores it and `Large`
 * makes the toolbar icons noticeably bigger. The button padding stays unchanged
 * so tap targets remain usable at every size.
 */
const SUPER_TOOLBAR_ICON_SIZES: Record<SuperToolbarIconSize, string> = {
  [SuperToolbarIconSize.Small]: '0.875rem',
  [SuperToolbarIconSize.Medium]: '1rem',
  [SuperToolbarIconSize.Large]: '1.25rem',
}

/**
 * Split a group's buttons into up to `rows` near-equal, top-heavy rows so a
 * button-heavy group renders as a compact 2–3 row block. `rows === 1` (or fewer
 * buttons than rows) collapses to a single row, preserving the prior behavior.
 */
function splitIntoRows<T>(items: T[], rows: number): T[][] {
  const rowCount = Math.max(1, Math.min(rows, items.length || 1))
  if (rowCount <= 1) {
    return [items]
  }
  const perRow = Math.ceil(items.length / rowCount)
  const result: T[][] = []
  for (let i = 0; i < items.length; i += perRow) {
    result.push(items.slice(i, i + perRow))
  }
  return result
}

const BLOCK_CATEGORY_I18N_KEYS: Record<string, string> = {
  Basic: 'blockCategoryBasic',
  Lists: 'blockCategoryLists',
  Media: 'blockCategoryMedia',
  'Data & tables': 'blockCategoryDataTables',
  'Diagrams & charts': 'blockCategoryDiagramsCharts',
  Finance: 'blockCategoryFinance',
  Embeds: 'blockCategoryEmbeds',
  Advanced: 'blockCategoryAdvanced',
}

const translateBlockCategory = (category: string, t: (key: string) => string): string => {
  const key = BLOCK_CATEGORY_I18N_KEYS[category]
  return key ? t(key) : category
}

/** Gallery labels reuse the slash picker categories. Embeds and Advanced have separate menus. */
const INSERT_SECTION_CAPTION_CATEGORY: Record<Exclude<InsertSectionId, 'others'>, string> = {
  basic: 'Basic',
  lists: 'Lists',
  media: 'Media',
  dataTables: 'Data & tables',
  diagramsCharts: 'Diagrams & charts',
  finance: 'Finance',
}

const toCamelCase = (text: string): string => {
  const words = text.split(/[^a-zA-Z0-9]+/).filter((word) => word.length > 0)
  return words
    .map((word, index) => {
      return index === 0 ? word.toLowerCase() : word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()
    })
    .join('')
}

const ToolbarSeparator = () => (
  <div aria-hidden className="bg-border mx-1 my-1 h-6 w-px flex-shrink-0 self-center" role="separator" />
)

const HOME_PRIMARY_BUTTON_IDS = [
  ToolbarButtonId.Undo,
  ToolbarButtonId.Redo,
  ToolbarButtonId.Print,
  ToolbarButtonId.Cut,
  ToolbarButtonId.Copy,
  ToolbarButtonId.Paste,
] as const

const TOOLBAR_UTILITY_GROUP_IDS: ReadonlySet<ToolbarGroupId> = new Set([
  ToolbarGroupId.Clipboard,
  ToolbarGroupId.History,
])

interface ToolbarMenuItemProps extends Omit<MenuItemProps, 'children'> {
  name: string
  iconName: string
  active?: boolean
}

const ToolbarMenuItem = ({ name, iconName, active, onClick, ...props }: ToolbarMenuItemProps) => {
  return (
    <MenuItem
      className={classNames('overflow-hidden md:py-2', active ? '!bg-info !text-info-contrast' : 'hover:bg-contrast')}
      onClick={onClick}
      onMouseDown={(e) => e.preventDefault()}
      {...props}
    >
      <Icon type={iconName} className="me-2.5 -mt-px flex-shrink-0" />
      <span className="overflow-hidden text-ellipsis whitespace-nowrap">{name}</span>
      {active && <Icon type="check" className="ms-auto" />}
    </MenuItem>
  )
}

/**
 * A single marker preset cell in the bullet/number split-button dropdowns:
 * a glyph preview over its label, styled like the other toolbar swatches.
 */
const ListMarkerSwatch = ({
  preset,
  label,
  onClick,
}: {
  preset: ListStylePreset
  label: string
  onClick: () => void
}) => (
  <button
    type="button"
    title={label}
    className="border-border hover:bg-contrast flex flex-col items-center gap-0.5 rounded border px-1 py-1.5"
    onClick={onClick}
    onMouseDown={(e) => e.preventDefault()}
  >
    <span className="text-base leading-none">{preset.preview}</span>
    <span className="text-passive-1 max-w-full overflow-hidden text-[0.65rem] leading-none text-ellipsis whitespace-nowrap">
      {label}
    </span>
  </button>
)

// Pseudo-tab id for the element-specific (contextual) ribbon tab.
const CONTEXTUAL_TAB_ID = 'contextual'

/**
 * Standard Red Notes (t121) — which of `mermaidSettingsControls`' clusters the
 * Mermaid section shows INLINE, as its own captioned segment, in the order they
 * appear on the ribbon. Keys only: the cluster, its caption and its write rule
 * all still come from that one shared list, so this cannot fork a control.
 *
 * It is not "the controls that exist" — the settings popover mounts the whole
 * list and is the reachability guarantee — it is "the controls that are a
 * top-level choice", i.e. worth a click rather than two.
 *
 * BUILD is here because the user reported that building a diagram visually was
 * missing from the editor bar. It is the only cluster that writes the diagram's
 * SOURCE rather than its appearance, and it is the most top-level choice of all:
 * a chart with no nodes cannot be themed or fitted into anything.
 *
 * THEME and BACKGROUND are here because the user reported the section as
 * "missing the theming": both were popover-only, which read as the controls not
 * existing at all now that the chart's own bar is gone (t119). They are the
 * diagram's appearance, chosen as often as its fit, and a diagram whose theme
 * fights the app theme is the thing you notice first. What deliberately stays
 * condensed is the genuinely advanced half: maximum height, pan & zoom and the
 * width strip.
 *
 * CUSTOMISE is here because "fully customise a diagram" was the request, and a
 * door two clicks down inside the settings popover is a door nobody finds. The
 * segment is one button; the panel it opens is a popover of its own. That panel
 * holds ALL of its own state — where a slider is while it is dragged, which
 * refusal it is showing. Nothing about it is `useState` in this component
 * except whether it is open: a state change here re-renders the whole toolbar,
 * which once made a single hover take most of a second.
 */
const MERMAID_RIBBON_GROUPS = [
  { caption: 'mermaidUiView', keys: ['source', 'fit', 'alignment'] },
  { caption: 'mermaidUiBuild', keys: ['builder'] },
  { caption: 'mermaidUiAppearance', keys: ['theme', 'background', 'customise'] },
] as const

/** Keep the command footprint. Replacing the subtree on permission loss also closes its open portals. */
function RibbonCommands({ disabled, children }: { disabled: boolean; children: ReactNode }) {
  if (!disabled) {
    return <>{children}</>
  }
  return (
    <fieldset
      disabled
      aria-disabled="true"
      className="contents [&>*]:opacity-45"
      onClickCapture={(event) => {
        event.preventDefault()
        event.stopPropagation()
      }}
      onSubmitCapture={(event) => {
        event.preventDefault()
        event.stopPropagation()
      }}
    >
      {children}
    </fieldset>
  )
}

const ToolbarPlugin = ({
  noteUuid,
  note,
  flushChanges,
  retainWhileReadonly = false,
  readonly = false,
  contentReady = true,
  trackedChanges,
  formBuilderEnabled = false,
}: {
  noteUuid?: string
  note?: SNNote
  flushChanges?: () => void
  /** Preserve the configured ribbon on full note editors; previews may use the compact reading tools. */
  retainWhileReadonly?: boolean
  readonly?: boolean
  contentReady?: boolean
  trackedChanges?: TrackedChangesControls
  formBuilderEnabled?: boolean
}) => {
  const { t, i18n } = useTranslation('editor')
  const locale = i18n?.resolvedLanguage ?? i18n?.language
  const fontDisplayName = useCallback(
    (font: FontDefinition) => {
      switch (font.css) {
        case null:
          return t('fontPickerDefault')
        case 'sans-serif':
          return t('fontPickerSans')
        case 'serif':
          return t('fontPickerSerif')
        case 'monospace':
          return t('fontPickerMonospace')
        default:
          return font.name
      }
    },
    [t],
  )
  const fontCategoryDisplayName = useCallback((category: FontCategory) => t(fontCategoryKeys[category]), [t])
  const application = useApplication()
  const isMobile = useMediaQuery(MutuallyExclusiveMediaQueryBreakpoints.sm)

  const [modal, showModal] = useModal()

  const [editor] = useLexicalComposerContext()
  const [activeEditor, setActiveEditor] = useState(editor)
  const lexicalEditable = useLexicalEditable()
  const isEditable = lexicalEditable && !readonly && contentReady

  const [blockType, setBlockType] = useState<keyof typeof blockTypeToLabelKey>('paragraph')
  // The anchor block's stamped inline style string, so the block-style gallery can
  // disambiguate paragraph variants (Title/Accented/etc.) and mark the active one.
  const [activeBlockStyle, setActiveBlockStyle] = useState('')
  const [elementFormat, setElementFormat] = useState<ElementFormatType>('left')

  const [isBold, setIsBold] = useState(false)
  const [isItalic, setIsItalic] = useState(false)
  const [isUnderline, setIsUnderline] = useState(false)
  const [isStrikethrough, setIsStrikethrough] = useState(false)
  const [isSubscript, setIsSubscript] = useState(false)
  const [isSuperscript, setIsSuperscript] = useState(false)
  const [isCode, setIsCode] = useState(false)
  const [isHighlight, setIsHighlight] = useState(false)

  const [hasNonCollapsedSelection, setHasNonCollapsedSelection] = useState(false)

  // Standard Red Notes: whether the selection touches at least one checklist
  // row, which is what the three bulk-completion buttons act on. A collapsed
  // caret inside a row counts (that one row), so the buttons stay usable without
  // dragging a selection first; outside any checklist they read as disabled.
  const [hasChecklistSelection, setHasChecklistSelection] = useState(false)

  const [linkNode, setLinkNode] = useState<LinkNode | null>(null)
  const [linkTextNode, setLinkTextNode] = useState<TextNode | null>(null)
  const [isEditingLink, setIsEditingLink] = useState(false)

  // Feature #273: which special widget (if any) the selection is currently in,
  // driving the dynamic contextual toolbar group. Feature #287: the key + label
  // of the active top-level block, used to zoom into it.
  const [contextualWidget, setContextualWidget] = useState<ContextualWidget | null>(null)
  const tocSelection = useSelectedTableOfContents(editor)
  const equationSelection = useSelectedEquation(activeEditor)
  const openEquationEditor = useCallback(
    (key: string, owner: typeof editor) => {
      if (!isEditable || !owner.isEditable()) {
        return false
      }
      const equation = readEquation(owner, key)
      if (!equation) {
        return false
      }
      showModal(editorModalTitle('equationEdit'), (onClose) => (
        <EquationEditorDialog
          editor={owner}
          nodeKey={key}
          original={equation.source}
          display={equation.display}
          onClose={onClose}
        />
      ))
      return true
    },
    [isEditable, showModal],
  )
  useEffect(
    () => editor.registerCommand(OPEN_EQUATION_EDITOR_COMMAND, openEquationEditor, COMMAND_PRIORITY_LOW),
    [editor, openEquationEditor],
  )
  /**
   * Standard Red Notes — the selected Mermaid diagram, which gates the dedicated
   * "Mermaid" section.
   *
   * Detected on its own listener rather than inside `$updateToolbar`, because
   * `$updateToolbar` returns early unless the selection is a RANGE selection and a
   * decorator block like this one is normally selected as a NODE selection (that
   * is what `useLexicalNodeSelection` inside the block produces). Both shapes are
   * handled here, so clicking the chart and putting the caret beside it both
   * surface the section.
   */
  const [mermaidSelection, setMermaidSelection] = useState<{
    nodeKey: string
    settings: MermaidSettings
    viewMode: MermaidViewMode
    /** The diagram's mermaid source, which the Build cluster reads and rewrites. */
    code: string
    width: string | undefined
    height: number | undefined
  } | null>(null)
  const [isMermaidSettingsMenuOpen, setIsMermaidSettingsMenuOpen] = useState(false)
  const mermaidSettingsAnchorRef = useRef<HTMLButtonElement>(null)
  /**
   * Standard Red Notes — the Customise panel, when it is open: the element it
   * hangs off, the diagram it was opened for, and a refusal to show in it (a
   * theme chosen on the ribbon that could not be written).
   *
   * The anchor is held as an ELEMENT, not a ref, because there are two buttons
   * that open the panel — the ribbon's own and the row inside the settings
   * popover — and it has to hang off whichever was pressed. `Popover` stamps
   * `aria-expanded` on that element, which is the signal a collapsed ribbon
   * keeps its revealed panel open on (useToolbarAutoHide).
   */
  const [mermaidCustomise, setMermaidCustomise] = useState<{
    anchor: HTMLElement
    nodeKey: string
    notice?: MermaidConfigRefusal
  } | null>(null)
  const mermaidCustomiseButtonRef = useRef<HTMLButtonElement>(null)
  /** The floating toolbar's flat settings button, which is its only Mermaid control. */
  const mermaidSettingsFlatAnchorRef = useRef<HTMLButtonElement>(null)
  const [activeBlockKey, setActiveBlockKey] = useState<string | null>(null)
  const [activeBlockLabelKey, setActiveBlockLabelKey] = useState<string>()
  const [zoomBlockKey, setZoomBlockKey] = useState<string | null>(null)

  const [isTOCOpen, setIsTOCOpen] = useState(false)
  const tocAnchorRef = useRef<HTMLButtonElement>(null)

  const [isTextStyleMenuOpen, setIsTextStyleMenuOpen] = useState(false)
  const textStyleAnchorRef = useRef<HTMLButtonElement>(null)

  // Standard Red Notes: popup style editor for the active typography profile.
  const [isTypographyEditorOpen, setIsTypographyEditorOpen] = useState(false)

  const [isAlignmentMenuOpen, setIsAlignmentMenuOpen] = useState(false)
  const alignmentAnchorRef = useRef<HTMLButtonElement>(null)

  const [isTextColorMenuOpen, setIsTextColorMenuOpen] = useState(false)
  const textColorAnchorRef = useRef<HTMLButtonElement>(null)

  const [isBgColorMenuOpen, setIsBgColorMenuOpen] = useState(false)
  const bgColorAnchorRef = useRef<HTMLButtonElement>(null)

  const [isFontFamilyMenuOpen, setIsFontFamilyMenuOpen] = useState(false)
  const fontFamilyAnchorRef = useRef<HTMLButtonElement>(null)
  // Free-text search box at the top of the (categorized) font-family picker.
  const [fontQuery, setFontQuery] = useState('')
  const fontGroups = useMemo(
    () => groupFontsByCategory(filterFonts(fontQuery, fontDisplayName, locale, fontCategoryDisplayName)),
    [fontDisplayName, fontQuery, locale, fontCategoryDisplayName],
  )

  // Per-font weight dropdown — the available weights depend on the selected font.
  const [isFontWeightMenuOpen, setIsFontWeightMenuOpen] = useState(false)
  const fontWeightAnchorRef = useRef<HTMLButtonElement>(null)

  const [isFontSizeMenuOpen, setIsFontSizeMenuOpen] = useState(false)
  const fontSizeAnchorRef = useRef<HTMLButtonElement>(null)
  // The text shown in the editable font-size field while the user is typing
  // (kept separate from currentFontSize so a half-typed value isn't clobbered).
  const [fontSizeInput, setFontSizeInput] = useState<string>('16')
  // The editor selection at the moment focus left the editor for the font-size
  // field. Typing into the field blurs the editor and can collapse the Lexical
  // selection, so we stash it here and restore it before applying.
  const fontSizeSelectionRef = useRef<BaseSelection | null>(null)

  const [isCaseMenuOpen, setIsCaseMenuOpen] = useState(false)
  const caseAnchorRef = useRef<HTMLButtonElement>(null)

  const [isSortMenuOpen, setIsSortMenuOpen] = useState(false)
  const sortAnchorRef = useRef<HTMLButtonElement>(null)

  // Individual typography controls (replacing the former single Typography menu):
  // outline width presets, letter-spacing (kerning) presets, and word-spacing
  // presets each get their own split-button popover.
  const [isOutlineMenuOpen, setIsOutlineMenuOpen] = useState(false)
  const outlineAnchorRef = useRef<HTMLButtonElement>(null)
  const [isKerningMenuOpen, setIsKerningMenuOpen] = useState(false)
  const kerningAnchorRef = useRef<HTMLButtonElement>(null)
  const [isWordSpacingMenuOpen, setIsWordSpacingMenuOpen] = useState(false)
  const wordSpacingAnchorRef = useRef<HTMLButtonElement>(null)

  // Standard Red Notes — paragraph layout (line spacing, paragraph spacing,
  // indentation, text shading) popover, mirroring the Typography popover.
  const [isParagraphLayoutMenuOpen, setIsParagraphLayoutMenuOpen] = useState(false)
  const paragraphLayoutAnchorRef = useRef<HTMLButtonElement>(null)

  // List-marker style popover (bulleted / numbered marker presets).
  const [isListStyleMenuOpen, setIsListStyleMenuOpen] = useState(false)
  const listStyleAnchorRef = useRef<HTMLButtonElement>(null)

  // Split-button marker dropdowns for the Bulleted / Numbered list buttons, plus
  // the Word-style "Define new multilevel list" configurator popover.
  const [isBulletStyleMenuOpen, setIsBulletStyleMenuOpen] = useState(false)
  const bulletStyleAnchorRef = useRef<HTMLButtonElement>(null)
  // Draft glyph for the "Custom…" bullet marker input; seeded from the list under
  // the caret when the bullet marker popover opens.
  const [customBulletGlyph, setCustomBulletGlyph] = useState('')
  const [isNumberStyleMenuOpen, setIsNumberStyleMenuOpen] = useState(false)
  const numberStyleAnchorRef = useRef<HTMLButtonElement>(null)
  const [isMultilevelMenuOpen, setIsMultilevelMenuOpen] = useState(false)
  const multilevelAnchorRef = useRef<HTMLButtonElement>(null)
  // Draft of the per-level multilevel map while the popover is open; seeded from
  // the list under the caret when the popover opens.
  const [multilevelDraft, setMultilevelDraft] = useState<MultilevelStyleMap>({})

  // Clipboard split-dropdown popovers (Cut / Copy / Paste variants).
  const [isPasteMenuOpen, setIsPasteMenuOpen] = useState(false)
  const pasteAnchorRef = useRef<HTMLButtonElement>(null)
  const [isCopyMenuOpen, setIsCopyMenuOpen] = useState(false)
  const copyAnchorRef = useRef<HTMLButtonElement>(null)
  const [isCutMenuOpen, setIsCutMenuOpen] = useState(false)
  const cutAnchorRef = useRef<HTMLButtonElement>(null)

  // Standard Red Notes — per-note page Layout controls (size / orientation /
  // margins / columns). The active note's layout is web-local localStorage keyed
  // by note uuid; it drives print/export. Each dropdown gets its own popover.
  // The note currently being EDITED (the active editor tab/pane), not the list
  // selection — firstSelectedNote can differ from the open note (e.g. with tabs).
  const activeNoteUuid = noteUuid
  const [noteLayout, setNoteLayout] = useState<NoteLayout>(() => loadNoteLayout(activeNoteUuid))
  const resolvedPageSize = resolvePageSize(noteLayout)
  useEffect(() => {
    const reload = () => setNoteLayout(loadNoteLayout(activeNoteUuid))
    reload()
    window.addEventListener(NOTE_LAYOUT_SETTINGS_CHANGED_EVENT, reload)
    window.addEventListener('storage', reload)
    return () => {
      window.removeEventListener(NOTE_LAYOUT_SETTINGS_CHANGED_EVENT, reload)
      window.removeEventListener('storage', reload)
    }
  }, [activeNoteUuid])
  const updateNoteLayout = useCallback(
    (patch: Partial<NoteLayout>) => {
      const next = normalizeNoteLayout({ ...loadNoteLayout(activeNoteUuid), ...patch })
      saveNoteLayout(activeNoteUuid, next)
      setNoteLayout(next)
    },
    [activeNoteUuid],
  )
  // Patch one header/footer band. A patch value of `undefined` CLEARS that key
  // (rather than persisting an undefined), keeping the record minimal so an
  // un-styled band still exports byte-identically.
  const updateBand = useCallback(
    (band: 'header' | 'footer', patch: Partial<HeaderFooter>) => {
      const merged: HeaderFooter = { ...loadNoteLayout(activeNoteUuid)[band], ...patch }
      for (const key of Object.keys(patch) as (keyof HeaderFooter)[]) {
        if (patch[key] === undefined) {
          delete merged[key]
        }
      }
      updateNoteLayout({ [band]: merged })
    },
    [activeNoteUuid, updateNoteLayout],
  )
  // The Navigation subsection is on-screen only (NOT an export band): persist the
  // toggle through updateNoteLayout AND fire the DOM bridge event on the editor
  // root so the live NavigationSidebar re-syncs immediately (it listens there).
  const setNavigation = useCallback(
    (patch: Partial<NavigationSettings>) => {
      applyNavigationPatch(noteLayout.navigation, patch, updateNoteLayout, editor.getRootElement())
    },
    [noteLayout.navigation, updateNoteLayout, editor],
  )
  type LayoutMenu = 'size' | 'orientation' | 'margins' | 'columns' | 'breaks' | 'bands'
  const [layoutMenu, setLayoutMenu] = useState<LayoutMenu>()
  const toggleLayoutMenu = (id: LayoutMenu) => setLayoutMenu((current) => (current === id ? undefined : id))
  const closeLayoutMenu = (id: LayoutMenu) => setLayoutMenu((current) => (current === id ? undefined : current))
  const pageSizeAnchorRef = useRef<HTMLButtonElement>(null)
  const breakSelection = useRef<{ editor: LexicalEditor; selection: BaseSelection | null } | null>(null)
  const pageOrientationAnchorRef = useRef<HTMLButtonElement>(null)
  const pageBreaksAnchorRef = useRef<HTMLButtonElement>(null)
  const pageMarginsAnchorRef = useRef<HTMLButtonElement>(null)
  const pageColumnsAnchorRef = useRef<HTMLButtonElement>(null)
  const pageHeaderFooterAnchorRef = useRef<HTMLButtonElement>(null)

  // Format painter (Word-style) armed state + formatting marks (¶) toggle.
  const painter = useFormatPainter()
  const [marksOn, toggleMarks] = useFormattingMarks()

  // Standard Red Notes: the resolved ACTIVE typography profile, read
  // reactively from synced prefs. Drives the truthful preview squares and the
  // per-block style the gallery stamps on apply.
  const typographyProfiles = usePreference(PrefKey.TypographyProfiles)
  const activeTypographyProfileId = usePreference(PrefKey.ActiveTypographyProfileId)
  const activeTypographyProfile = useMemo(
    () => resolveActiveTypographyProfile(typographyProfiles, activeTypographyProfileId),
    [typographyProfiles, activeTypographyProfileId],
  )

  // Standard Red Notes: the user's custom block-style gallery order (synced pref;
  // empty = built-in default). Resolved to ordered descriptors for the gallery
  // bar — re-renders live when the reorder UI in the Edit-styles modal writes it.
  const galleryOrder = usePreference(PrefKey.BlockStyleGalleryOrder)
  const orderedGalleryBlocks = useMemo(() => orderGalleryBlocks(galleryOrder), [galleryOrder])

  // Clicking a gallery square: set the block TYPE + stamp the active profile's
  // per-block style (reusing the block ops + blockFormatting).
  const applyTypographyBlock = useCallback(
    (descriptor: GalleryBlockDescriptor) => {
      applyTypographyBlockToSelection(activeEditor, descriptor, activeTypographyProfile)
    },
    [activeEditor, activeTypographyProfile],
  )

  // Apply a block-formatting helper across the current range selection.
  const runBlockFormat = useCallback(
    (apply: (selection: RangeSelection) => void) => {
      activeEditor.update(() => {
        const selection = $getSelection()
        if ($isRangeSelection(selection)) {
          apply(selection)
        }
      })
    },
    [activeEditor],
  )

  // Apply a list-marker style (CSS list-style-type) to the owning list, if any.
  const applyListStyle = useCallback(
    (value: string) => {
      activeEditor.update(() => {
        const selection = $getSelection()
        $setListStyle(selection, value)
      })
    },
    [activeEditor],
  )

  // Split-button marker pickers: ensure the selection is the right kind of list
  // (inserting/converting one if needed) before stamping the chosen marker, so
  // picking a style from the caret in a paragraph still produces a styled list.
  const applyListStyleEnsuring = useCallback(
    (listType: 'bullet' | 'number', value: string) => {
      if (blockType !== listType) {
        activeEditor.dispatchCommand(
          listType === 'number' ? INSERT_ORDERED_LIST_COMMAND : INSERT_UNORDERED_LIST_COMMAND,
          undefined,
        )
      }
      activeEditor.update(() => {
        $setListStyle($getSelection(), value)
      })
    },
    [activeEditor, blockType],
  )

  // Apply a user-entered custom glyph as the bullet marker. Sanitizes first;
  // empty/all-stripped input is ignored (keeps the previous marker). Converts the
  // block to a bullet list first if needed, then stamps the custom glyph.
  const applyCustomBulletMarker = useCallback(
    (rawGlyph: string) => {
      if (sanitizeCustomGlyph(rawGlyph) === '') {
        return
      }
      if (blockType !== 'bullet') {
        activeEditor.dispatchCommand(INSERT_UNORDERED_LIST_COMMAND, undefined)
      }
      activeEditor.update(() => {
        $setCustomListStyle($getSelection(), rawGlyph)
      })
      setIsBulletStyleMenuOpen(false)
    },
    [activeEditor, blockType],
  )

  // Toggle the bullet marker popover, seeding the custom-glyph input from the
  // list under the caret when it opens (so an existing custom marker is shown).
  const toggleBulletStyleMenu = useCallback(() => {
    setIsBulletStyleMenuOpen((open) => {
      const next = !open
      if (next) {
        activeEditor.getEditorState().read(() => {
          const list = $getListNodeFromSelection($getSelection())
          setCustomBulletGlyph(list ? $getCustomListGlyph(list) : '')
        })
      }
      return next
    })
  }, [activeEditor])

  // Seed + open the multilevel configurator from the list under the caret.
  const openMultilevelConfigurator = useCallback(() => {
    if (!isMultilevelMenuOpen) {
      activeEditor.getEditorState().read(() => {
        const top = $getTopListNodeFromSelection($getSelection())
        setMultilevelDraft(top ? $getMultilevelListStyle(top) : {})
      })
    }
    setIsMultilevelMenuOpen((open) => !open)
  }, [activeEditor, isMultilevelMenuOpen])

  // Apply the drafted per-level map to the outermost list owning the selection.
  const applyMultilevelDraft = useCallback(
    (draft: MultilevelStyleMap) => {
      activeEditor.update(() => {
        $setMultilevelListStyle($getSelection(), draft)
      })
    },
    [activeEditor],
  )

  // Word-style floating mini-toolbar (shown on text selection): a compact "More"
  // overflow menu hosting the less-common quick-format actions.
  const [isSelectionMoreMenuOpen, setIsSelectionMoreMenuOpen] = useState(false)
  const selectionMoreAnchorRef = useRef<HTMLButtonElement>(null)

  const [currentFontFamily, setCurrentFontFamily] = useState<string>('')
  const [currentFontWeight, setCurrentFontWeight] = useState<string>('')
  const activeFont = findFontByCss(currentFontFamily)
  const activeWeight = activeFont.weights.find((weight) => String(weight.value) === currentFontWeight)?.value ?? 400
  const [currentFontSize, setCurrentFontSize] = useState<number>(16)

  // Mirror the detected size into the editable field (unless the user is mid-edit
  // with the field focused, where fontSizeInput is driven by their keystrokes).
  useEffect(() => {
    setFontSizeInput(String(currentFontSize))
  }, [currentFontSize])

  const [canUndo, setCanUndo] = useState(false)
  const [canRedo, setCanRedo] = useState(false)

  // Introspectable history (depths + multi-step jump) backed by SuperHistoryPlugin.
  const historyStore = getSuperHistoryStore(editor)
  const historySnapshot = useSyncExternalStore(historyStore.subscribe, historyStore.getSnapshot)
  const [isUndoMenuOpen, setIsUndoMenuOpen] = useState(false)
  const undoAnchorRef = useRef<HTMLButtonElement>(null)
  const [isRedoMenuOpen, setIsRedoMenuOpen] = useState(false)
  const redoAnchorRef = useRef<HTMLButtonElement>(null)
  const undoPreviews = isUndoMenuOpen ? historyStore.getUndoPreviews(HISTORY_DROPDOWN_LIMIT) : []
  const redoPreviews = isRedoMenuOpen ? historyStore.getRedoPreviews(HISTORY_DROPDOWN_LIMIT) : []
  const toolbarNumber = useMemo(() => new Intl.NumberFormat(locale), [locale])

  // Issue 3928: "completed tasks move out of the way" opt-in toggle. Persisted
  // web-locally (localStorage) since synced PrefKeys live in off-limits models.
  const [autoMoveCompleted, setAutoMoveCompleted] = useState(() => getChecklistAutoMoveEnabled())
  useEffect(() => subscribeChecklistAutoMove(() => setAutoMoveCompleted(getChecklistAutoMoveEnabled())), [])

  const toggleAutoMoveCompleted = useCallback(() => {
    const next = !getChecklistAutoMoveEnabled()
    setChecklistAutoMoveEnabled(next)
    setAutoMoveCompleted(next)
    // When turning it ON, immediately tidy the checklist the caret is in so the
    // user sees the effect right away instead of only on the next toggle.
    if (next) {
      editor.update(() => {
        const selection = $getSelection()
        if (!$isRangeSelection(selection)) {
          return
        }
        const list = $getOwningCheckList(selection.anchor.getNode().getParent())
        if (list) {
          $reorderCheckList(list)
        }
      })
    }
  }, [editor])

  const restoreCompletedTasks = useCallback(() => {
    editor.update(() => {
      const selection = $getSelection()
      if (!$isRangeSelection(selection)) {
        return
      }
      const list = $getOwningCheckList(selection.anchor.getNode().getParent())
      if (list) {
        $uncheckAllInList(list)
        // Re-tidy so restored items rejoin the active group in a sane order.
        if (getChecklistAutoMoveEnabled()) {
          $reorderCheckList(list)
        }
      }
    })
  }, [editor])

  // Standard Red Notes — checklist bulk completion. One `editor.update()` per
  // action, so however many rows change it is a SINGLE undo step (Lexical
  // coalesces every mutation inside one update into one history entry). When the
  // "completed tasks move out of the way" setting is on we re-tidy the affected
  // checklists inside the SAME update, so the reorder cannot become a second
  // undo step either.
  const runChecklistBulkAction = useCallback(
    (apply: (selection: BaseSelection | null) => number) => {
      editor.update(() => {
        const selection = $getSelection()
        const lists = $getSelectedCheckLists(selection)
        if (apply(selection) === 0) {
          return
        }
        if (getChecklistAutoMoveEnabled()) {
          for (const list of lists) {
            $reorderCheckList(list)
          }
        }
      })
    },
    [editor],
  )

  const completeAllChecklistItems = useCallback(
    () =>
      runChecklistBulkAction((selection) =>
        $setCheckedForAllInSelectedLists(selection, true, Date.now(), recurringSubtasksEnabled(application)),
      ),
    [application, runChecklistBulkAction],
  )

  const completeSelectedChecklistItems = useCallback(
    () =>
      runChecklistBulkAction((selection) =>
        $setCheckedForSelection(selection, true, Date.now(), recurringSubtasksEnabled(application)),
      ),
    [application, runChecklistBulkAction],
  )

  const uncompleteSelectedChecklistItems = useCallback(
    () => runChecklistBulkAction((selection) => $setCheckedForSelection(selection, false)),
    [runChecklistBulkAction],
  )

  // Standard Red Notes — the Checklists subsection (see ChecklistSubsection.tsx).
  const [isChecklistSettingsMenuOpen, setIsChecklistSettingsMenuOpen] = useState(false)
  const checklistSettingsAnchorRef = useRef<HTMLButtonElement>(null)

  // The two SYNCED recurrence-generation preferences. They are read through the
  // literal-pinned keys rather than `PrefKey.ChecklistAutoGenerateRecurrences` /
  // `PrefKey.ChecklistGenerateCap`, because web consumes PrefKey's RUNTIME value
  // from the generated models bundle, where both members (and both defaults) are
  // absent until it is rebuilt: the enum member reads `undefined`, the preference
  // falls to its default forever and the control looks like it does nothing. For
  // the same reason the defaults do NOT come from `PrefDefaults` — `usePreference`
  // hands us whatever is stored (or undefined), and
  // `resolveChecklistBackfillSettings` applies the hardcoded defaults (on, 12) and
  // clamps the cap to 1..200 on READ, because a synced value may have been written
  // by another device running different code.
  const storedChecklistAutoGenerate = usePreference(CHECKLIST_AUTO_GENERATE_RECURRENCES_PREF)
  const storedChecklistGenerateCap = usePreference(CHECKLIST_GENERATE_CAP_PREF)
  const checklistBackfillSettings = useMemo(
    () =>
      resolveChecklistBackfillSettings({
        autoGenerate: storedChecklistAutoGenerate,
        cap: storedChecklistGenerateCap,
      }),
    [storedChecklistAutoGenerate, storedChecklistGenerateCap],
  )

  const setChecklistAutoGenerate = useCallback(
    (next: boolean) => {
      void application.setPreference(CHECKLIST_AUTO_GENERATE_RECURRENCES_PREF, next as never)
    },
    [application],
  )

  const setChecklistGenerateCap = useCallback(
    (next: number) => {
      void application.setPreference(CHECKLIST_GENERATE_CAP_PREF, next as never)
    },
    [application],
  )

  /**
   * What the last explicit "Generate now" did. Null until one has run, so the
   * subsection renders NO result line rather than a zero that would read as "it
   * ran and found nothing".
   */
  const [lastChecklistGeneration, setLastChecklistGeneration] = useState<ChecklistGenerationResult | null>(null)

  const generateChecklistOccurrencesNow = useCallback(() => {
    // `forceGenerate` — an explicit instruction is not an automatic pass, so it
    // runs even with the toggle off. It deliberately does not override the cap.
    const settings = {
      ...readChecklistBackfillSettings(application, true),
      propagateSubtasks: recurringSubtasksEnabled(application),
    }
    let result = EMPTY_CHECKLIST_GENERATION_RESULT
    // One update for the whole pass, so a user who did not want it undoes it once
    // (the generator documents this requirement).
    editor.update(() => {
      result = $generateMissedChecklistOccurrences(settings)
    })
    setLastChecklistGeneration(result)
  }, [application, editor])

  const containerRef = useRef<HTMLDivElement>(null)

  // Standard Red Notes: user-customizable toolbar layout (which buttons are
  // shown + group order). Stored web-locally; default == full default toolbar.
  const [toolbarConfig, setToolbarConfig] = useLocalPreference(LocalPrefKey.SuperToolbarConfig)

  const alwaysShowToolbar = usePreference(PrefKey.AlwaysShowSuperToolbar)

  // Standard Red Notes: user-selectable toolbar icon size. We translate the enum
  // into a CSS length applied as the `--super-toolbar-icon-size` custom property
  // on the toolbar root, so every toolbar icon (which references that var via the
  // `.super-toolbar-icon` class — `var(--super-toolbar-icon-size, 0.875rem)`)
  // scales together. Reading via usePreference makes it reactive — changing the
  // setting re-renders here and updates the var with no reload. Small is the
  // (slightly smaller) default; the class fallback covers an unset var.
  const toolbarIconSizePref = usePreference(PrefKey.SuperToolbarIconSize)
  const toolbarIconSize = SUPER_TOOLBAR_ICON_SIZES[toolbarIconSizePref] ?? SUPER_TOOLBAR_ICON_SIZES.Small

  const [isToolbarFixedToTop, setIsToolbarFixedToTop] = useState(alwaysShowToolbar)
  const isToolbarFixedRef = useStateRef(isToolbarFixedToTop)

  const updateToolbarFloatingPosition = useCallback(() => {
    if (!editor.isEditable() || tocSelection) {
      return
    }
    const selection = $getSelection()
    if (!$isRangeSelection(selection)) {
      return
    }

    if (isMobile) {
      return
    }

    if (isToolbarFixedRef.current) {
      return
    }

    const containerElement = containerRef.current

    if (!containerElement) {
      return
    }

    if (selection.getTextContent() === '') {
      containerElement.style.removeProperty('display')
      return
    }

    const nativeSelection = window.getSelection()
    const rootElement = activeEditor.getRootElement()

    if (nativeSelection !== null && rootElement !== null && rootElement.contains(nativeSelection.anchorNode)) {
      const rangeRect = getDOMRangeRect(nativeSelection, rootElement)
      const containerRect = containerElement.getBoundingClientRect()
      const rootRect = rootElement.getBoundingClientRect()

      const calculatedStyles = getPositionedPopoverStyles({
        align: 'start',
        side: 'top',
        anchorRect: rangeRect,
        popoverRect: containerRect,
        documentRect: rootRect,
        offset: 8,
        maxHeightFunction: () => 'none',
      })

      if (calculatedStyles) {
        Object.entries(calculatedStyles).forEach(([key, value]) => {
          if (key === 'transform') {
            return
          }
          containerElement.style.setProperty(key, value)
        })
        containerElement.style.setProperty('display', 'block')
      }
    }
  }, [editor, activeEditor, isMobile, isToolbarFixedRef, tocSelection])

  const $updateToolbar = useCallback(() => {
    const selection = $getSelection()
    // Checklist controls belong to the selected task(s), not every note that
    // happens to contain a checklist. Keyboard focus in the ribbon may briefly
    // clear Lexical's selection; keep its captured context while using controls.
    if (selection) {
      setHasChecklistSelection($selectionHasChecklistItems(selection))
    } else if (!containerRef.current?.contains(document.activeElement)) {
      setHasChecklistSelection(false)
    }
    if (!$isRangeSelection(selection)) {
      return
    }

    setHasNonCollapsedSelection(!selection.isCollapsed())

    const anchorNode = selection.anchor.getNode()
    const focusNode = selection.focus.getNode()
    const isAnchorSameAsFocus = anchorNode === focusNode
    let element =
      anchorNode.getKey() === 'root'
        ? anchorNode
        : $findMatchingParent(anchorNode, (e) => {
            const parent = e.getParent()
            return parent !== null && $isRootOrShadowRoot(parent)
          })

    if (element === null) {
      element = anchorNode.getTopLevelElementOrThrow()
    }

    const elementKey = element.getKey()
    const elementDOM = activeEditor.getElementByKey(elementKey)

    // Update text format
    setIsBold(selection.hasFormat('bold'))
    setIsItalic(selection.hasFormat('italic'))
    setIsUnderline(selection.hasFormat('underline'))
    setIsStrikethrough(selection.hasFormat('strikethrough'))
    setIsSubscript(selection.hasFormat('subscript'))
    setIsSuperscript(selection.hasFormat('superscript'))
    setIsCode(selection.hasFormat('code'))
    setIsHighlight(selection.hasFormat('highlight'))

    setCurrentFontFamily($getSelectionStyleValueForProperty(selection, 'font-family', ''))
    setCurrentFontWeight($getSelectionStyleValueForProperty(selection, 'font-weight', ''))
    setCurrentFontSize(parseFontSize($getSelectionStyleValueForProperty(selection, 'font-size', '16px')))

    // Update links
    const node = getSelectedNode(selection)
    const parent = node.getParent()
    setIsEditingLink(false)
    if ($isLinkNode(node) && isAnchorSameAsFocus) {
      setLinkNode(node)
    } else if ($isLinkNode(parent) && isAnchorSameAsFocus) {
      setLinkNode(parent)
    } else {
      setLinkNode(null)
    }
    if ($isLinkTextNode(node, selection)) {
      setLinkTextNode(node)
    } else {
      setLinkTextNode(null)
    }

    if (elementDOM !== null) {
      if ($isListNode(element)) {
        const parentList = $getNearestNodeOfType<ListNode>(anchorNode, ListNode)
        const type = parentList ? parentList.getListType() : element.getListType()
        setBlockType(type)
      } else {
        // $isHeadingNode / $isQuoteNode / $isParagraphNode are instanceof checks,
        // so they also match the Standard Red Notes styled overrides (whose own
        // getType() is e.g. 'paragraph-styled'); normalize those back to the base
        // block name so the block-type dropdown reflects them correctly.
        const type = $isHeadingNode(element)
          ? element.getTag()
          : $isQuoteNode(element)
            ? 'quote'
            : $isParagraphNode(element)
              ? 'paragraph'
              : element.getType()
        if (Object.hasOwn(blockTypeToLabelKey, type)) {
          setBlockType(type as keyof typeof blockTypeToLabelKey)
        }
      }
    }

    // Capture the anchor block's stamped inline style (for the gallery's active-
    // style indication; '' when the top block isn't an element).
    setActiveBlockStyle($isElementNode(element) ? element.getStyle() : '')

    setElementFormat(($isElementNode(node) ? node.getFormatType() : parent?.getFormatType()) || 'left')

    // Feature #273 — detect the active special widget for the contextual group.
    // Tables: the caret is inside a table cell. Images: a selected/adjacent node
    // is an image-like node. Link: reuse the link detection above. Code: the
    // top-level element is a code block. Decorator blocks: matched by type.
    const tableCellNode = $getTableCellNodeFromLexicalNode(node)
    const isTable = tableCellNode != null || $isTableNode(element)

    const selectedNodes = selection.getNodes()
    const isImage =
      isImageNodeType(node.getType()) ||
      (parent != null && isImageNodeType(parent.getType())) ||
      selectedNodes.some((n) => isImageNodeType(n.getType()))

    const isLinkActive = $isLinkNode(node) || $isLinkNode(parent)
    const isCodeBlock = $isCodeNode(element)
    const activeBlockType = element.getType()

    setContextualWidget(
      resolveContextualWidget({
        isTable,
        isImage,
        isLink: isLinkActive,
        isCode: isCodeBlock,
        activeBlockType,
      }),
    )

    // Feature #287 — remember the active top-level block so it can be zoomed.
    // For a table cell we want the table node, not the cell, as the zoom target.
    let zoomTarget = element
    if (tableCellNode != null) {
      zoomTarget = $getTableNodeFromLexicalNodeOrThrow(tableCellNode)
    }
    setActiveBlockKey(zoomTarget.getKey())
    setActiveBlockLabelKey(
      isTable
        ? 'table'
        : isCodeBlock
          ? 'codeBlock'
          : isImage
            ? 'contextWidgetImage'
            : isDecoratorBlockType(activeBlockType)
              ? DECORATOR_BLOCK_LABEL_KEYS[activeBlockType]
              : undefined,
    )

    updateToolbarFloatingPosition()
  }, [activeEditor, updateToolbarFloatingPosition])

  /**
   * Standard Red Notes — keep `mermaidSelection` in step with the editor.
   *
   * A fresh object every update would re-render the whole toolbar on every
   * keystroke, so the read is compared against a signature of what it last
   * published and only a real change is committed.
   */
  const mermaidSignatureRef = useRef<string | null>(null)
  useEffect(() => {
    const readMermaidSelection = () => {
      activeEditor.getEditorState().read(() => {
        const selection = $getSelection()
        let node: MermaidNode | null = null
        if ($isNodeSelection(selection)) {
          // What clicking the chart produces (the block's own
          // useLexicalNodeSelection). Exactly one, so two selected diagrams do
          // not silently configure the first.
          const found = selection.getNodes().filter($isMermaidNode)
          node = found.length === 1 ? found[0] : null
        } else if ($isRangeSelection(selection)) {
          // The caret resolving onto the block itself. Deliberately NOT "the
          // selection contains a mermaid node", which would make Select-all
          // surface a diagram section for an arbitrary chart.
          const top = selection.anchor.getNode().getTopLevelElement()
          node = $isMermaidNode(top) ? top : null
        }
        const next = node
          ? {
              nodeKey: node.getKey(),
              settings: node.getSettings(),
              viewMode: node.getViewMode(),
              // Part of the published signature below, so a source change — the
              // user's own typing, or this section's own Build actions —
              // re-publishes and the cluster reads the diagram it just changed.
              code: node.getCode(),
              width: node.getWidth(),
              height: node.getHeight(),
            }
          : null
        const signature = next === null ? null : JSON.stringify(next)
        if (signature === mermaidSignatureRef.current) {
          return
        }
        mermaidSignatureRef.current = signature
        setMermaidSelection(next)
      })
    }
    readMermaidSelection()
    return activeEditor.registerUpdateListener(readMermaidSelection)
  }, [activeEditor])

  /** The one write path the Mermaid section uses — the node's own setters. */
  const updateMermaidNode = useCallback(
    (mutate: (node: MermaidNode) => void) => {
      const nodeKey = mermaidSelection?.nodeKey
      if (!nodeKey) {
        return
      }
      activeEditor.update(() => {
        const node = $getNodeByKey(nodeKey)
        if ($isMermaidNode(node)) {
          mutate(node)
        }
      })
    },
    [activeEditor, mermaidSelection?.nodeKey],
  )

  const clearContainerFloatingStyles = useCallback(() => {
    const containerElement = containerRef.current
    if (!containerElement) {
      return
    }
    containerElement.style.removeProperty('--translate-x')
    containerElement.style.removeProperty('--translate-y')
    containerElement.style.removeProperty('transform')
    containerElement.style.removeProperty('transform-origin')
    containerElement.style.removeProperty('opacity')
  }, [])

  useEffect(() => {
    if (!isEditable || tocSelection) {
      clearContainerFloatingStyles()
      containerRef.current?.style.removeProperty('display')
    }
  }, [isEditable, clearContainerFloatingStyles, tocSelection])

  const clearFormatting = useCallback(() => {
    activeEditor.update(() => {
      const selection = $getSelection()
      if ($isRangeSelection(selection)) {
        const anchor = selection.anchor
        const focus = selection.focus
        const nodes = selection.getNodes()

        if (anchor.key === focus.key && anchor.offset === focus.offset) {
          return
        }

        nodes.forEach((node, idx) => {
          // We split the first and last node by the selection
          // So that we don't format unselected text inside those nodes
          if ($isTextNode(node)) {
            // Use a separate variable to ensure TS does not lose the refinement
            let textNode = node
            if (idx === 0 && anchor.offset !== 0) {
              textNode = textNode.splitText(anchor.offset)[1] || textNode
            }
            if (idx === nodes.length - 1) {
              textNode = textNode.splitText(focus.offset)[0] || textNode
            }

            if (textNode.__style !== '') {
              textNode.setStyle('')
            }
            if (textNode.__format !== 0) {
              textNode.setFormat(0)
              $getNearestBlockElementAncestorOrThrow(textNode).setFormat('')
            }
          } else if ($isHeadingNode(node) || $isQuoteNode(node)) {
            node.replace($createParagraphNode(), true)
          } else if ($isDecoratorBlockNode(node)) {
            node.setFormat('')
          }
        })
      }
    })
  }, [activeEditor])

  const applyStyleText = useCallback(
    (styles: Record<string, string | null>) => {
      activeEditor.update(() => {
        const selection = $getSelection()
        if ($isRangeSelection(selection)) {
          $patchStyleText(selection, styles)
        }
      })
    },
    [activeEditor],
  )

  // Toggle a CSS property on/off across the selection (used for emphasis marks
  // and the text outline, which have no Lexical command).
  const toggleSelectionStyle = useCallback(
    (property: string, onValue: string) => {
      activeEditor.update(() => {
        const selection = $getSelection()
        if (!$isRangeSelection(selection)) {
          return
        }
        const current = $getSelectionStyleValueForProperty(selection, property, '')
        $patchStyleText(selection, { [property]: current ? null : onValue })
      })
    },
    [activeEditor],
  )

  const stepFontSize = useCallback(
    (direction: 1 | -1) => {
      activeEditor.update(() => {
        const selection = $getSelection()
        if (!$isRangeSelection(selection)) {
          return
        }
        const current = parseFontSize($getSelectionStyleValueForProperty(selection, 'font-size', '16px'))
        const next = clampFontSize(current + direction * FONT_SIZE_STEP)
        setCurrentFontSize(next)
        $patchStyleText(selection, { 'font-size': `${next}px` })
      })
    },
    [activeEditor],
  )

  // Stash the current editor selection before focus moves to the font-size
  // field; without this, typing a size and pressing Enter would find a collapsed
  // (or null) selection and silently do nothing.
  const captureFontSizeSelection = useCallback(() => {
    activeEditor.getEditorState().read(() => {
      const selection = $getSelection()
      fontSizeSelectionRef.current = $isRangeSelection(selection) ? selection.clone() : null
    })
  }, [activeEditor])

  // Apply an exact font size (from the field or a preset), clamped to the allowed
  // range. Restores the stashed selection when the live one is no longer a range
  // (i.e. the editor lost focus to the toolbar field).
  const applyFontSize = useCallback(
    (size: number) => {
      const clamped = clampFontSize(size)
      setCurrentFontSize(clamped)
      setFontSizeInput(String(clamped))
      activeEditor.update(() => {
        $applyFontSizeToSelection(clamped, fontSizeSelectionRef.current)
      })
    },
    [activeEditor],
  )

  const toggleList = useCallback(
    (listType: 'number' | 'bullet') => {
      const isActive = blockType === listType
      if (isActive) {
        activeEditor.dispatchCommand(REMOVE_LIST_COMMAND, undefined)
      } else if (listType === 'number') {
        activeEditor.dispatchCommand(INSERT_ORDERED_LIST_COMMAND, undefined)
      } else {
        activeEditor.dispatchCommand(INSERT_UNORDERED_LIST_COMMAND, undefined)
      }
    },
    [activeEditor, blockType],
  )

  const insertCodeBlock = useCallback(() => {
    activeEditor.update(() => {
      const selection = $getSelection()
      if (!$isRangeSelection(selection)) {
        return
      }
      if (selection.isCollapsed()) {
        $setBlocksType(selection, () => $createCodeNode())
      } else {
        const textContent = selection.getTextContent()
        const codeNode = $createCodeNode()
        selection.insertNodes([codeNode])
        const newSelection = $getSelection()
        if ($isRangeSelection(newSelection)) {
          newSelection.insertRawText(textContent)
        }
      }
    })
  }, [activeEditor])

  const transformCase = useCallback(
    (transform: 'upper' | 'lower' | 'camel') => {
      activeEditor.update(() => {
        const selection = $getSelection()
        if (!$isRangeSelection(selection) || selection.isCollapsed()) {
          return
        }
        const text = selection.getTextContent()
        if (text.length === 0) {
          return
        }
        const transformed =
          transform === 'upper' ? text.toUpperCase() : transform === 'lower' ? text.toLowerCase() : toCamelCase(text)
        selection.insertText(transformed)
      })
    },
    [activeEditor],
  )

  // Sort / deduplicate the block-level "lines" (paragraphs, headings, list items)
  // intersected by a multi-line selection. Operates on the nodes (not the joined
  // text) so block boundaries are preserved; dedupe removes the surplus blocks.
  const transformLines = useCallback(
    (operation: LineOperation) => {
      activeEditor.update(() => {
        const selection = $getSelection()
        if (!$isRangeSelection(selection) || selection.isCollapsed()) {
          return
        }
        $transformSelectedLines(selection, operation)
      })
    },
    [activeEditor],
  )

  // Word-style multi-key sort of the selected lines (sort by / then by / then by).
  const sortLinesMultiKey = useCallback(
    (options: MultiKeySortOptions) => {
      activeEditor.update(() => {
        const selection = $getSelection()
        if (!$isRangeSelection(selection) || selection.isCollapsed()) {
          return
        }
        $applyLineTransform(selection, (texts) => multiKeySort(texts, options, i18n.resolvedLanguage ?? i18n.language))
      })
    },
    [activeEditor, i18n],
  )

  const openMultiKeySortDialog = useCallback(() => {
    setIsSortMenuOpen(false)
    showModal(editorModalTitle('sortLinesModalTitle'), (onClose) => (
      <MultiKeySortDialog
        onApply={(options) => {
          sortLinesMultiKey(options)
          onClose()
        }}
        onClose={onClose}
      />
    ))
  }, [showModal, sortLinesMultiKey])

  const handleClipboardCopy = useCallback(() => {
    activeEditor.getEditorState().read(() => {
      const selection = $getSelection()
      if ($isRangeSelection(selection) && !selection.isCollapsed()) {
        const text = selection.getTextContent()
        if (text) {
          void navigator.clipboard?.writeText?.(text).catch(() => {
            /* clipboard unavailable */
          })
        }
      }
    })
  }, [activeEditor])

  const handleClipboardCut = useCallback(() => {
    let text = ''
    activeEditor.getEditorState().read(() => {
      const selection = $getSelection()
      if ($isRangeSelection(selection) && !selection.isCollapsed()) {
        text = selection.getTextContent()
      }
    })
    if (!text) {
      return
    }
    void navigator.clipboard?.writeText?.(text).catch(() => {
      /* clipboard unavailable */
    })
    activeEditor.update(() => {
      const selection = $getSelection()
      if ($isRangeSelection(selection)) {
        selection.insertText('')
      }
    })
  }, [activeEditor])

  const handleClipboardPaste = useCallback(async () => {
    let text = ''
    try {
      text = await navigator.clipboard.readText()
    } catch {
      return
    }
    if (!text || !activeEditor.isEditable() || !editor.isEditable()) {
      return
    }
    activeEditor.update(() => {
      const selection = $getSelection()
      if ($isRangeSelection(selection)) {
        selection.insertText(text)
      }
    })
  }, [editor, activeEditor])

  // ----- Feature #273: contextual widget actions -------------------------
  // These reuse the same Lexical operations the existing inline widget UIs use
  // (@lexical/table ops, FORMAT_ELEMENT_COMMAND for alignment, the link toggle
  // command, the code-language popover) — surfaced as a single contextual group.

  const runTableAction = useCallback(
    (action: (cell: ReturnType<typeof $getTableCellNodeFromLexicalNode>) => void) => {
      activeEditor.update(() => {
        const selection = $getSelection()
        if (!$isRangeSelection(selection)) {
          return
        }
        const cell = $getTableCellNodeFromLexicalNode(selection.anchor.getNode())
        if (!cell) {
          return
        }
        action(cell)
      })
    },
    [activeEditor],
  )

  const toggleTableRowHeader = useCallback(() => {
    runTableAction((cell) => {
      if (!cell) {
        return
      }
      const tableNode = $getTableNodeFromLexicalNodeOrThrow(cell)
      const rowIndex = $getTableRowIndexFromTableCellNode(cell)
      const row = tableNode.getChildren()[rowIndex]
      if (!$isTableRowNode(row)) {
        return
      }
      row.getChildren().forEach((c) => {
        if ($isTableCellNode(c)) {
          c.toggleHeaderStyle(TableCellHeaderStates.ROW)
        }
      })
    })
  }, [runTableAction])

  const toggleTableColumnHeader = useCallback(() => {
    runTableAction((cell) => {
      if (!cell) {
        return
      }
      const tableNode = $getTableNodeFromLexicalNodeOrThrow(cell)
      const colIndex = $getTableColumnIndexFromTableCellNode(cell)
      tableNode.getChildren().forEach((row) => {
        if (!$isTableRowNode(row)) {
          return
        }
        const c = row.getChildren()[colIndex]
        if ($isTableCellNode(c)) {
          c.toggleHeaderStyle(TableCellHeaderStates.COLUMN)
        }
      })
    })
  }, [runTableAction])

  const deleteTable = useCallback(() => {
    runTableAction((cell) => {
      if (!cell) {
        return
      }
      $getTableNodeFromLexicalNodeOrThrow(cell).remove()
    })
  }, [runTableAction])

  const removeLink = useCallback(() => {
    activeEditor.dispatchCommand(TOGGLE_LINK_COMMAND, null)
  }, [activeEditor])

  const enterZoom = useCallback(() => {
    if (activeBlockKey) {
      setZoomBlockKey(activeBlockKey)
    }
  }, [activeBlockKey])

  useEffect(() => {
    if (isMobile) {
      return
    }

    const scrollerElem = activeEditor.getRootElement()

    const update = () => {
      activeEditor.getEditorState().read(() => {
        updateToolbarFloatingPosition()
      })
    }
    const debouncedUpdate = debounce(update, 50)

    window.addEventListener('resize', debouncedUpdate)
    if (scrollerElem) {
      scrollerElem.addEventListener('scroll', debouncedUpdate)
    }

    return () => {
      window.removeEventListener('resize', debouncedUpdate)
      if (scrollerElem) {
        scrollerElem.removeEventListener('scroll', debouncedUpdate)
      }
    }
  }, [activeEditor, isMobile, updateToolbarFloatingPosition])

  useEffect(() => {
    return mergeRegister(
      editor.registerCommand(
        SELECTION_CHANGE_COMMAND,
        (_payload, newEditor) => {
          $updateToolbar()
          setActiveEditor(newEditor)
          return false
        },
        COMMAND_PRIORITY_CRITICAL,
      ),
    )
  }, [editor, $updateToolbar])

  useEffect(() => {
    activeEditor.getEditorState().read($updateToolbar)
    return mergeRegister(
      activeEditor.registerUpdateListener(({ editorState }) => {
        editorState.read(() => {
          $updateToolbar()
        })
      }),
      activeEditor.registerCommand<boolean>(
        CAN_UNDO_COMMAND,
        (payload) => {
          setCanUndo(payload)
          return false
        },
        COMMAND_PRIORITY_CRITICAL,
      ),
      activeEditor.registerCommand<boolean>(
        CAN_REDO_COMMAND,
        (payload) => {
          setCanRedo(payload)
          return false
        },
        COMMAND_PRIORITY_CRITICAL,
      ),
      activeEditor.registerCommand(
        TOGGLE_LINK_AND_EDIT_COMMAND,
        (payload) => {
          if (payload === null) {
            setIsEditingLink(false)
            return activeEditor.dispatchCommand(TOGGLE_LINK_COMMAND, null)
          } else {
            setIsEditingLink(true)
            return true
          }
          return false
        },
        COMMAND_PRIORITY_LOW,
      ),
    )
  }, [$updateToolbar, activeEditor])

  useEffect(() => {
    return activeEditor.registerCommand(
      KEY_MODIFIER_COMMAND,
      (payload) => {
        const event: KeyboardEvent = payload
        const { code, ctrlKey, metaKey, shiftKey } = event

        if (code === 'KeyK' && (ctrlKey || metaKey) && !shiftKey) {
          event.preventDefault()
          if ('readText' in navigator.clipboard) {
            navigator.clipboard
              .readText()
              .then((text) => {
                if (URL_REGEX.test(text)) {
                  activeEditor.dispatchCommand(TOGGLE_LINK_COMMAND, text)
                } else {
                  throw new Error('Not a valid URL')
                }
              })
              .catch((error) => {
                console.error(error)
                activeEditor.dispatchCommand(TOGGLE_LINK_AND_EDIT_COMMAND, '')
              })
          } else {
            activeEditor.dispatchCommand(TOGGLE_LINK_AND_EDIT_COMMAND, '')
          }
          return true
        }

        return false
      },
      COMMAND_PRIORITY_NORMAL,
    )
  }, [activeEditor])

  const dismissButtonRef = useRef<HTMLButtonElement>(null)

  const [isFocusInEditor, setIsFocusInEditor] = useState(false)
  const [isFocusInToolbar, setIsFocusInToolbar] = useState(false)
  const canShowToolbarOnMobile = isFocusInEditor || isFocusInToolbar || layoutMenu !== undefined
  const canShowAllItems = Boolean(tocSelection) || !isEditable || isMobile || isToolbarFixedToTop

  useEffect(() => {
    const container = containerRef.current
    const rootElement = editor.getRootElement()

    if (!rootElement) {
      return
    }

    const handleToolbarFocus = () => setIsFocusInToolbar(true)
    const handleToolbarBlur = () => setIsFocusInToolbar(false)

    const handleRootFocus = () => setIsFocusInEditor(true)
    const handleRootBlur = (event: FocusEvent) => {
      const elementToBeFocused = event.relatedTarget as Node
      const containerContainsElementToFocus = container?.contains(elementToBeFocused)
      // The Super editor THIS toolbar belongs to, walked up from its own Lexical root —
      // never `document.getElementById`, which from the second open note onward answers
      // the first open note's editor and would judge this editor's focus against it.
      const linkEditorContainsElementToFocus = ownSuperEditorElement(editor.getRootElement())?.contains(
        elementToBeFocused,
      )
      const willFocusDismissButton = dismissButtonRef.current === elementToBeFocused
      if ((containerContainsElementToFocus || linkEditorContainsElementToFocus) && !willFocusDismissButton) {
        return
      }
      setIsFocusInEditor(false)
    }

    rootElement.addEventListener('focus', handleRootFocus)
    rootElement.addEventListener('blur', handleRootBlur)

    if (container) {
      container.addEventListener('focus', handleToolbarFocus)
      container.addEventListener('blur', handleToolbarBlur)
    }

    return () => {
      rootElement.removeEventListener('focus', handleRootFocus)
      rootElement.removeEventListener('blur', handleRootBlur)
      container?.removeEventListener('focus', handleToolbarFocus)
      container?.removeEventListener('blur', handleToolbarBlur)
    }
  }, [editor])

  const toolbarRef = useRef<HTMLDivElement>(null)
  const toolbarStore = useToolbarStore()
  const utilityToolbarStore = useToolbarStore()
  // Separate store for the element-specific contextual tools, which render on
  // their own line below the main toolbar.
  const contextualToolbarStore = useToolbarStore()

  // Standard Red Notes: the ribbon can be collapsed to its row of tabs, as in
  // Word. OFF unless the user turns it on — from Preferences or from the button
  // beside the tabs, which write the same preference — and it only ever applies
  // to the docked desktop toolbar of an editable note; see
  // `isSuperToolbarAutoHideActive`. While it does not apply, the hook listens to
  // nothing and writes nothing, and the toolbar is the one it always was plus
  // that one button.
  //
  // Collapsed, the tab row stays and the command panel under it is put away,
  // coming back over the note when a tab is pointed at or activated. Whether the
  // panel is currently showing is deliberately NOT state of this component: it
  // is written straight onto the panel as an attribute, so pointing at the
  // toolbar never re-renders it (see `useToolbarAutoHide`).
  const storedToolbarAutoHide = usePreference(SUPER_TOOLBAR_AUTO_HIDE_PREF_KEY)
  const isToolbarCollapsePreferred = normalizeSuperToolbarAutoHide(storedToolbarAutoHide)
  const isAutoHideActive = isSuperToolbarAutoHideActive({
    storedPreference: storedToolbarAutoHide,
    isMobile,
    isToolbarFixedToTop: isToolbarFixedToTop || Boolean(tocSelection),
    isEditable,
  })
  const commandPanelRef = useRef<HTMLDivElement>(null)
  // Destructured rather than kept as one object: the callbacks are stable, the
  // object is new on every render, and the command handler below must not be
  // re-registered each time this component renders.
  const {
    reveal: revealContextualToolbar,
    revealAndFocus: revealAutoHiddenToolbar,
    containsFocus: autoHideContainsFocus,
    release: releaseAutoHideHold,
  } = useToolbarAutoHide({
    active: isAutoHideActive,
    toolbarRef: containerRef,
    panelRef: commandPanelRef,
    // Dialogs have no anchor inside the panel for the hook to see, so they are
    // reported here: `modal` is the single slot every `showModal` dialog goes
    // through (Customize toolbar, Insert table, Sort lines, …) and the style
    // editor is the one dialog that does not use it. Dropdowns need no entry —
    // the hook finds those itself, including the ones this component does not own.
    hasOpenDialog: modal !== null || isTypographyEditorOpen,
    getEditorRootElement: () => editor.getRootElement(),
    focusEditor: () => editor.focus(),
  })
  // The collapse button is offered wherever the docked desktop ribbon is: it is
  // how the toolbar is collapsed in the first place, so it cannot wait for the
  // setting to be on. Mobile and the floating toolbar have nothing to collapse.
  const canCollapseToolbar = isEditable && !isMobile && (isToolbarFixedToTop || Boolean(tocSelection))
  const toggleToolbarCollapsed = useCallback(() => {
    application.setPreference(SUPER_TOOLBAR_AUTO_HIDE_PREF_KEY, !isToolbarCollapsePreferred).catch(console.error)
  }, [application, isToolbarCollapsePreferred])

  useEffect(() => {
    return application.keyboardService.addCommandHandler({
      command: SUPER_TOGGLE_TOOLBAR,
      category: 'Super notes',
      description: 'Toggle Super note toolbar',
      onKeyDown(event) {
        if (isMobile) {
          return
        }
        if (!alwaysShowToolbar) {
          return
        }

        // Collapsed, the shortcut is the keyboard's way to the commands: it
        // opens the panel and moves focus into it, and pressed again from
        // inside it hands focus back to the note so the panel can go. It does
        // not swap the docked ribbon for the floating toolbar in this mode — a
        // "toggle toolbar" key that could not bring hidden commands back would
        // be the one thing it is for, not working.
        if (isAutoHideActive) {
          // Every open note mounts its own toolbar and they all hear this
          // command, so answer only for the note the keystroke was made in.
          // Without this, leaving one note's toolbar would immediately pull
          // focus into another's.
          const focusedSuperEditor = ownSuperEditorElement(document.activeElement)
          if (focusedSuperEditor && focusedSuperEditor !== ownSuperEditorElement(editor.getRootElement())) {
            return
          }

          event.preventDefault()

          if (autoHideContainsFocus()) {
            releaseAutoHideHold()
            editor.focus()
          } else {
            revealAutoHiddenToolbar()
          }
          return
        }

        event.preventDefault()

        if (!isToolbarFixedToTop) {
          setIsToolbarFixedToTop(true)
          clearContainerFloatingStyles()
          toolbarStore.move(toolbarStore.first())
          return
        } else {
          setIsToolbarFixedToTop(false)
          editor.focus()
        }
      },
    })
  }, [
    alwaysShowToolbar,
    application.keyboardService,
    autoHideContainsFocus,
    clearContainerFloatingStyles,
    editor,
    isAutoHideActive,
    isMobile,
    isToolbarFixedToTop,
    releaseAutoHideHold,
    revealAutoHiddenToolbar,
    toolbarStore,
  ])

  // The container every toolbar popover is positioned against (and, where `portal` is left
  // on, portalled into): THIS toolbar's own Super editor, resolved by walking up from its
  // own Lexical root. `document.getElementById` answered the first open note's editor, which
  // with two notes open is both the wrong box to clamp against and — in single-tile layout,
  // where the inactive tile carries `hidden` — a subtree nothing renders visibly in.
  // No fallback is chained on: `superEditorPortalTarget` returns a non-nullable element,
  // ending in `document.body`, so anything after a `??` here would be unreachable.
  const popoverDocumentElement = superEditorPortalTarget(editor.getRootElement())

  const openCustomizeDialog = useCallback(() => {
    showModal(editorModalTitle('ribbonCustomize'), (onClose) => (
      <CustomizeToolbarDialog config={toolbarConfig} onChange={(next) => setToolbarConfig(next)} onClose={onClose} />
    ))
  }, [showModal, toolbarConfig, setToolbarConfig])

  // Declarative render map keyed by stable button id. The toolbar is rendered by
  // iterating the config-resolved group/button order over this map, so adding,
  // hiding, or reordering is driven entirely by the saved config. Buttons that
  // were previously gated behind `canShowAllItems` (floating selection toolbar)
  // render `null` there, preserving the exact prior behavior.
  const insertLayoutBreak = (kind: PageBreakKind) => {
    const captured = breakSelection.current
    breakSelection.current = null
    closeLayoutMenu('breaks')
    if (!isEditable || captured?.editor !== activeEditor || !activeEditor.isEditable()) {
      return
    }
    activeEditor.update(() => {
      const selection = captured.selection
      if ($isRangeSelection(selection)) {
        if (!$getNodeByKey(selection.anchor.key) || !$getNodeByKey(selection.focus.key)) {
          return
        }
        $setSelection(selection)
      }
      $insertNodeToNearestRoot($createPageBreakNode(kind))
    })
    activeEditor.focus()
  }

  const buttonRenderers: Partial<Record<ToolbarButtonId, ReactNode>> = {
    [ToolbarButtonId.Cut]: (
      <div className="flex flex-shrink-0 items-center" key="cut">
        <ToolbarButton
          name={t('cut')}
          aria-label={t('cut')}
          disabled={!hasNonCollapsedSelection}
          onSelect={handleClipboardCut}
        >
          <Icon type="scissors" size="custom" className="super-toolbar-icon" />
          <span className="sr-only">{t('cut')}</span>
        </ToolbarButton>
        <StyledTooltip showOnHover showOnMobile side="top" label={t('moreCutOptions')} localizeLabel={false}>
          <button
            type="button"
            aria-label={t('moreCutOptions')}
            ref={cutAnchorRef}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => setIsCutMenuOpen(!isCutMenuOpen)}
            className={classNames(
              'flex h-8 items-center rounded-md px-0.5 md:h-7',
              isCutMenuOpen ? 'bg-contrast' : 'hover:bg-contrast',
            )}
          >
            <Icon type="chevron-down" size="custom" className="h-4 w-4 md:h-3.5 md:w-3.5" />
          </button>
        </StyledTooltip>
      </div>
    ),
    [ToolbarButtonId.Copy]: (
      <div className="flex flex-shrink-0 items-center" key="copy">
        <ToolbarButton
          name={t('copy')}
          aria-label={t('copy')}
          disabled={!hasNonCollapsedSelection}
          onSelect={handleClipboardCopy}
        >
          <Icon type="copy" size="custom" className="super-toolbar-icon" />
          <span className="sr-only">{t('copy')}</span>
        </ToolbarButton>
        <StyledTooltip showOnHover showOnMobile side="top" label={t('moreCopyOptions')} localizeLabel={false}>
          <button
            type="button"
            aria-label={t('moreCopyOptions')}
            ref={copyAnchorRef}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => setIsCopyMenuOpen(!isCopyMenuOpen)}
            className={classNames(
              'flex h-8 items-center rounded-md px-0.5 md:h-7',
              isCopyMenuOpen ? 'bg-contrast' : 'hover:bg-contrast',
            )}
          >
            <Icon type="chevron-down" size="custom" className="h-4 w-4 md:h-3.5 md:w-3.5" />
          </button>
        </StyledTooltip>
      </div>
    ),
    [ToolbarButtonId.Paste]: (
      <div className="flex flex-shrink-0 items-center" key="paste">
        <ToolbarButton name={t('paste')} aria-label={t('paste')} onSelect={() => void handleClipboardPaste()}>
          <Icon type="clipboard" size="custom" className="super-toolbar-icon" />
          <span className="sr-only">{t('paste')}</span>
        </ToolbarButton>
        <StyledTooltip showOnHover showOnMobile side="top" label={t('morePasteOptions')} localizeLabel={false}>
          <button
            type="button"
            aria-label={t('morePasteOptions')}
            ref={pasteAnchorRef}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => setIsPasteMenuOpen(!isPasteMenuOpen)}
            className={classNames(
              'flex h-8 items-center rounded-md px-0.5 md:h-7',
              isPasteMenuOpen ? 'bg-contrast' : 'hover:bg-contrast',
            )}
          >
            <Icon type="chevron-down" size="custom" className="h-4 w-4 md:h-3.5 md:w-3.5" />
          </button>
        </StyledTooltip>
      </div>
    ),
    [ToolbarButtonId.TableOfContents]: canShowAllItems ? (
      <ToolbarButton
        name={t('tocName', { defaultValue: 'Table of Contents' })}
        iconName="toc"
        active={isTOCOpen}
        onSelect={() => setIsTOCOpen(!isTOCOpen)}
        ref={tocAnchorRef}
      >
        <Icon type="toc" size="small" />
        <span className="ms-1.5 text-sm">{t('tocNavigateHeadings', { defaultValue: 'Navigate headings' })}</span>
      </ToolbarButton>
    ) : null,
    [ToolbarButtonId.InsertTableOfContents]: canShowAllItems ? (
      <ToolbarButton
        name={t('tocInsert', { defaultValue: 'Insert table of contents' })}
        onSelect={() => TableOfContentsBlock.onSelect(editor)}
      >
        <Icon type="toc" size="small" />
        <span className="ml-1.5 text-sm">{t('tocInsertAction', { defaultValue: 'Insert' })}</span>
      </ToolbarButton>
    ) : null,
    [ToolbarButtonId.FormatTableOfContents]: canShowAllItems ? <TableOfContentsFormatButton /> : null,
    [ToolbarButtonId.Search]: canShowAllItems ? (
      <ToolbarButton
        name={t('notes:findInNote')}
        onSelect={() => editor.dispatchCommand(OPEN_SUPER_SEARCH_COMMAND, undefined)}
      >
        <Icon type="search" size="custom" className="super-toolbar-icon" />
        <span className="ms-1.5 text-sm leading-none">{t('ribbonGroup_find')}</span>
      </ToolbarButton>
    ) : null,
    [ToolbarButtonId.FindReplace]: canShowAllItems ? (
      <ToolbarButton
        name={t('ribbonFindReplaceNote')}
        onSelect={() => editor.dispatchCommand(OPEN_SUPER_SEARCH_REPLACE_COMMAND, undefined)}
      >
        <Icon type="search" size="custom" className="super-toolbar-icon" />
        <span className="ms-1.5 text-sm leading-none">{t('ribbonFindReplace')}</span>
      </ToolbarButton>
    ) : null,
    [ToolbarButtonId.FindNext]: canShowAllItems ? (
      <ToolbarButton
        name={t('ribbonFindNext')}
        onSelect={() => editor.dispatchCommand(SUPER_SEARCH_GO_TO_NEXT_COMMAND, undefined)}
      >
        <Icon type="arrow-down" size="custom" className="super-toolbar-icon" />
        <span className="ms-1.5 text-sm leading-none">{t('ribbonFindNext')}</span>
      </ToolbarButton>
    ) : null,
    [ToolbarButtonId.SelectAll]: canShowAllItems ? (
      <ToolbarButton
        name={t('selectAll')}
        onSelect={() => {
          selectNoteContents(editor)
        }}
      >
        <Icon type="select-all" size="custom" className="super-toolbar-icon" />
        <span className="ms-1.5 text-sm leading-none">{t('selectAll')}</span>
      </ToolbarButton>
    ) : null,
    [ToolbarButtonId.SelectAllText]: canShowAllItems ? (
      <ToolbarButton
        name={t('selectAllText')}
        onSelect={() => {
          // Select only the TEXT content (first text start → last text end), as
          // distinct from "Select all" (which selects every root child including
          // decorator/embed blocks). Safe no-op on an empty/text-less document.
          selectNoteContents(editor, true)
        }}
      >
        <Icon type="select-all-text" size="custom" className="super-toolbar-icon" />
        <span className="ms-1.5 text-sm leading-none">{t('selectAllText')}</span>
      </ToolbarButton>
    ) : null,
    [ToolbarButtonId.Deselect]: canShowAllItems ? (
      <ToolbarButton
        name={t('deselectAll')}
        onSelect={() => {
          editor.update(() => {
            $setSelection(null)
          })
          // Clearing the Lexical selection alone leaves the browser's native
          // selection highlight in place (so the text still looks selected and
          // the button appears to do nothing) — remove the DOM ranges too.
          window.getSelection()?.removeAllRanges()
        }}
      >
        <Icon type="close" size="custom" className="super-toolbar-icon" />
        <span className="ms-1.5 text-sm leading-none">{t('deselectAll')}</span>
      </ToolbarButton>
    ) : null,
    [ToolbarButtonId.Undo]: canShowAllItems ? (
      <div className="flex flex-shrink-0 items-center" key="undo">
        <ToolbarButton
          name={t('undo')}
          aria-label={t('undo')}
          iconName="undo"
          disabled={!canUndo}
          onSelect={() => editor.dispatchCommand(UNDO_COMMAND, undefined)}
        />
        <StyledTooltip
          showOnHover
          showOnMobile
          side="top"
          label={historySnapshot.undoDepth === 0 ? t('undoHistoryEmpty') : t('undoHistoryAvailable')}
          localizeLabel={false}
        >
          <button
            type="button"
            aria-label={t('undoHistory')}
            ref={undoAnchorRef}
            aria-disabled={historySnapshot.undoDepth === 0}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              if (historySnapshot.undoDepth > 0) {
                setIsUndoMenuOpen(!isUndoMenuOpen)
              }
            }}
            className={classNames(
              'flex h-8 items-center rounded-md px-0.5 md:h-7',
              historySnapshot.undoDepth === 0
                ? 'cursor-default opacity-40'
                : isUndoMenuOpen
                  ? 'bg-contrast'
                  : 'hover:bg-contrast',
            )}
          >
            <Icon type="chevron-down" size="custom" className="h-4 w-4 md:h-3.5 md:w-3.5" />
          </button>
        </StyledTooltip>
      </div>
    ) : null,
    [ToolbarButtonId.Redo]: canShowAllItems ? (
      <div className="flex flex-shrink-0 items-center" key="redo">
        <ToolbarButton
          name={t('redo')}
          aria-label={t('redo')}
          iconName="redo"
          disabled={!canRedo}
          onSelect={() => editor.dispatchCommand(REDO_COMMAND, undefined)}
        />
        <StyledTooltip
          showOnHover
          showOnMobile
          side="top"
          label={historySnapshot.redoDepth === 0 ? t('redoHistoryEmpty') : t('redoHistoryAvailable')}
          localizeLabel={false}
        >
          <button
            type="button"
            aria-label={t('redoHistory')}
            ref={redoAnchorRef}
            aria-disabled={historySnapshot.redoDepth === 0}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              if (historySnapshot.redoDepth > 0) {
                setIsRedoMenuOpen(!isRedoMenuOpen)
              }
            }}
            className={classNames(
              'flex h-8 items-center rounded-md px-0.5 md:h-7',
              historySnapshot.redoDepth === 0
                ? 'cursor-default opacity-40'
                : isRedoMenuOpen
                  ? 'bg-contrast'
                  : 'hover:bg-contrast',
            )}
          >
            <Icon type="chevron-down" size="custom" className="h-4 w-4 md:h-3.5 md:w-3.5" />
          </button>
        </StyledTooltip>
      </div>
    ) : null,
    [ToolbarButtonId.Print]: canShowAllItems ? (
      <ToolbarButton
        name={t('ribbonPrint', { defaultValue: 'Print' })}
        aria-label={t('ribbonPrint', { defaultValue: 'Print' })}
        iconName="print"
        onSelect={() => printActiveNote({ noteUuid: activeNoteUuid })}
      />
    ) : null,
    [ToolbarButtonId.BlockStyle]: (
      <ToolbarButton
        name={t('formattingOptions')}
        onSelect={() => {
          setIsTextStyleMenuOpen(!isTextStyleMenuOpen)
        }}
        ref={textStyleAnchorRef}
        className={isTextStyleMenuOpen ? 'md:bg-default' : ''}
      >
        <Icon type={blockTypeToIconName[blockType]} size="custom" className="super-toolbar-icon" />
        <Icon type="chevron-down" size="custom" className="ms-2 h-4 w-4 md:h-3.5 md:w-3.5" />
      </ToolbarButton>
    ),
    [ToolbarButtonId.Bold]: (
      <ToolbarButton
        name={t('bold')}
        iconName="bold"
        active={isBold}
        onSelect={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, 'bold')}
      />
    ),
    [ToolbarButtonId.Italic]: (
      <ToolbarButton
        name={t('italic')}
        iconName="italic"
        active={isItalic}
        onSelect={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, 'italic')}
      />
    ),
    [ToolbarButtonId.Underline]: (
      <ToolbarButton
        name={t('underline')}
        iconName="underline"
        active={isUnderline}
        onSelect={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, 'underline')}
      />
    ),
    [ToolbarButtonId.Strikethrough]: (
      <ToolbarButton
        name={t('strikethrough')}
        iconName="strikethrough"
        active={isStrikethrough}
        onSelect={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, 'strikethrough')}
      />
    ),
    [ToolbarButtonId.Subscript]: (
      <ToolbarButton
        name={t('subscript')}
        iconName="subscript"
        active={isSubscript}
        onSelect={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, 'subscript')}
      />
    ),
    [ToolbarButtonId.Superscript]: (
      <ToolbarButton
        name={t('superscript')}
        iconName="superscript"
        active={isSuperscript}
        onSelect={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, 'superscript')}
      />
    ),
    [ToolbarButtonId.InlineCode]: (
      <ToolbarButton
        name={t('checklistInlineCode')}
        iconName="inline-code"
        active={isCode}
        onSelect={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, 'code')}
      />
    ),
    [ToolbarButtonId.Link]: (
      <ToolbarButton
        name={t('link')}
        ribbonLabel={t('link')}
        iconName="link"
        active={!!linkNode}
        onSelect={() => {
          editor.dispatchCommand(TOGGLE_LINK_AND_EDIT_COMMAND, '')
        }}
      />
    ),
    [ToolbarButtonId.FormatPainter]: (
      <ToolbarButton
        name={t('formatPainter')}
        active={painter.armed}
        className="w-full justify-center"
        onSelect={() => editor.dispatchCommand(FORMAT_PAINTER_TOGGLE, undefined)}
      >
        <div className="flex flex-col items-center justify-center gap-1">
          <Icon type="pencil" size="custom" className="h-9 w-9 !text-current md:h-8 md:w-8 [&>path]:!text-current" />
          <span className="text-center text-[10px] leading-none md:text-xs">{t('ribbonGroup_formatPainter')}</span>
        </div>
      </ToolbarButton>
    ),
    [ToolbarButtonId.TextColor]: (
      <ToolbarButton
        name={t('textColor')}
        aria-label={t('textColor')}
        onSelect={() => setIsTextColorMenuOpen(!isTextColorMenuOpen)}
        ref={textColorAnchorRef}
        className={isTextColorMenuOpen ? 'md:bg-default' : ''}
      >
        <span className="flex flex-col items-center justify-center leading-none">
          <span className="text-sm font-semibold">A</span>
          <span className="bg-info -mt-0.5 h-1 w-3.5 rounded-sm" />
        </span>
      </ToolbarButton>
    ),
    [ToolbarButtonId.HighlightColor]: (
      <ToolbarButton
        name={t('highlightColor')}
        aria-label={t('highlightColor')}
        onSelect={() => setIsBgColorMenuOpen(!isBgColorMenuOpen)}
        ref={bgColorAnchorRef}
        className={isBgColorMenuOpen ? 'md:bg-default' : ''}
      >
        <span className="flex flex-col items-center justify-center leading-none">
          <Icon type="highlighter" size="custom" className="super-toolbar-icon !text-current [&>path]:!text-current" />
          <span className="bg-info -mt-0.5 h-1 w-3.5 rounded-sm" />
        </span>
      </ToolbarButton>
    ),
    [ToolbarButtonId.Emphasis]: (
      <ToolbarButton
        name={t('emphasisMarks')}
        iconName="emphasis-marks"
        onSelect={() => toggleSelectionStyle('text-emphasis', 'filled dot')}
      />
    ),
    [ToolbarButtonId.Outline]: (
      <div
        className="hover:border-border flex h-8 flex-shrink-0 items-center overflow-hidden rounded-md border border-transparent md:h-7"
        key="outlineControl"
      >
        <ToolbarButton
          name={t('outlineTextStroke')}
          iconName="outline-text"
          onSelect={() => toggleSelectionStyle('-webkit-text-stroke', '1px currentColor')}
        />
        <button
          type="button"
          aria-label={t('outlineTextStroke')}
          title={t('outlineTextStroke')}
          ref={outlineAnchorRef}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => setIsOutlineMenuOpen(!isOutlineMenuOpen)}
          className={classNames(
            'border-border hover:bg-contrast flex h-full items-center border-s px-0.5',
            isOutlineMenuOpen ? 'bg-contrast' : '',
          )}
        >
          <Icon type="chevron-down" size="custom" className="h-4 w-4 md:h-3.5 md:w-3.5" />
        </button>
      </div>
    ),
    [ToolbarButtonId.Kerning]: (
      <div
        className="hover:border-border flex h-8 flex-shrink-0 items-center overflow-hidden rounded-md border border-transparent md:h-7"
        key="kerningControl"
      >
        <ToolbarButton
          name={t('letterSpacingKerning')}
          iconName="line-width"
          onSelect={() => setIsKerningMenuOpen(!isKerningMenuOpen)}
        />
        <button
          type="button"
          aria-label={t('letterSpacingKerning')}
          title={t('letterSpacingKerning')}
          ref={kerningAnchorRef}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => setIsKerningMenuOpen(!isKerningMenuOpen)}
          className={classNames(
            'border-border hover:bg-contrast flex h-full items-center border-s px-0.5',
            isKerningMenuOpen ? 'bg-contrast' : '',
          )}
        >
          <Icon type="chevron-down" size="custom" className="h-4 w-4 md:h-3.5 md:w-3.5" />
        </button>
      </div>
    ),
    [ToolbarButtonId.WordSpacing]: (
      <div
        className="hover:border-border flex h-8 flex-shrink-0 items-center overflow-hidden rounded-md border border-transparent md:h-7"
        key="wordSpacingControl"
      >
        <ToolbarButton
          name={t('wordSpacing')}
          iconName="word-spacing"
          onSelect={() => setIsWordSpacingMenuOpen(!isWordSpacingMenuOpen)}
        />
        <button
          type="button"
          aria-label={t('wordSpacing')}
          title={t('wordSpacing')}
          ref={wordSpacingAnchorRef}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => setIsWordSpacingMenuOpen(!isWordSpacingMenuOpen)}
          className={classNames(
            'border-border hover:bg-contrast flex h-full items-center border-s px-0.5',
            isWordSpacingMenuOpen ? 'bg-contrast' : '',
          )}
        >
          <Icon type="chevron-down" size="custom" className="h-4 w-4 md:h-3.5 md:w-3.5" />
        </button>
      </div>
    ),
    [ToolbarButtonId.ClearTypography]: (
      <ToolbarButton
        name={t('clearTypography')}
        iconName="trash-sweep"
        onSelect={() =>
          applyStyleText({
            'text-emphasis': null,
            '-webkit-text-stroke': null,
            'letter-spacing': null,
            'word-spacing': null,
          })
        }
      />
    ),
    [ToolbarButtonId.FontSize]: (
      <div
        className="border-border bg-default focus-within:border-info flex h-8 flex-shrink-0 items-center overflow-hidden rounded-md border md:h-7"
        key="fontSizeInput"
      >
        <input
          type="text"
          inputMode="numeric"
          aria-label={t('fontSize')}
          title={t('fontSize')}
          value={fontSizeInput.replace(/[0-9]/g, (digit) => toolbarNumber.format(Number(digit)))}
          onFocus={(event) => {
            captureFontSizeSelection()
            event.target.select()
          }}
          onChange={(event) => {
            // Allow only digits while typing; apply on Enter/blur.
            setFontSizeInput(normalizeDecimalDigits(event.target.value).replace(/[^0-9]/g, ''))
          }}
          onBlur={() => {
            const next = parseInt(fontSizeInput, 10)
            applyFontSize(Number.isNaN(next) ? currentFontSize : next)
          }}
          onKeyDown={(event) => {
            // Don't let the Ariakit toolbar hijack typing/arrow keys.
            event.stopPropagation()
            if (event.key === 'Enter') {
              const next = parseInt(normalizeDecimalDigits(event.currentTarget.value), 10)
              applyFontSize(Number.isNaN(next) ? currentFontSize : next)
              ;(event.target as HTMLInputElement).blur()
            } else if (event.key === 'Escape') {
              setFontSizeInput(String(currentFontSize))
              ;(event.target as HTMLInputElement).blur()
            }
          }}
          className="h-full w-9 bg-transparent px-1 text-center text-sm focus:outline-none"
        />
        <button
          type="button"
          aria-label={t('chooseFontSize')}
          title={t('fontSize')}
          ref={fontSizeAnchorRef}
          onMouseDown={(event) => {
            // Keep the editor selection alive when opening the preset list.
            event.preventDefault()
            captureFontSizeSelection()
          }}
          onClick={() => setIsFontSizeMenuOpen(!isFontSizeMenuOpen)}
          className={classNames(
            'border-border hover:bg-contrast flex h-full items-center border-s px-0.5',
            isFontSizeMenuOpen ? 'bg-contrast' : '',
          )}
        >
          <Icon type="chevron-down" size="custom" className="h-4 w-4 md:h-3.5 md:w-3.5" />
        </button>
      </div>
    ),
    // A-/A+ rendered as one connected cell so they always stay together on a
    // single line (never split across the group's wrapped rows).
    [ToolbarButtonId.FontSizeStepper]: (
      <div className="flex flex-shrink-0 items-center" key="fontSizeStepper">
        <ToolbarButton name={t('decreaseFontSize')} onSelect={() => stepFontSize(-1)}>
          <span className="text-xs leading-none font-semibold">A&minus;</span>
        </ToolbarButton>
        <ToolbarButton name={t('increaseFontSize')} onSelect={() => stepFontSize(1)}>
          <span className="text-sm leading-none font-semibold">A+</span>
        </ToolbarButton>
      </div>
    ),
    [ToolbarButtonId.FontFamily]: (
      <ToolbarButton
        name={t('fontFamily')}
        onSelect={() => setIsFontFamilyMenuOpen(!isFontFamilyMenuOpen)}
        ref={fontFamilyAnchorRef}
        className={isFontFamilyMenuOpen ? 'md:bg-default' : ''}
      >
        <span
          className="max-w-[6.5rem] overflow-hidden text-sm leading-none text-ellipsis whitespace-nowrap"
          style={{ fontFamily: currentFontFamily || undefined }}
        >
          {fontDisplayName(activeFont)}
        </span>
        <Icon type="chevron-down" size="custom" className="ms-1 h-4 w-4 md:h-3.5 md:w-3.5" />
      </ToolbarButton>
    ),
    [ToolbarButtonId.FontWeight]: (
      <ToolbarButton
        name={t('styleEditorWeight')}
        onSelect={() => setIsFontWeightMenuOpen(!isFontWeightMenuOpen)}
        ref={fontWeightAnchorRef}
        className={isFontWeightMenuOpen ? 'md:bg-default' : ''}
      >
        <span className="max-w-[6.5rem] overflow-hidden text-sm leading-none text-ellipsis whitespace-nowrap">
          {t(`fontPickerWeight_${activeWeight}`)}
        </span>
        <Icon type="chevron-down" size="custom" className="ms-1 h-4 w-4 md:h-3.5 md:w-3.5" />
      </ToolbarButton>
    ),
    [ToolbarButtonId.BulletedList]: (
      <div
        className="hover:border-border flex h-8 flex-shrink-0 items-center overflow-hidden rounded-md border border-transparent md:h-7"
        key="bulletedListControl"
      >
        <ToolbarButton
          name={t('contextBulletedList')}
          iconName="list-bulleted"
          active={blockType === 'bullet'}
          onSelect={() => toggleList('bullet')}
        />
        <button
          type="button"
          aria-label={t('bulletedListMarkers')}
          title={t('bulletedListMarkers')}
          ref={bulletStyleAnchorRef}
          onMouseDown={(event) => event.preventDefault()}
          onClick={toggleBulletStyleMenu}
          className={classNames(
            'border-border hover:bg-contrast flex h-full items-center border-s px-0.5',
            isBulletStyleMenuOpen ? 'bg-contrast' : '',
          )}
        >
          <Icon type="chevron-down" size="custom" className="h-4 w-4 md:h-3.5 md:w-3.5" />
        </button>
      </div>
    ),
    [ToolbarButtonId.NumberedList]: (
      <div
        className="hover:border-border flex h-8 flex-shrink-0 items-center overflow-hidden rounded-md border border-transparent md:h-7"
        key="numberedListControl"
      >
        <ToolbarButton
          name={t('contextNumberedList')}
          iconName="list-numbered"
          active={blockType === 'number'}
          onSelect={() => toggleList('number')}
        />
        <button
          type="button"
          aria-label={t('numberedListMarkers')}
          title={t('numberedListMarkers')}
          ref={numberStyleAnchorRef}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => setIsNumberStyleMenuOpen(!isNumberStyleMenuOpen)}
          className={classNames(
            'border-border hover:bg-contrast flex h-full items-center border-s px-0.5',
            isNumberStyleMenuOpen ? 'bg-contrast' : '',
          )}
        >
          <Icon type="chevron-down" size="custom" className="h-4 w-4 md:h-3.5 md:w-3.5" />
        </button>
      </div>
    ),
    [ToolbarButtonId.MultiLevelList]: (
      <ToolbarButton
        name={t('multilevelList')}
        onSelect={openMultilevelConfigurator}
        ref={multilevelAnchorRef}
        className={isMultilevelMenuOpen ? 'md:bg-default' : ''}
      >
        <Icon type="list-numbered" size="custom" className="super-toolbar-icon" />
        <span className="-ml-0.5 text-[0.6rem] leading-none font-bold">+</span>
        <Icon type="chevron-down" size="custom" className="ms-1 h-4 w-4 md:h-3.5 md:w-3.5" />
      </ToolbarButton>
    ),
    [ToolbarButtonId.Quote]: (
      <ToolbarButton
        name={t('quote')}
        iconName="quote"
        active={blockType === 'quote'}
        onSelect={() => QuoteBlock.onSelect(editor)}
      />
    ),
    [ToolbarButtonId.CodeBlock]: (
      <ToolbarButton name={t('codeBlock')} iconName="code" active={blockType === 'code'} onSelect={insertCodeBlock} />
    ),
    [ToolbarButtonId.ChangeCase]: (
      <ToolbarButton
        name={t('changeCase')}
        onSelect={() => setIsCaseMenuOpen(!isCaseMenuOpen)}
        ref={caseAnchorRef}
        className={isCaseMenuOpen ? 'md:bg-default' : ''}
      >
        <span className="text-xs leading-none font-semibold">aA</span>
        <Icon type="chevron-down" size="custom" className="ms-1 h-4 w-4 md:h-3.5 md:w-3.5" />
      </ToolbarButton>
    ),
    [ToolbarButtonId.SortLines]: (
      <ToolbarButton
        name={t('sortAndDedupeLines')}
        onSelect={() => setIsSortMenuOpen(!isSortMenuOpen)}
        ref={sortAnchorRef}
        className={isSortMenuOpen ? 'md:bg-default' : ''}
      >
        <Icon type="sort-descending" size="custom" className="super-toolbar-icon" />
        <Icon type="chevron-down" size="custom" className="ms-1 h-4 w-4 md:h-3.5 md:w-3.5" />
      </ToolbarButton>
    ),
    [ToolbarButtonId.AlignLeft]: (
      <ToolbarButton
        name={t('alignLeft')}
        iconName="align-left"
        active={elementFormat === 'left'}
        onSelect={() => LeftAlignBlock.onSelect(activeEditor)}
      />
    ),
    [ToolbarButtonId.AlignCenter]: (
      <ToolbarButton
        name={t('alignCenter')}
        iconName="align-center"
        active={elementFormat === 'center'}
        onSelect={() => CenterAlignBlock.onSelect(activeEditor)}
      />
    ),
    [ToolbarButtonId.AlignRight]: (
      <ToolbarButton
        name={t('alignRight')}
        iconName="align-right"
        active={elementFormat === 'right'}
        onSelect={() => RightAlignBlock.onSelect(activeEditor)}
      />
    ),
    [ToolbarButtonId.AlignJustify]: (
      <ToolbarButton
        name={t('justify')}
        iconName="align-justify"
        active={elementFormat === 'justify'}
        onSelect={() => JustifyAlignBlock.onSelect(activeEditor)}
      />
    ),
    [ToolbarButtonId.Indent]: (
      <ToolbarButton
        name={t('settings:shortcutSettingsIndent')}
        iconName={IndentBlock.iconName}
        onSelect={() => IndentBlock.onSelect(editor)}
      />
    ),
    [ToolbarButtonId.Outdent]: (
      <ToolbarButton
        name={t('settings:shortcutSettingsOutdent')}
        iconName={OutdentBlock.iconName}
        onSelect={() => OutdentBlock.onSelect(editor)}
      />
    ),
    [ToolbarButtonId.ParagraphLayout]: (
      <ToolbarButton
        name={t('paragraphLayout')}
        onSelect={() => setIsParagraphLayoutMenuOpen(!isParagraphLayoutMenuOpen)}
        ref={paragraphLayoutAnchorRef}
        className={isParagraphLayoutMenuOpen ? 'md:bg-default' : ''}
      >
        <Icon type="paragraph" size="custom" className="super-toolbar-icon" />
        <Icon type="chevron-down" size="custom" className="ms-1 h-4 w-4 md:h-3.5 md:w-3.5" />
      </ToolbarButton>
    ),
    [ToolbarButtonId.ListStyle]: (
      <ToolbarButton
        name={t('listStyleMarker')}
        onSelect={() => setIsListStyleMenuOpen(!isListStyleMenuOpen)}
        ref={listStyleAnchorRef}
        className={isListStyleMenuOpen ? 'md:bg-default' : ''}
      >
        <Icon type="list-bulleted" size="custom" className="super-toolbar-icon" />
        <Icon type="chevron-down" size="custom" className="ms-1 h-4 w-4 md:h-3.5 md:w-3.5" />
      </ToolbarButton>
    ),
    [ToolbarButtonId.FormattingMarks]: (
      <ToolbarButton name={t('formattingMarks')} active={marksOn} onSelect={toggleMarks}>
        <span className="text-base leading-none font-semibold">¶</span>
      </ToolbarButton>
    ),
    // Standard Red Notes — checklist bulk completion. All three are disabled
    // (aria-disabled, so the tooltip still explains why) when the selection
    // touches no checklist row; the tooltip then tells the user what to do.
    [ToolbarButtonId.CompleteAllChecklistItems]: (
      <ToolbarButton
        aria-label={t('completeAllChecklistItems')}
        name={
          <>
            <div className="mb-1 font-semibold">{t('completeAllChecklistItems')}</div>
            <div className="max-w-[35ch] text-xs">
              {hasChecklistSelection ? t('completeAllChecklistItemsDescription') : t('noChecklistItemsSelected')}
            </div>
          </>
        }
        disabled={!hasChecklistSelection}
        onSelect={completeAllChecklistItems}
      >
        <Icon type="list-check" size="custom" className="super-toolbar-icon !text-current" />
        <span className="ms-1.5 text-xs whitespace-nowrap">{t('checklistRibbonCompleteAll')}</span>
      </ToolbarButton>
    ),
    [ToolbarButtonId.CompleteSelectedChecklistItems]: (
      <ToolbarButton
        aria-label={t('completeSelectedChecklistItems')}
        name={hasChecklistSelection ? t('completeSelectedChecklistItems') : t('noChecklistItemsSelected')}
        disabled={!hasChecklistSelection}
        onSelect={completeSelectedChecklistItems}
      >
        <Icon type="check-circle-filled" size="custom" className="super-toolbar-icon !text-current" />
        <span className="ms-1.5 text-xs whitespace-nowrap">{t('checklistRibbonCompleteSelected')}</span>
      </ToolbarButton>
    ),
    [ToolbarButtonId.UncompleteSelectedChecklistItems]: (
      <ToolbarButton
        aria-label={t('uncompleteSelectedChecklistItems')}
        name={hasChecklistSelection ? t('uncompleteSelectedChecklistItems') : t('noChecklistItemsSelected')}
        disabled={!hasChecklistSelection}
        onSelect={uncompleteSelectedChecklistItems}
      >
        <Icon type="check-circle" size="custom" className="super-toolbar-icon !text-current" />
        <span className="ms-1.5 text-xs whitespace-nowrap">{t('checklistRibbonReopenSelected')}</span>
      </ToolbarButton>
    ),
    [ToolbarButtonId.IndentChecklistItems]: (
      <ToolbarButton
        name={t('checklistIncreaseLevel', { defaultValue: 'Increase checklist level' })}
        aria-label={t('checklistIncreaseLevel', { defaultValue: 'Increase checklist level' })}
        disabled={!hasChecklistSelection}
        onSelect={() => IndentBlock.onSelect(activeEditor)}
      >
        <Icon type={IndentBlock.iconName} size="custom" className="super-toolbar-icon !text-current" />
        <span className="ms-1.5 text-xs whitespace-nowrap">{t('checklistRibbonIndent')}</span>
      </ToolbarButton>
    ),
    [ToolbarButtonId.ChecklistTotal]: <InsertChecklistTotalButton ribbonLabel={t('checklistRibbonTotal')} />,
    [ToolbarButtonId.OutdentChecklistItems]: (
      <ToolbarButton
        name={t('checklistDecreaseLevel', { defaultValue: 'Decrease checklist level' })}
        aria-label={t('checklistDecreaseLevel', { defaultValue: 'Decrease checklist level' })}
        disabled={!hasChecklistSelection}
        onSelect={() => OutdentBlock.onSelect(activeEditor)}
      >
        <Icon type={OutdentBlock.iconName} size="custom" className="super-toolbar-icon !text-current" />
        <span className="ms-1.5 text-xs whitespace-nowrap">{t('checklistRibbonOutdent')}</span>
      </ToolbarButton>
    ),
    // Standard Red Notes — opens the Checklists subsection. Never disabled: most
    // of what it hosts (the two recurrence settings, Generate now, move-completed)
    // is note- or account-wide and does not need a checklist under the caret.
    [ToolbarButtonId.ChecklistSettings]: (
      <ToolbarButton
        aria-label={t('checklistSettings')}
        name={
          <>
            <div className="mb-1 font-semibold">{t('checklistSettings')}</div>
            <div className="max-w-[35ch] text-xs">{t('checklistSettingsTooltip')}</div>
          </>
        }
        onSelect={() => setIsChecklistSettingsMenuOpen(!isChecklistSettingsMenuOpen)}
        ref={checklistSettingsAnchorRef}
        className={isChecklistSettingsMenuOpen ? 'md:bg-default' : ''}
      >
        <Icon type="tune" size="custom" className="super-toolbar-icon !text-current" />
        <span className="ms-1.5 text-xs whitespace-nowrap">{t('checklistRibbonSettings')}</span>
      </ToolbarButton>
    ),
    // Standard Red Notes — one-click Mermaid diagram insert on the Home tab. The
    // label comes from the shared block catalog (same string, same 'editor'
    // translation key as the Insert-tab entry and the slash picker), and the
    // action is MermaidBlock.onSelect itself: no second insertion mechanism.
    [ToolbarButtonId.InsertMermaid]: (
      <ToolbarButton
        name={translateBlockName(MermaidBlock.name, t)}
        iconName="diagram"
        onSelect={() => MermaidBlock.onSelect(editor)}
      />
    ),
    // Standard Red Notes: the former general Insert dropdown (InsertMenu) and its
    // quick-insert siblings (InsertTable / InsertImageFile / InsertDrawing /
    // InsertEquation / InsertFootnote) were replaced by always-visible captioned
    // catalog sections, rendered by the Insert special-case in the group renderer
    // (see `activeGroups.map`, `group.id === ToolbarGroupId.Insert`). The slash
    // ("/") BlockPicker still provides search-driven insert everywhere.
    // Live speech-to-text toggle. DictationButton encapsulates the existing STT
    // start/stop logic and self-hides unless the user opted in AND the browser
    // supports SpeechRecognition, so it renders null when unavailable.
    [ToolbarButtonId.Dictation]: <DictationButton />,
    [ToolbarButtonId.NoteFromSelection]: (
      <ToolbarButton
        name={
          <>
            <div className="mb-1 font-semibold">{t('createNoteFromSelectionTitle')}</div>
            <div className="max-w-[35ch] text-xs">{t('createNoteFromSelectionDescription')}</div>
          </>
        }
        iconName="notes"
        aria-label={t('createNoteFromSelectionTitle')}
        ribbonLabel={t('insertFromSelection')}
        onSelect={() => {
          editor.dispatchCommand(CREATE_NOTE_FROM_SELECTION_COMMAND, undefined)
        }}
        disabled={!hasNonCollapsedSelection}
      />
    ),
    [ToolbarButtonId.AI]: (
      <InsertSectionsBar
        sections={[
          {
            key: 'assistant',
            caption: t('settings:assistant'),
            fullHeight: true,
            rows: [
              [
                <ToolbarButton
                  key="launch"
                  iconName="assistant"
                  name={t('settings:openAssistant')}
                  ribbonLabel={t('settings:openAssistant')}
                  onSelect={() => {
                    if (!focusAssistantWindowIfOpen()) {
                      application.paneController.presentPane(AppPaneId.Assistant)
                    }
                  }}
                />,
              ],
            ],
          },
          {
            key: 'agents',
            caption: t('ribbonAgents'),
            fullHeight: true,
            rows: [
              [
                <div key="access" className="flex flex-col items-start gap-1">
                  <ToolbarButton
                    name={t('assistantToolPermissions')}
                    onSelect={() => application.preferencesController.openPreferences('assistant', 'behavior')}
                  >
                    <Icon type="settings" size="small" />
                    <span className="ms-1.5 text-xs whitespace-nowrap">{t('assistantToolPermissions')}</span>
                  </ToolbarButton>
                  <ToolbarButton
                    name={t('settings:mcpTokenTitle')}
                    onSelect={() => application.preferencesController.openPreferences('security', 'tokens')}
                  >
                    <Icon type="safe" size="small" />
                    <span className="ms-1.5 text-xs whitespace-nowrap">{t('settings:mcpTokenTitle')}</span>
                  </ToolbarButton>
                </div>,
              ],
            ],
          },
          {
            key: 'actions',
            caption: t('ribbonTextActions'),
            fullHeight: true,
            rows: [
              [
                <ToolbarButton
                  key="highlight"
                  name={t('highlight')}
                  iconName="draw"
                  ribbonLabel={t('highlight')}
                  active={isHighlight}
                  onSelect={() => activeEditor.dispatchCommand(FORMAT_TEXT_COMMAND, 'highlight')}
                />,
                <SelectionTools
                  key="tools"
                  editor={activeEditor}
                  hasSelection={hasNonCollapsedSelection}
                  noteUuid={activeNoteUuid}
                />,
              ],
            ],
          },
        ]}
      />
    ),
    // Standard Red Notes — per-note page Layout controls. These set the active
    // note's persisted layout used when printing / exporting (see applyPrintLayout).
    [ToolbarButtonId.PageSize]: (
      <LayoutRibbonButton
        label={t('layoutPageSize')}
        value={
          noteLayout.pageSizeId === CUSTOM_PAGE_SIZE_ID
            ? t('layoutCustom')
            : t(`layoutPaper_${resolvedPageSize.id}`, { defaultValue: resolvedPageSize.label })
        }
        icon="file-doc"
        open={layoutMenu === 'size'}
        anchor={pageSizeAnchorRef}
        onSelect={() => toggleLayoutMenu('size')}
      />
    ),
    [ToolbarButtonId.PagedEditing]: (
      <ToolbarButton
        name={t('layoutEditOnPages', { defaultValue: 'Edit on pages' })}
        aria-label={t('layoutEditOnPages', { defaultValue: 'Edit on pages' })}
        aria-pressed={noteLayout.pagedEditing}
        active={noteLayout.pagedEditing}
        onSelect={() => updateNoteLayout({ pagedEditing: !noteLayout.pagedEditing })}
      >
        <Icon type="file-doc" size="small" />
        <span className="ms-1 text-xs whitespace-nowrap">
          {noteLayout.pagedEditing
            ? t('layoutPages', { defaultValue: 'Pages' })
            : t('layoutContinuous', { defaultValue: 'Continuous' })}
        </span>
      </ToolbarButton>
    ),
    [ToolbarButtonId.PagePreview]: (
      <ToolbarButton
        name={t('layoutPagePreview', { defaultValue: 'Page preview' })}
        aria-label={t('layoutPagePreview', { defaultValue: 'Page preview' })}
        aria-pressed={noteLayout.pagePreview}
        active={noteLayout.pagePreview}
        onSelect={() => updateNoteLayout({ pagePreview: !noteLayout.pagePreview })}
      >
        <Icon type="file-doc" size="small" />
        <span className="ms-1 text-xs whitespace-nowrap">
          {t('layoutPagePreview', { defaultValue: 'Page preview' })}
        </span>
      </ToolbarButton>
    ),
    [ToolbarButtonId.PageOrientation]: (
      <LayoutRibbonButton
        label={t('layoutOrientation')}
        value={t(noteLayout.orientation === 'landscape' ? 'layoutLandscape' : 'layoutPortrait')}
        icon="arrows-vertical"
        open={layoutMenu === 'orientation'}
        anchor={pageOrientationAnchorRef}
        onSelect={() => toggleLayoutMenu('orientation')}
      />
    ),
    [ToolbarButtonId.PageMargins]: (
      <LayoutRibbonButton
        label={t('layoutMargins')}
        value={
          noteLayout.marginId === CUSTOM_MARGIN_ID
            ? t('layoutCustom')
            : t(`layoutMarginPreset_${noteLayout.marginId}`, { defaultValue: t('layoutNormal') })
        }
        icon="line-width"
        open={layoutMenu === 'margins'}
        anchor={pageMarginsAnchorRef}
        onSelect={() => toggleLayoutMenu('margins')}
      />
    ),
    [ToolbarButtonId.PageBreaks]: (
      <LayoutRibbonButton
        label={t('layoutBreaks', { defaultValue: 'Breaks' })}
        icon="file-doc"
        open={layoutMenu === 'breaks'}
        anchor={pageBreaksAnchorRef}
        onSelect={() => {
          breakSelection.current = {
            editor: activeEditor,
            selection: activeEditor.getEditorState().read(() => $getSelection()?.clone() ?? null),
          }
          toggleLayoutMenu('breaks')
        }}
      />
    ),
    [ToolbarButtonId.PageColumns]: (
      <LayoutRibbonButton
        label={t('columns')}
        value={t('layoutColumnCount', { count: noteLayout.columns })}
        icon="format-align-justify"
        open={layoutMenu === 'columns'}
        anchor={pageColumnsAnchorRef}
        onSelect={() => toggleLayoutMenu('columns')}
      />
    ),
    // Combined page numbering + header + footer popover. These are honored in the
    // paginated EXPORTS (docx/odt/pdf); browser print can't render them (see
    // applyPrintLayout.ts). An accent dot marks when any of the three is enabled.
    [ToolbarButtonId.PageHeaderFooter]: (
      <LayoutRibbonButton
        label={t('layoutPageBands')}
        icon="hashtag"
        open={layoutMenu === 'bands'}
        anchor={pageHeaderFooterAnchorRef}
        active={noteLayout.pageNumbering.enabled || noteLayout.header.enabled || noteLayout.footer.enabled}
        onSelect={() => toggleLayoutMenu('bands')}
      />
    ),
    // Standalone group: opens the Customize Toolbar dialog directly from the bar.
    [ToolbarButtonId.CustomizeToolbar]: (
      <ToolbarButton name={t('ribbonCustomize')} className="w-full justify-center" onSelect={openCustomizeDialog}>
        <div className="flex flex-col items-center justify-center gap-1">
          <Icon type="settings" size="custom" className="h-9 w-9 !text-current md:h-8 md:w-8 [&>path]:!text-current" />
          <span className="text-center text-[10px] leading-none md:text-xs">
            {t('ribbonCustomize', { defaultValue: 'Customize toolbar' })}
          </span>
        </div>
      </ToolbarButton>
    ),
  }

  // Resolve the config into the ordered, filtered groups to render, then emit
  // each group's buttons with a separator between non-empty groups.
  const configuredGroups = applyToolbarConfig(toolbarConfig).filter(
    (group) =>
      // The Block-style group has no per-button renderer: its sole config button
      // (TypographyGallery) is drawn by the dedicated special-case in the group
      // renderer (the inline gallery bar + standalone actions), not via
      // buttonRenderers. So keep it unconditionally — otherwise this "drop groups
      // with nothing renderable" filter would delete the entire block section.
      group.id === ToolbarGroupId.BlockStyle ||
      // The Insert group's catalog sections (Basic / Lists / … / Others) are also
      // drawn by a dedicated special-case, not via buttonRenderers. Its three
      // config buttons (Link / NoteFromSelection / Dictation) ARE renderer-backed,
      // so the `.some(...)` below would normally keep it — but keep it
      // unconditionally too, so the sections can never vanish even if all three
      // are later hidden/removed (this section has silently disappeared before).
      group.id === ToolbarGroupId.Insert ||
      group.buttons.some((button) => buttonRenderers[button.id] != null),
  )
  const fullRibbon = isEditable || retainWhileReadonly
  const resolvedGroups = fullRibbon ? configuredGroups : readonlyToolbarGroups(configuredGroups)
  const ribbonLabel = (key: RibbonLabelKey) => t(key, { defaultValue: editorLabels[key] })
  const groupLabel = (group: (typeof resolvedGroups)[number]) => ribbonLabel(group.labelKey)
  const groupCaption = (group: (typeof resolvedGroups)[number]) => ribbonLabel(group.captionKey ?? group.labelKey)
  const renderCommand = (id: ToolbarButtonId) => (
    <RibbonCommands key={id} disabled={!contentReady || (!isEditable && !READONLY_TOOLBAR_BUTTONS.has(id))}>
      {buttonRenderers[id]}
    </RibbonCommands>
  )
  const visibleUtilityButtonIds = new Set(
    resolvedGroups
      .filter((group) => TOOLBAR_UTILITY_GROUP_IDS.has(group.id))
      .flatMap((group) => group.buttons.map((button) => button.id)),
  )

  // Office-ribbon "super group" tabs: partition the resolved groups into top-level
  // tabs (Home / Insert / AI / Tools) and render only the active tab's groups, so
  // the bar fits without horizontal scroll unless a single tab is itself too tight.
  const superGroupTabs = groupsBySuperGroup(resolvedGroups).filter(
    (tab) => tab.id !== 'checklistTab' || hasChecklistSelection,
  )
  const controlsState = useEditorControlsState()
  const { tabId: activeTabId } = useSyncExternalStore(controlsState.subscribe, controlsState.getSnapshot)
  const setActiveTabId = controlsState.setTab
  const checklistPreviousTabRef = useRef<string | null>(null)

  // Preserve the displaced tab and activate once per focused diagram/index.
  // Typing or explicitly choosing another tab must not keep reclaiming the ribbon.
  const contextualTabRestoreRef = useRef<{ previousTabId: string | null } | null>(null)
  const contextualTabEngagedRef = useRef<string | null>(null)

  /**
   * The one place a ribbon tab is chosen BY THE USER (the tab strip's onClick).
   *
   * A deliberate move OFF the contextual tab retires the pending restore: we
   * displaced their tab, they have since picked another one themselves, and
   * shoving the old one back at them when the diagram is deselected would be
   * the same yank in the other direction. Clicking the contextual tab itself is
   * not a move away, so it keeps the restore intact.
   */
  const selectRibbonTab = useCallback(
    (tabId: string) => {
      if (tabId === 'checklistTab' && activeTabId !== 'checklistTab') {
        checklistPreviousTabRef.current = activeTabId
      }
      if (tabId !== CONTEXTUAL_TAB_ID) {
        contextualTabRestoreRef.current = null
      }
      setActiveTabId(tabId)
    },
    [setActiveTabId, activeTabId],
  )

  // Layout: by DEFAULT the toolbar keeps every group on a single horizontal line
  // (each group packs its buttons into up to 3 rows below), scrolling
  // horizontally if they overflow. Setting `horizontalScroll: false` opts back
  // into wrapping the groups onto multiple lines instead.
  const horizontalScroll = (toolbarConfig as { horizontalScroll?: boolean })?.horizontalScroll !== false

  // Catalog-driven Insert menu: single source of truth shared with the slash
  // picker. Modal/command helpers the dialog-opening blocks (Table, Image from
  // URL, Upload file) need are wired here.
  const blockCatalogContext: BlockCatalogContext = useMemo(
    () => ({
      openInsertTableDialog: () =>
        showModal(editorModalTitle('insertTable'), (onClose) => (
          <InsertTableDialog activeEditor={editor} onClose={onClose} />
        )),
      openInsertImageFromUrlDialog: () =>
        showModal(editorModalTitle('insertImageFromUrl'), (onClose) => <InsertRemoteImageDialog onClose={onClose} />),
      openFileUpload: () => activeEditor.dispatchCommand(OPEN_FILE_UPLOAD_MODAL_COMMAND, undefined),
      openInsertSymbolPicker: () =>
        showModal(editorModalTitle('insertSymbol'), (onClose) => <SymbolPickerDialog onClose={onClose} />),
    }),
    [showModal, editor, activeEditor],
  )

  // Feature #273 — build the dynamic contextual group for the active widget. It
  // is appended *after* the config-resolved groups (never part of the persisted
  // config), so show/hide/reorder customization is unaffected. Always ends with
  // a "Zoom into block" action (Feature #287) for the active block.
  //
  // Standard Red Notes: in the docked ribbon, the contextual tab now mirrors the
  // Office-style *segmented* layout of the normal super groups — buttons are
  // partitioned into captioned segments (e.g. Rows / Columns / Cells / Table for
  // a table) instead of one flat row. `contextualSegments` carries that grouping;
  // `contextualButtons` keeps the legacy flat list used by the non-ribbon
  // floating selection toolbar (which has no room for captioned blocks).
  /**
   * Standard Red Notes — the ONE props object the Mermaid section renders from:
   * its inline captioned clusters and its settings popover both read this, so the
   * two cannot be handed different state or different write paths. Every callback
   * goes through `updateMermaidNode`, i.e. the node's own normalizing setters.
   *
   * The fallbacks are unreachable in practice (the section only renders while
   * `mermaidSelection` is set) and exist so the object is well-typed at the point
   * of definition rather than rebuilt per branch.
   */
  /**
   * Open for the diagram that is selected NOW, and still hanging off something
   * on the page. Derived on every render rather than cleared by an effect: a
   * selection that moves to another diagram, or a ribbon tab that takes the
   * button away, closes the panel without a second render to say so.
   */
  const isMermaidCustomiseOpen =
    mermaidCustomise !== null &&
    mermaidSelection !== null &&
    mermaidCustomise.nodeKey === mermaidSelection.nodeKey &&
    mermaidCustomise.anchor.isConnected
  /** Where a panel opened from INSIDE the settings popover hangs: the button that opened that popover. */
  const mermaidSettingsAnchor = () => mermaidSettingsAnchorRef.current ?? mermaidSettingsFlatAnchorRef.current
  const openMermaidCustomise = (anchor: HTMLElement | null, notice?: MermaidConfigRefusal) => {
    const nodeKey = mermaidSelection?.nodeKey
    if (anchor && nodeKey) {
      setMermaidCustomise({ anchor, nodeKey, notice })
    }
  }
  const mermaidSettingsPanelProps: MermaidSettingsPanelProps = {
    variant: 'panel',
    settings: mermaidSelection?.settings ?? DEFAULT_MERMAID_SETTINGS,
    onSettingsChange: (patch) => updateMermaidNode((node) => node.setSettings(patch)),
    viewMode: mermaidSelection?.viewMode ?? DEFAULT_MERMAID_VIEW_MODE,
    onViewModeChange: (next) => updateMermaidNode((node) => node.setViewMode(next)),
    code: mermaidSelection?.code ?? '',
    onCodeChange: (next) => updateMermaidNode((node) => node.setCode(next)),
    // ONE update for both halves of a style edit: the diagram's text names a
    // theme and the block's stored theme agrees with it, or neither does — and
    // undo takes both back together.
    onStyleEdit: (edit: MermaidStyleEdit) =>
      updateMermaidNode((node) => {
        if (node.getCode() !== edit.code) {
          node.setCode(edit.code)
        }
        if (node.getSettings().themeMode !== edit.themeMode) {
          node.setSettings({ themeMode: edit.themeMode })
        }
      }),
    customiseOpen: isMermaidCustomiseOpen,
    // The ribbon's own button: pressed again while its panel is open, it closes
    // it. A request with no anchor is a refused theme choice asking for the
    // panel, which then opens under that button with the reason in it.
    onCustomise: ({ anchor, notice }) => {
      if (anchor && notice === undefined && isMermaidCustomiseOpen && mermaidCustomise?.anchor === anchor) {
        setMermaidCustomise(null)
        return
      }
      openMermaidCustomise(anchor ?? mermaidCustomiseButtonRef.current ?? mermaidSettingsAnchor(), notice)
    },
    customiseButtonRef: mermaidCustomiseButtonRef,
    width: mermaidSelection?.width,
    onWidthChange: (next) => updateMermaidNode((node) => node.setWidth(next)),
    height: mermaidSelection?.height,
    onHeightChange: (next) => updateMermaidNode((node) => node.setHeight(next)),
    // Reaching this section already required a selected diagram, so the width
    // strip's own selection gate is already satisfied.
    showWidth: true,
  }

  type ContextualSegment = { key: string; caption: string; buttons: ReactNode[] }
  const contextualSegments: ContextualSegment[] = []
  const contextualButtons: ReactNode[] = []
  // Decorators have their own node-selection listeners; prefer their current
  // selection over context retained from the previous text range.
  const effectiveContextualWidget: ContextualWidget | null = tocSelection
    ? {
        kind: ContextualWidgetKind.TableOfContents,
        labelKey: 'tocName',
      }
    : mermaidSelection
      ? { kind: ContextualWidgetKind.Mermaid, labelKey: 'contextWidgetMermaid' }
      : equationSelection
        ? { kind: ContextualWidgetKind.Equation, labelKey: 'blockEquation' }
        : contextualWidget
  const objectRibbon = useObjectRibbon(editor, fullRibbon && canShowAllItems)
  const contextualLabel = objectRibbon.target?.label ?? t(effectiveContextualWidget?.labelKey ?? 'block')
  if (effectiveContextualWidget && effectiveContextualWidget.kind !== ContextualWidgetKind.TableOfContents) {
    switch (effectiveContextualWidget.kind) {
      case ContextualWidgetKind.Table:
        contextualSegments.push(
          {
            key: 'ctx-table-rows',
            caption: t('rows'),
            buttons: [
              <ToolbarButton
                key="ctx-row-above"
                name={t('insertRowAbove')}
                iconName="arrow-up"
                onSelect={() => activeEditor.update(() => $insertTableRowAtSelection(false))}
              />,
              <ToolbarButton
                key="ctx-row-below"
                name={t('insertRowBelow')}
                iconName="arrow-down"
                onSelect={() => activeEditor.update(() => $insertTableRowAtSelection(true))}
              />,
              <ToolbarButton
                key="ctx-del-row"
                name={t('deleteRow')}
                iconName="trash"
                onSelect={() => activeEditor.update(() => $deleteTableRowAtSelection())}
              />,
            ],
          },
          {
            key: 'ctx-table-columns',
            caption: t('columns'),
            buttons: [
              <ToolbarButton
                key="ctx-col-left"
                name={t('insertColumnLeft')}
                iconName="arrow-left"
                onSelect={() => activeEditor.update(() => $insertTableColumnOnPhysicalSide(activeEditor, 'left'))}
              />,
              <ToolbarButton
                key="ctx-col-right"
                name={t('insertColumnRight')}
                iconName="arrow-right"
                onSelect={() => activeEditor.update(() => $insertTableColumnOnPhysicalSide(activeEditor, 'right'))}
              />,
              <ToolbarButton
                key="ctx-del-col"
                name={t('deleteColumn')}
                iconName="trash-sweep"
                onSelect={() => activeEditor.update(() => $deleteTableColumnAtSelection())}
              />,
            ],
          },
          {
            key: 'ctx-table-cells',
            caption: t('cells'),
            buttons: [
              <ToolbarButton
                key="ctx-row-header"
                name={t('toggleRowHeader')}
                iconName="tasks"
                onSelect={toggleTableRowHeader}
              />,
              <ToolbarButton
                key="ctx-col-header"
                name={t('toggleColumnHeader')}
                iconName="select-all"
                onSelect={toggleTableColumnHeader}
              />,
            ],
          },
          {
            key: 'ctx-table-table',
            caption: t('table'),
            buttons: [
              <ToolbarButton
                key="ctx-del-table"
                name={t('deleteTable')}
                iconName="trash-filled"
                onSelect={deleteTable}
              />,
            ],
          },
        )
        contextualButtons.push(
          <ToolbarButton
            key="ctx-row-above"
            name={t('insertRowAbove')}
            iconName="arrow-up"
            onSelect={() => activeEditor.update(() => $insertTableRowAtSelection(false))}
          />,
          <ToolbarButton
            key="ctx-row-below"
            name={t('insertRowBelow')}
            iconName="arrow-down"
            onSelect={() => activeEditor.update(() => $insertTableRowAtSelection(true))}
          />,
          <ToolbarButton
            key="ctx-col-left"
            name={t('insertColumnLeft')}
            iconName="arrow-left"
            onSelect={() => activeEditor.update(() => $insertTableColumnOnPhysicalSide(activeEditor, 'left'))}
          />,
          <ToolbarButton
            key="ctx-col-right"
            name={t('insertColumnRight')}
            iconName="arrow-right"
            onSelect={() => activeEditor.update(() => $insertTableColumnOnPhysicalSide(activeEditor, 'right'))}
          />,
          <ToolbarButton
            key="ctx-del-row"
            name={t('deleteRow')}
            iconName="trash"
            onSelect={() => activeEditor.update(() => $deleteTableRowAtSelection())}
          />,
          <ToolbarButton
            key="ctx-del-col"
            name={t('deleteColumn')}
            iconName="trash-sweep"
            onSelect={() => activeEditor.update(() => $deleteTableColumnAtSelection())}
          />,
          <ToolbarButton
            key="ctx-row-header"
            name={t('toggleRowHeader')}
            iconName="tasks"
            onSelect={toggleTableRowHeader}
          />,
          <ToolbarButton
            key="ctx-col-header"
            name={t('toggleColumnHeader')}
            iconName="select-all"
            onSelect={toggleTableColumnHeader}
          />,
          <ToolbarButton key="ctx-del-table" name={t('deleteTable')} iconName="trash-filled" onSelect={deleteTable} />,
        )
        break
      // Standard Red Notes — THE dedicated "Mermaid" section, built on exactly the
      // Table idiom above: captioned segments, selection-gated (it exists only
      // while `mermaidSelection` is set), with the rest condensed behind one
      // settings button.
      //
      // Since t119 this is the ONLY place a diagram is configured — the chart
      // container used to carry the same panel and the user asked for it to stop.
      // `mermaidSettingsControls` is the single ordered list MermaidSettingsPanel
      // renders from; the inline segments pick their clusters out of it by key
      // (MERMAID_RIBBON_GROUPS), and the button opens that same panel
      // holding EVERY setting, so no control can go missing by being split
      // across the two.
      case ContextualWidgetKind.Mermaid: {
        const mermaidControls = mermaidSettingsControls({ ...mermaidSettingsPanelProps, compact: true }, t)
        for (const group of MERMAID_RIBBON_GROUPS) {
          contextualSegments.push({
            key: `ctx-mermaid-${group.caption}`,
            caption: t(group.caption),
            buttons: group.keys.map((key) => {
              const control = mermaidControls.find((candidate) => candidate.key === key)!
              return (
                <div
                  key={key}
                  role="group"
                  aria-label={control.caption}
                  data-mermaid-ribbon-control={key}
                  className={`super-mermaid-ribbon-control ${key === 'builder' ? 'super-mermaid-ribbon-builder' : ''}`}
                >
                  {key !== 'builder' && key !== 'customise' && (
                    <span className="text-passive-1 truncate text-xs">
                      {key === 'background' ? t('mermaidUiSurface') : control.caption}
                    </span>
                  )}
                  {control.node}
                </div>
              )
            }),
          })
        }
        contextualSegments.push({
          key: 'ctx-mermaid-settings',
          caption: t('ribbonGroup_diagram'),
          buttons: [
            <ToolbarButton
              key="ctx-mermaid-settings"
              name={
                <>
                  <div className="mb-1 font-semibold">{t('mermaidUiSettings')}</div>
                  <div className="max-w-[35ch] text-xs">{t('mermaidUiSettingsHelp')}</div>
                </>
              }
              iconName="tune"
              onSelect={() => setIsMermaidSettingsMenuOpen(!isMermaidSettingsMenuOpen)}
              ref={mermaidSettingsAnchorRef}
              className={isMermaidSettingsMenuOpen ? 'md:bg-default' : ''}
            />,
          ],
        })
        // The flat list the non-ribbon floating toolbar uses has no room for
        // captioned clusters, so it gets the settings button only. It is also what
        // `hasContextualTab` counts, so this must be non-empty for the tab to
        // exist at all.
        contextualButtons.push(
          <ToolbarButton
            key="ctx-mermaid-settings-flat"
            name={t('mermaidUiSettings')}
            iconName="tune"
            onSelect={() => setIsMermaidSettingsMenuOpen(!isMermaidSettingsMenuOpen)}
            ref={mermaidSettingsFlatAnchorRef}
          />,
        )
        break
      }
      case ContextualWidgetKind.Equation: {
        if (!equationSelection) {
          break
        }
        const { key, display, canConvert } = equationSelection
        const actions = [
          <ToolbarButton
            key="ctx-equation-edit"
            name={t('equationEdit')}
            aria-label={t('equationEdit')}
            iconName="pencil"
            disabled={!isEditable}
            onSelect={() => openEquationEditor(key, activeEditor)}
          />,
          <ToolbarButton
            key="ctx-equation-copy"
            name={t('equationCopy')}
            aria-label={t('equationCopy')}
            iconName="copy"
            onSelect={() => {
              const equation = readEquation(activeEditor, key)
              if (equation) {
                copyTextToClipboard(equation.source, () => i18n.t('editor:equationCopied'))
              }
            }}
          />,
        ]
        const convertLabel = display ? t('equationMakeInline') : t('equationMakeDisplay')
        const convert = (
          <ToolbarButton
            key="ctx-equation-convert"
            name={canConvert ? convertLabel : t('equationCannotConvert')}
            aria-label={convertLabel}
            iconName={display ? 'code-tags' : 'align-center'}
            disabled={!isEditable || !canConvert}
            onSelect={() => {
              if (activeEditor.isEditable()) {
                activeEditor.update(() => $convertEquation(key), { tag: HISTORY_PUSH_TAG })
              }
            }}
          />
        )
        contextualSegments.push(
          { key: 'ctx-equation-source', caption: t('equationSourceGroup'), buttons: actions },
          { key: 'ctx-equation-format', caption: t('equationLayoutGroup'), buttons: [convert] },
        )
        contextualButtons.push(...actions, convert)
        break
      }
      case ContextualWidgetKind.Image:
        contextualButtons.push(
          <ToolbarButton
            key="ctx-img-left"
            name={t('alignLeft')}
            iconName="align-left"
            active={elementFormat === 'left'}
            onSelect={() => LeftAlignBlock.onSelect(activeEditor)}
          />,
          <ToolbarButton
            key="ctx-img-center"
            name={t('alignCenter')}
            iconName="align-center"
            active={elementFormat === 'center'}
            onSelect={() => CenterAlignBlock.onSelect(activeEditor)}
          />,
          <ToolbarButton
            key="ctx-img-right"
            name={t('alignRight')}
            iconName="align-right"
            active={elementFormat === 'right'}
            onSelect={() => RightAlignBlock.onSelect(activeEditor)}
          />,
        )
        break
      case ContextualWidgetKind.Link:
        contextualButtons.push(
          <ToolbarButton
            key="ctx-link-edit"
            name={t('editLink')}
            iconName="pencil"
            onSelect={() => activeEditor.dispatchCommand(TOGGLE_LINK_AND_EDIT_COMMAND, '')}
          />,
          <ToolbarButton key="ctx-link-remove" name={t('removeLink')} iconName="link-off" onSelect={removeLink} />,
        )
        break
      case ContextualWidgetKind.Code:
        // Language selection is handled by the dedicated CodeOptionsPlugin
        // popover; the contextual group surfaces the zoom affordance (below).
        break
      case ContextualWidgetKind.Block:
        break
    }

    // Every contextual widget gets a "Zoom into block" affordance (Feature #287).
    const zoomButton = (
      <ToolbarButton
        key="ctx-zoom"
        name={t('zoomIntoBlock')}
        iconName="fullscreen"
        disabled={!activeBlockKey}
        onSelect={enterZoom}
      />
    )
    if (effectiveContextualWidget.kind !== ContextualWidgetKind.Equation) {
      contextualButtons.push(zoomButton)
    }

    // Segmented (ribbon) rendering: widgets that did not declare their own
    // captioned segments above (image/link/code/block) fall back to a single
    // segment captioned with the widget label so the contextual tab still uses
    // the Office-style segment+caption blocks consistently. The zoom affordance
    // always gets its own trailing "Block" segment.
    if (contextualSegments.length === 0 && contextualButtons.length > 1) {
      contextualSegments.push({
        key: 'ctx-actions',
        caption: contextualLabel,
        // All buttons gathered before the zoom button was appended.
        buttons: contextualButtons.slice(0, -1),
      })
    }
    if (effectiveContextualWidget.kind === ContextualWidgetKind.Mermaid) {
      contextualSegments[contextualSegments.length - 1].buttons.push(zoomButton)
    } else if (effectiveContextualWidget.kind !== ContextualWidgetKind.Equation) {
      contextualSegments.push({ key: 'ctx-block', caption: t('block'), buttons: [zoomButton] })
    }
  }

  // Office-ribbon contextual tab: when an element (table/image/link/etc.) is
  // active in the docked ribbon, surface its tailored actions as an extra
  // ribbon tab rather than a separate line. For most widgets it is made
  // selectable but is NOT auto-activated — the user stays on whatever tab they
  // were on and may click into it themselves. A selected MERMAID diagram is the
  // one exception; see the activation effect below. (The separate line is kept
  // only for the non-ribbon floating selection toolbar, further below.)
  const hasContextualTab =
    (fullRibbon || Boolean(tocSelection)) &&
    canShowAllItems &&
    (!!objectRibbon.target || (!!effectiveContextualWidget && (Boolean(tocSelection) || contextualButtons.length > 0)))
  const showToolbarControls = fullRibbon || resolvedGroups.length > 0
  const ribbonTabs = [
    ...superGroupTabs
      .filter((tab) => showToolbarControls && (!fullRibbon || tab.id !== 'review') && tab.id !== 'checklistTab')
      .map((tab) => ({ id: tab.id as string, label: ribbonLabel(tab.labelKey) })),
    ...(fullRibbon && note && showToolbarControls ? [{ id: 'review', label: ribbonLabel('ribbonTab_review') }] : []),
    ...superGroupTabs
      .filter((tab) => showToolbarControls && tab.id === 'checklistTab')
      .map((tab) => ({ id: tab.id as string, label: ribbonLabel(tab.labelKey) })),
    ...(showToolbarControls ? [{ id: 'view', label: ribbonLabel('ribbonTab_view') }] : []),
    ...(formBuilderEnabled && fullRibbon && note && showToolbarControls
      ? [{ id: 'form', label: ribbonLabel('ribbonTab_form') }]
      : []),
    ...(hasContextualTab && showToolbarControls ? [{ id: CONTEXTUAL_TAB_ID, label: contextualLabel }] : []),
  ]
  const effectiveTabId =
    activeTabId && ribbonTabs.some((tab) => tab.id === activeTabId) ? activeTabId : (ribbonTabs[0]?.id ?? null)
  const isContextualActive = effectiveTabId === CONTEXTUAL_TAB_ID
  const isViewActive = effectiveTabId === 'view'
  const isFormActive = effectiveTabId === 'form'
  const isReviewActive = fullRibbon && effectiveTabId === 'review'
  const reviewGroups = superGroupTabs.find((tab) => tab.id === 'review')?.groups ?? []
  const activeGroups =
    isContextualActive || isReviewActive || isViewActive || isFormActive
      ? []
      : (superGroupTabs.find((tab) => tab.id === effectiveTabId)?.groups ?? resolvedGroups)
  const activeRibbonGroups = activeGroups.filter((group) => !fullRibbon || !TOOLBAR_UTILITY_GROUP_IDS.has(group.id))

  useEffect(() => {
    if (effectiveTabId !== 'home') {
      setIsCutMenuOpen(false)
      setIsCopyMenuOpen(false)
      setIsPasteMenuOpen(false)
      setIsUndoMenuOpen(false)
      setIsRedoMenuOpen(false)
    }
  }, [effectiveTabId])

  useEffect(() => {
    if (hasChecklistSelection) {
      return
    }
    setIsChecklistSettingsMenuOpen(false)
    if (activeTabId !== 'checklistTab') {
      return
    }
    const previous = checklistPreviousTabRef.current
    const validPrevious = previous === 'review' ? Boolean(note) : superGroupTabs.some((tab) => tab.id === previous)
    setActiveTabId(validPrevious ? previous : null)
    checklistPreviousTabRef.current = null
  }, [hasChecklistSelection, activeTabId, setActiveTabId, note, superGroupTabs])

  // Focused contents blocks and diagrams activate their dedicated tools. Other
  // contextual tabs remain optional while the user edits text. One effect owns
  // activation and restoration so those transitions cannot race each other.
  const autoActivateContextualKey = objectRibbon.target
    ? 'object:' + objectRibbon.target.key
    : hasContextualTab
      ? tocSelection
        ? `toc:${tocSelection}`
        : mermaidSelection
          ? `mermaid:${mermaidSelection.nodeKey}`
          : equationSelection
            ? `equation:${equationSelection.key}`
            : null
      : null
  useEffect(() => {
    if (autoActivateContextualKey) {
      // Latched: once per selected diagram, NOT once per Lexical update.
      if (contextualTabEngagedRef.current === autoActivateContextualKey) {
        return
      }
      contextualTabEngagedRef.current = autoActivateContextualKey
      // Already standing on a contextual tab? Then nothing of theirs is being
      // displaced, and `null` (fall back to the first tab) is what deselecting
      // should give back — which is also exactly the pre-t120 behaviour.
      if (activeTabId !== CONTEXTUAL_TAB_ID || !contextualTabRestoreRef.current) {
        contextualTabRestoreRef.current = { previousTabId: activeTabId === CONTEXTUAL_TAB_ID ? null : activeTabId }
      }
      setActiveTabId(CONTEXTUAL_TAB_ID)
      revealContextualToolbar()
      return
    }

    contextualTabEngagedRef.current = null
    const restore = contextualTabRestoreRef.current
    contextualTabRestoreRef.current = null

    if (restore) {
      // Hand back exactly the tab the diagram displaced — but only to someone
      // still standing where we put them. TWO guards keep this from becoming a
      // yank, and they catch different cases: `selectRibbonTab` retires the
      // restore when they walk away and then walk back, and the `prev` check
      // here covers the commoner case of walking away and staying away.
      setActiveTabId((prev) => (prev === CONTEXTUAL_TAB_ID ? restore.previousTabId : prev))
      return
    }

    // Nothing of ours to undo, so the pre-existing rule still applies: if the
    // contextual element is gone and the user is standing on its tab, drop the
    // explicit selection so `effectiveTabId` falls back to the first tab (i.e.
    // Home) instead of leaving them on a dead one.
    if (!hasContextualTab) {
      setActiveTabId((prev) => (prev === CONTEXTUAL_TAB_ID ? null : prev))
    }
  }, [autoActivateContextualKey, hasContextualTab, activeTabId, setActiveTabId, revealContextualToolbar])

  // Standard Red Notes — Word-like floating selection mini-toolbar.
  //
  // When the toolbar is floating on a text selection (i.e. not docked to the top
  // via the "always show toolbar" preference, and not on mobile), we render a
  // compact, curated quick-format bar instead of the full, sprawling, config-
  // driven toolbar. The goal is Microsoft Word's mini-toolbar feel: the most-used
  // controls in a single tight row, active state reflected on each button, and
  // everything else tucked behind a "More" overflow menu.
  //
  // All controls reuse the same editor state + handlers + popovers already wired
  // for the docked toolbar (block-style menu, alignment menu, link command, AI
  // SelectionTools, etc.), so behavior stays identical — only the layout changes.
  const floatingSelectionToolbar = (
    <>
      {/* Block type (paragraph / headings / lists / quote / code) — reuses the
          existing block-style popover anchored at textStyleAnchorRef. */}
      <ToolbarButton
        name={t('blockStyle')}
        onSelect={() => setIsTextStyleMenuOpen(!isTextStyleMenuOpen)}
        ref={textStyleAnchorRef}
        className={isTextStyleMenuOpen ? 'md:bg-default' : ''}
      >
        <Icon type={blockTypeToIconName[blockType]} size="custom" className="super-toolbar-icon" />
        <Icon type="chevron-down" size="custom" className="ms-1 h-4 w-4 md:h-3.5 md:w-3.5" />
      </ToolbarButton>
      <ToolbarSeparator />

      {/* Core inline formatting: bold / italic / underline / strikethrough. */}
      <ToolbarButton
        name={t('bold')}
        iconName="bold"
        active={isBold}
        onSelect={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, 'bold')}
      />
      <ToolbarButton
        name={t('italic')}
        iconName="italic"
        active={isItalic}
        onSelect={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, 'italic')}
      />
      <ToolbarButton
        name={t('underline')}
        iconName="underline"
        active={isUnderline}
        onSelect={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, 'underline')}
      />
      <ToolbarButton
        name={t('strikethrough')}
        iconName="strikethrough"
        active={isStrikethrough}
        onSelect={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, 'strikethrough')}
      />
      <ToolbarButton
        name={t('checklistInlineCode')}
        iconName="inline-code"
        active={isCode}
        onSelect={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, 'code')}
      />
      <ToolbarSeparator />

      {/* Headings + paragraph quick toggles. */}
      <ToolbarButton
        name={t('heading1')}
        iconName="h1"
        active={blockType === 'h1'}
        onSelect={() => H1Block.onSelect(editor)}
      />
      <ToolbarButton
        name={t('heading2')}
        iconName="h2"
        active={blockType === 'h2'}
        onSelect={() => H2Block.onSelect(editor)}
      />
      <ToolbarButton
        name={t('heading3')}
        iconName="h3"
        active={blockType === 'h3'}
        onSelect={() => H3Block.onSelect(editor)}
      />
      <ToolbarButton
        name={t('normalText')}
        iconName="paragraph"
        active={blockType === 'paragraph'}
        onSelect={() => ParagraphBlock.onSelect(editor)}
      />
      <ToolbarSeparator />

      {/* Lists + block quote. */}
      <ToolbarButton
        name={t('contextBulletedList')}
        iconName="list-bulleted"
        active={blockType === 'bullet'}
        onSelect={() => toggleList('bullet')}
      />
      <ToolbarButton
        name={t('contextNumberedList')}
        iconName="list-numbered"
        active={blockType === 'number'}
        onSelect={() => toggleList('number')}
      />
      <ToolbarButton
        name={t('checkList')}
        iconName="list-check"
        active={blockType === 'check'}
        onSelect={() => ChecklistBlock.onSelect(editor)}
      />
      <ToolbarButton
        name={t('quote')}
        iconName="quote"
        active={blockType === 'quote'}
        onSelect={() => QuoteBlock.onSelect(editor)}
      />
      <ToolbarSeparator />

      {/* Alignment — reuses the existing alignment popover anchored at
          alignmentAnchorRef. The icon reflects the current alignment. */}
      <ToolbarButton
        name={t('alignment')}
        onSelect={() => setIsAlignmentMenuOpen(!isAlignmentMenuOpen)}
        ref={alignmentAnchorRef}
        className={isAlignmentMenuOpen ? 'md:bg-default' : ''}
      >
        <Icon
          type={
            elementFormat === 'center'
              ? 'align-center'
              : elementFormat === 'right'
                ? 'align-right'
                : elementFormat === 'justify'
                  ? 'align-justify'
                  : 'align-left'
          }
          size="custom"
          className="super-toolbar-icon"
        />
        <Icon type="chevron-down" size="custom" className="ms-1 h-4 w-4 md:h-3.5 md:w-3.5" />
      </ToolbarButton>

      {/* Link toggle. */}
      <ToolbarButton
        name={t('link')}
        iconName="link"
        active={!!linkNode}
        onSelect={() => editor.dispatchCommand(TOGGLE_LINK_AND_EDIT_COMMAND, '')}
      />
      <ToolbarSeparator />

      {/* AI actions + language picker (SelectionTools) — preserved as-is. */}
      <SelectionTools editor={activeEditor} hasSelection={hasNonCollapsedSelection} noteUuid={activeNoteUuid} />

      {/* Overflow "More" menu for the less-common quick-format actions, keeping
          the visible bar compact. */}
      <ToolbarButton
        name={t('moreFormatting')}
        onSelect={() => setIsSelectionMoreMenuOpen(!isSelectionMoreMenuOpen)}
        ref={selectionMoreAnchorRef}
        className={isSelectionMoreMenuOpen ? 'md:bg-default' : ''}
      >
        <Icon type="more" size="custom" className="super-toolbar-icon" />
      </ToolbarButton>
    </>
  )

  return (
    <>
      {isEditable && modal}
      <div
        className={classNames(
          'bg-contrast',
          !showToolbarControls ? 'hidden opacity-0' : '',
          isEditable && isMobile && !canShowToolbarOnMobile ? 'hidden' : '',
          !isMobile && 'border-border bg-default border-b',
          !isMobile
            ? !isToolbarFixedToTop && isEditable && !tocSelection
              ? 'z-tooltip translucent-ui:border-(--popover-border-color) translucent-ui:bg-(--popover-background-color) translucent-ui:[backdrop-filter:var(--popover-backdrop-filter)] fixed top-0 left-0 hidden translate-x-(--translate-x) translate-y-(--translate-y) rounded border py-0.5'
              : 'w-full px-1 py-1'
            : '',
          // Collapsed: the bar itself stays where it is, in the flow, and only
          // becomes the box the command panel below is positioned against. Its
          // own bottom padding and rule are dropped, because with the panel gone
          // the tab row's rule IS the bottom of the bar, and two rules four
          // pixels apart read as a mistake. The entry is `false` — which
          // `classNames` drops entirely, where an empty string would leave a
          // stray space — unless the toolbar is collapsed, so the default
          // toolbar's class attribute is the same string it has always been.
          isAutoHideActive && 'relative !border-b-0 !pb-0',
        )}
        id="super-mobile-toolbar"
        ref={containerRef}
        // Drive every toolbar icon's size from the user's SuperToolbarIconSize
        // pref. This node is the single ancestor that wraps the ribbon tab strip
        // AND every tab's `<Toolbar>` group content (Home/Insert/Tools/AI/Layout
        // + the contextual/floating toolbars), so the `--super-toolbar-icon-size`
        // custom property inherits to all of them; icons consume it via the
        // `.super-toolbar-icon` class (which has a fallback). Other inline styles
        // on this node (display / transform from floating positioning) use
        // different keys, so they don't clash with this custom property.
        style={{ ['--super-toolbar-icon-size' as string]: toolbarIconSize }}
      >
        {isEditable && linkNode && !isEditingLink && (
          <LinkViewer
            key={linkNode.__key}
            linkNode={linkNode}
            isMobile={isMobile}
            setIsEditingLink={setIsEditingLink}
            editor={activeEditor}
          />
        )}
        {isEditable && isEditingLink && (
          <LinkEditor
            editor={activeEditor}
            setIsEditingLink={setIsEditingLink}
            isMobile={isMobile}
            linkNode={linkNode}
            linkTextNode={linkTextNode}
          />
        )}
        <div className="border-border flex w-full flex-shrink-0 flex-col border-t md:border-0">
          {/* Centre the tabs between a leading spacer and the right-aligned AI
              changes control. On narrow panes the spacer disappears, the tabs
              scroll within their remaining width, and AI changes stays at the
              right edge. Keep container-query classes literal for Tailwind. */}
          {canShowAllItems && (
            <div
              className="super-toolbar-utility-bar border-border @container/utility-bar flex w-full flex-nowrap items-center gap-1 border-b px-1.5 py-0.5"
              data-super-toolbar-utility-bar=""
            >
              {(ribbonTabs.length > 1 || Boolean(note)) && (
                <>
                  <div
                    aria-hidden
                    data-super-toolbar-tabs-spacer=""
                    className="super-toolbar-tabs-spacer min-w-0 flex-1 @max-4xl/utility-bar:hidden"
                  />
                  <div
                    // Keep tabs centered between equal flexible siblings on wide
                    // panes; on narrow panes let tabs shrink and scroll while AI
                    // actions stay at the right edge.
                    //
                    // Deliberately NO ms-auto: an auto margin consumes all the free
                    // space before flex-grow runs, which would starve the trailing
                    // spacer and pin the strip to the right again. Position is the
                    // two flexible siblings' job.
                    className="super-toolbar-tabs border-border bg-contrast flex max-w-full min-w-0 flex-shrink-0 items-center gap-0 overflow-x-auto rounded-md border p-0.5 @max-4xl/utility-bar:shrink"
                    role="tablist"
                    aria-label={t('ribbonFormattingGroups', { defaultValue: 'Formatting groups' })}
                  >
                    {ribbonTabs.map((tab) => {
                      const isActive = tab.id === effectiveTabId
                      const isContextualTab = tab.id === CONTEXTUAL_TAB_ID
                      return (
                        <button
                          key={tab.id}
                          role="tab"
                          aria-selected={isActive}
                          title={tab.label}
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={() => selectRibbonTab(tab.id)}
                          className={classNames(
                            'focus-visible:ring-info min-h-5 rounded border px-1.5 py-px text-[0.6875rem] leading-4 font-medium whitespace-nowrap transition-colors focus-visible:ring-1 focus-visible:outline-none',
                            isContextualTab
                              ? isActive
                                ? 'border-info/30 bg-info-backdrop text-info'
                                : 'text-info hover:bg-info-backdrop border-transparent'
                              : isActive
                                ? 'border-info/30 bg-info-backdrop text-info'
                                : 'text-passive-1 hover:text-text hover:bg-default border-transparent',
                          )}
                        >
                          {tab.label}
                        </button>
                      )
                    })}
                  </div>
                </>
              )}
              <Toolbar
                className="super-toolbar flex min-w-0 flex-1 flex-nowrap items-center justify-end gap-0.5 overflow-x-auto @max-4xl/utility-bar:flex-none"
                store={utilityToolbarStore}
                aria-label={t('toolbarAssistantChangeTools', { defaultValue: 'AI change tools' })}
                inert={!isEditable}
                aria-disabled={!isEditable}
                style={!showToolbarControls ? { visibility: 'hidden' } : undefined}
              >
                <RibbonCommands disabled={!isEditable}>
                  <AssistantChangesToolbar noteUuid={noteUuid} editor={activeEditor} />
                </RibbonCommands>
              </Toolbar>
            </div>
          )}
          <div
            ref={commandPanelRef}
            className={classNames(
              'flex w-full flex-wrap',
              // Collapsed, this panel is taken out of the flow and drawn under
              // the tab row, OVER the note, so the text being read does not move
              // when it comes and goes. It keeps the bar's own side padding, so
              // every command is at the x it has when the ribbon is expanded.
              isAutoHideActive &&
                'border-border bg-default shadow-main z-tooltip absolute start-0 top-full border-b px-1 pb-1',
              // HIDDEN is what these classes say on their own: not visible, taking
              // no pointer events. So the panel is hidden from its very first
              // paint, and stays hidden if the state attribute were ever missing.
              isAutoHideActive &&
                'pointer-events-none invisible opacity-0 transition-[opacity,visibility] duration-150 motion-reduce:transition-none',
              // REVEALED is keyed on the attribute `useToolbarAutoHide` writes to
              // this element. The classes never change while collapsed; only that
              // attribute does, which is why pointing at the toolbar costs no
              // render.
              //
              // It fades rather than slides, so a button never moves under the
              // pointer and a menu anchored to it is positioned against where it
              // really is. Revealing switches `visibility` at once (only opacity
              // eases in), so the controls can take focus in the same instant;
              // hiding keeps the panel visible until the fade has finished. The
              // reduced-motion entry is repeated under the attribute because the
              // attribute makes a selector too specific for the plain one to beat.
              isAutoHideActive &&
                'data-[super-toolbar-autohide=revealed]:pointer-events-auto data-[super-toolbar-autohide=revealed]:visible data-[super-toolbar-autohide=revealed]:opacity-100 data-[super-toolbar-autohide=revealed]:transition-opacity motion-reduce:data-[super-toolbar-autohide=revealed]:transition-none',
            )}
          >
            {isReviewActive || !showToolbarControls ? null : isViewActive ? (
              <RibbonCommands disabled={!contentReady}>
                <ViewRibbon noteUuid={activeNoteUuid} />
              </RibbonCommands>
            ) : isFormActive && note ? (
              <RibbonCommands disabled={!contentReady}>
                <FormRibbon note={note} editable={isEditable} flushChanges={flushChanges} />
              </RibbonCommands>
            ) : isContextualActive && objectRibbon.target ? (
              <fieldset disabled={!isEditable} aria-label={contextualLabel} className="min-w-0 flex-1">
                <div
                  ref={objectRibbon.mount}
                  role="toolbar"
                  aria-label={contextualLabel}
                  className="super-toolbar srn-object-ribbon flex min-w-0 flex-nowrap items-start gap-1.5 overflow-x-auto overflow-y-hidden px-1 py-1 text-xs"
                />
              </fieldset>
            ) : isContextualActive && tocSelection ? (
              <TableOfContentsRibbon key={tocSelection} nodeKey={tocSelection} />
            ) : isContextualActive ? (
              <Toolbar
                // Mirror the normal super-group layout: spaced, captioned segment
                // blocks instead of one flat run of buttons.
                className="super-toolbar flex min-w-0 flex-grow flex-nowrap items-start gap-1.5 overflow-x-auto overflow-y-hidden px-1 pt-1 pb-1"
                store={contextualToolbarStore}
                aria-label={t('ribbonContextTools', {
                  name: contextualLabel,
                  defaultValue: '{{name}} tools',
                })}
              >
                {contextualSegments.map((segment) => (
                  <Fragment key={segment.key}>
                    {mermaidSelection && segment.key === 'ctx-mermaid-settings' && (
                      <ChartExportActions
                        key={mermaidSelection.nodeKey}
                        filename="mermaid"
                        mermaid
                        target={() => activeEditor.getElementByKey(mermaidSelection.nodeKey)}
                      />
                    )}
                    {/* Keep settings and zoom at the end of the contextual ribbon. */}
                    <div
                      role="group"
                      aria-label={segment.caption}
                      className="super-toolbar-group bg-contrast flex flex-shrink-0 flex-col rounded-lg px-1 py-0.5"
                    >
                      <div className="super-ribbon-commands">
                        <RibbonCommands disabled={!isEditable}>{segment.buttons}</RibbonCommands>
                      </div>
                      <span
                        aria-hidden
                        className="text-passive-1 mt-px hidden truncate text-center text-[10px] leading-none font-medium tracking-wide uppercase select-none md:block"
                      >
                        {segment.caption}
                      </span>
                    </div>
                  </Fragment>
                ))}
              </Toolbar>
            ) : (
              <Toolbar
                className={classNames(
                  // A little breathing room above the group blocks pushes the (scroll)
                  // content down so the horizontal scrollbar sits slightly lower.
                  'super-toolbar flex min-w-0 flex-grow items-center gap-1.5 px-1 pt-1 pb-1',
                  // Default: one horizontal line of groups (each group stacks into up
                  // to 3 rows), scrolling if they overflow. Opt-out wraps instead.
                  horizontalScroll ? 'flex-nowrap overflow-x-auto' : 'flex-wrap gap-y-1',
                )}
                ref={toolbarRef}
                store={toolbarStore}
              >
                {canShowAllItems
                  ? activeRibbonGroups.map((group) => {
                      if (group.id === ToolbarGroupId.Checklist) {
                        // Keep one customizable group, with separate captions for each command stack.
                        const sections = [
                          {
                            caption: t('checklistRibbonCompletion'),
                            ids: [
                              ToolbarButtonId.CompleteAllChecklistItems,
                              ToolbarButtonId.CompleteSelectedChecklistItems,
                              ToolbarButtonId.UncompleteSelectedChecklistItems,
                            ],
                          },
                          {
                            caption: t('checklistIndentation'),
                            ids: [ToolbarButtonId.IndentChecklistItems, ToolbarButtonId.OutdentChecklistItems],
                          },
                          {
                            caption: t('ribbonTab_tools'),
                            ids: [ToolbarButtonId.ChecklistTotal, ToolbarButtonId.ChecklistSettings],
                          },
                        ]
                          .map(({ caption, ids }) => ({
                            key: ids[0],
                            caption,
                            rows: group.buttons
                              .filter((button) => ids.includes(button.id))
                              .map((button) => [renderCommand(button.id)]),
                          }))
                          .filter((section) => section.rows.length > 0)
                        return (
                          <div key={group.id} role="group" aria-label={groupLabel(group)} className="contents">
                            <InsertSectionsBar sections={sections} />
                          </div>
                        )
                      }
                      // Standard Red Notes: the Block-style group is a vertical stack.
                      // LINE 1 starts with Cut / Copy / Paste, followed by Smart
                      // checklist (a TOGGLE bound to autoMoveCompleted), Restore
                      // completed tasks (a plain action), and Edit styles (opens the P3
                      // typography editor modal). LINES 2–3 are the responsive squares
                      // gallery bar (preview squares that fill the group width + an
                      // overflow "▾" dropdown for the rest). Nothing is hidden in a "⋮"
                      // menu, and the squares track grows to fill the group width so it
                      // degrades gracefully.
                      if (group.id === ToolbarGroupId.BlockStyle) {
                        const activeGalleryKey = resolveActiveGalleryKey({
                          blockType,
                          style: activeBlockStyle,
                          profile: activeTypographyProfile,
                        })
                        const previewCount = orderedGalleryBlocks.filter(({ key }) => key !== activeGalleryKey).length
                        // Grow only until all previews fit. Unbounded flex growth
                        // left a large empty group on wide editor panes.
                        // Include the group's 4px padding on each side.
                        const maximumWidth =
                          GALLERY_LEADING_INDICATOR_WIDTH +
                          previewCount * GALLERY_SQUARE_WIDTH +
                          Math.max(0, previewCount - 1) * GALLERY_SQUARE_GAP +
                          8
                        return (
                          <div
                            key={group.id}
                            role="group"
                            aria-label={groupLabel(group)}
                            className="super-toolbar-group bg-contrast flex min-w-[12rem] flex-grow flex-col rounded-lg px-1 py-0.5"
                            style={{ maxWidth: `min(100%, ${maximumWidth}px)` }}
                          >
                            <div className="super-ribbon-gallery-commands flex flex-col items-stretch justify-center gap-1">
                              {/* History and clipboard actions share Home's compact first row. */}
                              <div className="flex min-w-0 flex-nowrap items-center gap-1.5">
                                {HOME_PRIMARY_BUTTON_IDS.filter((id) => visibleUtilityButtonIds.has(id)).map(
                                  renderCommand,
                                )}
                                <RibbonCommands disabled={!isEditable}>
                                  <ToolbarButton
                                    name={t('smartChecklist')}
                                    aria-label={t('smartChecklist')}
                                    iconName="list-check"
                                    active={autoMoveCompleted}
                                    onSelect={toggleAutoMoveCompleted}
                                    className="flex-shrink-0 self-center"
                                  />
                                  <ToolbarButton
                                    name={t('restoreCompletedTasks')}
                                    iconName="arrow-left"
                                    onSelect={restoreCompletedTasks}
                                    className="flex-shrink-0 self-center"
                                  />
                                  {/* Edit styles — a plain icon-only ToolbarButton like
                                its two siblings; opens the P3 typography editor
                                modal (where the active profile is shown/edited). */}
                                  <ToolbarButton
                                    name={t('editStyles')}
                                    iconName="pencil-filled"
                                    onSelect={() => setIsTypographyEditorOpen(true)}
                                    className="flex-shrink-0 self-center"
                                  />
                                </RibbonCommands>
                              </div>
                              {/* Lines 2–3: the full-width squares gallery. */}
                              <div className="flex w-full min-w-0">
                                <RibbonCommands disabled={!isEditable}>
                                  <BlockStyleGalleryBar
                                    profile={activeTypographyProfile}
                                    onApplyBlock={applyTypographyBlock}
                                    activeBlockType={blockType}
                                    activeBlockStyle={activeBlockStyle}
                                    blocks={orderedGalleryBlocks}
                                  />
                                </RibbonCommands>
                              </div>
                            </div>
                            <span
                              aria-hidden
                              className="text-passive-1 mt-px hidden truncate text-center text-[10px] leading-none font-medium tracking-wide uppercase select-none md:block"
                            >
                              {groupCaption(group)}
                            </span>
                          </div>
                        )
                      }
                      if (
                        group.id === ToolbarGroupId.AI &&
                        group.buttons.some((button) => button.id === ToolbarButtonId.AI)
                      ) {
                        return renderCommand(ToolbarButtonId.AI)
                      }
                      if (group.id === ToolbarGroupId.Insert) {
                        const sections = buildInsertSections(getFullBlockCatalog(editor))
                        const actions = (ids: ToolbarButtonId[]) =>
                          group.buttons
                            .filter((button) => ids.includes(button.id))
                            .map((button) => <Fragment key={button.id}>{buttonRenderers[button.id]}</Fragment>)
                        const galleries = new Map<InsertSectionId | 'embeds' | 'images' | 'accordion', ReactNode>()
                        for (const section of sections) {
                          const caption =
                            section.id === 'others'
                              ? t('blockCategoryAdvanced')
                              : translateBlockCategory(INSERT_SECTION_CAPTION_CATEGORY[section.id], t)
                          const commands = section.entries
                            .filter((entry) => entry.key !== 'ImageFromUrl' && entry.key !== 'Collapsible')
                            .map((entry) => ({
                              isEmbed: entry.category === 'Embeds',
                              name: translateBlockName(entry.name, t),
                              icon: entry.iconName,
                              keywords: entry.keywords,
                              run: () => {
                                if (editor.isEditable()) {
                                  entry.onSelect(editor, blockCatalogContext)
                                }
                              },
                            }))
                          if (section.id === 'dataTables') {
                            commands.splice(1, 0, {
                              isEmbed: false,
                              name: t('notes:noteTypePickerSpreadsheet'),
                              icon: 'table',
                              keywords: ['spreadsheet', 'sum', 'formula'],
                              run: () => insertSheet(editor),
                            })
                          }
                          if (section.id === 'diagramsCharts') {
                            commands.unshift({
                              isEmbed: false,
                              name: 'Sankey',
                              icon: 'table',
                              keywords: ['flow', 'sankey'],
                              run: () =>
                                insertSheet(editor, [
                                  t('dataTableSankeyFrom'),
                                  t('dataTableSankeyTo'),
                                  t('dataTableValue'),
                                ]),
                            })
                          }
                          const primary = commands.filter((command) => !command.isEmbed)
                          const embeds = commands.filter((command) => command.isEmbed)
                          if (primary.length) {
                            galleries.set(
                              section.id,
                              <InsertGallery key={section.id} label={caption} commands={primary} />,
                            )
                          }
                          if (embeds.length) {
                            galleries.set(
                              'embeds',
                              <InsertGallery key="embeds" label={t('blockCategoryEmbeds')} commands={embeds} />,
                            )
                          }
                          if (section.entries.some((entry) => entry.key === 'Collapsible')) {
                            galleries.set('accordion', <InsertAccordionButton key="accordion" editor={activeEditor} />)
                          }
                          const imageFromUrl = section.entries.find((entry) => entry.key === 'ImageFromUrl')
                          if (imageFromUrl) {
                            galleries.set(
                              'images',
                              <InsertImagesButton
                                key="images"
                                editor={activeEditor}
                                fromUrl={() => imageFromUrl.onSelect(editor, blockCatalogContext)}
                              />,
                            )
                          }
                        }
                        const rendered = [
                          {
                            key: 'structure',
                            caption: t('insertStructure'),
                            buttons: [galleries.get('basic'), galleries.get('lists'), galleries.get('accordion')],
                          },
                          {
                            key: 'links',
                            caption: t('insertLinksNotes'),
                            buttons: [
                              ...actions([ToolbarButtonId.Link, ToolbarButtonId.NoteFromSelection]),
                              galleries.get('embeds'),
                            ],
                          },
                          {
                            key: 'media',
                            caption: t('insertMediaVoice'),
                            buttons: [
                              galleries.get('images'),
                              galleries.get('media'),
                              ...actions([ToolbarButtonId.Dictation]),
                            ],
                          },
                          {
                            key: 'data',
                            caption: t('insertDataVisuals'),
                            buttons: [
                              galleries.get('dataTables'),
                              galleries.get('diagramsCharts'),
                              galleries.get('finance'),
                            ],
                          },
                          { key: 'tools', caption: t('insertReferences'), buttons: [galleries.get('others')] },
                        ]
                          .filter((section) => section.buttons.some(Boolean))
                          .map(({ key, caption, buttons }) => ({
                            key,
                            caption,
                            fullHeight: true,
                            rows: [buttons.filter(Boolean)],
                          }))
                        return (
                          <RibbonCommands key={group.id} disabled={!isEditable}>
                            <InsertSectionsBar sections={rendered} />
                          </RibbonCommands>
                        )
                      }
                      // Word/Office-style segmented groups: each group is a rounded
                      // cluster (tight inner spacing) with a small caption title
                      // beneath it. Buttons wrap into up to `rows` (1–3) compact rows
                      // so a button-heavy group becomes a tidy 2–3 row block instead
                      // of a long single row.
                      // Ribbon.scss gives all render paths the same three command rows
                      // and caption baseline, including groups with fewer controls.
                      const TOOLBAR_GROUP_ROWS = 3
                      // Default to a full 3-row pack; a per-group override (Customize
                      // Toolbar) still tunes how buttons stack, while the shared height keeps
                      // every group the same height regardless.
                      const rows = Math.min(TOOLBAR_GROUP_ROWS, Math.max(1, group.rows ?? TOOLBAR_GROUP_ROWS))
                      // Groups can opt into an EXPLICIT row layout (ids per row); we
                      // resolve those ids back to this group's own descriptors and
                      // drop any that were hidden/filtered. Otherwise fall back to the
                      // automatic top-heavy packing.
                      const byId = new Map(group.buttons.map((b) => [b.id, b]))
                      // Layout rows keep layout-only sentinels (e.g. Divider) inline
                      // so the row renderer can draw a vertical rule; real ids resolve
                      // to descriptors and any hidden/unknown ones are dropped.
                      const buttonRows: { id: ToolbarButtonId }[][] = group.layout
                        ? group.layout.map((row) =>
                            row
                              .map((id) => (isLayoutSentinel(id) ? { id } : byId.get(id)))
                              .filter((b): b is NonNullable<typeof b> => Boolean(b)),
                          )
                        : splitIntoRows(group.buttons, rows)
                      return (
                        <div
                          key={group.id}
                          role="group"
                          aria-label={groupLabel(group)}
                          className="super-toolbar-group bg-contrast flex flex-shrink-0 flex-col rounded-lg px-1 py-0.5"
                        >
                          <div className="super-ribbon-commands flex flex-col items-start justify-center gap-0.5">
                            {buttonRows.map((rowButtons, rowIndex) => (
                              <div
                                key={rowIndex}
                                className={`flex flex-shrink-0 flex-nowrap items-center justify-start gap-0.5 ${[ToolbarGroupId.Toolbar, ToolbarGroupId.FormatPainter, ToolbarGroupId.AI].includes(group.id) ? 'row-span-3 self-stretch' : ''}`}
                              >
                                {rowButtons.map((button, buttonIndex) => {
                                  return button.id === ToolbarButtonId.Divider ? (
                                    <div
                                      key={`divider-${buttonIndex}`}
                                      aria-hidden
                                      role="separator"
                                      className="border-border mx-1 h-6 w-px flex-shrink-0 self-center border-s"
                                    />
                                  ) : (
                                    renderCommand(button.id)
                                  )
                                })}
                              </div>
                            ))}
                          </div>
                          <span
                            aria-hidden
                            className="text-passive-1 mt-px hidden truncate text-center text-[10px] leading-none font-medium tracking-wide uppercase select-none md:block"
                          >
                            {groupCaption(group)}
                          </span>
                        </div>
                      )
                    })
                  : floatingSelectionToolbar}
                {note && canShowAllItems && effectiveTabId === 'checklistTab' && (
                  <ChecklistPanel
                    key={note.uuid}
                    note={note}
                    activeSection={effectiveTabId === 'checklistTab' ? 'checklist' : null}
                    onOpenReview={() => {
                      selectRibbonTab('review')
                      controlsState.openComments()
                    }}
                    flushChanges={flushChanges}
                  />
                )}
              </Toolbar>
            )}
            {isMobile && (
              <button
                className="border-border flex flex-shrink-0 items-center justify-center rounded border-s px-3 py-3"
                aria-label={t('dismissKeyboard')}
                ref={dismissButtonRef}
              >
                <Icon type="keyboard-close" size="medium" />
              </button>
            )}
            {note && canShowAllItems && (
              <>
                {isReviewActive && (
                  <Toolbar
                    className="super-toolbar flex min-w-0 flex-grow flex-nowrap items-start gap-1.5 overflow-x-auto overflow-y-hidden px-1 pt-1 pb-1"
                    store={toolbarStore}
                  >
                    <RibbonCommands disabled={!contentReady}>
                      <ReviewTools note={note} editable={isEditable} trackedChanges={trackedChanges} />
                    </RibbonCommands>
                    {reviewGroups.map((group) => (
                      <div
                        key={group.id}
                        role="group"
                        aria-label={groupLabel(group)}
                        className="super-toolbar-group bg-contrast flex flex-shrink-0 flex-col rounded-lg px-1 py-0.5"
                      >
                        <div className="super-ribbon-commands flex flex-col items-start justify-center gap-0.5">
                          {splitIntoRows(group.buttons, Math.min(3, Math.max(1, group.rows ?? 3))).map((row, index) => (
                            <div key={index} className="flex items-center gap-0.5">
                              {row.map((button) => renderCommand(button.id))}
                            </div>
                          ))}
                        </div>
                        <span
                          aria-hidden
                          className="text-passive-1 mt-px hidden px-1 text-center text-[10px] leading-none font-medium tracking-wide whitespace-nowrap uppercase select-none md:block"
                        >
                          {groupCaption(group)}
                        </span>
                      </div>
                    ))}
                  </Toolbar>
                )}
              </>
            )}
          </div>
        </div>
        {/* Fixed to the bar, outside every tab panel and its overflow/inert state. */}
        {canCollapseToolbar && (
          <div className="absolute top-1 right-1 z-20 flex" data-super-toolbar-collapse-corner="">
            <StyledTooltip
              showOnHover
              label={isToolbarCollapsePreferred ? t('keepToolbarOpen') : t('collapseToolbar')}
              localizeLabel={false}
              side="top"
            >
              <button
                type="button"
                data-super-toolbar-collapse=""
                aria-label={isToolbarCollapsePreferred ? t('keepToolbarOpen') : t('collapseToolbar')}
                aria-pressed={isToolbarCollapsePreferred}
                className="border-border bg-default text-passive-1 hover:bg-contrast hover:text-text focus-visible:bg-contrast focus-visible:text-text relative flex h-5 w-5 items-center justify-center rounded border transition-colors focus:shadow-none focus:outline-none pointer-coarse:h-6 pointer-coarse:w-7"
                onMouseDown={(event) => event.preventDefault()}
                onClick={toggleToolbarCollapsed}
              >
                <Icon
                  type={isToolbarCollapsePreferred ? 'pin-filled' : 'chevron-up'}
                  size="custom"
                  className="h-3 w-3"
                />
              </button>
            </StyledTooltip>
          </div>
        )}
        {/* Element-specific tooling on its own line: when a table/image/link/etc.
            is active, its tailored actions get a dedicated row labelled with the
            element type. In ribbon mode this surfaces as a ribbon tab instead, so
            this separate line is kept only for the floating selection toolbar. */}
        {!canShowAllItems && effectiveContextualWidget && contextualButtons.length > 0 && (
          <div className="border-border flex w-full flex-shrink-0 items-start gap-1.5 border-t px-1 py-0.5">
            <span className="bg-info/10 text-info mt-0.5 flex-shrink-0 rounded px-1.5 py-0.5 text-xs font-semibold whitespace-nowrap uppercase select-none">
              {contextualLabel}
            </span>
            <Toolbar
              className="super-toolbar flex flex-1 flex-wrap items-center gap-0.5 gap-y-1"
              store={contextualToolbarStore}
              aria-label={t('ribbonContextTools', {
                name: contextualLabel,
                defaultValue: '{{name}} tools',
              })}
            >
              {contextualButtons}
            </Toolbar>
          </div>
        )}
      </div>
      <Popover
        title={t('tocName')}
        anchorElement={tocAnchorRef}
        open={isTOCOpen}
        togglePopover={() => setIsTOCOpen(!isTOCOpen)}
        side={isMobile ? 'top' : 'bottom'}
        align="start"
        className="py-1"
        disableMobileFullscreenTakeover
        disableFlip
        disableApplyingMobileWidth
        portal={false}
        documentElement={popoverDocumentElement}
      >
        <div className="text-text mt-1 mb-1.5 px-3 text-sm font-semibold uppercase">{t('tocName')}</div>
        <TableOfContentsPlugin>
          {(tableOfContents) => {
            const headings = tableOfContents.filter(([, text]) => text.trim().length > 0)
            if (!headings.length) {
              return <div className="py-2 text-center">{t('tocNoHeadings')}</div>
            }

            return (
              <Menu a11yLabel={t('tocName')} className="!px-0">
                {headings.map(([key, text, tag]) => {
                  const level = parseInt(tag.slice(1)) || 1
                  return (
                    <MenuItem
                      key={key}
                      className="overflow-hidden md:py-2"
                      onClick={() => {
                        setIsTOCOpen(false)
                        editor.update(() => {
                          const node = $getNodeByKey(key)
                          if (!node) {
                            return
                          }
                          node.selectEnd()
                          editor.focus()
                          const domElement = editor.getElementByKey(key)
                          if (!domElement) {
                            return
                          }
                          setTimeout(() => {
                            domElement.scrollIntoView({ behavior: 'smooth', block: 'start' })
                          }, 1)
                        })
                      }}
                      onMouseDown={(e) => e.preventDefault()}
                      style={{
                        paddingInlineStart: `${(level - 1) * remToPx(1) + remToPx(0.75)}px`,
                      }}
                    >
                      <Icon type={tag} className="me-2.5 -mt-px flex-shrink-0" />
                      <span className="overflow-hidden text-ellipsis whitespace-nowrap">{text}</span>
                    </MenuItem>
                  )
                })}
              </Menu>
            )
          }}
        </TableOfContentsPlugin>
      </Popover>
      <Popover
        title={t('blockStyle')}
        anchorElement={textStyleAnchorRef}
        open={isEditable && isTextStyleMenuOpen}
        togglePopover={() => setIsTextStyleMenuOpen(!isTextStyleMenuOpen)}
        side={isMobile ? 'top' : 'bottom'}
        align="start"
        className="py-1"
        disableMobileFullscreenTakeover
        disableFlip
        containerClassName="md:!min-w-60 md:!w-auto"
        portal={false}
        documentElement={popoverDocumentElement}
      >
        <Menu a11yLabel={t('blockStyle')} className="!px-0" onClick={() => setIsTextStyleMenuOpen(false)}>
          <ToolbarMenuItem
            name={t('normal')}
            iconName="paragraph"
            active={blockType === 'paragraph'}
            onClick={() => ParagraphBlock.onSelect(editor)}
          />
          <ToolbarMenuItem
            name={t('heading1')}
            iconName="h1"
            active={blockType === 'h1'}
            onClick={() => H1Block.onSelect(editor)}
          />
          <ToolbarMenuItem
            name={t('heading2')}
            iconName="h2"
            active={blockType === 'h2'}
            onClick={() => H2Block.onSelect(editor)}
          />
          <ToolbarMenuItem
            name={t('heading3')}
            iconName="h3"
            active={blockType === 'h3'}
            onClick={() => H3Block.onSelect(editor)}
          />
          <MenuItemSeparator />
          <ToolbarMenuItem
            name={t('contextBulletedList')}
            iconName="list-bulleted"
            active={blockType === 'bullet'}
            onClick={() => BulletedListBlock.onSelect(editor)}
          />
          <ToolbarMenuItem
            name={t('contextNumberedList')}
            iconName="list-numbered"
            active={blockType === 'number'}
            onClick={() => NumberedListBlock.onSelect(editor)}
          />
          <ToolbarMenuItem
            name={t('checkList')}
            iconName="list-check"
            active={blockType === 'check'}
            onClick={() => ChecklistBlock.onSelect(editor)}
          />
          <ToolbarMenuItem
            name={t('smartChecklist')}
            iconName="list-check"
            active={autoMoveCompleted}
            onClick={toggleAutoMoveCompleted}
          />
          <ToolbarMenuItem name={t('restoreCompletedTasks')} iconName="arrow-left" onClick={restoreCompletedTasks} />
          {/* Bulk completion. The floating mini-toolbar is the surface the user
              is on when they have just dragged a selection, so the two
              selection-scoped actions belong here as well as in the ribbon. */}
          <ToolbarMenuItem
            name={t('completeAllChecklistItems')}
            iconName="list-check"
            onClick={completeAllChecklistItems}
          />
          <ToolbarMenuItem
            name={t('completeSelectedChecklistItems')}
            iconName="check-circle-filled"
            onClick={completeSelectedChecklistItems}
          />
          <ToolbarMenuItem
            name={t('uncompleteSelectedChecklistItems')}
            iconName="check-circle"
            onClick={uncompleteSelectedChecklistItems}
          />
          <MenuItemSeparator />
          <ToolbarMenuItem
            name={t('quote')}
            iconName="quote"
            active={blockType === 'quote'}
            onClick={() => QuoteBlock.onSelect(editor)}
          />
          <ToolbarMenuItem
            name={t('codeBlock')}
            iconName="code"
            active={blockType === 'code'}
            onClick={() => CodeBlock.onSelect(editor)}
          />
        </Menu>
      </Popover>
      {/* Standard Red Notes: the typography-profile preview-square gallery now
          renders INLINE in the toolbar's BlockStyle group (see the activeGroups
          renderer); only the style editor modal is hosted here. */}
      <TypographyStyleEditorModal
        isOpen={isEditable && isTypographyEditorOpen}
        close={() => setIsTypographyEditorOpen(false)}
      />
      <Popover
        title={t('alignment')}
        anchorElement={alignmentAnchorRef}
        open={isEditable && isAlignmentMenuOpen}
        togglePopover={() => setIsAlignmentMenuOpen(!isAlignmentMenuOpen)}
        side={isMobile ? 'top' : 'bottom'}
        align="start"
        className="py-1"
        disableMobileFullscreenTakeover
        disableFlip
        containerClassName="md:!min-w-60 md:!w-auto"
        portal={false}
        documentElement={popoverDocumentElement}
      >
        <Menu a11yLabel={t('alignment')} className="!px-0" onClick={() => setIsAlignmentMenuOpen(false)}>
          <ToolbarMenuItem
            name={t('alignLeft')}
            iconName="align-left"
            active={elementFormat === 'left'}
            onClick={() => LeftAlignBlock.onSelect(editor)}
          />
          <ToolbarMenuItem
            name={t('alignCenter')}
            iconName="align-center"
            active={elementFormat === 'center'}
            onClick={() => CenterAlignBlock.onSelect(editor)}
          />
          <ToolbarMenuItem
            name={t('alignRight')}
            iconName="align-right"
            active={elementFormat === 'right'}
            onClick={() => RightAlignBlock.onSelect(editor)}
          />
          <ToolbarMenuItem
            name={t('justify')}
            iconName="align-justify"
            active={elementFormat === 'justify'}
            onClick={() => JustifyAlignBlock.onSelect(editor)}
          />
        </Menu>
      </Popover>
      {/* Standard Red Notes: the general Insert dropdown popover was removed — its
          catalog now renders inline as the Insert tab's always-visible captioned
          sections (see the Insert special-case in the group renderer). The slash
          ("/") BlockPicker still provides the search-driven insert flow. */}
      <Popover
        title={t('textColor')}
        anchorElement={textColorAnchorRef}
        open={isEditable && isTextColorMenuOpen}
        togglePopover={() => setIsTextColorMenuOpen(!isTextColorMenuOpen)}
        side={isMobile ? 'top' : 'bottom'}
        align="start"
        className="p-3"
        disableMobileFullscreenTakeover
        disableFlip
        portal={false}
        documentElement={popoverDocumentElement}
      >
        <div className="text-text mb-2 text-sm font-semibold">{t('textColor')}</div>
        <div className="max-h-64 min-w-[10rem] overflow-y-auto" onMouseDown={(e) => e.preventDefault()}>
          <button
            type="button"
            className="text-text hover:bg-contrast flex w-full touch-manipulation items-center gap-2.5 rounded px-2 py-1.5 text-start text-sm"
            onClick={() => {
              applyStyleText({ color: null })
              setIsTextColorMenuOpen(false)
            }}
          >
            <span
              aria-hidden
              className="border-border bg-default h-5 w-5 shrink-0 rounded border"
              style={AUTO_COLOR_CHIP_STYLE}
            />
            {t('autoTextColor')}
          </button>
          {COLOR_PRESETS.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              aria-label={t('textColorSwatch', { color: t(label) })}
              className="text-text hover:bg-contrast flex w-full touch-manipulation items-center gap-2.5 rounded px-2 py-1.5 text-start text-sm"
              onClick={() => {
                applyStyleText({ color: value })
                setIsTextColorMenuOpen(false)
              }}
            >
              <span
                aria-hidden
                className="border-border h-5 w-5 shrink-0 rounded border"
                style={{ backgroundColor: value }}
              />
              {t(label)}
            </button>
          ))}
        </div>
        <div
          className="border-border mt-2 flex items-center gap-2 border-t pt-2"
          onMouseDown={(e) => e.preventDefault()}
        >
          <label className="flex items-center gap-2 text-sm">
            {t('custom')}
            <input
              type="color"
              className="border-border h-9 w-12 cursor-pointer touch-manipulation rounded border bg-transparent p-0 md:h-7 md:w-10"
              onChange={(event) => applyStyleText({ color: event.target.value })}
            />
          </label>
        </div>
      </Popover>
      <Popover
        title={t('highlightColor')}
        anchorElement={bgColorAnchorRef}
        open={isEditable && isBgColorMenuOpen}
        togglePopover={() => setIsBgColorMenuOpen(!isBgColorMenuOpen)}
        side={isMobile ? 'top' : 'bottom'}
        align="start"
        className="p-3"
        disableMobileFullscreenTakeover
        disableFlip
        portal={false}
        documentElement={popoverDocumentElement}
      >
        <div className="text-text mb-2 text-sm font-semibold">{t('highlightColor')}</div>
        <div className="grid grid-cols-5 gap-2" onMouseDown={(e) => e.preventDefault()}>
          {COLOR_PRESETS.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              aria-label={t('highlightColorSwatch', { color: t(label) })}
              className="border-border h-8 w-8 touch-manipulation rounded border md:h-6 md:w-6"
              style={{ backgroundColor: value }}
              onClick={() => {
                applyStyleText({ 'background-color': value })
                setIsBgColorMenuOpen(false)
              }}
            />
          ))}
        </div>
        <div className="mt-3 flex items-center gap-2" onMouseDown={(e) => e.preventDefault()}>
          <label className="flex items-center gap-2 text-sm">
            {t('custom')}
            <input
              type="color"
              className="border-border h-9 w-12 cursor-pointer touch-manipulation rounded border bg-transparent p-0 md:h-7 md:w-10"
              onChange={(event) => applyStyleText({ 'background-color': event.target.value })}
            />
          </label>
          <button
            type="button"
            className="hover:bg-contrast ms-auto rounded px-2 py-1 text-sm"
            onClick={() => {
              applyStyleText({ 'background-color': null })
              setIsBgColorMenuOpen(false)
            }}
          >
            {t('clear')}
          </button>
        </div>
      </Popover>
      <Popover
        title={t('fontFamily')}
        anchorElement={fontFamilyAnchorRef}
        open={isEditable && isFontFamilyMenuOpen}
        togglePopover={() => setIsFontFamilyMenuOpen(!isFontFamilyMenuOpen)}
        side={isMobile ? 'top' : 'bottom'}
        align="start"
        className="py-1"
        disableMobileFullscreenTakeover
        disableFlip
        containerClassName="md:!min-w-60 md:!w-auto"
        portal={false}
        documentElement={popoverDocumentElement}
      >
        <div className="px-2 pt-1 pb-1.5">
          <div className="border-border bg-default flex items-center gap-2 rounded-md border px-2 py-1.5">
            <Icon type="search" size="custom" className="text-passive-1 h-4 w-4 flex-shrink-0" />
            <input
              type="text"
              autoFocus
              value={fontQuery}
              onChange={(event) => setFontQuery(event.target.value)}
              onMouseDown={(event) => event.stopPropagation()}
              onKeyDown={(event) => event.stopPropagation()}
              placeholder={t('fontPickerSearch')}
              aria-label={t('fontPickerSearch')}
              className="text-text placeholder:text-passive-1 w-full bg-transparent text-sm focus:outline-none"
            />
            {fontQuery && (
              <button
                type="button"
                aria-label={t('clearSearch')}
                className="text-passive-1 hover:bg-contrast flex-shrink-0 rounded p-0.5"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => setFontQuery('')}
              >
                <Icon type="close" size="custom" className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
        <div className="max-h-72 overflow-y-auto">
          {fontGroups.map((group) => (
            <Fragment key={group.category}>
              <div
                aria-hidden
                className="text-passive-1 px-3 pt-1.5 pb-0.5 text-[11px] font-semibold tracking-wide uppercase select-none"
              >
                {fontCategoryDisplayName(group.category)}
              </div>
              {group.fonts.map((font) => {
                const isActive = font.css === null ? currentFontFamily === '' : currentFontFamily === font.css
                return (
                  <button
                    key={font.name}
                    type="button"
                    className={classNames(
                      'flex w-full items-center overflow-hidden px-3 py-2 text-start',
                      isActive ? '!bg-info !text-info-contrast' : 'hover:bg-contrast',
                    )}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      applyStyleText({ 'font-family': font.css })
                      setIsFontFamilyMenuOpen(false)
                      setFontQuery('')
                    }}
                  >
                    <span
                      className="overflow-hidden text-ellipsis whitespace-nowrap"
                      style={{ fontFamily: font.css ?? undefined }}
                    >
                      {fontDisplayName(font)}
                    </span>
                    {isActive && <Icon type="check" className="ms-auto" />}
                  </button>
                )
              })}
            </Fragment>
          ))}
        </div>
      </Popover>
      <Popover
        title={t('styleEditorWeight')}
        anchorElement={fontWeightAnchorRef}
        open={isEditable && isFontWeightMenuOpen}
        togglePopover={() => setIsFontWeightMenuOpen(!isFontWeightMenuOpen)}
        side={isMobile ? 'top' : 'bottom'}
        align="start"
        className="py-1"
        disableMobileFullscreenTakeover
        disableFlip
        containerClassName="md:!min-w-0 md:!w-auto"
        portal={false}
        documentElement={popoverDocumentElement}
      >
        <Menu a11yLabel={t('styleEditorWeight')} className="!px-0" onClick={() => setIsFontWeightMenuOpen(false)}>
          {activeFont.weights.map((wt) => {
            const isActive = String(wt.value) === currentFontWeight
            return (
              <MenuItem
                key={wt.value}
                className={classNames(
                  'overflow-hidden md:py-2',
                  isActive ? '!bg-info !text-info-contrast' : 'hover:bg-contrast',
                )}
                onClick={() => applyStyleText({ 'font-weight': String(wt.value) })}
                onMouseDown={(e) => e.preventDefault()}
              >
                <span className="overflow-hidden text-ellipsis whitespace-nowrap" style={{ fontWeight: wt.value }}>
                  {t(`fontPickerWeight_${wt.value}`)}
                </span>
                {isActive && <Icon type="check" className="ms-auto" />}
              </MenuItem>
            )
          })}
        </Menu>
      </Popover>
      <Popover
        title={t('fontSize')}
        anchorElement={fontSizeAnchorRef}
        open={isEditable && isFontSizeMenuOpen}
        togglePopover={() => setIsFontSizeMenuOpen(!isFontSizeMenuOpen)}
        side={isMobile ? 'top' : 'bottom'}
        align="start"
        className="py-1"
        disableMobileFullscreenTakeover
        disableFlip
        containerClassName="md:!min-w-0 md:!w-auto"
        portal={false}
        documentElement={popoverDocumentElement}
      >
        <Menu a11yLabel={t('fontSize')} className="!px-0" onClick={() => setIsFontSizeMenuOpen(false)}>
          {FONT_SIZE_PRESETS.map((size) => {
            const isActive = currentFontSize === size
            return (
              <MenuItem
                key={size}
                className={classNames(
                  'justify-center md:py-1.5',
                  isActive ? '!bg-info !text-info-contrast' : 'hover:bg-contrast',
                )}
                onClick={() => applyFontSize(size)}
                onMouseDown={(e) => e.preventDefault()}
              >
                <span className="text-sm">{toolbarNumber.format(size)}</span>
                {isActive && <Icon type="check" className="ms-auto" />}
              </MenuItem>
            )
          })}
        </Menu>
      </Popover>
      {(['orientation', 'breaks'] as const).map((menu) => (
        <Popover
          key={menu}
          title={t(menu === 'orientation' ? 'layoutOrientation' : 'layoutBreaks')}
          anchorElement={menu === 'orientation' ? pageOrientationAnchorRef : pageBreaksAnchorRef}
          open={isEditable && layoutMenu === menu}
          togglePopover={() => closeLayoutMenu(menu)}
          side={isMobile ? 'top' : 'bottom'}
          align="start"
          className="py-1"
          containerClassName="md:!w-auto md:!min-w-52"
          portal={false}
          documentElement={popoverDocumentElement}
        >
          {menu === 'orientation' ? (
            <Menu a11yLabel={t('layoutOrientation')}>
              {(['portrait', 'landscape'] as const).map((orientation) => (
                <MenuItem
                  key={orientation}
                  role="menuitemradio"
                  aria-checked={noteLayout.orientation === orientation}
                  icon="file-doc"
                  onClick={() => {
                    updateNoteLayout({ orientation })
                    closeLayoutMenu('orientation')
                    pageOrientationAnchorRef.current?.focus()
                  }}
                >
                  {t(orientation === 'portrait' ? 'layoutPortrait' : 'layoutLandscape')}
                  {noteLayout.orientation === orientation && <Icon type="check" size="small" className="ms-auto" />}
                </MenuItem>
              ))}
            </Menu>
          ) : (
            <Menu a11yLabel={t('layoutBreaks', { defaultValue: 'Breaks' })} className="max-h-[55vh] overflow-y-auto">
              {Object.entries(PAGE_BREAK_KINDS).map(([kind, label]) => (
                <MenuItem key={kind} onClick={() => insertLayoutBreak(kind as PageBreakKind)}>
                  {t(`layoutBreak_${kind}`, { defaultValue: label })}
                </MenuItem>
              ))}
              <MenuItemSeparator />
              <MenuItem
                icon="settings"
                onClick={() => {
                  closeLayoutMenu('breaks')
                  breakSelection.current = null
                  showModal(editorModalTitle('layoutManageBreaks'), () => (
                    <ManagePageBreaks editor={activeEditor} noteUuid={noteUuid} />
                  ))
                }}
              >
                {t('layoutManageBreaks', { defaultValue: 'Manage breaks…' })}
              </MenuItem>
            </Menu>
          )}
        </Popover>
      ))}
      {/* Standard Red Notes — Page size dropdown (ISO A-series + US sizes). */}
      <Popover
        title={t('layoutPageSize')}
        anchorElement={pageSizeAnchorRef}
        open={isEditable && layoutMenu === 'size'}
        togglePopover={() => closeLayoutMenu('size')}
        side={isMobile ? 'top' : 'bottom'}
        align="start"
        className="py-1"
        disableFlip
        containerClassName="md:!min-w-0 md:!w-auto"
        portal={false}
        documentElement={popoverDocumentElement}
      >
        <Menu
          a11yLabel={t('layoutPageSize')}
          className="max-h-[45vh] overflow-y-auto !px-0"
          onClick={() => closeLayoutMenu('size')}
        >
          {regionalPageSizeOptions(document.documentElement.lang || 'en', navigator.language).map((option) => {
            const isActive = noteLayout.pageSizeId === option.id
            return (
              <MenuItem
                key={option.id}
                className={classNames('md:py-1.5', isActive ? '!bg-info !text-info-contrast' : 'hover:bg-contrast')}
                onClick={() => updateNoteLayout({ pageSizeId: option.id })}
                onMouseDown={(e) => e.preventDefault()}
              >
                <span className="text-sm">{t(`layoutPaper_${option.id}`, { defaultValue: option.label })}</span>
                {isActive && <Icon type="check" className="ms-auto" />}
              </MenuItem>
            )
          })}
        </Menu>
        <div
          className="border-border flex min-w-64 flex-col gap-3 border-t px-3 py-2"
          onMouseDown={(event) => event.stopPropagation()}
        >
          <button
            type="button"
            aria-pressed={noteLayout.pageSizeId === CUSTOM_PAGE_SIZE_ID}
            className="hover:bg-contrast rounded px-2 py-1 text-start text-sm"
            onClick={() => updateNoteLayout({ pageSizeId: CUSTOM_PAGE_SIZE_ID })}
          >
            {t('layoutCustomPageSize')}
          </button>
          {noteLayout.pageSizeId === CUSTOM_PAGE_SIZE_ID && (
            <CustomPageSizeFields layout={noteLayout} onChange={updateNoteLayout} />
          )}
          <button
            type="button"
            className="hover:bg-contrast flex items-center gap-2 rounded px-2 py-1 text-start text-sm"
            onClick={() => {
              closeLayoutMenu('size')
              showModal(editorModalTitle('layoutAllSettings'), () => (
                <NotePageLayoutSettings
                  noteUuid={activeNoteUuid}
                  onChange={(patch) => {
                    if (activeEditor.isEditable()) {
                      updateNoteLayout(patch)
                    }
                  }}
                />
              ))
            }}
          >
            <Icon type="settings" size="small" />
            {t('layoutAllSettings')}
          </button>
          <button
            type="button"
            className="hover:bg-contrast flex items-center gap-2 rounded px-2 py-1 text-start text-sm"
            onClick={() => {
              closeLayoutMenu('size')
              openCustomizeDialog()
            }}
          >
            <Icon type="settings" size="small" />
            {t('ribbonCustomize')}
          </button>
          <button
            type="button"
            className="text-info rounded px-2 py-1 text-start text-xs"
            disabled={!activeNoteUuid}
            onClick={() => resetNoteLayout(activeNoteUuid)}
          >
            {t('layoutReset')}
          </button>
        </div>
      </Popover>
      {/* Standard Red Notes — Margins dropdown (presets + custom value). */}
      <Popover
        title={t('layoutMargins')}
        anchorElement={pageMarginsAnchorRef}
        open={isEditable && layoutMenu === 'margins'}
        togglePopover={() => closeLayoutMenu('margins')}
        side={isMobile ? 'top' : 'bottom'}
        align="start"
        className="py-1"
        disableFlip
        containerClassName="md:!min-w-60 md:!w-auto"
        portal={false}
        documentElement={popoverDocumentElement}
      >
        <Menu a11yLabel={t('layoutMargins')} className="!px-0">
          {MARGIN_PRESETS.map((preset) => {
            const isActive = noteLayout.marginId === preset.id
            return (
              <MenuItem
                key={preset.id}
                className={classNames('md:py-1.5', isActive ? '!bg-info !text-info-contrast' : 'hover:bg-contrast')}
                onClick={() => {
                  updateNoteLayout({ marginId: preset.id })
                  closeLayoutMenu('margins')
                }}
                onMouseDown={(e) => e.preventDefault()}
              >
                <span className="text-sm">{t(`layoutMarginPreset_${preset.id}`, { defaultValue: preset.label })}</span>
                <span className="text-passive-1 ms-auto text-xs">{preset.value}</span>
                {isActive && <Icon type="check" className="ml-2" />}
              </MenuItem>
            )
          })}
        </Menu>
        <div
          className="border-border flex min-w-64 flex-col gap-2 border-t px-3 py-2"
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.stopPropagation()
              closeLayoutMenu('margins')
              pageMarginsAnchorRef.current?.focus()
            }
          }}
        >
          <div className="text-sm font-medium">{t('layoutCustomMargins')}</div>
          <CustomPageMarginFields layout={noteLayout} onChange={updateNoteLayout} />
          <button
            type="button"
            className="text-info hover:bg-contrast self-end rounded px-2 py-1 text-sm"
            onClick={() => closeLayoutMenu('margins')}
          >
            {t('files:done')}
          </button>
        </div>
      </Popover>
      <Popover
        title={t('columns')}
        anchorElement={pageColumnsAnchorRef}
        open={isEditable && layoutMenu === 'columns'}
        togglePopover={() => closeLayoutMenu('columns')}
        side={isMobile ? 'top' : 'bottom'}
        align="start"
        className="py-1"
        disableFlip
        containerClassName="md:!min-w-0 md:!w-auto"
        portal={false}
        documentElement={popoverDocumentElement}
      >
        <div
          className="max-h-[min(65vh,32rem)] w-full overflow-y-auto px-3 py-2 md:w-[min(20rem,calc(100vw-2rem))]"
          onKeyDown={(event) => {
            if (event.key !== 'Escape') {
              event.stopPropagation()
            }
          }}
        >
          <PageColumnFields layout={noteLayout} onChange={updateNoteLayout} showPresetOptions={isMobile} />
        </div>
      </Popover>
      {/* Standard Red Notes — combined page numbering + header + footer control.
          Drives the paginated exports (docx/odt/pdf); browser print cannot render
          them (see applyPrintLayout.ts). */}
      <Popover
        title={t('layoutPageBands')}
        anchorElement={pageHeaderFooterAnchorRef}
        open={isEditable && layoutMenu === 'bands'}
        togglePopover={() => closeLayoutMenu('bands')}
        side={isMobile ? 'top' : 'bottom'}
        align="start"
        className="py-1"
        disableFlip
        containerClassName="md:!min-w-0 md:!w-auto"
        portal={false}
        documentElement={popoverDocumentElement}
      >
        <div className="w-80 max-w-full px-3 py-2" onKeyDown={(event) => event.stopPropagation()}>
          <p className="text-passive-1 mb-3 text-xs">{t('layoutBandsExportHelp')}</p>

          {/* Subsection 1 — Page numbers (styling is out of scope for this band). */}
          <div className="border-border rounded-md border p-3">
            <label className="flex items-center gap-2 text-sm font-medium">
              <input
                type="checkbox"
                checked={noteLayout.pageNumbering.enabled}
                onChange={(event) =>
                  updateNoteLayout({ pageNumbering: { ...noteLayout.pageNumbering, enabled: event.target.checked } })
                }
              />
              {t('layoutPageNumbering')}
            </label>
            {noteLayout.pageNumbering.enabled && (
              <div className="mt-2 flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-passive-1 text-xs">{t('layoutPageNumberFormat')}</span>
                  <select
                    aria-label={t('layoutPageNumberFormat')}
                    value={noteLayout.pageNumbering.format}
                    onChange={(event) =>
                      updateNoteLayout({
                        pageNumbering: { ...noteLayout.pageNumbering, format: event.target.value as PageNumberFormat },
                      })
                    }
                    className="border-border bg-default focus:border-info h-8 rounded-md border px-2 text-sm focus:outline-none"
                  >
                    <option value="page-n">{pageNumberFormatSample('page-n', t)}</option>
                    <option value="n">{pageNumberFormatSample('n', t)}</option>
                    <option value="n-of-total">{pageNumberFormatSample('n-of-total', t)}</option>
                  </select>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-passive-1 text-xs">{t('layoutPageNumberLocation')}</span>
                  <select
                    aria-label={t('layoutPageNumberLocation')}
                    value={noteLayout.pageNumbering.location}
                    onChange={(event) =>
                      updateNoteLayout({
                        pageNumbering: {
                          ...noteLayout.pageNumbering,
                          location: event.target.value === 'header' ? 'header' : 'footer',
                        },
                      })
                    }
                    className="border-border bg-default focus:border-info h-8 rounded-md border px-2 text-sm focus:outline-none"
                  >
                    <option value="header">{t('layoutBand_header_name')}</option>
                    <option value="footer">{t('layoutBand_footer_name')}</option>
                  </select>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-passive-1 text-xs">{t('layoutAlignment')}</span>
                  <select
                    aria-label={t('layoutPageNumberAlignment')}
                    value={noteLayout.pageNumbering.align}
                    onChange={(event) =>
                      updateNoteLayout({
                        pageNumbering: { ...noteLayout.pageNumbering, align: event.target.value as HeaderFooterAlign },
                      })
                    }
                    className="border-border bg-default focus:border-info h-8 rounded-md border px-2 text-sm capitalize focus:outline-none"
                  >
                    {HEADER_FOOTER_ALIGNS.map((align) => (
                      <option key={align} value={align}>
                        {t(`layoutBandAlign_${align}`)}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-passive-1 text-xs">{t('layoutPageNumberStart')}</span>
                  <input
                    type="number"
                    min={1}
                    max={MAX_PAGE_START}
                    aria-label={t('layoutPageNumberStart')}
                    value={noteLayout.pageNumbering.startAt}
                    onChange={(event) => {
                      const next = parseInt(event.target.value, 10)
                      if (!Number.isNaN(next)) {
                        updateNoteLayout({
                          pageNumbering: {
                            ...noteLayout.pageNumbering,
                            startAt: Math.min(MAX_PAGE_START, Math.max(1, next)),
                          },
                        })
                      }
                    }}
                    className="border-border bg-default focus:border-info h-8 w-20 rounded-md border px-2 text-sm focus:outline-none"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Subsections 2 & 3 — Header and Footer, each fully styleable. */}
          {(['header', 'footer'] as const).map((band) => {
            const value = noteLayout[band]
            const title = t(`layoutBand_${band}_name`)
            const placeholder = t(`layoutBand_${band}_example`)
            return (
              <div key={band} className="border-border mt-3 rounded-md border p-3">
                <label className="flex items-center gap-2 text-sm font-medium">
                  <input
                    type="checkbox"
                    checked={value.enabled}
                    onChange={(event) => updateBand(band, { enabled: event.target.checked })}
                  />
                  {title}
                </label>
                {value.enabled && (
                  <div className="mt-2 flex flex-col gap-2">
                    <input
                      type="text"
                      aria-label={t(`layoutBand_${band}_text`)}
                      placeholder={placeholder}
                      value={value.text}
                      onChange={(event) => updateBand(band, { text: event.target.value })}
                      className="border-border bg-default focus:border-info h-8 w-full rounded-md border px-2 text-sm focus:outline-none"
                    />
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-passive-1 text-xs">{t('layoutAlignment')}</span>
                      <select
                        aria-label={t(`layoutBand_${band}_align`)}
                        value={value.align}
                        onChange={(event) => updateBand(band, { align: event.target.value as HeaderFooterAlign })}
                        className="border-border bg-default focus:border-info h-8 rounded-md border px-2 text-sm capitalize focus:outline-none"
                      >
                        {HEADER_FOOTER_ALIGNS.map((align) => (
                          <option key={align} value={align}>
                            {t(`layoutBandAlign_${align}`)}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-passive-1 text-xs">{t('fontFamily')}</span>
                      <select
                        aria-label={t(`layoutBand_${band}_font`)}
                        value={value.fontId ?? 'default'}
                        onChange={(event) => {
                          const fontId = event.target.value as HeaderFooterFontId
                          updateBand(band, { fontId: fontId === 'default' ? undefined : fontId })
                        }}
                        className="border-border bg-default focus:border-info h-8 rounded-md border px-2 text-sm focus:outline-none"
                      >
                        {HEADER_FOOTER_FONTS.map((font) => (
                          <option key={font.id} value={font.id}>
                            {t(`layoutBandFont_${font.id}`)}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-passive-1 text-xs">{t('fontSize')}</span>
                      <input
                        type="number"
                        min={MIN_HF_FONT_PT}
                        max={MAX_HF_FONT_PT}
                        aria-label={t(`layoutBand_${band}_size`)}
                        placeholder={t('layoutBandFont_default')}
                        value={value.fontSizePt ?? ''}
                        onChange={(event) => {
                          const raw = event.target.value
                          if (raw === '') {
                            updateBand(band, { fontSizePt: undefined })
                            return
                          }
                          const next = parseInt(raw, 10)
                          if (!Number.isNaN(next)) {
                            updateBand(band, { fontSizePt: Math.min(MAX_HF_FONT_PT, Math.max(MIN_HF_FONT_PT, next)) })
                          }
                        }}
                        className="border-border bg-default focus:border-info h-8 w-20 rounded-md border px-2 text-sm focus:outline-none"
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-passive-1 text-xs">{t('layoutBandStyle')}</span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          aria-label={t(`layoutBand_${band}_bold`)}
                          aria-pressed={value.bold === true}
                          onClick={() => updateBand(band, { bold: value.bold ? undefined : true })}
                          className={classNames(
                            'border-border h-8 w-8 rounded-md border text-sm font-bold',
                            value.bold ? '!bg-info !text-info-contrast' : 'bg-default',
                          )}
                        >
                          B
                        </button>
                        <button
                          type="button"
                          aria-label={t(`layoutBand_${band}_italic`)}
                          aria-pressed={value.italic === true}
                          onClick={() => updateBand(band, { italic: value.italic ? undefined : true })}
                          className={classNames(
                            'border-border h-8 w-8 rounded-md border text-sm italic',
                            value.italic ? '!bg-info !text-info-contrast' : 'bg-default',
                          )}
                        >
                          I
                        </button>
                        <button
                          type="button"
                          aria-label={t(`layoutBand_${band}_underline`)}
                          aria-pressed={value.underline === true}
                          onClick={() => updateBand(band, { underline: value.underline ? undefined : true })}
                          className={classNames(
                            'border-border h-8 w-8 rounded-md border text-sm underline',
                            value.underline ? '!bg-info !text-info-contrast' : 'bg-default',
                          )}
                        >
                          U
                        </button>
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-passive-1 text-xs">{t('textColor')}</span>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          aria-label={t(`layoutBand_${band}_color`)}
                          value={value.color ?? '#000000'}
                          onChange={(event) => updateBand(band, { color: event.target.value })}
                          className="border-border bg-default h-8 w-10 cursor-pointer rounded-md border"
                        />
                        <button
                          type="button"
                          aria-label={t(`layoutBand_${band}_autoColor`)}
                          onClick={() => updateBand(band, { color: undefined })}
                          className="border-border bg-default h-8 rounded-md border px-2 text-xs"
                        >
                          {t('layoutBandAuto')}
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )
          })}

          {/* Subsection 4 — Navigation (on-screen document-outline sidebar). Not an
              export band; toggling it shows/hides the live sidebar via the DOM bridge. */}
          <NavigationLayoutSubsection navigation={noteLayout.navigation} onChange={setNavigation} />
          <ScreenNavigationControls
            layout={noteLayout}
            onChange={(patch) => {
              const next = normalizeNoteLayout({ ...noteLayout, ...patch })
              saveNoteLayout(activeNoteUuid, next)
              setNoteLayout(next)
              window.dispatchEvent(new Event(NOTE_LAYOUT_SETTINGS_CHANGED_EVENT))
            }}
          />

          <p className="text-passive-1 mt-3 text-xs">{t('layoutBandTokens')}</p>
        </div>
      </Popover>
      {/* Standard Red Notes — the Checklists subsection, opened from the Checklist
          group's settings button. The card itself is ChecklistSubsection.tsx (small
          and pure, so its render path is exercised directly in jsdom); everything
          here is wiring. */}
      <Popover
        title={t('checklistSettings')}
        anchorElement={checklistSettingsAnchorRef}
        open={isEditable && isChecklistSettingsMenuOpen}
        togglePopover={() => setIsChecklistSettingsMenuOpen(!isChecklistSettingsMenuOpen)}
        side={isMobile ? 'top' : 'bottom'}
        align="start"
        className="py-1"
        disableMobileFullscreenTakeover
        disableFlip
        containerClassName="md:!min-w-0 md:!w-auto"
        portal={false}
        documentElement={popoverDocumentElement}
      >
        <div className="w-80 max-w-full px-3 py-2" onKeyDown={(event) => event.stopPropagation()}>
          <ChecklistSubsection
            autoMoveCompleted={autoMoveCompleted}
            onToggleAutoMoveCompleted={toggleAutoMoveCompleted}
            onRestoreCompleted={restoreCompletedTasks}
            hasChecklistSelection={hasChecklistSelection}
            onCompleteAll={completeAllChecklistItems}
            onCompleteSelected={completeSelectedChecklistItems}
            onUncompleteSelected={uncompleteSelectedChecklistItems}
            autoGenerate={checklistBackfillSettings.autoGenerate}
            onAutoGenerateChange={setChecklistAutoGenerate}
            generateCap={checklistBackfillSettings.cap}
            onGenerateCapChange={setChecklistGenerateCap}
            onGenerateNow={generateChecklistOccurrencesNow}
            lastGeneration={lastChecklistGeneration}
          />
        </div>
      </Popover>
      {/* Standard Red Notes — the Mermaid section's settings popover. Since t119
          the chart container mounts no panel at all, so this is the reachability
          guarantee: it holds the WHOLE control list, including the clusters the
          section also shows inline. Theme and background were inlined in t121
          (the user read popover-only as missing); maximum height, pan & zoom and
          the width strip exist nowhere else in the product. It is handed the same
          props object the inline clusters use, so the condensed and inline halves
          cannot disagree about a single setting. */}
      <Popover
        title={t('mermaidUiSettings')}
        anchorElement={mermaidSettingsAnchorRef}
        open={isEditable && isMermaidSettingsMenuOpen && mermaidSelection !== null}
        togglePopover={() => setIsMermaidSettingsMenuOpen(!isMermaidSettingsMenuOpen)}
        side={isMobile ? 'top' : 'bottom'}
        align="start"
        className="py-1"
        disableMobileFullscreenTakeover
        disableFlip
        containerClassName="md:!min-w-0 md:!w-auto"
        portal={false}
        documentElement={popoverDocumentElement}
      >
        <div className="w-80 max-w-full px-3 py-2" onKeyDown={(event) => event.stopPropagation()}>
          <MermaidSettingsPanel
            {...mermaidSettingsPanelProps}
            // This copy of the Customise button is inside the popover it is
            // about to replace, so it is no anchor: the settings popover
            // closes and the panel hangs off the button that opened it.
            customiseButtonRef={undefined}
            onCustomise={({ notice }) => {
              setIsMermaidSettingsMenuOpen(false)
              openMermaidCustomise(mermaidSettingsAnchor(), notice)
            }}
          />
        </div>
      </Popover>
      {/* Standard Red Notes — the Customise panel. A second popover beside the
          settings one rather than a section inside it, because it is the larger
          half of "configure this diagram" and deserves the room. Anchored to
          the element that opened it, and rendered in place (`portal={false}`)
          exactly as the settings popover is, so it stacks above a collapsed
          ribbon's revealed panel instead of being clipped by it.

          Two things about it are not the other popovers' defaults, both seen in
          the picture and not on paper:

          OPAQUE. A popover here is translucent, and this one lies over the very
          diagram it restyles — which "Monochrome" or "Print-safe" turns into a
          white page inside a dark app. Its grey captions on a see-through sheet
          over white were not readable.

          AS TALL AS THE EDITOR LEAVES IT. `Popover` works out the room below
          its anchor as the editor's HEIGHT minus the anchor's bottom edge in
          the WINDOW, which comes up short by however far down the window the
          editor starts — about 115px here, enough to cut this panel's last
          control off behind a scroll. The editor's own top is added back. */}
      <Popover
        title={t('mermaidUiCustomiseTitle')}
        anchorElement={mermaidCustomise?.anchor ?? null}
        open={isEditable && isMermaidCustomiseOpen}
        togglePopover={() => setMermaidCustomise(null)}
        side={isMobile ? 'top' : 'bottom'}
        align="start"
        className="md:!bg-default py-1 ![backdrop-filter:none]"
        maxHeight={
          isMobile
            ? undefined
            : (calculated) => calculated + Math.max(0, popoverDocumentElement.getBoundingClientRect().top)
        }
        disableMobileFullscreenTakeover
        disableFlip
        containerClassName="md:!min-w-0 md:!w-auto"
        portal={false}
        documentElement={popoverDocumentElement}
      >
        <div className="w-80 max-w-full px-3 py-2" onKeyDown={(event) => event.stopPropagation()}>
          <MermaidCustomisePanel
            code={mermaidSelection?.code ?? ''}
            themeMode={(mermaidSelection?.settings ?? DEFAULT_MERMAID_SETTINGS).themeMode}
            onApply={mermaidSettingsPanelProps.onStyleEdit}
            notice={mermaidCustomise?.notice}
          />
        </div>
      </Popover>
      <Popover
        title={t('changeCase')}
        anchorElement={caseAnchorRef}
        open={isEditable && isCaseMenuOpen}
        togglePopover={() => setIsCaseMenuOpen(!isCaseMenuOpen)}
        side={isMobile ? 'top' : 'bottom'}
        align="start"
        className="py-1"
        disableMobileFullscreenTakeover
        disableFlip
        containerClassName="md:!min-w-60 md:!w-auto"
        portal={false}
        documentElement={popoverDocumentElement}
      >
        <Menu a11yLabel={t('changeCase')} className="!px-0" onClick={() => setIsCaseMenuOpen(false)}>
          <MenuItem
            className="hover:bg-contrast overflow-hidden md:py-2"
            onClick={() => transformCase('upper')}
            onMouseDown={(e) => e.preventDefault()}
          >
            <span className="overflow-hidden text-ellipsis whitespace-nowrap">{t('uppercase')}</span>
          </MenuItem>
          <MenuItem
            className="hover:bg-contrast overflow-hidden md:py-2"
            onClick={() => transformCase('lower')}
            onMouseDown={(e) => e.preventDefault()}
          >
            <span className="overflow-hidden text-ellipsis whitespace-nowrap">{t('lowercase')}</span>
          </MenuItem>
          <MenuItem
            className="hover:bg-contrast overflow-hidden md:py-2"
            onClick={() => transformCase('camel')}
            onMouseDown={(e) => e.preventDefault()}
          >
            <span className="overflow-hidden text-ellipsis whitespace-nowrap">{t('camelCase')}</span>
          </MenuItem>
        </Menu>
      </Popover>
      <Popover
        title={t('sortAndDedupeLines')}
        anchorElement={sortAnchorRef}
        open={isEditable && isSortMenuOpen}
        togglePopover={() => setIsSortMenuOpen(!isSortMenuOpen)}
        side={isMobile ? 'top' : 'bottom'}
        align="start"
        className="py-1"
        disableMobileFullscreenTakeover
        disableFlip
        containerClassName="md:!min-w-64 md:!w-auto"
        portal={false}
        documentElement={popoverDocumentElement}
      >
        <Menu a11yLabel={t('sortAndDeduplicateLines')} className="!px-0" onClick={() => setIsSortMenuOpen(false)}>
          <div className="text-passive-0 px-3 py-1 text-xs font-semibold uppercase">{t('sortLines')}</div>
          {LINE_SORT_MODES.map((mode) => (
            <MenuItem
              key={mode}
              className="hover:bg-contrast overflow-hidden md:py-2"
              onClick={() => transformLines(mode)}
              onMouseDown={(e) => e.preventDefault()}
            >
              <span className="overflow-hidden text-ellipsis whitespace-nowrap">{t(`lineOperation_${mode}`)}</span>
            </MenuItem>
          ))}
          <MenuItemSeparator />
          <div className="text-passive-0 px-3 py-1 text-xs font-semibold uppercase">{t('deduplicate')}</div>
          {LINE_DEDUPE_MODES.map(({ mode, labelKey }) => (
            <MenuItem
              key={mode}
              className="hover:bg-contrast overflow-hidden md:py-2"
              onClick={() => transformLines(mode)}
              onMouseDown={(e) => e.preventDefault()}
            >
              <span className="overflow-hidden text-ellipsis whitespace-nowrap">{t(labelKey)}</span>
            </MenuItem>
          ))}
          <MenuItemSeparator />
          <MenuItem
            className="hover:bg-contrast overflow-hidden md:py-2"
            onClick={openMultiKeySortDialog}
            onMouseDown={(e) => e.preventDefault()}
          >
            <span className="overflow-hidden text-ellipsis whitespace-nowrap">{t('multiKeySort')}</span>
          </MenuItem>
        </Menu>
      </Popover>
      <Popover
        title={t('outlineTextStroke')}
        anchorElement={outlineAnchorRef}
        open={isEditable && isOutlineMenuOpen}
        togglePopover={() => setIsOutlineMenuOpen(!isOutlineMenuOpen)}
        side={isMobile ? 'top' : 'bottom'}
        align="start"
        className="py-1"
        disableMobileFullscreenTakeover
        disableFlip
        containerClassName="md:!min-w-48 md:!w-auto"
        portal={false}
        documentElement={popoverDocumentElement}
      >
        <div className="flex flex-col py-1 text-sm" onMouseDown={(e) => e.preventDefault()}>
          {[
            { label: t('outlineStrokeThin'), value: '1px currentColor' },
            { label: t('outlineStrokeMedium'), value: '2px currentColor' },
            { label: t('outlineStrokeThick'), value: '3px currentColor' },
          ].map((preset) => (
            <button
              key={preset.value}
              type="button"
              className="hover:bg-contrast flex items-center px-3 py-2 text-start"
              onClick={() => applyStyleText({ '-webkit-text-stroke': preset.value })}
            >
              <span>{preset.label}</span>
            </button>
          ))}
          <div className="bg-border mx-3 my-1 h-px" />
          <button
            type="button"
            className="text-danger hover:bg-contrast flex items-center gap-2.5 px-3 py-2 text-start"
            onClick={() => applyStyleText({ '-webkit-text-stroke': null })}
          >
            <Icon type="trash-sweep" size="custom" className="h-4 w-4 flex-shrink-0" />
            <span>{t('remove', { ns: 'common' })}</span>
          </button>
        </div>
      </Popover>
      <Popover
        title={t('letterSpacingKerning')}
        anchorElement={kerningAnchorRef}
        open={isEditable && isKerningMenuOpen}
        togglePopover={() => setIsKerningMenuOpen(!isKerningMenuOpen)}
        side={isMobile ? 'top' : 'bottom'}
        align="start"
        className="py-1"
        disableMobileFullscreenTakeover
        disableFlip
        containerClassName="md:!min-w-48 md:!w-auto"
        portal={false}
        documentElement={popoverDocumentElement}
      >
        <div className="flex flex-col py-1 text-sm" onMouseDown={(e) => e.preventDefault()}>
          {[
            { label: t('spacingTight'), value: '-0.5px' },
            { label: t('spacingNormal'), value: '0' },
            { label: t('spacingWide'), value: '0.5px' },
            { label: t('spacingWider'), value: '1px' },
            { label: t('spacingWidest'), value: '2px' },
          ].map((preset) => (
            <button
              key={preset.label}
              type="button"
              className="hover:bg-contrast flex items-center px-3 py-2 text-start"
              onClick={() => applyStyleText({ 'letter-spacing': preset.value })}
            >
              <span>{preset.label}</span>
            </button>
          ))}
        </div>
      </Popover>
      <Popover
        title={t('wordSpacing')}
        anchorElement={wordSpacingAnchorRef}
        open={isEditable && isWordSpacingMenuOpen}
        togglePopover={() => setIsWordSpacingMenuOpen(!isWordSpacingMenuOpen)}
        side={isMobile ? 'top' : 'bottom'}
        align="start"
        className="py-1"
        disableMobileFullscreenTakeover
        disableFlip
        containerClassName="md:!min-w-48 md:!w-auto"
        portal={false}
        documentElement={popoverDocumentElement}
      >
        <div className="flex flex-col py-1 text-sm" onMouseDown={(e) => e.preventDefault()}>
          {[
            { label: t('spacingNormal'), value: '0' },
            { label: t('spacingWide'), value: '2px' },
            { label: t('spacingWider'), value: '4px' },
            { label: t('spacingWidest'), value: '8px' },
          ].map((preset) => (
            <button
              key={preset.label}
              type="button"
              className="hover:bg-contrast flex items-center px-3 py-2 text-start"
              onClick={() => applyStyleText({ 'word-spacing': preset.value })}
            >
              <span>{preset.label}</span>
            </button>
          ))}
        </div>
      </Popover>
      <Popover
        title={t('undoHistory')}
        anchorElement={undoAnchorRef}
        open={isEditable && isUndoMenuOpen}
        togglePopover={() => setIsUndoMenuOpen(!isUndoMenuOpen)}
        side={isMobile ? 'top' : 'bottom'}
        align="start"
        className="py-1"
        disableMobileFullscreenTakeover
        disableFlip
        containerClassName="md:!min-w-64 md:!w-auto"
        portal={false}
        documentElement={popoverDocumentElement}
      >
        <Menu a11yLabel={t('undoMultipleSteps')} className="!px-0" onClick={() => setIsUndoMenuOpen(false)}>
          {undoPreviews.map((preview, index) => (
            <MenuItem
              key={index}
              className="hover:bg-contrast flex items-center gap-2 overflow-hidden md:py-1.5"
              onClick={() => historyStore.undo(index + 1)}
              onMouseDown={(e) => e.preventDefault()}
            >
              <span className="text-passive-1 w-7 flex-shrink-0 text-end text-xs">
                {toolbarNumber.format(index + 1)}
              </span>
              <span className="overflow-hidden text-ellipsis whitespace-nowrap">
                {t(preview.key, preview.values ?? {})}
              </span>
            </MenuItem>
          ))}
        </Menu>
      </Popover>
      <Popover
        title={t('redoHistory')}
        anchorElement={redoAnchorRef}
        open={isEditable && isRedoMenuOpen}
        togglePopover={() => setIsRedoMenuOpen(!isRedoMenuOpen)}
        side={isMobile ? 'top' : 'bottom'}
        align="start"
        className="py-1"
        disableMobileFullscreenTakeover
        disableFlip
        containerClassName="md:!min-w-64 md:!w-auto"
        portal={false}
        documentElement={popoverDocumentElement}
      >
        <Menu a11yLabel={t('redoMultipleSteps')} className="!px-0" onClick={() => setIsRedoMenuOpen(false)}>
          {redoPreviews.map((preview, index) => (
            <MenuItem
              key={index}
              className="hover:bg-contrast flex items-center gap-2 overflow-hidden md:py-1.5"
              onClick={() => historyStore.redo(index + 1)}
              onMouseDown={(e) => e.preventDefault()}
            >
              <span className="text-passive-1 w-7 flex-shrink-0 text-end text-xs">
                {toolbarNumber.format(index + 1)}
              </span>
              <span className="overflow-hidden text-ellipsis whitespace-nowrap">
                {t(preview.key, preview.values ?? {})}
              </span>
            </MenuItem>
          ))}
        </Menu>
      </Popover>
      {/* Clipboard split-dropdowns: Paste / Copy / Cut variants. Each mirrors the
          undo/redo split pattern (primary ToolbarButton + chevron) with a Menu of
          variant actions wired to the async helpers in clipboardActions.ts. */}
      <Popover
        title={t('pasteOptions')}
        anchorElement={pasteAnchorRef}
        open={isEditable && isPasteMenuOpen}
        togglePopover={() => setIsPasteMenuOpen(!isPasteMenuOpen)}
        side={isMobile ? 'top' : 'bottom'}
        align="start"
        className="py-1"
        disableMobileFullscreenTakeover
        disableFlip
        containerClassName="md:!min-w-60 md:!w-auto"
        portal={false}
        documentElement={popoverDocumentElement}
      >
        <Menu a11yLabel={t('pasteOptions')} className="!px-0" onClick={() => setIsPasteMenuOpen(false)}>
          <ToolbarMenuItem
            name={t('pasteWithoutFormatting')}
            iconName="clipboard"
            onClick={() => void pasteWithoutFormatting(activeEditor)}
          />
          <ToolbarMenuItem name={t('pasteClean')} iconName="clipboard" onClick={() => void pasteSafe(activeEditor)} />
          <ToolbarMenuItem
            name={t('keepSourceFormatting')}
            iconName="clipboard"
            onClick={() => void pasteKeepOrigin(activeEditor)}
          />
          <ToolbarMenuItem
            name={t('matchDestinationFormatting')}
            iconName="clipboard"
            onClick={() => void pasteMergeFormatting(activeEditor)}
          />
          <ToolbarMenuItem name={t('pasteAsImage')} iconName="image" onClick={() => void pasteAsImage(activeEditor)} />
        </Menu>
      </Popover>
      <Popover
        title={t('copyOptions')}
        anchorElement={copyAnchorRef}
        open={isCopyMenuOpen}
        togglePopover={() => setIsCopyMenuOpen(!isCopyMenuOpen)}
        side={isMobile ? 'top' : 'bottom'}
        align="start"
        className="py-1"
        disableMobileFullscreenTakeover
        disableFlip
        containerClassName="md:!min-w-60 md:!w-auto"
        portal={false}
        documentElement={popoverDocumentElement}
      >
        <Menu a11yLabel={t('copyOptions')} className="!px-0" onClick={() => setIsCopyMenuOpen(false)}>
          <ToolbarMenuItem
            name={t('copyWithoutFormatting')}
            iconName="copy"
            onClick={() => void copyWithoutFormatting(activeEditor)}
          />
          <ToolbarMenuItem name={t('copyTextOnly')} iconName="copy" onClick={() => void copyTextOnly(activeEditor)} />
          <ToolbarMenuItem
            name={t('copyImagesOnly')}
            iconName="image"
            onClick={() => void copyImagesOnly(activeEditor)}
          />
        </Menu>
      </Popover>
      <Popover
        title={t('cutOptions')}
        anchorElement={cutAnchorRef}
        open={isEditable && isCutMenuOpen}
        togglePopover={() => setIsCutMenuOpen(!isCutMenuOpen)}
        side={isMobile ? 'top' : 'bottom'}
        align="start"
        className="py-1"
        disableMobileFullscreenTakeover
        disableFlip
        containerClassName="md:!min-w-60 md:!w-auto"
        portal={false}
        documentElement={popoverDocumentElement}
      >
        <Menu a11yLabel={t('cutOptions')} className="!px-0" onClick={() => setIsCutMenuOpen(false)}>
          <ToolbarMenuItem
            name={t('cutWithoutFormatting')}
            iconName="scissors"
            onClick={() => void cutWithoutFormatting(activeEditor)}
          />
          <ToolbarMenuItem name={t('cutTextOnly')} iconName="scissors" onClick={() => void cutTextOnly(activeEditor)} />
          <ToolbarMenuItem
            name={t('cutImagesOnly')}
            iconName="image"
            onClick={() => void cutImagesOnly(activeEditor)}
          />
        </Menu>
      </Popover>
      {/* Paragraph layout: line spacing, paragraph spacing, indentation and text
          shading. Compact popover mirroring the Typography one; onMouseDown is
          prevented on the body so the editor selection survives clicks. */}
      <Popover
        title={t('paragraphLayoutTitle')}
        anchorElement={paragraphLayoutAnchorRef}
        open={isEditable && isParagraphLayoutMenuOpen}
        togglePopover={() => setIsParagraphLayoutMenuOpen(!isParagraphLayoutMenuOpen)}
        side={isMobile ? 'top' : 'bottom'}
        align="start"
        className="py-1"
        disableMobileFullscreenTakeover
        disableFlip
        containerClassName="md:!min-w-64 md:!w-auto"
        portal={false}
        documentElement={popoverDocumentElement}
      >
        <div className="flex flex-col gap-1 p-1 text-sm" onMouseDown={(e) => e.preventDefault()}>
          <div className="text-passive-0 px-3 pt-1 text-xs font-semibold uppercase">{t('textDirection')}</div>
          <div role="group" aria-label={t('textDirection')} className="flex flex-wrap gap-1 px-2">
            {(
              [
                [null, 'automaticTextDirection'],
                ['ltr', 'leftToRightTextDirection'],
                ['rtl', 'rightToLeftTextDirection'],
              ] as const
            ).map(([direction, label]) => (
              <button
                key={label}
                type="button"
                className="border-border hover:bg-contrast rounded border px-2 py-0.5 text-xs"
                onClick={() => runBlockFormat((selection) => $setBlockDirection(selection, direction))}
              >
                {t(label)}
              </button>
            ))}
          </div>
          <div className="text-passive-0 px-3 pt-1 text-xs font-semibold uppercase">{t('lineSpacing')}</div>
          <div className="flex flex-wrap gap-1 px-2">
            {LINE_HEIGHT_PRESETS.map((value) => (
              <button
                key={value}
                type="button"
                className="border-border hover:bg-contrast rounded border px-2 py-0.5 text-xs"
                onClick={() => runBlockFormat((selection) => $setLineHeight(selection, value))}
              >
                {value}
              </button>
            ))}
          </div>
          <div className="text-passive-0 px-3 pt-1 text-xs font-semibold uppercase">{t('spaceBefore')}</div>
          <div className="flex flex-wrap gap-1 px-2">
            {SPACING_PRESETS.map((value) => (
              <button
                key={`before-${value}`}
                type="button"
                className="border-border hover:bg-contrast rounded border px-2 py-0.5 text-xs"
                onClick={() => runBlockFormat((selection) => $setSpaceBefore(selection, value))}
              >
                {value === '0' ? t('none') : value}
              </button>
            ))}
          </div>
          <div className="text-passive-0 px-3 pt-1 text-xs font-semibold uppercase">{t('spaceAfter')}</div>
          <div className="flex flex-wrap gap-1 px-2">
            {SPACING_PRESETS.map((value) => (
              <button
                key={`after-${value}`}
                type="button"
                className="border-border hover:bg-contrast rounded border px-2 py-0.5 text-xs"
                onClick={() => runBlockFormat((selection) => $setSpaceAfter(selection, value))}
              >
                {value === '0' ? t('none') : value}
              </button>
            ))}
          </div>
          <div className="text-passive-0 px-3 pt-1 text-xs font-semibold uppercase">{t('indentation')}</div>
          <div className="flex flex-wrap gap-1 px-2">
            <button
              type="button"
              className="border-border hover:bg-contrast rounded border px-2 py-0.5 text-xs"
              onClick={() => runBlockFormat((selection) => $setIndent(selection, INDENT_STEP))}
            >
              {t('increaseLeft')}
            </button>
            <button
              type="button"
              className="border-border hover:bg-contrast rounded border px-2 py-0.5 text-xs"
              onClick={() => runBlockFormat((selection) => $setIndent(selection, ''))}
            >
              {t('decreaseLeft')}
            </button>
            <button
              type="button"
              className="border-border hover:bg-contrast rounded border px-2 py-0.5 text-xs"
              onClick={() => runBlockFormat((selection) => $setIndentRight(selection, INDENT_STEP))}
            >
              {t('increaseRight')}
            </button>
            <button
              type="button"
              className="border-border hover:bg-contrast rounded border px-2 py-0.5 text-xs"
              onClick={() => runBlockFormat((selection) => $setIndentRight(selection, ''))}
            >
              {t('decreaseRight')}
            </button>
            <button
              type="button"
              className="border-border hover:bg-contrast rounded border px-2 py-0.5 text-xs"
              onClick={() => runBlockFormat((selection) => $setFirstLineIndent(selection, INDENT_STEP))}
            >
              {t('firstLine')}
            </button>
            <button
              type="button"
              className="border-border hover:bg-contrast rounded border px-2 py-0.5 text-xs"
              onClick={() => runBlockFormat((selection) => $setFirstLineIndent(selection, ''))}
            >
              {t('noFirstLine')}
            </button>
          </div>
          <div className="text-passive-0 px-3 pt-1 text-xs font-semibold uppercase">{t('textShading')}</div>
          <div className="flex flex-wrap items-center gap-1.5 px-2">
            {TEXT_SHADING_PRESETS.map((color) => (
              <button
                key={color ?? 'none'}
                type="button"
                aria-label={
                  color ? t('textShadingSwatch', { color: t(TEXT_SHADING_COLOR_LABELS[color]) }) : t('noTextShading')
                }
                className="border-border h-6 w-6 rounded border"
                style={{ backgroundColor: color ?? 'transparent' }}
                onClick={() => runBlockFormat((selection) => $setTextShading(selection, color))}
              />
            ))}
            <button
              type="button"
              className="hover:bg-contrast rounded px-1.5 text-xs"
              onClick={() => runBlockFormat((selection) => $setTextShading(selection, null))}
            >
              {t('clear')}
            </button>
          </div>
        </div>
      </Popover>
      {/* List style: bullet & number marker presets. Applies the chosen CSS
          list-style-type to the owning list; a no-op when not in a list. */}
      <Popover
        title={t('listStyle')}
        anchorElement={listStyleAnchorRef}
        open={isEditable && isListStyleMenuOpen}
        togglePopover={() => setIsListStyleMenuOpen(!isListStyleMenuOpen)}
        side={isMobile ? 'top' : 'bottom'}
        align="start"
        className="py-1"
        disableMobileFullscreenTakeover
        disableFlip
        containerClassName="md:!min-w-60 md:!w-auto"
        portal={false}
        documentElement={popoverDocumentElement}
      >
        <div className="flex flex-col gap-1 p-1 text-sm" onMouseDown={(e) => e.preventDefault()}>
          <div className="text-passive-0 px-3 pt-1 text-xs font-semibold uppercase">{t('bulleted')}</div>
          <div className="flex flex-wrap gap-1 px-2">
            {BULLET_STYLES.map((preset) => (
              <button
                key={preset.value}
                type="button"
                className="border-border hover:bg-contrast rounded border px-2 py-0.5 text-xs"
                onClick={() => applyListStyle(preset.value)}
              >
                {listStylePresetLabel(preset, t)}
              </button>
            ))}
          </div>
          <div className="text-passive-0 px-3 pt-1 text-xs font-semibold uppercase">{t('numbered')}</div>
          <div className="flex flex-wrap gap-1 px-2">
            {NUMBER_STYLES.map((preset) => (
              <button
                key={preset.value}
                type="button"
                className="border-border hover:bg-contrast rounded border px-2 py-0.5 text-xs"
                onClick={() => applyListStyle(preset.value)}
              >
                {listStylePresetLabel(preset, t)}
              </button>
            ))}
          </div>
        </div>
      </Popover>
      {/* Bulleted-list split-button marker dropdown: each preset previews its
          glyph and applies the marker (converting the block to a bullet list
          first if needed). Persisted on the ListNode so it survives reload. */}
      <Popover
        title={t('bulletedListMarkers')}
        anchorElement={bulletStyleAnchorRef}
        open={isEditable && isBulletStyleMenuOpen}
        togglePopover={toggleBulletStyleMenu}
        side={isMobile ? 'top' : 'bottom'}
        align="start"
        className="py-1"
        disableMobileFullscreenTakeover
        disableFlip
        containerClassName="md:!w-auto"
        portal={false}
        documentElement={popoverDocumentElement}
      >
        <div className="grid w-52 grid-cols-3 gap-1 p-2 text-sm" onMouseDown={(e) => e.preventDefault()}>
          {BULLET_STYLES.map((preset) => (
            <ListMarkerSwatch
              key={preset.value}
              preset={preset}
              label={listStylePresetLabel(preset, t)}
              onClick={() => {
                applyListStyleEnsuring('bullet', preset.value)
                setIsBulletStyleMenuOpen(false)
              }}
            />
          ))}
          {/* Custom marker: type any character/emoji to use as the bullet glyph. */}
          <div className="border-border col-span-3 mt-1 border-t pt-2">
            <div className="text-passive-1 mb-1 px-0.5 text-[0.65rem] font-semibold uppercase">{t('customMarker')}</div>
            <div className="flex items-center gap-1">
              <input
                type="text"
                value={customBulletGlyph}
                onChange={(event) => setCustomBulletGlyph(event.target.value)}
                onMouseDown={(event) => event.stopPropagation()}
                onKeyDown={(event) => {
                  event.stopPropagation()
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    applyCustomBulletMarker(customBulletGlyph)
                  }
                }}
                maxLength={16}
                placeholder={t('customMarkerPlaceholder')}
                aria-label={t('customMarker')}
                className="border-border bg-default text-text placeholder:text-passive-1 min-w-0 flex-1 rounded border px-1.5 py-1 text-sm focus:outline-none"
              />
              <button
                type="button"
                className="border-border hover:bg-contrast flex-shrink-0 rounded border px-2 py-1 text-xs disabled:opacity-50"
                disabled={sanitizeCustomGlyph(customBulletGlyph) === ''}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => applyCustomBulletMarker(customBulletGlyph)}
              >
                {t('apply')}
              </button>
            </div>
          </div>
        </div>
      </Popover>
      {/* Numbered-list split-button numbering dropdown. */}
      <Popover
        title={t('numberedListMarkers')}
        anchorElement={numberStyleAnchorRef}
        open={isEditable && isNumberStyleMenuOpen}
        togglePopover={() => setIsNumberStyleMenuOpen(!isNumberStyleMenuOpen)}
        side={isMobile ? 'top' : 'bottom'}
        align="start"
        className="py-1"
        disableMobileFullscreenTakeover
        disableFlip
        containerClassName="md:!w-auto"
        portal={false}
        documentElement={popoverDocumentElement}
      >
        <div className="grid w-52 grid-cols-2 gap-1 p-2 text-sm" onMouseDown={(e) => e.preventDefault()}>
          {NUMBER_STYLES.map((preset) => (
            <ListMarkerSwatch
              key={preset.value}
              preset={preset}
              label={listStylePresetLabel(preset, t)}
              onClick={() => {
                applyListStyleEnsuring('number', preset.value)
                setIsNumberStyleMenuOpen(false)
              }}
            />
          ))}
        </div>
      </Popover>
      {/* Word-style "Define new multilevel list": choose a marker per nesting
          level (1–5). The per-level map is persisted on the outermost ListNode
          and stamped onto each nested list by depth, so it survives reload. */}
      <Popover
        title={t('multilevelList')}
        anchorElement={multilevelAnchorRef}
        open={isEditable && isMultilevelMenuOpen}
        togglePopover={openMultilevelConfigurator}
        side={isMobile ? 'top' : 'bottom'}
        align="start"
        className="py-1"
        disableMobileFullscreenTakeover
        disableFlip
        containerClassName="md:!w-auto"
        portal={false}
        documentElement={popoverDocumentElement}
      >
        <div
          className="flex w-72 flex-col gap-2 p-3 text-sm"
          onMouseDown={(e) => {
            // Preserve the editor's text selection when interacting with the
            // popover, but DON'T swallow mousedown on the native <select>
            // controls — calling preventDefault there suppresses the browser's
            // default action of opening the option list, which made the
            // per-level marker dropdowns impossible to open/select.
            if (!(e.target instanceof HTMLSelectElement)) {
              e.preventDefault()
            }
          }}
        >
          <div className="text-passive-0 text-xs font-semibold uppercase">{t('multilevelListHint')}</div>
          {[1, 2, 3, 4, 5].map((level) => {
            const selected = multilevelDraft[level]
            return (
              <div key={level} className="flex items-center gap-2">
                <span className="text-passive-1 w-12 flex-shrink-0 text-xs">
                  {t('level')} {toolbarNumber.format(level)}
                </span>
                <select
                  className="border-border bg-default min-w-0 flex-1 rounded border px-1.5 py-1 text-xs"
                  value={selected ?? ''}
                  onChange={(e) => {
                    const next = { ...multilevelDraft }
                    if (e.target.value) {
                      next[level] = e.target.value
                    } else {
                      delete next[level]
                    }
                    setMultilevelDraft(next)
                  }}
                >
                  <option value="">{t('multilevelLevelDefault')}</option>
                  <optgroup label={t('bulleted')}>
                    {BULLET_STYLES.map((preset) => (
                      <option key={preset.value} value={preset.value}>
                        {preset.preview} {listStylePresetLabel(preset, t)}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label={t('numbered')}>
                    {NUMBER_STYLES.map((preset) => (
                      <option key={preset.value} value={preset.value}>
                        {preset.preview} {listStylePresetLabel(preset, t)}
                      </option>
                    ))}
                  </optgroup>
                </select>
              </div>
            )
          })}
          <div className="mt-1 flex justify-end gap-2">
            <button
              type="button"
              className="hover:bg-contrast rounded px-2 py-1 text-xs"
              onClick={() => {
                setMultilevelDraft({})
                applyMultilevelDraft({})
              }}
            >
              {t('clear')}
            </button>
            <button
              type="button"
              className="bg-info text-info-contrast rounded px-3 py-1 text-xs hover:brightness-110"
              onClick={() => {
                applyMultilevelDraft(multilevelDraft)
                setIsMultilevelMenuOpen(false)
              }}
            >
              {t('apply')}
            </button>
          </div>
        </div>
      </Popover>
      {/* Word-style floating mini-toolbar "More" overflow menu. Hosts the
          quick-format actions that don't earn a spot on the compact visible bar:
          highlight, sub/superscript, inline code block, change case, color, and
          clear formatting. Active state is reflected per item. */}
      <Popover
        title={t('moreFormatting')}
        anchorElement={selectionMoreAnchorRef}
        open={isEditable && isSelectionMoreMenuOpen}
        togglePopover={() => setIsSelectionMoreMenuOpen(!isSelectionMoreMenuOpen)}
        side={isMobile ? 'top' : 'bottom'}
        align="end"
        className="py-1"
        disableMobileFullscreenTakeover
        disableFlip
        containerClassName="md:!min-w-60 md:!w-auto"
        portal={false}
        documentElement={popoverDocumentElement}
      >
        <Menu a11yLabel={t('moreFormatting')} className="!px-0" onClick={() => setIsSelectionMoreMenuOpen(false)}>
          <ToolbarMenuItem
            name={t('highlight')}
            iconName="draw"
            active={isHighlight}
            onClick={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, 'highlight')}
          />
          <ToolbarMenuItem
            name={t('subscript')}
            iconName="subscript"
            active={isSubscript}
            onClick={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, 'subscript')}
          />
          <ToolbarMenuItem
            name={t('superscript')}
            iconName="superscript"
            active={isSuperscript}
            onClick={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, 'superscript')}
          />
          <MenuItemSeparator />
          <ToolbarMenuItem
            name={t('codeBlock')}
            iconName="code"
            active={blockType === 'code'}
            onClick={insertCodeBlock}
          />
          <MenuItemSeparator />
          <ToolbarMenuItem name={t('uppercase')} iconName="text" onClick={() => transformCase('upper')} />
          <ToolbarMenuItem name={t('lowercase')} iconName="text" onClick={() => transformCase('lower')} />
          <ToolbarMenuItem name={t('camelCase')} iconName="text" onClick={() => transformCase('camel')} />
          <MenuItemSeparator />
          {/* Inline color swatches keep these actions self-contained so no
              secondary anchor (absent in floating mode) is needed. */}
          <div className="px-3 py-1.5" onMouseDown={(e) => e.preventDefault()}>
            <div className="text-text mb-1 text-xs font-semibold">{t('textColor')}</div>
            <div className="max-h-56 overflow-y-auto">
              <button
                type="button"
                className="text-text hover:bg-contrast flex w-full touch-manipulation items-center gap-2 rounded px-1.5 py-1 text-start text-xs"
                onClick={() => applyStyleText({ color: null })}
              >
                <span
                  aria-hidden
                  className="border-border bg-default h-4 w-4 shrink-0 rounded border"
                  style={AUTO_COLOR_CHIP_STYLE}
                />
                {t('autoTextColor')}
              </button>
              {COLOR_PRESETS.map(({ value, label }) => (
                <button
                  key={`fg-${value}`}
                  type="button"
                  aria-label={t('textColorSwatch', { color: t(label) })}
                  className="text-text hover:bg-contrast flex w-full touch-manipulation items-center gap-2 rounded px-1.5 py-1 text-start text-xs"
                  onClick={() => applyStyleText({ color: value })}
                >
                  <span
                    aria-hidden
                    className="border-border h-4 w-4 shrink-0 rounded border"
                    style={{ backgroundColor: value }}
                  />
                  {t(label)}
                </button>
              ))}
            </div>
          </div>
          <div className="px-3 py-1.5" onMouseDown={(e) => e.preventDefault()}>
            <div className="text-text mb-1 text-xs font-semibold">{t('highlightColor')}</div>
            <div className="flex flex-wrap gap-1.5">
              {COLOR_PRESETS.map(({ value, label }) => (
                <button
                  key={`bg-${value}`}
                  type="button"
                  aria-label={t('highlightColorSwatch', { color: t(label) })}
                  className="border-border h-6 w-6 rounded border"
                  style={{ backgroundColor: value }}
                  onClick={() => applyStyleText({ 'background-color': value })}
                />
              ))}
              <button
                type="button"
                className="hover:bg-contrast rounded px-1.5 text-xs"
                onClick={() => applyStyleText({ 'background-color': null })}
              >
                {t('clear')}
              </button>
            </div>
          </div>
          <MenuItemSeparator />
          <ToolbarMenuItem name={t('clearFormatting')} iconName="trash" onClick={clearFormatting} />
        </Menu>
      </Popover>
      {isEditable && zoomBlockKey && (
        <BlockZoomOverlay
          blockKey={zoomBlockKey}
          label={
            effectiveContextualWidget
              ? contextualLabel
              : t(activeBlockLabelKey ?? blockTypeToLabelKey[blockType], { level: blockType.slice(1) })
          }
          onClose={() => setZoomBlockKey(null)}
          portalElement={popoverDocumentElement}
        />
      )}
    </>
  )
}

export default ToolbarPlugin
