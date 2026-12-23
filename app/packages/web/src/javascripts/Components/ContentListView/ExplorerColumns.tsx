import { ColumnContext } from './ExplorerColumnOptions'
import type { WebApplication } from '@/Application/WebApplication'
import type { ExplorerColumn } from '@/Controllers/ItemList/explorerSort'
import { getNoteTypeFilterLabel, getNoteTypePickerMetadata, useNoteTypePickerCopy } from '@/Utils/noteTypePickerCopy'
import { NoteType } from '@standardrednotes/features'
import { isNote, SNNote } from '@standardrednotes/snjs'
import { observer } from 'mobx-react-lite'
import { RefObject, useEffect, useContext } from 'react'
import { useTranslation } from 'react-i18next'
import { ListItemTitle } from './ListItemTitle'
import ListItemNotePreviewText from './ListItemNotePreviewText'
import ListItemFlagIcons from './ListItemFlagIcons'
import ListItemConflictIndicator from './ListItemConflictIndicator'
import ListItemVaultInfo from './ListItemVaultInfo'
import type { DisplayableListItemProps } from './Types/DisplayableListItemProps'

function typeLabel(note: SNNote, application: WebApplication, copy: ReturnType<typeof useNoteTypePickerCopy>['copy']) {
  const label = getNoteTypeFilterLabel(
    note.noteType ?? application.componentManager.editorForNote(note)?.noteType ?? NoteType.Plain,
    copy,
  )
  return getNoteTypePickerMetadata(note.editorIdentifier ?? '', { label }, copy).label
}

type HeaderProps = {
  application: WebApplication
  hideTags: boolean
  hideDate: boolean
  scrollRef: RefObject<HTMLDivElement | null>
}

export const ExplorerHeader = observer(function ExplorerHeader({
  application,
  hideTags,
  hideDate,
  scrollRef,
}: HeaderProps) {
  const { t, i18n } = useTranslation('notes')
  const { copy } = useNoteTypePickerCopy()
  const controller = application.itemListController
  const sort = controller.explorerSort
  const columns = useContext(ColumnContext)
  useEffect(() => {
    if (
      sort &&
      sort.column !== 'title' &&
      (!columns[sort.column] ||
        (sort.column === 'tags' && hideTags) ||
        (hideDate && (sort.column === 'created' || sort.column === 'modified')))
    ) {
      controller.setExplorerSort(undefined)
    }
  }, [columns, controller, sort, hideTags, hideDate])
  useEffect(() => () => controller.setExplorerSort(undefined), [controller])
  const change = (column: ExplorerColumn) => {
    const descending = sort?.column === column ? !sort.descending : column === 'modified' || column === 'created'
    controller.setExplorerSort({
      column,
      descending,
      locale: i18n.language,
      value: (item) => {
        switch (column) {
          case 'pinned':
            return Number(!!item.pinned)
          case 'protected':
            return Number(!!item.protected)
          case 'id':
            return item.uuid
          case 'title':
            return item.title
          case 'modified':
            return (item.userModifiedDate ?? item.created_at).getTime()
          case 'created':
            return item.created_at.getTime()
          case 'tags':
            return application
              .getItemTags(item)
              .map((tag) => tag.title)
              .join(', ')
          case 'type':
            return isNote(item) ? typeLabel(item, application, copy) : t('files')
        }
      },
    })
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0
    }
  }
  const heading = (column: ExplorerColumn, label: string) => {
    const active = sort?.column === column
    return (
      <div
        className={'explorer-' + column}
        role="columnheader"
        aria-sort={active ? (sort.descending ? 'descending' : 'ascending') : undefined}
      >
        <button
          type="button"
          className={'hover:text-info flex w-full items-center gap-1 py-1.5 ' + (active ? 'text-info' : '')}
          onClick={() => change(column)}
        >
          <span className="truncate">{label}</span>
          <span aria-hidden="true">{active ? (sort.descending ? '↓' : '↑') : '↕'}</span>
        </button>
      </div>
    )
  }
  return (
    <div className="explorer-head border-border bg-default text-passive-0 shrink-0 border-y text-xs font-medium">
      <div className="explorer-columns" role="row">
        {heading('title', t('title'))}
        {!hideTags && heading('tags', t('navigation:tags'))}
        {columns.type && heading('type', t('noteType'))}
        {!hideDate && columns.modified && heading('modified', t('modified'))}
        {!hideDate && columns.created && heading('created', t('creationDate'))}
        {columns.pinned && heading('pinned', t('pinned', { defaultValue: 'Pinned' }))}
        {columns.protected && heading('protected', t('protected'))}
        {columns.id && heading('id', t('noteId', { defaultValue: 'Note ID' }))}
      </div>
    </div>
  )
})

type CellProps = Pick<
  DisplayableListItemProps<SNNote>,
  'application' | 'item' | 'tags' | 'hideTags' | 'hideDate' | 'hidePreview'
> & { hasFiles: boolean }

export function ExplorerCells({ application, item, tags, hideTags, hideDate, hidePreview, hasFiles }: CellProps) {
  const { copy } = useNoteTypePickerCopy()
  const { t } = useTranslation('notes')
  const columns = useContext(ColumnContext)
  const type = columns.type ? typeLabel(item, application, copy) : undefined
  return (
    <>
      <div className="explorer-title">
        <div className="flex min-w-0 items-center">
          <div className="explorer-name min-w-0" title={item.title}>
            <ListItemTitle item={item} />
          </div>
          {item.protected && <span className="text-passive-0 me-1 text-xs">{t('protected')}</span>}
          <ListItemFlagIcons item={item} hasBorder={false} hasFiles={hasFiles} />
          <ListItemConflictIndicator item={item} />
          <ListItemVaultInfo item={item} className="ms-1" />
        </div>
        <div className="explorer-preview text-passive-0 min-w-0">
          <ListItemNotePreviewText item={item} hidePreview={hidePreview || !columns.preview} />
        </div>
      </div>
      {!hideTags && (
        <div className="explorer-tags flex items-center gap-1" title={tags.map((tag) => tag.title).join(', ')}>
          {tags.slice(0, 2).map((tag) => (
            <span key={tag.uuid} className="bg-passive-4-opacity-variant truncate rounded px-1.5 py-0.5">
              {tag.title}
            </span>
          ))}
          {tags.length > 2 && <span className="text-passive-0">+{tags.length - 2}</span>}
        </div>
      )}
      {columns.type && (
        <span className="explorer-type truncate" title={type}>
          {type}
        </span>
      )}
      {!hideDate && columns.modified && (
        <time
          className="explorer-modified truncate tabular-nums"
          title={(item.userModifiedDate ?? item.created_at).toLocaleString()}
        >
          {item.updatedAtString || t('now')}
        </time>
      )}
      {!hideDate && columns.created && (
        <time className="explorer-created truncate tabular-nums" title={item.created_at.toLocaleString()}>
          {item.createdAtString || t('now')}
        </time>
      )}
      {columns.pinned && <span className="explorer-pinned">{item.pinned ? '✓' : '—'}</span>}
      {columns.protected && <span className="explorer-protected">{item.protected ? '✓' : '—'}</span>}
      {columns.id && (
        <span className="explorer-id truncate font-mono" title={item.uuid}>
          {item.uuid}
        </span>
      )}
    </>
  )
}
