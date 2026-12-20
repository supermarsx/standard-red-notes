import { useTranslation } from 'react-i18next'
import { WebApplication } from '@/Application/WebApplication'
import { ContentType, isPayloadSourceRetrieved, SNFolder, SNNote, SNTag } from '@standardrednotes/snjs'
import { classNames } from '@standardrednotes/utils'
import { FunctionComponent, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useResponsiveAppPane } from '@/Components/Panes/ResponsivePaneProvider'
import { AppPaneId } from '@/Components/Panes/AppPaneMetadata'
import Icon from '@/Components/Icon/Icon'
import { extractPlaintextFromNoteText, computePlaintextStats } from '@/Utils/NoteStats'
import { NoteViewController } from '../Controller/NoteViewController'
import { useEditorPersistenceDebounce } from '../useEditorPersistenceDebounce'
import {
  BaseDocument,
  BaseSourceKind,
  ColumnDef,
  Filter,
  FilterOperator,
  SortDir,
  BUILTIN_PROPERTIES,
  BuiltinPropertyId,
  builtinPropertyType,
  columnLabel,
  createBaseId,
  createEmptyBaseDocument,
  encodeBasePreview,
  parseBaseDocument,
  serializeBaseDocument,
} from './BaseDocument'
import {
  BaseRow,
  computeVisibleRows,
  discoverParsedKeys,
  createBaseCellFormatter,
  getColumnValue,
  operatorsForType,
  parseFrontmatterProperties,
} from './BaseRows'

/** Identifier stored in `note.editorIdentifier` to mark a note as a Base note. */
export { BaseEditorIdentifier } from '@/Constants/StructuredNoteEditors'

const FOLDER_CONTENT_TYPE = 'Folder'

type Props = {
  application: WebApplication
  controller: NoteViewController
  readonly?: boolean
  customBackgroundColor?: string
  customTextColor?: string
}

/** Build the BaseRow for a single note (resolving tags, folder, word count, parsed props). */
const buildRow = (
  application: WebApplication,
  note: SNNote,
  foldersByNoteUuid: Map<string, string | null>,
): BaseRow => {
  const tags = application.items.getSortedTagsForItem(note).map((tag) => tag.title || '')
  const plaintext = extractPlaintextFromNoteText(note.text, note.noteType)
  const wordCount = computePlaintextStats(plaintext).words
  return {
    uuid: note.uuid,
    title: note.title || undefined,
    createdAt: note.created_at,
    updatedAt: note.userModifiedDate,
    tags,
    folder: foldersByNoteUuid.get(note.uuid),
    wordCount,
    pinned: note.pinned,
    archived: note.archived,
    protected: note.protected,
    starred: note.starred,
    parsed: parseFrontmatterProperties(plaintext),
  }
}

/** Resolve the source set of notes for a Base definition. */
const resolveSourceNotes = (application: WebApplication, source: BaseDocument['source']): SNNote[] => {
  const allNotes = application.items.getDisplayableNotes()
  if (source.kind === 'all' || !source.uuid) {
    return source.kind === 'all' ? allNotes : []
  }
  const collection = application.items.findItem(source.uuid)
  if (!collection) {
    return []
  }
  const memberUuids = new Set(
    application.items.referencesForItem<SNNote>(collection, ContentType.TYPES.Note).map((note) => note.uuid),
  )
  return allNotes.filter((note) => memberUuids.has(note.uuid))
}

