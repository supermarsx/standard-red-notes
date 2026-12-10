import * as React from 'react'
import { useCallback } from 'react'
import {
  $getNodeByKey,
  DecoratorNode,
  EditorConfig,
  LexicalEditor,
  LexicalNode,
  NodeKey,
  SerializedLexicalNode,
  Spread,
} from 'lexical'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { useTranslation } from 'react-i18next'
import Icon from '@/Components/Icon/Icon'
import i18n from '@/Internationalization/i18n'
import { useWidgetTitleInput } from './useWidgetTitleInput'

type KanbanCard = { id: string; text: string }
/** `color` is an optional hex string (e.g. `#3b82f6`) used as a column accent. */
type KanbanColumn = { id: string; title: string; color?: string; cards: KanbanCard[] }
/** A null title uses the reader's localized default. */
export type KanbanData = { title: string | null; columns: KanbanColumn[] }

const uid = () => Math.random().toString(36).slice(2, 9)

const DEFAULT_BOARD_TITLE = 'Kanban board'

/** A small palette offered as quick-pick swatches in the column header. */
export const COLUMN_COLOR_PRESETS = ['#ef4444', '#f59e0b', '#22c55e', '#3b82f6', '#a855f7'] as const
const COLUMN_COLOR_LABELS = {
  '#ef4444': 'kanbanColorRed',
  '#f59e0b': 'kanbanColorAmber',
  '#22c55e': 'kanbanColorGreen',
  '#3b82f6': 'kanbanColorBlue',
  '#a855f7': 'kanbanColorPurple',
} as const satisfies Record<(typeof COLUMN_COLOR_PRESETS)[number], string>

/** True for `#rgb`/`#rrggbb` hex strings; anything else is treated as "no color". */
function isValidHexColor(value: unknown): value is string {
  return typeof value === 'string' && /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(value)
}

function createStarterBoard(): KanbanData {
  const columnTitles = i18n.isInitialized
    ? [i18n.t('editor:kanbanStarterTodo'), i18n.t('editor:kanbanStarterInProgress'), i18n.t('editor:kanbanStarterDone')]
    : ['To do', 'In progress', 'Done']
  return { title: null, columns: columnTitles.map((columnTitle) => ({ id: uid(), title: columnTitle, cards: [] })) }
}

/**
 * Normalizes data coming from importJSON. Notes serialized before the board
 * title was editable have no `title` field, so they use the localized default.
 * Columns with absent or invalid colors have no color property.
 */
function normalize(data: SerializedKanbanNode['data']): KanbanData {
  return {
    title: typeof data.title === 'string' ? data.title : null,
    columns: (data.columns ?? []).map((c) => {
      if (isValidHexColor(c.color)) {
        return c
      }
      // Drop any absent/invalid color so legacy boards round-trip unchanged
      // (no stray `color: undefined` key is introduced).
      const { color: _color, ...rest } = c
      return rest
    }),
  }
}

function clone(data: KanbanData): KanbanData {
  return {
    title: data.title,
    columns: data.columns.map((c) => ({ ...c, cards: c.cards.map((card) => ({ ...card })) })),
  }
}

