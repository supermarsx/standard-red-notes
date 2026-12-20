import { WebApplication } from '@/Application/WebApplication'
import { isPayloadSourceRetrieved } from '@standardrednotes/snjs'
import { classNames } from '@standardrednotes/utils'
import { useTranslation } from 'react-i18next'
import i18n from '@/Internationalization/i18n'
import {
  DragEvent as ReactDragEvent,
  FunctionComponent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { NoteViewController } from '../Controller/NoteViewController'
import { useEditorPersistenceDebounce } from '../useEditorPersistenceDebounce'
import Icon from '@/Components/Icon/Icon'
import {
  KanbanCard,
  KanbanColumn,
  KanbanDocument,
  countCards,
  createEmptyKanbanDocument,
  createKanbanId,
  createKanbanStarter,
  encodeKanbanPreview,
  parseKanbanDocument,
  serializeKanbanDocument,
} from './KanbanDocument'

/** Identifier stored in `note.editorIdentifier` to mark a note as a Kanban board. */
export { KanbanEditorIdentifier } from '@/Constants/StructuredNoteEditors'

const COLUMN_COLORS = [
  { color: '#ef4444', label: 'kanbanColorRed' },
  { color: '#f59e0b', label: 'kanbanColorAmber' },
  { color: '#10b981', label: 'kanbanColorGreen' },
  { color: '#3b82f6', label: 'kanbanColorBlue' },
  { color: '#8b5cf6', label: 'kanbanColorPurple' },
  { color: '#ec4899', label: 'kanbanColorPink' },
] as const

type Props = {
  application: WebApplication
  controller: NoteViewController
  readonly?: boolean
  customBackgroundColor?: string
  customTextColor?: string
}

type DragInfo = { cardId: string; fromColumnId: string }

export const KanbanEditor: FunctionComponent<Props> = ({
  controller,
  readonly,
  customBackgroundColor,
  customTextColor,
}) => {
  const { t, i18n: translationInstance } = useTranslation(['editor', 'notes'])
  const isRtl = translationInstance.dir() === 'rtl'
  const language = translationInstance.resolvedLanguage
  const numberFormat = useMemo(() => new Intl.NumberFormat(language), [language])
  const note = useRef(controller.item)
  const initialParse = useMemo(() => parseKanbanDocument(controller.item.text), [controller.item.text])
  const [document, setDocument] = useState<KanbanDocument>(initialParse.document)
  const [recoveryNotice, setRecoveryNotice] = useState(!initialParse.recovered)
  const [dragOverColumnId, setDragOverColumnId] = useState<string | null>(null)

  const ignoreNextChange = useRef(false)
  const dragInfo = useRef<DragInfo | null>(null)

  const isReadonly = note.current.locked || Boolean(readonly)

  const persistDocument = useCallback(
    (doc: KanbanDocument) => {
      ignoreNextChange.current = true
      void controller.saveAndAwaitLocalPropagation({
        text: serializeKanbanDocument(doc),
        isUserModified: true,
        previews: {
          previewPlain: encodeKanbanPreview(doc),
          previewHtml: undefined,
        },
      })
    },
    [controller],
  )
  const persist = useEditorPersistenceDebounce({
    controller,
    noteUuid: controller.item.uuid,
    persist: persistDocument,
    disabled: isReadonly,
  })

  const updateDocument = useCallback(
    (updater: (doc: KanbanDocument) => KanbanDocument) => {
      setDocument((prev) => {
        const next = updater(prev)
        persist(next)
        return next
      })
    },
    [persist],
  )

  // Sync external (remote/retrieved) changes into the local board.
  useEffect(() => {
    const disposer = controller.addNoteInnerValueChangeObserver((updatedNote, source) => {
      if (updatedNote.uuid !== note.current.uuid) {
        return
      }
      note.current = updatedNote
      if (ignoreNextChange.current) {
        ignoreNextChange.current = false
        return
      }
      if (isPayloadSourceRetrieved(source)) {
        const { document: parsed } = parseKanbanDocument(updatedNote.text)
        setDocument(parsed)
      }
    })
    return disposer
  }, [controller])

  // --- column mutators -----------------------------------------------------

  const addColumn = useCallback(() => {
    if (isReadonly) {
      return
    }
    updateDocument((doc) => ({
      ...doc,
      columns: [...doc.columns, { id: createKanbanId('col'), title: t('kanbanNewColumn'), cards: [] }],
    }))
  }, [isReadonly, t, updateDocument])

  const renameColumn = useCallback(
    (columnId: string, title: string) => {
      updateDocument((doc) => ({
        ...doc,
        columns: doc.columns.map((c) => (c.id === columnId ? { ...c, title } : c)),
      }))
    },
    [updateDocument],
  )

  const setColumnColor = useCallback(
    (columnId: string, color: string | undefined) => {
      updateDocument((doc) => ({
        ...doc,
        columns: doc.columns.map((c) => (c.id === columnId ? { ...c, color } : c)),
      }))
    },
    [updateDocument],
  )

  const deleteColumn = useCallback(
    (columnId: string) => {
      updateDocument((doc) => ({ ...doc, columns: doc.columns.filter((c) => c.id !== columnId) }))
    },
    [updateDocument],
  )

  const moveColumn = useCallback(
    (columnId: string, direction: -1 | 1) => {
      updateDocument((doc) => {
        const index = doc.columns.findIndex((c) => c.id === columnId)
        const target = index + direction
        if (index < 0 || target < 0 || target >= doc.columns.length) {
          return doc
        }
        const columns = [...doc.columns]
        const [moved] = columns.splice(index, 1)
        columns.splice(target, 0, moved)
        return { ...doc, columns }
      })
    },
    [updateDocument],
  )

  // --- card mutators -------------------------------------------------------

  const addCard = useCallback(
    (columnId: string) => {
      updateDocument((doc) => ({
        ...doc,
        columns: doc.columns.map((c) => {
          return c.id === columnId ? { ...c, cards: [...c.cards, { id: createKanbanId('card'), text: '' }] } : c
        }),
      }))
    },
    [updateDocument],
  )

  const setCardText = useCallback(
    (columnId: string, cardId: string, text: string) => {
      updateDocument((doc) => ({
        ...doc,
        columns: doc.columns.map((c) => {
          return c.id === columnId
            ? { ...c, cards: c.cards.map((card) => (card.id === cardId ? { ...card, text } : card)) }
            : c
        }),
      }))
    },
    [updateDocument],
  )

  const deleteCard = useCallback(
    (columnId: string, cardId: string) => {
      updateDocument((doc) => ({
        ...doc,
        columns: doc.columns.map((c) => {
          return c.id === columnId ? { ...c, cards: c.cards.filter((card) => card.id !== cardId) } : c
        }),
      }))
    },
    [updateDocument],
  )

  /** Move a card to an adjacent column (button-based fallback for drag). */
  const moveCardToColumn = useCallback(
    (cardId: string, fromColumnId: string, direction: -1 | 1) => {
      updateDocument((doc) => {
        const fromIndex = doc.columns.findIndex((c) => c.id === fromColumnId)
        const toIndex = fromIndex + direction
        if (fromIndex < 0 || toIndex < 0 || toIndex >= doc.columns.length) {
          return doc
        }
        const card = doc.columns[fromIndex].cards.find((c) => c.id === cardId)
        if (!card) {
          return doc
        }
        const columns = doc.columns.map((column, index) => {
          if (index === fromIndex) {
            return { ...column, cards: column.cards.filter((c) => c.id !== cardId) }
          }
          if (index === toIndex) {
            return { ...column, cards: [...column.cards, card] }
          }
          return column
        })
        return { ...doc, columns }
      })
    },
    [updateDocument],
  )

  /** Drop a dragged card onto a target column (appends at the end). */
  const dropCardOnColumn = useCallback(
    (toColumnId: string) => {
      const info = dragInfo.current
      dragInfo.current = null
      setDragOverColumnId(null)
      if (!info || info.fromColumnId === toColumnId) {
        return
      }
      updateDocument((doc) => {
        const card = doc.columns.find((c) => c.id === info.fromColumnId)?.cards.find((c) => c.id === info.cardId)
        if (!card) {
          return doc
        }
        const columns = doc.columns.map((column) => {
          if (column.id === info.fromColumnId) {
            return { ...column, cards: column.cards.filter((c) => c.id !== info.cardId) }
          }
          if (column.id === toColumnId) {
            return { ...column, cards: [...column.cards, card] }
          }
          return column
        })
        return { ...doc, columns }
      })
    },
    [updateDocument],
  )

  const onCardDragStart = useCallback(
    (event: ReactDragEvent, card: KanbanCard, column: KanbanColumn) => {
      if (isReadonly) {
        return
      }
      dragInfo.current = { cardId: card.id, fromColumnId: column.id }
      event.dataTransfer.effectAllowed = 'move'
      // Some browsers require data to be set for a drag to start.
      event.dataTransfer.setData('text/plain', card.id)
    },
    [isReadonly],
  )

  return (
    <div
      className="flex h-full w-full flex-grow flex-col overflow-hidden"
      style={{ backgroundColor: customBackgroundColor, color: customTextColor }}
    >
      {/* Toolbar */}
      <div className="border-border bg-contrast flex flex-wrap items-center gap-2 border-b px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <Icon type="dashboard" className="text-info flex-shrink-0" />
          <span className="truncate text-sm font-bold">{t('notes:noteTypePickerKanban')}</span>
          <span className="text-neutral truncate text-xs">
            {t('kanbanSummary', {
              columns: t('kanbanColumnCount', { count: document.columns.length }),
              cards: t('kanbanCardCount', { count: countCards(document) }),
            })}
          </span>
        </div>
        <div className="ms-auto flex items-center gap-1">
          <button
            className="hover:bg-default flex items-center gap-1 rounded px-2 py-1 text-sm disabled:opacity-50"
            onClick={addColumn}
            disabled={isReadonly}
            title={t('kanbanAddColumn')}
            aria-label={t('kanbanAddColumn')}
          >
            <Icon type="add" size="small" />
            <span className="hidden sm:inline">{t('kanbanColumn')}</span>
          </button>
        </div>
      </div>

      {recoveryNotice && (
        <div className="border-warning bg-warning-faded text-accessory-tint-3 flex items-center gap-2 border-b px-3 py-1.5 text-xs">
          <span>{t('kanbanRecoveryNotice')}</span>
          <button className="ms-auto underline" onClick={() => setRecoveryNotice(false)}>
            {t('kanbanDismiss')}
          </button>
        </div>
      )}

      {/* Board: columns scroll horizontally; stack readably on small screens. */}
      <div className="min-h-0 flex-grow overflow-auto p-3">
        {document.columns.length === 0 ? (
          <div className="text-neutral flex h-full flex-col items-center justify-center px-6 text-center text-sm">
            <p className="font-semibold">{t('kanbanNoColumns')}</p>
            <p>{t('kanbanEmptyHelp')}</p>
            {!isReadonly && (
              <button
                className="bg-info text-info-contrast mt-3 rounded px-3 py-1.5 text-sm font-semibold hover:opacity-90"
                onClick={addColumn}
              >
                {t('kanbanAddColumn')}
              </button>
            )}
          </div>
        ) : (
          <div className="flex h-full flex-col gap-3 md:flex-row md:items-start">
            {document.columns.map((column, columnIndex) => (
              <div
                key={column.id}
                className={classNames(
                  'bg-default flex w-full flex-shrink-0 flex-col rounded-md border md:w-72',
                  dragOverColumnId === column.id ? 'border-info' : 'border-border',
                )}
                style={{ borderTop: column.color ? `3px solid ${column.color}` : undefined }}
                onDragOver={(event) => {
                  if (dragInfo.current) {
                    event.preventDefault()
                    setDragOverColumnId(column.id)
                  }
                }}
                onDragLeave={() => setDragOverColumnId((prev) => (prev === column.id ? null : prev))}
                onDrop={(event) => {
                  event.preventDefault()
                  dropCardOnColumn(column.id)
                }}
              >
                {/* Column header */}
                <div className="border-border flex items-center gap-1 border-b px-2 py-2">
                  <input
                    className="text-text focus:bg-contrast min-w-0 flex-grow rounded bg-transparent px-1 py-0.5 text-sm font-bold outline-none disabled:opacity-50"
                    value={column.title}
                    dir="auto"
                    placeholder={t('kanbanColumnTitle')}
                    aria-label={t('kanbanColumnTitle')}
                    disabled={isReadonly}
                    onChange={(e) => renameColumn(column.id, e.target.value)}
                  />
                  <span className="text-passive-1 text-xs">{numberFormat.format(column.cards.length)}</span>
                  <button
                    className="hover:bg-contrast rounded p-1 disabled:opacity-30"
                    disabled={isReadonly || columnIndex === 0}
                    onClick={() => moveColumn(column.id, -1)}
                    title={t('kanbanMoveColumnEarlier')}
                    aria-label={t('kanbanMoveColumnEarlier')}
                  >
                    <Icon type={isRtl ? 'chevron-right' : 'chevron-left'} size="small" />
                  </button>
                  <button
                    className="hover:bg-contrast rounded p-1 disabled:opacity-30"
                    disabled={isReadonly || columnIndex === document.columns.length - 1}
                    onClick={() => moveColumn(column.id, 1)}
                    title={t('kanbanMoveColumnLater')}
                    aria-label={t('kanbanMoveColumnLater')}
                  >
                    <Icon type={isRtl ? 'chevron-left' : 'chevron-right'} size="small" />
                  </button>
                  <button
                    className="text-danger hover:bg-contrast rounded p-1 disabled:opacity-30"
                    disabled={isReadonly}
                    onClick={() => deleteColumn(column.id)}
                    title={t('kanbanDeleteColumn')}
                    aria-label={t('kanbanDeleteColumn')}
                  >
                    <Icon type="trash" size="small" />
                  </button>
                </div>

                {/* Column color swatches */}
                {!isReadonly && (
                  <div className="border-border flex items-center gap-1 border-b px-2 py-1">
                    {COLUMN_COLORS.map(({ color, label }) => (
                      <button
                        key={color}
                        className={classNames(
                          'h-3.5 w-3.5 rounded-full border',
                          column.color === color ? 'border-info' : 'border-border',
                        )}
                        style={{ backgroundColor: color }}
                        title={t('kanbanSetColumnColor', { color: t(label) })}
                        aria-label={t('kanbanSetColumnColor', { color: t(label) })}
                        aria-pressed={column.color === color}
                        onClick={() => setColumnColor(column.id, column.color === color ? undefined : color)}
                      />
                    ))}
                  </div>
                )}

                {/* Cards */}
                <div className="flex max-h-[60vh] flex-col gap-2 overflow-auto p-2 md:max-h-none">
                  {column.cards.map((card) => (
                    <div
                      key={card.id}
                      draggable={!isReadonly}
                      onDragStart={(event) => onCardDragStart(event, card, column)}
                      onDragEnd={() => {
                        dragInfo.current = null
                        setDragOverColumnId(null)
                      }}
                      className="group border-border bg-contrast rounded border p-2"
                    >
                      <textarea
                        className="text-text w-full resize-none bg-transparent text-sm outline-none disabled:opacity-50"
                        rows={2}
                        value={card.text}
                        dir="auto"
                        placeholder={t('kanbanCardText')}
                        aria-label={t('kanbanCardText')}
                        disabled={isReadonly}
                        onChange={(e) => setCardText(column.id, card.id, e.target.value)}
                      />
                      {!isReadonly && (
                        <div className="mt-1 flex items-center justify-end gap-1">
                          <button
                            className="hover:bg-default rounded p-1 disabled:opacity-30"
                            disabled={columnIndex === 0}
                            onClick={() => moveCardToColumn(card.id, column.id, -1)}
                            title={t('kanbanMoveCardPrevious')}
                            aria-label={t('kanbanMoveCardPrevious')}
                          >
                            <Icon type={isRtl ? 'arrow-right' : 'arrow-left'} size="small" />
                          </button>
                          <button
                            className="hover:bg-default rounded p-1 disabled:opacity-30"
                            disabled={columnIndex === document.columns.length - 1}
                            onClick={() => moveCardToColumn(card.id, column.id, 1)}
                            title={t('kanbanMoveCardNext')}
                            aria-label={t('kanbanMoveCardNext')}
                          >
                            <Icon type={isRtl ? 'arrow-left' : 'arrow-right'} size="small" />
                          </button>
                          <button
                            className="text-danger hover:bg-default rounded p-1"
                            onClick={() => deleteCard(column.id, card.id)}
                            title={t('kanbanDeleteCard')}
                            aria-label={t('kanbanDeleteCard')}
                          >
                            <Icon type="trash" size="small" />
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                  {!isReadonly && (
                    <button
                      className="border-border text-passive-1 hover:border-info hover:text-info flex items-center justify-center gap-1 rounded border border-dashed px-2 py-1.5 text-xs"
                      onClick={() => addCard(column.id)}
                    >
                      <Icon type="add" size="small" />
                      {t('kanbanAddCard')}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

export const initializeKanbanNoteText = (): string =>
  serializeKanbanDocument(
    createKanbanStarter(
      i18n.isInitialized
        ? [
            i18n.t('editor:kanbanStarterTodo'),
            i18n.t('editor:kanbanStarterInProgress'),
            i18n.t('editor:kanbanStarterDone'),
          ]
        : undefined,
    ),
  )
export const initializeEmptyKanbanNoteText = (): string => serializeKanbanDocument(createEmptyKanbanDocument())