export const BaseEditor: FunctionComponent<Props> = ({
  application,
  controller,
  readonly,
  customBackgroundColor,
  customTextColor,
}) => {
  const { t, i18n } = useTranslation('editor')
  const locale = i18n.resolvedLanguage ?? i18n.language
  const formatCellValue = useMemo(() => createBaseCellFormatter(locale, t('common:yes'), t('common:no')), [locale, t])
  const untitled = t('sharing:untitled')
  const note = useRef(controller.item)
  const { presentPane } = useResponsiveAppPane()

  const initialParse = useMemo(() => parseBaseDocument(controller.item.text), [controller.item.text])
  const [document, setDocument] = useState<BaseDocument>(initialParse.document)
  const [recoveryNotice, setRecoveryNotice] = useState(!initialParse.recovered)
  const [showConfig, setShowConfig] = useState(false)
  /** Bumped to force a re-resolution of source notes when items change. */
  const [refreshToken, setRefreshToken] = useState(0)

  const ignoreNextChange = useRef(false)

  const isReadonly = note.current.locked || Boolean(readonly)

  const persistDocument = useCallback(
    (doc: BaseDocument) => {
      ignoreNextChange.current = true
      void controller.saveAndAwaitLocalPropagation({
        text: serializeBaseDocument(doc),
        isUserModified: true,
        previews: {
          previewPlain: encodeBasePreview(doc),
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
    (updater: (doc: BaseDocument) => BaseDocument) => {
      setDocument((prev) => {
        const next = updater(prev)
        persist(next)
        return next
      })
    },
    [persist],
  )

  // Sync external (remote/retrieved) changes to the definition into local state.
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
        const { document: parsed } = parseBaseDocument(updatedNote.text)
        setDocument(parsed)
      }
    })
    return disposer
  }, [controller])

  // Re-resolve rows whenever any note/tag/folder changes (membership, titles, etc.).
  useEffect(() => {
    const disposer = application.items.streamItems(
      [ContentType.TYPES.Note, ContentType.TYPES.Tag, FOLDER_CONTENT_TYPE],
      () => setRefreshToken((token) => token + 1),
    )
    return disposer
  }, [application])

  // The item service mutates in place. Its stream revision invalidates both lists.
  const { tags, folders } = useMemo(
    () => ({
      tags: application.items.getDisplayableTags(),
      folders: application.items.getItems<SNFolder>(FOLDER_CONTENT_TYPE),
    }),
    // The stream invalidates these snapshots without changing the service reference.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [application, refreshToken],
  )

  // Resolve source notes into rows (depends on the source + the live items).
  const rows = useMemo(() => {
    const foldersByNoteUuid = new Map<string, string | null>()
    for (const folder of folders) {
      const folderTitle = (folder as SNFolder).title || null
      for (const memberNote of application.items.referencesForItem<SNNote>(folder, ContentType.TYPES.Note)) {
        if (!foldersByNoteUuid.has(memberNote.uuid)) {
          foldersByNoteUuid.set(memberNote.uuid, folderTitle)
        }
      }
    }
    const sourceNotes = resolveSourceNotes(application, document.source)
    return sourceNotes.map((sourceNote) => buildRow(application, sourceNote, foldersByNoteUuid))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [application, document.source, folders, refreshToken])

  const visibleRows = useMemo(
    () => computeVisibleRows(rows, document.filters, document.sort, document.columns, locale),
    [rows, document.filters, document.sort, document.columns, locale],
  )

  const parsedKeys = useMemo(() => discoverParsedKeys(rows), [rows])

  const openNote = useCallback(
    (uuid: string) => {
      const target = application.items.findItem<SNNote>(uuid)
      if (!target) {
        return
      }
      application.itemListController.keepActiveItemOpenForSystemView(target.uuid)
      void application.itemListController.selectItemUsingInstance(target, true)
      presentPane(AppPaneId.Editor)
    },
    [application, presentPane],
  )

  // --- config mutators ----------------------------------------------------

  const setSource = useCallback(
    (kind: BaseSourceKind, uuid?: string) => {
      updateDocument((doc) => ({ ...doc, source: kind === 'all' ? { kind } : { kind, uuid } }))
    },
    [updateDocument],
  )

  const addBuiltinColumn = useCallback(
    (property: BuiltinPropertyId) => {
      updateDocument((doc) => {
        const id = createBaseId('col')
        return { ...doc, columns: [...doc.columns, { id, kind: 'builtin', property }] }
      })
    },
    [updateDocument],
  )

  const addParsedColumn = useCallback(
    (key: string) => {
      updateDocument((doc) => {
        const id = createBaseId('col')
        return { ...doc, columns: [...doc.columns, { id, kind: 'parsed', key }] }
      })
    },
    [updateDocument],
  )

  const removeColumn = useCallback(
    (columnId: string) => {
      updateDocument((doc) => ({
        ...doc,
        columns: doc.columns.filter((c) => c.id !== columnId),
        sort: doc.sort.columnId === columnId ? { ...doc.sort, columnId: undefined } : doc.sort,
      }))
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

  const addFilter = useCallback(() => {
    updateDocument((doc) => {
      const filter: Filter = { id: createBaseId('flt'), target: 'title', operator: 'contains', value: '' }
      return { ...doc, filters: [...doc.filters, filter] }
    })
  }, [updateDocument])

  const updateFilter = useCallback(
    (filterId: string, patch: Partial<Filter>) => {
      updateDocument((doc) => ({
        ...doc,
        filters: doc.filters.map((f) => (f.id === filterId ? { ...f, ...patch } : f)),
      }))
    },
    [updateDocument],
  )

  const removeFilter = useCallback(
    (filterId: string) => {
      updateDocument((doc) => ({ ...doc, filters: doc.filters.filter((f) => f.id !== filterId) }))
    },
    [updateDocument],
  )

  const setSort = useCallback(
    (columnId: string | undefined, dir: SortDir) => {
      updateDocument((doc) => ({ ...doc, sort: { columnId, dir } }))
    },
    [updateDocument],
  )

  const toggleSortForColumn = useCallback(
    (column: ColumnDef) => {
      if (isReadonly) {
        return
      }
      updateDocument((doc) => {
        if (doc.sort.columnId === column.id) {
          return { ...doc, sort: { columnId: column.id, dir: doc.sort.dir === 'asc' ? 'desc' : 'asc' } }
        }
        return { ...doc, sort: { columnId: column.id, dir: 'asc' } }
      })
    },
    [isReadonly, updateDocument],
  )

  // --- target options for filters ----------------------------------------

  const filterTargetOptions = useMemo(() => {
    const builtins = BUILTIN_PROPERTIES.map((p) => ({ value: p.id, label: t(p.labelKey) }))
    const parsed = parsedKeys.map((key) => ({ value: `parsed:${key}`, label: t('baseParsed', { key }) }))
    return [...builtins, ...parsed]
  }, [parsedKeys, t])

  const typeForTarget = useCallback((target: string): 'text' | 'date' | 'number' | 'boolean' | 'list' => {
    if (target.startsWith('parsed:')) {
      return 'text'
    }
    return builtinPropertyType(target as BuiltinPropertyId)
  }, [])

  const usedColumnKeys = useMemo(() => {
    const set = new Set<string>()
    for (const column of document.columns) {
      if (column.kind === 'builtin' && column.property) {
        set.add(`builtin:${column.property}`)
      } else if (column.kind === 'parsed' && column.key) {
        set.add(`parsed:${column.key.toLowerCase()}`)
      }
    }
    return set
  }, [document.columns])

  const collection = document.source.uuid
    ? application.items.findItem<SNTag | SNFolder>(document.source.uuid)
    : undefined
  const sourceLabel =
    document.source.kind === 'all'
      ? t('navigation:allNotes')
      : t(document.source.kind === 'tag' ? 'baseTopicSource' : 'baseFolderSource', {
          title: collection?.title || (collection ? untitled : '—'),
        })

  return (
    <div
      className="flex h-full w-full flex-grow flex-col overflow-hidden"
      style={{ backgroundColor: customBackgroundColor, color: customTextColor }}
    >
      {/* Toolbar */}
      <div className="border-border bg-contrast flex flex-wrap items-center gap-2 border-b px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <Icon type="hashtag" className="text-info flex-shrink-0" />
          <span className="truncate text-sm font-bold">{t('notes:noteTypePickerBase')}</span>
          <span className="text-neutral truncate text-xs">
            {sourceLabel} ·{' '}
            {t(visibleRows.length === rows.length ? 'baseTotal' : 'baseFiltered', {
              visible: visibleRows.length,
              total: rows.length,
            })}
          </span>
        </div>
        <div className="ms-auto flex items-center gap-1">
          <button
            className={classNames(
              'hover:bg-default flex items-center gap-1 rounded px-2 py-1 text-sm',
              showConfig && 'bg-default text-info',
            )}
            onClick={() => setShowConfig((value) => !value)}
            aria-expanded={showConfig}
            aria-label={t('baseConfigureTitle')}
            title={t('baseConfigureTitle')}
          >
            <Icon type="tune" size="small" />
            <span className="hidden sm:inline">{t(showConfig ? 'common:done' : 'checklistTotalConfigure')}</span>
          </button>
        </div>
      </div>

      {recoveryNotice && (
        <div className="border-warning bg-warning-faded text-accessory-tint-3 flex items-center gap-2 border-b px-3 py-1.5 text-xs">
          <span>{t('baseRecovery')}</span>
          <button className="ms-auto underline" onClick={() => setRecoveryNotice(false)}>
            {t('notes:flashcardsDismiss')}
          </button>
        </div>
      )}

      {showConfig && (
        <BaseConfigPanel
          document={document}
          tags={tags}
          folders={folders}
          parsedKeys={parsedKeys}
          usedColumnKeys={usedColumnKeys}
          filterTargetOptions={filterTargetOptions}
          typeForTarget={typeForTarget}
          isReadonly={isReadonly}
          onSetSource={setSource}
          onAddBuiltinColumn={addBuiltinColumn}
          onAddParsedColumn={addParsedColumn}
          onRemoveColumn={removeColumn}
          onMoveColumn={moveColumn}
          onAddFilter={addFilter}
          onUpdateFilter={updateFilter}
          onRemoveFilter={removeFilter}
          onSetSort={setSort}
        />
      )}

      {/* Table (scrolls horizontally on small screens). */}
      <div className="min-h-0 flex-grow overflow-auto">
        {document.columns.length === 0 ? (
          <div className="text-neutral flex h-full flex-col items-center justify-center px-6 text-center text-sm">
            <p className="font-semibold">{t('baseNoColumns')}</p>
            <p>{t('baseNoColumnsHelp')}</p>
            {!isReadonly && (
              <button
                className="bg-info text-info-contrast mt-3 rounded px-3 py-1.5 text-sm font-semibold hover:opacity-90"
                onClick={() => setShowConfig(true)}
              >
                {t('checklistTotalConfigure')}
              </button>
            )}
          </div>
        ) : visibleRows.length === 0 ? (
          <div className="text-neutral flex h-full flex-col items-center justify-center px-6 text-center text-sm">
            <p className="font-semibold">{t('baseNoMatches')}</p>
            <p>{t(rows.length === 0 ? 'baseEmptySource' : 'baseEmptyFilters')}</p>
          </div>
        ) : (
          <table className="w-full border-collapse text-sm">
            <thead className="bg-contrast sticky top-0 z-10">
              <tr>
                {document.columns.map((column) => {
                  const sorted = document.sort.columnId === column.id
                  return (
                    <th
                      key={column.id}
                      aria-sort={sorted ? (document.sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}
                      className="border-border border-b px-3 py-2 text-start font-semibold whitespace-nowrap select-none"
                    >
                      <button
                        className="hover:text-info flex items-center gap-1"
                        onClick={() => toggleSortForColumn(column)}
                        title={t('dataTableSort')}
                        disabled={isReadonly}
                      >
                        <span className="truncate">{columnLabel(column, t)}</span>
                        {sorted && (
                          <Icon
                            type={document.sort.dir === 'asc' ? 'arrow-up' : 'arrow-down'}
                            size="small"
                            className="text-info flex-shrink-0"
                          />
                        )}
                      </button>
                    </th>
                  )
                })}
              </tr>
            </thead>
            <tbody>
              {visibleRows.map((row) => (
                <tr
                  key={row.uuid}
                  className="border-border hover:bg-contrast cursor-pointer border-b"
                  onClick={() => openNote(row.uuid)}
                  tabIndex={0}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault()
                      openNote(row.uuid)
                    }
                  }}
                >
                  {document.columns.map((column) => (
                    <td key={column.id} className="max-w-xs truncate px-3 py-2 align-top">
                      {formatCellValue(getColumnValue(row, column, untitled)) || (
                        <span className="text-passive-2">—</span>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Config panel
// ---------------------------------------------------------------------------

const operatorLabelKeys: Record<FilterOperator, string> = {
  contains: 'baseContains',
  notContains: 'baseNotContains',
  equals: 'baseEquals',
  notEquals: 'baseNotEquals',
  before: 'baseBefore',
  after: 'baseAfter',
  isTrue: 'baseTrue',
  isFalse: 'baseFalse',
  isEmpty: 'baseEmpty',
  isNotEmpty: 'baseNotEmpty',
}

type ConfigProps = {
  document: BaseDocument
  tags: SNTag[]
  folders: SNFolder[]
  parsedKeys: string[]
  usedColumnKeys: Set<string>
  filterTargetOptions: { value: string; label: string }[]
  typeForTarget: (target: string) => 'text' | 'date' | 'number' | 'boolean' | 'list'
  isReadonly: boolean
  onSetSource: (kind: BaseSourceKind, uuid?: string) => void
  onAddBuiltinColumn: (property: BuiltinPropertyId) => void
  onAddParsedColumn: (key: string) => void
  onRemoveColumn: (columnId: string) => void
  onMoveColumn: (columnId: string, direction: -1 | 1) => void
  onAddFilter: () => void
  onUpdateFilter: (filterId: string, patch: Partial<Filter>) => void
  onRemoveFilter: (filterId: string) => void
  onSetSort: (columnId: string | undefined, dir: SortDir) => void
}

const BaseConfigPanel: FunctionComponent<ConfigProps> = ({
  document,
  tags,
  folders,
  parsedKeys,
  usedColumnKeys,
  filterTargetOptions,
  typeForTarget,
  isReadonly,
  onSetSource,
  onAddBuiltinColumn,
  onAddParsedColumn,
  onRemoveColumn,
  onMoveColumn,
  onAddFilter,
  onUpdateFilter,
  onRemoveFilter,
  onSetSort,
}) => {
  const { t } = useTranslation('editor')
  const inputClass = 'min-w-0 rounded border border-border bg-default px-2 py-1 text-xs text-text disabled:opacity-50'

  return (
    <div className="border-border bg-default max-h-[45%] overflow-auto border-b px-3 py-3 text-xs">
      {/* Source */}
      <section className="mb-3">
        <h3 className="text-passive-1 mb-1 font-bold tracking-wide uppercase">{t('forkSourceLabel')}</h3>
        <div className="flex flex-wrap items-center gap-2">
          <select
            className={inputClass}
            aria-label={t('forkSourceLabel')}
            value={document.source.kind}
            disabled={isReadonly}
            onChange={(event) => {
              const kind = event.target.value as BaseSourceKind
              const first = kind === 'tag' ? tags[0]?.uuid : kind === 'folder' ? folders[0]?.uuid : undefined
              onSetSource(kind, first)
            }}
          >
            <option value="all">{t('navigation:allNotes')}</option>
            <option value="tag">{t('baseTopicNotes')}</option>
            <option value="folder">{t('baseFolderNotes')}</option>
          </select>
          {document.source.kind === 'tag' && (
            <select
              className={classNames(inputClass, 'max-w-[12rem] flex-grow truncate')}
              aria-label={t('baseSelectTopic')}
              value={document.source.uuid ?? ''}
              disabled={isReadonly}
              onChange={(event) => onSetSource('tag', event.target.value || undefined)}
            >
              <option value="">{t('baseSelectTopic')}</option>
              {tags.map((tag) => (
                <option key={tag.uuid} value={tag.uuid}>
                  {tag.title || t('sharing:untitled')}
                </option>
              ))}
            </select>
          )}
          {document.source.kind === 'folder' && (
            <select
              className={classNames(inputClass, 'max-w-[12rem] flex-grow truncate')}
              aria-label={t('baseSelectFolder')}
              value={document.source.uuid ?? ''}
              disabled={isReadonly}
              onChange={(event) => onSetSource('folder', event.target.value || undefined)}
            >
              <option value="">{t('baseSelectFolder')}</option>
              {folders.map((folder) => (
                <option key={folder.uuid} value={folder.uuid}>
                  {folder.title || t('sharing:untitled')}
                </option>
              ))}
            </select>
          )}
        </div>
      </section>

      {/* Columns */}
      <section className="mb-3">
        <h3 className="text-passive-1 mb-1 font-bold tracking-wide uppercase">{t('baseColumns')}</h3>
        <div className="flex flex-col gap-1">
          {document.columns.map((column, index) => (
            <div key={column.id} className="flex items-center gap-1">
              <span className="bg-contrast min-w-0 flex-grow truncate rounded px-2 py-1">{columnLabel(column, t)}</span>
              <button
                className="hover:bg-contrast rounded p-1 disabled:opacity-30"
                disabled={isReadonly || index === 0}
                onClick={() => onMoveColumn(column.id, -1)}
                title={t('baseMoveUp')}
                aria-label={t('baseMoveUp')}
              >
                <Icon type="arrow-up" size="small" />
              </button>
              <button
                className="hover:bg-contrast rounded p-1 disabled:opacity-30"
                disabled={isReadonly || index === document.columns.length - 1}
                onClick={() => onMoveColumn(column.id, 1)}
                title={t('baseMoveDown')}
                aria-label={t('baseMoveDown')}
              >
                <Icon type="arrow-down" size="small" />
              </button>
              <button
                className="text-danger hover:bg-contrast rounded p-1 disabled:opacity-30"
                disabled={isReadonly}
                onClick={() => onRemoveColumn(column.id)}
                title={t('baseRemoveColumn')}
                aria-label={t('baseRemoveColumn')}
              >
                <Icon type="trash" size="small" />
              </button>
            </div>
          ))}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <select
            className={inputClass}
            aria-label={t('baseAddColumn')}
            value=""
            disabled={isReadonly}
            onChange={(event) => {
              if (event.target.value) {
                onAddBuiltinColumn(event.target.value as BuiltinPropertyId)
              }
            }}
          >
            <option value="">{t('baseAddColumn')}</option>
            {BUILTIN_PROPERTIES.filter((p) => !usedColumnKeys.has(`builtin:${p.id}`)).map((property) => (
              <option key={property.id} value={property.id}>
                {t(property.labelKey)}
              </option>
            ))}
          </select>
          {parsedKeys.length > 0 && (
            <select
              className={inputClass}
              aria-label={t('baseAddParsed')}
              value=""
              disabled={isReadonly}
              onChange={(event) => {
                if (event.target.value) {
                  onAddParsedColumn(event.target.value)
                }
              }}
            >
              <option value="">{t('baseAddParsed')}</option>
              {parsedKeys
                .filter((key) => !usedColumnKeys.has(`parsed:${key.toLowerCase()}`))
                .map((key) => (
                  <option key={key} value={key}>
                    {key}
                  </option>
                ))}
            </select>
          )}
        </div>
      </section>

      {/* Filters */}
      <section className="mb-3">
        <h3 className="text-passive-1 mb-1 font-bold tracking-wide uppercase">{t('search:filters')}</h3>
        <div className="flex flex-col gap-2">
          {document.filters.map((filter) => {
            const type = typeForTarget(filter.target)
            const operators = operatorsForType(type)
            const needsValue = !['isTrue', 'isFalse', 'isEmpty', 'isNotEmpty'].includes(filter.operator)
            return (
              <div key={filter.id} className="flex flex-wrap items-center gap-1">
                <select
                  className={classNames(inputClass, 'max-w-[10rem]')}
                  aria-label={t('baseFilterProperty')}
                  value={filter.target}
                  disabled={isReadonly}
                  onChange={(event) => {
                    const nextTarget = event.target.value
                    const nextOps = operatorsForType(typeForTarget(nextTarget))
                    const nextOp: FilterOperator = nextOps.includes(filter.operator) ? filter.operator : nextOps[0]
                    onUpdateFilter(filter.id, { target: nextTarget, operator: nextOp })
                  }}
                >
                  {filterTargetOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
                <select
                  className={inputClass}
                  aria-label={t('baseFilterOperator')}
                  value={filter.operator}
                  disabled={isReadonly}
                  onChange={(event) => onUpdateFilter(filter.id, { operator: event.target.value as FilterOperator })}
                >
                  {operators.map((operator) => (
                    <option key={operator} value={operator}>
                      {t(operatorLabelKeys[operator])}
                    </option>
                  ))}
                </select>
                {needsValue && (
                  <input
                    className={classNames(inputClass, 'max-w-[10rem] flex-grow')}
                    type={type === 'date' ? 'date' : 'text'}
                    value={filter.value ?? ''}
                    disabled={isReadonly}
                    aria-label={t('baseFilterValue')}
                    placeholder={t('dataTableValue')}
                    onChange={(event) => onUpdateFilter(filter.id, { value: event.target.value })}
                  />
                )}
                <button
                  className="text-danger hover:bg-contrast rounded p-1 disabled:opacity-30"
                  disabled={isReadonly}
                  onClick={() => onRemoveFilter(filter.id)}
                  title={t('baseRemoveFilter')}
                  aria-label={t('baseRemoveFilter')}
                >
                  <Icon type="trash" size="small" />
                </button>
              </div>
            )
          })}
        </div>
        <button
          className="border-border hover:bg-contrast mt-2 flex items-center gap-1 rounded border px-2 py-1 disabled:opacity-50"
          disabled={isReadonly}
          onClick={onAddFilter}
        >
          <Icon type="add" size="small" />
          {t('baseAddFilter')}
        </button>
      </section>

      {/* Sort */}
      <section>
        <h3 className="text-passive-1 mb-1 font-bold tracking-wide uppercase">{t('notes:sortBy')}</h3>
        <div className="flex flex-wrap items-center gap-2">
          <select
            className={inputClass}
            aria-label={t('notes:sortBy')}
            value={document.sort.columnId ?? ''}
            disabled={isReadonly}
            onChange={(event) => onSetSort(event.target.value || undefined, document.sort.dir)}
          >
            <option value="">{t('baseSourceOrder')}</option>
            {document.columns.map((column) => (
              <option key={column.id} value={column.id}>
                {columnLabel(column, t)}
              </option>
            ))}
          </select>
          <select
            className={inputClass}
            aria-label={t('baseSortOrder')}
            value={document.sort.dir}
            disabled={isReadonly || !document.sort.columnId}
            onChange={(event) => onSetSort(document.sort.columnId, event.target.value as SortDir)}
          >
            <option value="asc">{t('todoAsc')}</option>
            <option value="desc">{t('todoDesc')}</option>
          </select>
        </div>
      </section>
    </div>
  )
}

export const initializeBaseNoteText = (): string => serializeBaseDocument(createEmptyBaseDocument())