/** Exported only so render specs can mount the real widget (cf. GanttChartComponent). */
export function KanbanComponent({ data, nodeKey }: { data: KanbanData; nodeKey: NodeKey }): React.JSX.Element {
  const [editor] = useLexicalComposerContext()
  const { t, i18n: locale } = useTranslation('editor')
  const isRtl = locale.dir() === 'rtl'

  const mutate = useCallback(
    (fn: (draft: KanbanData) => void) => {
      editor.update(() => {
        const node = $getNodeByKey(nodeKey)
        if ($isKanbanNode(node)) {
          const draft = clone(node.getData())
          fn(draft)
          node.setData(draft)
        }
      })
    },
    [editor, nodeKey],
  )

  const titleInput = useWidgetTitleInput(
    data.title,
    t('blockKanbanBoard', { defaultValue: DEFAULT_BOARD_TITLE }),
    (title) => mutate((d) => (d.title = title)),
  )
  const addColumn = () => mutate((d) => d.columns.push({ id: uid(), title: t('kanbanNewColumn'), cards: [] }))
  const removeColumn = (colId: string) => mutate((d) => (d.columns = d.columns.filter((c) => c.id !== colId)))
  const renameColumn = (colId: string, title: string) =>
    mutate((d) => {
      const col = d.columns.find((c) => c.id === colId)
      if (col) {
        col.title = title
      }
    })
  const setColumnColor = (colId: string, color: string | undefined) =>
    mutate((d) => {
      const col = d.columns.find((c) => c.id === colId)
      if (!col) {
        return
      }
      // Passing undefined (or an invalid value) clears the color back to "none".
      if (isValidHexColor(color)) {
        col.color = color
      } else {
        delete col.color
      }
    })
  const addCard = (colId: string) =>
    mutate((d) => {
      const col = d.columns.find((c) => c.id === colId)
      if (col) {
        col.cards.push({ id: uid(), text: '' })
      }
    })
  const editCard = (colId: string, cardId: string, text: string) =>
    mutate((d) => {
      const card = d.columns.find((c) => c.id === colId)?.cards.find((cc) => cc.id === cardId)
      if (card) {
        card.text = text
      }
    })
  const removeCard = (colId: string, cardId: string) =>
    mutate((d) => {
      const col = d.columns.find((c) => c.id === colId)
      if (col) {
        col.cards = col.cards.filter((cc) => cc.id !== cardId)
      }
    })
  const moveCard = (colId: string, cardId: string, dir: -1 | 1) =>
    mutate((d) => {
      const from = d.columns.findIndex((c) => c.id === colId)
      const to = from + dir
      if (from < 0 || to < 0 || to >= d.columns.length) {
        return
      }
      const idx = d.columns[from].cards.findIndex((cc) => cc.id === cardId)
      if (idx < 0) {
        return
      }
      const [card] = d.columns[from].cards.splice(idx, 1)
      d.columns[to].cards.push(card)
    })

  return (
    <div
      className="border-border bg-default my-2 rounded border"
      data-kanban-block="true"
      data-super-widget-layout="data"
    >
      <div className="border-border text-passive-1 flex items-center justify-between gap-2 border-b px-2 py-1 text-xs">
        <input
          className="text-text min-w-0 flex-grow bg-transparent font-semibold outline-none"
          {...titleInput}
          dir="auto"
          placeholder={t('kanbanBoardTitle')}
          aria-label={t('kanbanBoardTitle')}
        />
        <button
          aria-label={t('kanbanAddColumn')}
          className="hover:bg-contrast flex-shrink-0 rounded px-2 py-0.5"
          onClick={addColumn}
          type="button"
        >
          <span aria-hidden="true">+</span> {t('kanbanColumn')}
        </button>
      </div>
      <div className="flex gap-2 overflow-x-auto p-2">
        {data.columns.map((col, colIndex) => (
          <div
            key={col.id}
            className="bg-contrast flex w-56 flex-shrink-0 flex-col overflow-hidden rounded"
            style={col.color ? { borderTop: `3px solid ${col.color}` } : undefined}
          >
            <div
              className="flex flex-col gap-1 p-2"
              // Use the column color as a translucent tint behind the header so the
              // accent is visible in both light and dark themes without harming the
              // contrast of the title text (which keeps the theme `text` color).
              style={col.color ? { backgroundColor: `${col.color}26` } : undefined}
            >
              <div className="flex items-center gap-1">
                <input
                  key={`title-${col.id}`}
                  className="text-text min-w-0 flex-grow bg-transparent text-sm font-semibold outline-none"
                  defaultValue={col.title}
                  dir="auto"
                  placeholder={t('kanbanColumnTitle')}
                  aria-label={t('kanbanColumnTitle')}
                  onBlur={(e) => renameColumn(col.id, e.target.value)}
                />
                {/*
                 * This one already had a name, but only through `title`, which
                 * is a hover-only fallback some assistive tech skips; it is now
                 * a real aria-label. The glyph is decorative.
                 */}
                <button
                  aria-label={t('kanbanDeleteColumn')}
                  className="text-passive-1 hover:bg-default hover:text-danger flex items-center rounded px-1"
                  onClick={() => removeColumn(col.id)}
                  title={t('kanbanDeleteColumn')}
                  type="button"
                >
                  <Icon type="close" size="small" />
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-1">
                <label
                  className="border-border relative h-4 w-4 flex-shrink-0 cursor-pointer rounded-full border"
                  style={{ backgroundColor: col.color ?? 'transparent' }}
                  title={t('kanbanCustomColumnColor')}
                >
                  <input
                    key={`color-${col.id}`}
                    type="color"
                    className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                    value={col.color ?? '#000000'}
                    onChange={(e) => setColumnColor(col.id, e.target.value)}
                    aria-label={t('kanbanCustomColumnColor')}
                  />
                </label>
                {COLUMN_COLOR_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    className="border-border h-4 w-4 flex-shrink-0 rounded-full border"
                    style={{ backgroundColor: preset }}
                    title={t('kanbanSetColumnColor', { color: t(COLUMN_COLOR_LABELS[preset]) })}
                    aria-label={t('kanbanSetColumnColor', { color: t(COLUMN_COLOR_LABELS[preset]) })}
                    aria-pressed={col.color === preset}
                    onClick={() => setColumnColor(col.id, preset)}
                  />
                ))}
                <button
                  type="button"
                  className="text-passive-1 hover:bg-default rounded px-1 text-xs disabled:opacity-40"
                  disabled={!col.color}
                  onClick={() => setColumnColor(col.id, undefined)}
                  title={t('kanbanClearColumnColor')}
                  aria-label={t('kanbanClearColumnColor')}
                >
                  {t('clear')}
                </button>
              </div>
            </div>
            <div className="flex flex-col p-2 pt-0">
              <div className="flex flex-col gap-1">
                {col.cards.map((card) => (
                  <div key={card.id} className="border-border bg-default rounded border p-1.5">
                    <textarea
                      key={`text-${card.id}`}
                      className="text-foreground w-full resize-none bg-transparent text-sm outline-none"
                      rows={Math.max(1, card.text.split('\n').length)}
                      defaultValue={card.text}
                      dir="auto"
                      placeholder={t('kanbanCardText')}
                      aria-label={t('kanbanCardText')}
                      onBlur={(e) => editCard(col.id, card.id, e.target.value)}
                    />
                    <div className="text-passive-1 mt-1 flex items-center justify-end gap-1 text-xs">
                      {/*
                       * All three had a name only through `title`. The glyphs
                       * are decorative: none of them carries state. The only
                       * state here is "there is no column that way", and the
                       * native disabled attribute already says that — which is
                       * why the names below are fixed strings.
                       */}
                      <button
                        aria-label={t('kanbanMoveCardPrevious')}
                        className="hover:bg-contrast flex items-center rounded px-1 disabled:opacity-40"
                        disabled={colIndex === 0}
                        onClick={() => moveCard(col.id, card.id, -1)}
                        title={t('kanbanMoveCardPrevious')}
                        type="button"
                      >
                        <Icon type={isRtl ? 'chevron-right' : 'chevron-left'} size="small" />
                      </button>
                      <button
                        aria-label={t('kanbanMoveCardNext')}
                        className="hover:bg-contrast flex items-center rounded px-1 disabled:opacity-40"
                        disabled={colIndex === data.columns.length - 1}
                        onClick={() => moveCard(col.id, card.id, 1)}
                        title={t('kanbanMoveCardNext')}
                        type="button"
                      >
                        <Icon type={isRtl ? 'chevron-left' : 'chevron-right'} size="small" />
                      </button>
                      <button
                        aria-label={t('kanbanDeleteCard')}
                        className="hover:bg-contrast hover:text-danger flex items-center rounded px-1"
                        onClick={() => removeCard(col.id, card.id)}
                        title={t('kanbanDeleteCard')}
                        type="button"
                      >
                        <Icon type="close" size="small" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              <button
                className="text-passive-1 hover:bg-default mt-1 rounded px-1 py-0.5 text-start text-xs"
                onClick={() => addCard(col.id)}
                type="button"
              >
                <span aria-hidden="true">+</span> {t('kanbanAddCard')}
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

export type SerializedKanbanNode = Spread<
  { data: Omit<KanbanData, 'title'> & { title?: KanbanData['title'] } },
  SerializedLexicalNode
>

export class KanbanNode extends DecoratorNode<React.JSX.Element> {
  __data: KanbanData

  static getType(): string {
    return 'kanban'
  }

  static clone(node: KanbanNode): KanbanNode {
    return new KanbanNode(node.__data, node.__key)
  }

  constructor(data: KanbanData, key?: NodeKey) {
    super(key)
    this.__data = data
  }

  static importJSON(serializedNode: SerializedKanbanNode): KanbanNode {
    return $createKanbanNode(normalize(serializedNode.data))
  }

  exportJSON(): SerializedKanbanNode {
    return { type: 'kanban', version: 1, data: this.__data }
  }

  createDOM(): HTMLElement {
    const div = document.createElement('div')
    div.style.display = 'contents'
    return div
  }

  updateDOM(): false {
    return false
  }

  getData(): KanbanData {
    return this.getLatest().__data
  }

  setData(data: KanbanData): void {
    this.getWritable().__data = data
  }

  getTextContent(): string {
    const title =
      this.__data.title ??
      (i18n.isInitialized
        ? i18n.t('editor:blockKanbanBoard', { defaultValue: DEFAULT_BOARD_TITLE })
        : DEFAULT_BOARD_TITLE)
    const board = `# ${title}`
    const columns = this.__data.columns
      .map((c) => `## ${c.title}\n${c.cards.map((card) => `- ${card.text}`).join('\n')}`)
      .join('\n\n')
    return columns ? `${board}\n\n${columns}` : board
  }

  isInline(): false {
    return false
  }

  decorate(_editor: LexicalEditor, _config: EditorConfig): React.JSX.Element {
    return <KanbanComponent data={this.__data} nodeKey={this.getKey()} />
  }
}

export function $createKanbanNode(data: KanbanData = createStarterBoard()): KanbanNode {
  return new KanbanNode(data)
}

export function $isKanbanNode(node: LexicalNode | null | undefined): node is KanbanNode {
  return node instanceof KanbanNode
}
