import { forwardRef, ReactNode, useCallback, useEffect, useId, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { observer } from 'mobx-react-lite'
import { ApplicationEvent, ContentType, SNNote } from '@standardrednotes/snjs'
import { classNames, sanitizeFileName } from '@standardrednotes/utils'
import { WebApplication } from '@/Application/WebApplication'
import { getLocaleDescriptor } from '@/Internationalization/Locales'
import Icon from '@/Components/Icon/Icon'
import { useResponsiveAppPane } from '../Panes/ResponsivePaneProvider'
import { AppPaneId } from '../Panes/AppPaneMetadata'
import {
  REFERENCE_KINDS,
  referenceDetailKeys,
  ReferenceDetailField,
  ReferenceFilter,
  ReferenceItem,
  ReferenceKind,
  ReferenceMetadata,
  ReferenceSortKey,
  SortDirection,
  availableKinds,
  availableTags,
  availableYears,
  buildReferenceLibrary,
  filterReferences,
  noteIsReference,
  referencesToBibTeX,
  referencesToCSV,
  sortReferences,
  writeNoteReference,
} from '@/References/references'
import { citationStyles, defaultCitationStyle, type CitationStyleId } from '@/References/citationStyles'
import CitationPanel from './CitationPanel'

const citationStyleKey = 'srn-research-citation-style'

function readCitationStyle(): CitationStyleId {
  try {
    const stored = localStorage.getItem(citationStyleKey)
    return citationStyles.find(({ id }) => id === stored)?.id ?? defaultCitationStyle
  } catch {
    return defaultCitationStyle
  }
}

type Props = {
  application: WebApplication
  className?: string
  id: string
  children?: ReactNode
}

const RECOMPUTE_THROTTLE_MS = 1500

/** Trigger a browser download of `content` (Blob + temporary anchor). */
function downloadText(content: string, filename: string, mime: string): void {
  const blob = new Blob([content], { type: mime })
  const url = window.URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.setAttribute('download', filename)
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.URL.revokeObjectURL(url)
}

const todayStamp = (): string => {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

/* -------------------------------------------------------------------------- */
/* Reference form (add / edit)                                                */
/* -------------------------------------------------------------------------- */

type FormState = {
  kind: ReferenceKind
  authors: string
  year: string
  url: string
  publisher: string
  tags: string
  notes: string
  details: Partial<Record<ReferenceDetailField, string>>
}

const emptyForm = (): FormState => ({
  kind: 'article',
  authors: '',
  year: '',
  url: '',
  publisher: '',
  tags: '',
  notes: '',
  details: {},
})

const formFromMetadata = (metadata: ReferenceMetadata): FormState => ({
  kind: metadata.kind ?? 'other',
  authors: (metadata.authors ?? []).join('\n'),
  year: metadata.year !== undefined ? String(metadata.year) : '',
  url: metadata.url ?? '',
  publisher: metadata.publisher ?? '',
  tags: (metadata.tags ?? []).join(', '),
  notes: metadata.notes ?? '',
  details: Object.fromEntries(referenceDetailKeys.map((key) => [key, metadata[key]])),
})

const splitList = (value: string): string[] =>
  value
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part.length > 0)

const metadataFromForm = (form: FormState): ReferenceMetadata => {
  const metadata: ReferenceMetadata = { isReference: true, kind: form.kind }
  const authors = form.authors
    .split(/[;\r\n]+/u)
    .map((author) => author.trim())
    .filter(Boolean)
  if (authors.length > 0) {
    metadata.authors = authors
  }
  const year = Number(form.year)
  if (form.year.trim().length > 0 && Number.isFinite(year)) {
    metadata.year = Math.floor(year)
  }
  if (form.url.trim()) {
    metadata.url = form.url.trim()
  }
  if (form.publisher.trim()) {
    metadata.publisher = form.publisher.trim()
  }
  const tags = splitList(form.tags)
  if (tags.length > 0) {
    metadata.tags = tags
  }
  if (form.notes.trim()) {
    metadata.notes = form.notes.trim()
  }
  for (const key of referenceDetailKeys) {
    const value = form.details[key]?.trim()
    if (value) {
      metadata[key] = value
    }
  }
  return metadata
}

const fieldClass =
  'w-full rounded border border-border bg-default px-2 py-1 text-sm text-text focus:border-info focus:outline-none'
const labelClass = 'mb-1 block text-xs font-semibold uppercase tracking-wide text-neutral'

const ReferenceForm = ({
  title,
  notePicker,
  form,
  setForm,
  onSubmit,
  onCancel,
  submitLabel,
}: {
  title: string
  notePicker?: ReactNode
  form: FormState
  setForm: (next: FormState) => void
  onSubmit: () => void
  onCancel: () => void
  submitLabel: string
}) => {
  const { t } = useTranslation('notes')
  const fieldId = useId()
  const update = (patch: Partial<FormState>) => setForm({ ...form, ...patch })
  return (
    <div className="border-border bg-default rounded-md border p-4">
      <h3 className="text-text mb-3 text-sm font-bold">{title}</h3>
      {notePicker}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label className={labelClass} htmlFor={fieldId + '-kind'}>
            {t('researchLibraryType')}
          </label>
          <select
            className={fieldClass}
            id={fieldId + '-kind'}
            value={form.kind}
            onChange={(e) => update({ kind: e.target.value as ReferenceKind })}
          >
            {REFERENCE_KINDS.map((kind) => (
              <option key={kind} value={kind}>
                {t(`researchLibraryKind_${kind}`)}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelClass} htmlFor={fieldId + '-year'}>
            {t('researchLibraryYear')}
          </label>
          <input
            className={fieldClass}
            id={fieldId + '-year'}
            value={form.year}
            inputMode="numeric"
            onChange={(e) => update({ year: e.target.value })}
            placeholder={t('researchLibraryExampleYear')}
          />
        </div>
        <div className="sm:col-span-2">
          <label className={labelClass}>
            {t('researchLibraryAuthorsOnePerLine')}
            <textarea
              rows={3}
              className={classNames(fieldClass, 'mt-1 normal-case')}
              value={form.authors}
              onChange={(e) => update({ authors: e.target.value })}
              placeholder={'Knuth, Donald E.\nLamport, Leslie'}
            />
          </label>
          <p className="text-passive-1 text-xs">
            {t('researchLibraryAuthorsHelp', { example: '{World Health Organization}' })}
          </p>
        </div>
        <div>
          <label className={labelClass} htmlFor={fieldId + '-publisher'}>
            {t('researchLibraryPublisher')}
          </label>
          <input
            className={fieldClass}
            id={fieldId + '-publisher'}
            value={form.publisher}
            onChange={(e) => update({ publisher: e.target.value })}
          />
        </div>
        <div>
          <label className={labelClass} htmlFor={fieldId + '-url'}>
            URL
          </label>
          <input
            className={fieldClass}
            id={fieldId + '-url'}
            value={form.url}
            onChange={(e) => update({ url: e.target.value })}
          />
        </div>
        <div className="sm:col-span-2">
          <label className={labelClass} htmlFor={fieldId + '-tags'}>
            {t('researchLibraryTagsHelp')}
          </label>
          <input
            className={fieldClass}
            id={fieldId + '-tags'}
            value={form.tags}
            onChange={(e) => update({ tags: e.target.value })}
            placeholder={t('researchLibraryTagsExample')}
          />
        </div>
        <div className="sm:col-span-2">
          <label className={labelClass} htmlFor={fieldId + '-notes'}>
            {t('researchLibraryAnnotation')}
          </label>
          <textarea
            className={classNames(fieldClass, 'min-h-[60px] resize-y')}
            id={fieldId + '-notes'}
            value={form.notes}
            onChange={(e) => update({ notes: e.target.value })}
          />
        </div>
      </div>
      <details className="mt-3">
        <summary className="cursor-pointer text-sm font-semibold">{t('researchLibraryPublication')}</summary>
        <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {referenceDetailKeys.map((key) => (
            <label key={key} className="flex flex-col gap-1 text-xs">
              {key === 'doi' || key === 'isbn' ? key.toUpperCase() : t(`researchLibraryField_${key}`)}
              {key === 'editors' ? (
                <textarea
                  className={fieldClass}
                  rows={2}
                  value={form.details[key] ?? ''}
                  onChange={(event) => update({ details: { ...form.details, [key]: event.currentTarget.value } })}
                />
              ) : (
                <input
                  className={fieldClass}
                  type={key.endsWith('Date') ? 'date' : 'text'}
                  value={form.details[key] ?? ''}
                  onChange={(event) => update({ details: { ...form.details, [key]: event.currentTarget.value } })}
                />
              )}
            </label>
          ))}
        </div>
      </details>
      <div className="mt-3 flex items-center justify-end gap-2">
        <button className="text-neutral hover:bg-contrast rounded px-3 py-1 text-sm" onClick={onCancel}>
          {t('common:cancel')}
        </button>
        <button
          className="bg-info text-info-contrast rounded px-3 py-1 text-sm font-semibold hover:brightness-110"
          onClick={onSubmit}
        >
          {submitLabel}
        </button>
      </div>
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* Main view                                                                  */
/* -------------------------------------------------------------------------- */

type Mode = { type: 'browse' } | { type: 'add' } | { type: 'edit'; uuid: string }

const ResearchView = forwardRef<HTMLDivElement, Props>(({ application, className, id, children }, ref) => {
  const { presentPane } = useResponsiveAppPane()

  const readNotes = useCallback(() => application.items.getItems<SNNote>(ContentType.TYPES.Note), [application])

  const [library, setLibrary] = useState<ReferenceItem[]>(() => buildReferenceLibrary(readNotes()))
  const [selectedUuid, setSelectedUuid] = useState<string | undefined>(undefined)
  const [mode, setMode] = useState<Mode>({ type: 'browse' })

  // Filters / sort / search state.
  const [query, setQuery] = useState('')
  const { t, i18n } = useTranslation('notes')
  const locale = getLocaleDescriptor(i18n.language).code
  const untitled = t('settings:commandPaletteUntitled')
  const titleOf = useCallback(({ note }: ReferenceItem) => note.title?.trim() || untitled, [untitled])
  const [citationStyle, setCitationStyle] = useState<CitationStyleId>(readCitationStyle)
  const [showBibliography, setShowBibliography] = useState(false)
  const chooseCitationStyle = (value: CitationStyleId) => {
    setCitationStyle(value)
    try {
      localStorage.setItem(citationStyleKey, value)
    } catch {
      // A private browser session can keep the choice in memory.
    }
  }
  const [kindFilter, setKindFilter] = useState<ReferenceKind | ''>('')
  const [tagFilter, setTagFilter] = useState('')
  const [yearFilter, setYearFilter] = useState('')
  const [sortKey, setSortKey] = useState<ReferenceSortKey>('title')
  const [sortDir, setSortDir] = useState<SortDirection>('asc')

  // Add-reference note picker + form state.
  const [pickUuid, setPickUuid] = useState('')
  const [form, setForm] = useState<FormState>(emptyForm())

  // Throttled recompute from local item state — no server polling. Driven by
  // item streams + sync completion, exactly like the Dashboard / Reminders view.
  useEffect(() => {
    let throttleTimeout: ReturnType<typeof setTimeout> | undefined
    let pending = false

    const recompute = () => {
      pending = false
      setLibrary(buildReferenceLibrary(readNotes()))
    }

    const scheduleRecompute = () => {
      if (throttleTimeout) {
        pending = true
        return
      }
      recompute()
      throttleTimeout = setTimeout(() => {
        throttleTimeout = undefined
        if (pending) {
          recompute()
        }
      }, RECOMPUTE_THROTTLE_MS)
    }

    const removeItemObserver = application.items.streamItems([ContentType.TYPES.Note], () => scheduleRecompute())
    const removeSyncObserver = application.addEventObserver(async () => {
      scheduleRecompute()
    }, ApplicationEvent.CompletedFullSync)

    return () => {
      removeItemObserver()
      removeSyncObserver()
      if (throttleTimeout) {
        clearTimeout(throttleTimeout)
      }
    }
  }, [application, readNotes])

  const kinds = useMemo(() => availableKinds(library), [library])
  const tags = useMemo(() => availableTags(library), [library])
  const years = useMemo(() => availableYears(library), [library])

  const filteredSorted = useMemo(() => {
    const filter: ReferenceFilter = { query }
    if (kindFilter) {
      filter.kind = kindFilter
    }
    if (tagFilter) {
      filter.tag = tagFilter
    }
    if (yearFilter) {
      const year = Number(yearFilter)
      if (Number.isFinite(year)) {
        filter.year = year
      }
    }
    return sortReferences(filterReferences(library, filter, titleOf, locale), sortKey, sortDir, titleOf, locale)
  }, [library, query, kindFilter, tagFilter, yearFilter, sortKey, sortDir, titleOf, locale])

  const selected = useMemo(() => library.find((item) => item.uuid === selectedUuid), [library, selectedUuid])
  const showDetails = mode.type !== 'browse' || selected !== undefined

  // Notes not yet marked as references — candidates for "Add reference".
  const candidateNotes = useMemo(
    () => readNotes().filter((note) => !note.trashed && !noteIsReference(note)),
    [readNotes, library],
  )

  const openNote = useCallback(
    (uuid: string) => {
      const note = application.items.findItem<SNNote>(uuid)
      if (!note) {
        return
      }
      application.itemListController.keepActiveItemOpenForSystemView(note.uuid)
      void application.itemListController.selectItemUsingInstance(note, true)
      presentPane(AppPaneId.Editor)
    },
    [application, presentPane],
  )

  const toggleSort = (key: ReferenceSortKey) => {
    if (sortKey === key) {
      setSortDir((dir) => (dir === 'asc' ? 'desc' : 'asc'))
    } else {
      setSortKey(key)
      setSortDir('asc')
    }
  }

  const startAdd = () => {
    setForm(emptyForm())
    setPickUuid('')
    setMode({ type: 'add' })
  }

  const startEdit = (item: ReferenceItem) => {
    setForm(formFromMetadata(item.metadata))
    setMode({ type: 'edit', uuid: item.uuid })
  }

  const cancelForm = () => setMode({ type: 'browse' })

  const submitAdd = useCallback(() => {
    if (!pickUuid) {
      return
    }
    const note = application.items.findItem<SNNote>(pickUuid)
    if (!note) {
      return
    }
    void writeNoteReference(application, note, metadataFromForm(form)).then(() => {
      setLibrary(buildReferenceLibrary(readNotes()))
      setSelectedUuid(note.uuid)
      setMode({ type: 'browse' })
    })
  }, [application, pickUuid, form, readNotes])

  const submitEdit = useCallback(() => {
    if (mode.type !== 'edit') {
      return
    }
    const note = application.items.findItem<SNNote>(mode.uuid)
    if (!note) {
      return
    }
    void writeNoteReference(application, note, metadataFromForm(form)).then(() => {
      setLibrary(buildReferenceLibrary(readNotes()))
      setMode({ type: 'browse' })
    })
  }, [application, mode, form, readNotes])

  const removeReference = useCallback(
    (item: ReferenceItem) => {
      const note = application.items.findItem<SNNote>(item.uuid)
      if (!note) {
        return
      }
      void writeNoteReference(application, note, undefined).then(() => {
        setLibrary(buildReferenceLibrary(readNotes()))
        setSelectedUuid((current) => (current === item.uuid ? undefined : current))
      })
    },
    [application, readNotes],
  )

  const exportFilename = (extension: 'bib' | 'csv') =>
    `${sanitizeFileName(t('researchLibraryExportFilename', { date: todayStamp() }))}.${extension}`

  const exportBibTeX = () => {
    if (filteredSorted.length === 0) {
      return
    }
    downloadText(
      referencesToBibTeX(filteredSorted, titleOf),
      exportFilename('bib'),
      'application/x-bibtex;charset=utf-8',
    )
  }

  const exportCSV = () => {
    if (filteredSorted.length === 0) {
      return
    }
    const csv = referencesToCSV(filteredSorted, {
      columns: {
        Title: t('title'),
        Authors: t('researchLibraryAuthors'),
        Year: t('researchLibraryYear'),
        Type: t('researchLibraryType'),
        Publisher: t('researchLibraryPublisher'),
        URL: 'URL',
        Tags: t('researchLibraryTags'),
        Notes: t('navigation:notes'),
      },
      detailLabel: (key) => (key === 'doi' || key === 'isbn' ? key.toUpperCase() : t(`researchLibraryField_${key}`)),
      kindLabel: (kind) => t(`researchLibraryKind_${kind}`),
      titleOf,
    })
    downloadText(csv, exportFilename('csv'), 'text/csv;charset=utf-8')
  }

  const sortIndicator = (key: ReferenceSortKey) => (sortKey === key ? (sortDir === 'asc' ? ' ▲' : ' ▼') : '')

  const filtersActive = Boolean(query || kindFilter || tagFilter || yearFilter)

  return (
    <div
      id={id}
      ref={ref}
      className={classNames(
        className,
        'border-border bg-default @container/research flex h-full min-w-0 flex-col overflow-hidden border-l',
      )}
    >
      <div className="border-border bg-contrast flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <Icon type="toc" className="text-info flex-shrink-0" />
          <span className="text-base font-bold">{t('settings:research')}</span>
          <span className="text-passive-1 text-xs">({library.length.toLocaleString(i18n.resolvedLanguage)})</span>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <button
            className="text-info hover:bg-default flex items-center gap-1 rounded px-2 py-1 text-xs font-semibold"
            onClick={startAdd}
            title={t('researchLibraryAddReferenceHelp')}
            data-localize-tooltip=""
          >
            <Icon type="add" size="small" />
            {t('researchLibraryAddReference')}
          </button>
          <button
            className="text-info hover:bg-default rounded px-2 py-1 text-xs font-semibold disabled:opacity-40"
            type="button"
            aria-expanded={showBibliography}
            onClick={() => setShowBibliography((open) => !open)}
            disabled={!showBibliography && filteredSorted.length === 0}
          >
            {t('researchBibliography')}
          </button>
          <button
            className="hover:bg-default rounded p-1 disabled:opacity-40"
            onClick={exportBibTeX}
            disabled={filteredSorted.length === 0}
            aria-label={t('researchLibraryExportBibTeX')}
            title={t('researchLibraryExportBibTeXHelp')}
            data-localize-tooltip=""
          >
            <Icon type="download" size="small" />
          </button>
          <button
            className="text-neutral hover:bg-default rounded px-2 py-1 text-xs font-semibold disabled:opacity-40"
            onClick={exportCSV}
            disabled={filteredSorted.length === 0}
            title={t('researchLibraryExportCsvHelp')}
            data-localize-tooltip=""
          >
            CSV
          </button>
          <button
            className="hover:bg-default rounded p-1"
            onClick={() => application.paneController.closeViewTab(AppPaneId.Research)}
            aria-label={t('researchLibraryClose')}
            title={t('common:close')}
            data-localize-tooltip=""
          >
            <Icon type="close" />
          </button>
        </div>
      </div>

      {showBibliography && (
        <div className="max-h-[55vh] shrink-0 overflow-auto px-4 pb-3">
          <CitationPanel
            items={filteredSorted}
            style={citationStyle}
            setStyle={chooseCitationStyle}
            bibliography
            onDownload={downloadText}
          />
        </div>
      )}

      <div className="flex min-h-0 flex-grow overflow-hidden">
        {/* Library column */}
        <div
          className={classNames(
            'min-w-0 flex-1 flex-col overflow-hidden',
            showDetails ? 'hidden @min-[42rem]/research:flex' : 'flex',
          )}
        >
          {/* Search + filters */}
          <div className="border-border flex flex-wrap items-center gap-2 border-b px-4 py-2">
            <div className="relative flex min-w-[160px] flex-1 items-center">
              <Icon type="search" size="small" className="text-neutral pointer-events-none absolute left-2" />
              <input
                className={classNames(fieldClass, 'pl-7')}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t('researchLibrarySearch')}
                aria-label={t('researchLibrarySearch')}
              />
            </div>
            <select
              className={classNames(fieldClass, 'w-auto')}
              aria-label={t('researchLibraryType')}
              value={kindFilter}
              onChange={(e) => setKindFilter(e.target.value as ReferenceKind | '')}
            >
              <option value="">{t('researchLibraryAllTypes')}</option>
              {kinds.map((kind) => (
                <option key={kind} value={kind}>
                  {t(`researchLibraryKind_${kind}`)}
                </option>
              ))}
            </select>
            <select
              className={classNames(fieldClass, 'w-auto')}
              aria-label={t('researchLibraryTags')}
              value={tagFilter}
              onChange={(e) => setTagFilter(e.target.value)}
              disabled={tags.length === 0}
            >
              <option value="">{t('researchLibraryAllTags')}</option>
              {tags.map((tag) => (
                <option key={tag} value={tag}>
                  {tag}
                </option>
              ))}
            </select>
            <select
              className={classNames(fieldClass, 'w-auto')}
              aria-label={t('researchLibraryYear')}
              value={yearFilter}
              onChange={(e) => setYearFilter(e.target.value)}
              disabled={years.length === 0}
            >
              <option value="">{t('researchLibraryAllYears')}</option>
              {years.map((year) => (
                <option key={year} value={year}>
                  {year}
                </option>
              ))}
            </select>
            {filtersActive && (
              <button
                className="text-neutral hover:bg-contrast rounded px-2 py-1 text-xs"
                onClick={() => {
                  setQuery('')
                  setKindFilter('')
                  setTagFilter('')
                  setYearFilter('')
                }}
              >
                {t('common:clear')}
              </button>
            )}
          </div>

          {/* Table */}
          <div className="min-h-0 flex-grow overflow-y-auto">
            {library.length === 0 ? (
              <div className="text-passive-1 px-4 py-10 text-center text-sm">
                {t('researchLibraryEmpty', { action: t('researchLibraryAddReference') })}
              </div>
            ) : filteredSorted.length === 0 ? (
              <div className="text-passive-1 px-4 py-10 text-center text-sm">{t('researchLibraryNoMatches')}</div>
            ) : (
              <table className="w-full table-fixed border-collapse text-sm">
                <thead className="bg-contrast text-neutral sticky top-0 text-left text-xs tracking-wide uppercase">
                  <tr>
                    <th className="w-[36%] cursor-pointer px-3 py-2 font-semibold" onClick={() => toggleSort('title')}>
                      {t('title')}
                      {sortIndicator('title')}
                    </th>
                    <th
                      className="w-[28%] cursor-pointer px-3 py-2 font-semibold"
                      onClick={() => toggleSort('authors')}
                    >
                      {t('researchLibraryAuthors')}
                      {sortIndicator('authors')}
                    </th>
                    <th className="w-[10%] cursor-pointer px-3 py-2 font-semibold" onClick={() => toggleSort('year')}>
                      {t('researchLibraryYear')}
                      {sortIndicator('year')}
                    </th>
                    <th className="w-[14%] cursor-pointer px-3 py-2 font-semibold" onClick={() => toggleSort('kind')}>
                      {t('researchLibraryType')}
                      {sortIndicator('kind')}
                    </th>
                    <th className="w-[12%] px-3 py-2 font-semibold">{t('researchLibraryTags')}</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredSorted.map((item) => (
                    <tr
                      key={item.uuid}
                      className={classNames(
                        'border-border hover:bg-contrast cursor-pointer border-b',
                        item.uuid === selectedUuid && 'bg-contrast',
                      )}
                      onClick={() => setSelectedUuid(item.uuid)}
                    >
                      <td className="text-text truncate px-3 py-2 font-semibold" title={titleOf(item)}>
                        {titleOf(item)}
                      </td>
                      <td className="text-neutral truncate px-3 py-2" title={(item.metadata.authors ?? []).join(', ')}>
                        {(item.metadata.authors ?? []).join(', ') || '—'}
                      </td>
                      <td className="text-neutral px-3 py-2">{item.metadata.year ?? '—'}</td>
                      <td className="text-neutral px-3 py-2">
                        {item.metadata.kind ? t(`researchLibraryKind_${item.metadata.kind}`) : '—'}
                      </td>
                      <td className="text-passive-1 truncate px-3 py-2" title={(item.metadata.tags ?? []).join(', ')}>
                        {(item.metadata.tags ?? []).join(', ') || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        {/* Detail / form column */}
        <div
          className={classNames(
            'border-border w-full shrink-0 flex-col overflow-y-auto border-s p-4 @min-[42rem]/research:flex @min-[42rem]/research:w-[340px]',
            showDetails ? 'flex' : 'hidden',
          )}
        >
          {showDetails && (
            <button
              type="button"
              className="text-info mb-2 self-start rounded px-1 py-1 text-sm @min-[42rem]/research:hidden"
              onClick={() => {
                setMode({ type: 'browse' })
                setSelectedUuid(undefined)
              }}
            >
              {t('common:back')}
            </button>
          )}
          {mode.type === 'add' ? (
            <ReferenceForm
              title={t('researchLibraryAddReference')}
              notePicker={
                <div className="mb-3">
                  <label className={labelClass} htmlFor={id + '-reference-note'}>
                    {t('researchLibraryNote')}
                  </label>
                  <select
                    id={id + '-reference-note'}
                    className={fieldClass}
                    value={pickUuid}
                    onChange={(e) => setPickUuid(e.target.value)}
                  >
                    <option value="">{t('researchLibraryChooseNote')}</option>
                    {candidateNotes.map((note) => (
                      <option key={note.uuid} value={note.uuid}>
                        {note.title?.trim() || untitled}
                      </option>
                    ))}
                  </select>
                  {candidateNotes.length === 0 && (
                    <p className="text-passive-1 mt-1 text-xs">{t('researchLibraryNoEligibleNotes')}</p>
                  )}
                </div>
              }
              form={form}
              setForm={setForm}
              onSubmit={submitAdd}
              onCancel={cancelForm}
              submitLabel={t('researchLibraryAddToLibrary')}
            />
          ) : mode.type === 'edit' ? (
            <ReferenceForm
              title={t('researchLibraryEditReference')}
              form={form}
              setForm={setForm}
              onSubmit={submitEdit}
              onCancel={cancelForm}
              submitLabel={t('common:save')}
            />
          ) : selected ? (
            <div>
              <div className="mb-3 flex items-start justify-between gap-2">
                <h3 className="text-text text-base font-bold">{titleOf(selected)}</h3>
              </div>
              <dl className="space-y-2 text-sm">
                {selected.metadata.kind && (
                  <Detail label={t('researchLibraryType')} value={t(`researchLibraryKind_${selected.metadata.kind}`)} />
                )}
                {selected.metadata.authors && (
                  <Detail label={t('researchLibraryAuthors')} value={selected.metadata.authors.join(', ')} />
                )}
                {selected.metadata.year !== undefined && (
                  <Detail label={t('researchLibraryYear')} value={String(selected.metadata.year)} />
                )}
                {selected.metadata.publisher && (
                  <Detail label={t('researchLibraryPublisher')} value={selected.metadata.publisher} />
                )}
                {selected.metadata.url && (
                  <div>
                    <dt className={labelClass}>URL</dt>
                    <dd>
                      <a
                        className="text-info break-all hover:underline"
                        href={selected.metadata.url}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {selected.metadata.url}
                      </a>
                    </dd>
                  </div>
                )}
                {referenceDetailKeys.map(
                  (key) =>
                    selected.metadata[key] && (
                      <Detail
                        key={key}
                        label={key === 'doi' || key === 'isbn' ? key.toUpperCase() : t(`researchLibraryField_${key}`)}
                        value={selected.metadata[key]!}
                      />
                    ),
                )}
                {selected.metadata.tags && (
                  <Detail label={t('researchLibraryTags')} value={selected.metadata.tags.join(', ')} />
                )}
                {selected.metadata.notes && <Detail label={t('navigation:notes')} value={selected.metadata.notes} />}
              </dl>

              <CitationPanel
                key={selected.uuid}
                items={[selected]}
                style={citationStyle}
                setStyle={chooseCitationStyle}
              />

              <div className="mt-4 flex flex-wrap items-center gap-2">
                <button
                  className="bg-info text-info-contrast flex items-center gap-1 rounded px-3 py-1 text-sm font-semibold hover:brightness-110"
                  onClick={() => openNote(selected.uuid)}
                >
                  <Icon type="open-in" size="small" />
                  {t('researchLibraryOpenNote')}
                </button>
                <button
                  className="text-neutral hover:bg-contrast flex items-center gap-1 rounded px-3 py-1 text-sm"
                  onClick={() => startEdit(selected)}
                >
                  <Icon type="pencil" size="small" />
                  {t('common:edit')}
                </button>
                <button
                  className="text-danger hover:bg-contrast flex items-center gap-1 rounded px-3 py-1 text-sm"
                  onClick={() => removeReference(selected)}
                  title={t('researchLibraryRemoveHelp')}
                  data-localize-tooltip=""
                >
                  <Icon type="trash" size="small" />
                  {t('common:remove')}
                </button>
              </div>
            </div>
          ) : (
            <div className="text-passive-1 flex h-full items-center justify-center text-center text-sm">
              {t('researchLibraryDetailsEmpty')}
            </div>
          )}
        </div>
      </div>
      {children}
    </div>
  )
})

const Detail = ({ label, value }: { label: string; value: string }) => (
  <div>
    <dt className={labelClass}>{label}</dt>
    <dd className="text-text break-words whitespace-pre-wrap">{value}</dd>
  </div>
)

ResearchView.displayName = 'ResearchView'

export default observer(ResearchView)
