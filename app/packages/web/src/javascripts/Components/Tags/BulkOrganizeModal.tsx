import { observer } from 'mobx-react-lite'
import { useCallback, useMemo, useState } from 'react'
import { confirmDialog } from '@standardrednotes/ui-services'
import { useTranslation } from 'react-i18next'
import Modal, { ModalAction } from '@/Components/Modal/Modal'
import ModalOverlay from '@/Components/Modal/ModalOverlay'
import Icon from '@/Components/Icon/Icon'
import { useApplication } from '../ApplicationProvider'

type Tab = 'folders' | 'tags'

type Props = {
  isOpen: boolean
  close: () => void
}

const BulkOrganizeModal = ({ isOpen, close }: Props) => {
  const application = useApplication()
  const navigationController = application.navigationController
  const { t, i18n } = useTranslation(['notes', 'navigation', 'common', 'settings', 'sharing'])
  const locale = i18n.resolvedLanguage ?? i18n.language
  const numbers = useMemo(() => new Intl.NumberFormat(locale), [locale])

  const [tab, setTab] = useState<Tab>('folders')
  const [filter, setFilter] = useState('')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [editingUuid, setEditingUuid] = useState<string | undefined>(undefined)
  const [editingValue, setEditingValue] = useState('')

  const switchTab = useCallback((nextTab: Tab) => {
    setTab(nextTab)
    setSelected(new Set())
    setFilter('')
    setEditingUuid(undefined)
  }, [])

  const folders = navigationController.folders
  const tags = navigationController.tags

  const folderTitleByUuid = useMemo(() => {
    const map = new Map<string, string>()
    folders.forEach((folder) => map.set(folder.uuid, folder.title))
    return map
  }, [folders])

  type Row = {
    uuid: string
    title: string
    parentUuid: string | undefined
    parentTitle: string
    noteCount: number
    /** The row's own hidden flag — what its toggle writes. */
    hidden: boolean
    /** Hidden only because something above it is: the row's own flag is still "shown". */
    hiddenByAncestor: boolean
  }

  /**
   * Standard Red Notes: this modal is the PERMANENT reveal path for hidden folders and tags.
   *
   * It reads `navigationController.folders` / `.tags`, which are the complete sets — the
   * hidden rule is applied by the sidebar's own getters, never by trimming these. That is
   * deliberate and load-bearing: hiding a row is only a safe thing to offer if there is a
   * place that always lists it, whatever the sidebar's reveal toggle happens to be set to.
   * Nothing a user hides can become unreachable from here.
   */
  // Read observable count snapshots on every render; memoizing by folder/tag
  // object identity would retain old counts after note-only deletions.
  const rows: Row[] = (() => {
    if (tab === 'folders') {
      return folders.map((folder) => ({
        uuid: folder.uuid,
        title: folder.title,
        parentUuid: folder.parentId,
        parentTitle: folder.parentId ? (folderTitleByUuid.get(folder.parentId) ?? '') : '',
        noteCount: navigationController.getFolderNotesCount(folder),
        hidden: navigationController.isFolderHidden(folder),
        hiddenByAncestor:
          navigationController.isFolderInHiddenSubtree(folder) && !navigationController.isFolderHidden(folder),
      }))
    }
    return tags.map((tag) => {
      const parent = navigationController.getTagParentForDisplay(tag)
      return {
        uuid: tag.uuid,
        title: tag.title,
        parentUuid: parent?.uuid,
        parentTitle: parent?.title ?? '',
        noteCount: navigationController.getNotesCount(tag),
        hidden: navigationController.isTagHidden(tag),
        hiddenByAncestor: navigationController.isTagInHiddenSubtree(tag) && !navigationController.isTagHidden(tag),
      }
    })
  })()

  const setRowsHidden = useCallback(
    async (uuids: string[], hidden: boolean) => {
      if (uuids.length === 0) {
        return
      }
      if (tab === 'folders') {
        await navigationController.bulkSetFoldersHidden(
          folders.filter((folder) => uuids.includes(folder.uuid)),
          hidden,
        )
      } else {
        await navigationController.bulkSetTagsHidden(
          tags.filter((tag) => uuids.includes(tag.uuid)),
          hidden,
        )
      }
    },
    [tab, folders, tags, navigationController],
  )

  const visibleRows = useMemo(() => {
    const query = filter.trim().toLowerCase()
    if (query.length === 0) {
      return rows
    }
    return rows.filter((row) => row.title.toLowerCase().includes(query))
  }, [rows, filter])

  const allVisibleSelected = visibleRows.length > 0 && visibleRows.every((row) => selected.has(row.uuid))

  const toggleRow = useCallback((uuid: string) => {
    setSelected((previous) => {
      const next = new Set(previous)
      if (next.has(uuid)) {
        next.delete(uuid)
      } else {
        next.add(uuid)
      }
      return next
    })
  }, [])

  const toggleSelectAllVisible = useCallback(() => {
    setSelected((previous) => {
      const next = new Set(previous)
      const everySelected = visibleRows.length > 0 && visibleRows.every((row) => next.has(row.uuid))
      if (everySelected) {
        visibleRows.forEach((row) => next.delete(row.uuid))
      } else {
        visibleRows.forEach((row) => next.add(row.uuid))
      }
      return next
    })
  }, [visibleRows])

  const selectDuplicates = useCallback(() => {
    const seen = new Set<string>()
    const duplicates = new Set<string>()
    rows.forEach((row) => {
      const key = `${(row.parentUuid ?? '').toLowerCase()}::${row.title.trim().toLowerCase()}`
      if (seen.has(key)) {
        duplicates.add(row.uuid)
      } else {
        seen.add(key)
      }
    })
    setSelected(duplicates)
  }, [rows])

  const beginEdit = useCallback((row: Row) => {
    setEditingUuid(row.uuid)
    setEditingValue(row.title)
  }, [])

  const commitEdit = useCallback(
    async (uuid: string) => {
      const newTitle = editingValue
      setEditingUuid(undefined)
      if (tab === 'folders') {
        const folder = folders.find((candidate) => candidate.uuid === uuid)
        if (folder) {
          await navigationController.renameFolder(folder, newTitle)
        }
      } else {
        const tag = tags.find((candidate) => candidate.uuid === uuid)
        if (tag) {
          await navigationController.save(tag, newTitle.trim())
        }
      }
    },
    [editingValue, tab, folders, tags, navigationController],
  )

  const deleteSingle = useCallback(
    async (uuid: string) => {
      const confirmed = await confirmDialog({
        title: () => i18n.t('notes:bulkOrganizeDeleteItem'),
        text: () => i18n.t('notes:bulkOrganizeDeleteItemConfirm'),
        confirmButtonStyle: 'danger',
      })
      if (!confirmed) {
        return
      }
      if (tab === 'folders') {
        const folder = folders.find((candidate) => candidate.uuid === uuid)
        if (folder) {
          await navigationController.bulkDeleteFolders([folder])
        }
      } else {
        const tag = tags.find((candidate) => candidate.uuid === uuid)
        if (tag) {
          await navigationController.bulkDeleteTags([tag])
        }
      }
      setSelected((previous) => {
        const next = new Set(previous)
        next.delete(uuid)
        return next
      })
    },
    [tab, folders, tags, navigationController, i18n],
  )

  const deleteSelected = useCallback(async () => {
    const count = selected.size
    if (count === 0) {
      return
    }
    const confirmed = await confirmDialog({
      title: () => i18n.t('notes:bulkOrganizeDeleteSelected'),
      text: () => i18n.t('notes:bulkOrganizeDeleteSelectedConfirm', { count }),
      confirmButtonStyle: 'danger',
    })
    if (!confirmed) {
      return
    }
    if (tab === 'folders') {
      const targets = folders.filter((folder) => selected.has(folder.uuid))
      await navigationController.bulkDeleteFolders(targets)
    } else {
      const targets = tags.filter((tag) => selected.has(tag.uuid))
      await navigationController.bulkDeleteTags(targets)
    }
    setSelected(new Set())
  }, [selected, tab, folders, tags, navigationController, i18n])

  const moveSelected = useCallback(
    async (parentUuid: string | undefined) => {
      const uuids = selected
      if (uuids.size === 0) {
        return
      }
      if (tab === 'folders') {
        const targets = folders.filter((folder) => uuids.has(folder.uuid))
        await navigationController.bulkMoveFolders(targets, parentUuid)
      } else {
        const targets = tags.filter((tag) => uuids.has(tag.uuid))
        await navigationController.bulkMoveTags(targets, parentUuid)
      }
      setSelected(new Set())
    },
    [selected, tab, folders, tags, navigationController],
  )

  const moveOptions = useMemo(() => {
    const source: { uuid: string; title: string }[] =
      tab === 'folders'
        ? folders.map((folder) => ({ uuid: folder.uuid, title: folder.title }))
        : tags.map((tag) => ({ uuid: tag.uuid, title: tag.title }))
    return source.filter((option) => !selected.has(option.uuid))
  }, [tab, folders, tags, selected])

  const actions: ModalAction[] = useMemo(
    () => [
      {
        label: t('common:done'),
        type: 'cancel',
        onClick: close,
        mobileSlot: 'left',
      },
    ],
    [close, t],
  )

  const selectedCount = selected.size
  const modalTitle = t('settings:organizeFoldersTopics')

  return (
    <ModalOverlay isOpen={isOpen} close={close} aria-label={modalTitle}>
      <Modal title={modalTitle} close={close} actions={actions} className="flex flex-col">
        <div className="flex flex-col px-4 py-3">
          <div className="mb-3 flex items-center gap-2">
            <button
              type="button"
              aria-pressed={tab === 'folders'}
              className={`rounded px-3 py-1.5 text-sm font-semibold ${
                tab === 'folders' ? 'bg-info text-info-contrast' : 'bg-default text-text'
              }`}
              onClick={() => switchTab('folders')}
            >
              {t('navigation:folders')}
            </button>
            <button
              type="button"
              aria-pressed={tab === 'tags'}
              className={`rounded px-3 py-1.5 text-sm font-semibold ${
                tab === 'tags' ? 'bg-info text-info-contrast' : 'bg-default text-text'
              }`}
              onClick={() => switchTab('tags')}
            >
              {t('navigation:tags')}
            </button>
          </div>

          <div className="mb-3 flex flex-wrap items-center gap-2">
            <input
              className="border-border bg-default text-text min-w-0 flex-grow rounded border px-3 py-1.5 text-sm"
              aria-label={t('bulkOrganizeFilter')}
              placeholder={t('bulkOrganizeFilterPlaceholder')}
              dir="auto"
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
            />
            <button
              type="button"
              className="border-border bg-default text-text hover:bg-contrast rounded border px-3 py-1.5 text-sm whitespace-nowrap"
              onClick={selectDuplicates}
            >
              {t('bulkOrganizeSelectDuplicates')}
            </button>
          </div>

          <p className="text-passive-0 mb-3 text-xs">{t('bulkOrganizeVisibilityHelp')}</p>

          {selectedCount > 0 && (
            <div className="bg-contrast mb-3 flex flex-wrap items-center gap-3 rounded px-3 py-2">
              <span className="text-sm font-semibold">{t('bulkOrganizeSelected', { count: selectedCount })}</span>
              <label className="flex items-center gap-1 text-sm">
                {t('bulkOrganizeMoveTo')}
                <select
                  className="border-border bg-default text-text rounded border px-2 py-1 text-sm"
                  value=""
                  onChange={(event) => {
                    const value = event.target.value
                    void moveSelected(value === '' ? undefined : value)
                    event.target.value = ''
                  }}
                >
                  <option value="__placeholder__" disabled>
                    {t('bulkOrganizeMovePlaceholder')}
                  </option>
                  <option value="">{t('bulkOrganizeRoot')}</option>
                  {moveOptions.map((option) => (
                    <option key={option.uuid} value={option.uuid}>
                      {option.title}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                className="border-border bg-default text-text hover:bg-contrast rounded border px-3 py-1 text-sm whitespace-nowrap"
                onClick={() => void setRowsHidden(Array.from(selected), true)}
              >
                {t('hideFromSidebar')}
              </button>
              <button
                type="button"
                className="border-border bg-default text-text hover:bg-contrast rounded border px-3 py-1 text-sm whitespace-nowrap"
                onClick={() => void setRowsHidden(Array.from(selected), false)}
              >
                {t('showInSidebar')}
              </button>
              <button
                type="button"
                className="bg-danger text-danger-contrast rounded px-3 py-1 text-sm font-semibold"
                onClick={() => void deleteSelected()}
              >
                {t('bulkOrganizeDeleteSelected')}
              </button>
            </div>
          )}
        </div>

        <div className="min-h-0 flex-grow overflow-y-auto px-4 pb-4">
          {/*
           * Column sizing here is deliberate, and was decided by measuring the rendered
           * boxes in headless Chrome rather than by reading the markup.
           *
           * The layout stays on the browser's automatic table algorithm. Under that
           * algorithm a declared column width is only a hint: the Notes column used to
           * ask for four rem and render 59.67px, and Sidebar used to ask for eight rem
           * and render 116.72px, as soon as a long title wanted the room. What the
           * algorithm does honour is each column's minimum content width, as a floor —
           * and that floor counts the cell's own horizontal padding. So padding those
           * two cells is what guarantees the note count can never sit flush against the
           * toggle again, whatever the titles are. With no horizontal padding at all,
           * which is how this started, the measured clearance between the digits and the
           * toggle's edge was 0.00px in every case, and the two header labels touched.
           *
           * The pre-apportioned alternative was measured and rejected: it hands Title
           * and Parent an equal share of whatever is left regardless of need, which in
           * the full-width mobile modal leaves both of them unusably narrow.
           *
           * Title and Parent are the columns that absorb the remaining width, so they
           * are the ones that wrap, and they may break inside a word. That keeps one
           * enormous unbroken title from dragging the whole table past the modal — one
           * did, to 1740px inside a 638px scrolling area — and from stealing the room
           * the two right-hand columns need.
           */}
          <table className="w-full text-start text-sm">
            <thead>
              <tr className="border-border text-passive-0 border-b">
                <th className="w-8 px-2 py-2">
                  <input
                    type="checkbox"
                    aria-label={t('bulkOrganizeSelectAllVisible')}
                    checked={allVisibleSelected}
                    onChange={toggleSelectAllVisible}
                  />
                </th>
                <th className="px-2 py-2">{t('title')}</th>
                <th className="px-2 py-2">{t('bulkOrganizeParent')}</th>
                <th className="px-3 py-2 text-end whitespace-nowrap">{t('navigation:notes')}</th>
                <th className="px-3 py-2 whitespace-nowrap">{t('bulkOrganizeSidebar')}</th>
                <th className="w-10 px-2 py-2">
                  <span className="sr-only">{t('bulkOrganizeActions')}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {visibleRows.map((row) => {
                const title = row.title || t('sharing:untitled')
                return (
                  <tr key={row.uuid} className="border-border border-b">
                    <td className="w-8 px-2 py-2">
                      <input
                        type="checkbox"
                        aria-label={t('bulkOrganizeSelectItem', { title })}
                        checked={selected.has(row.uuid)}
                        onChange={() => toggleRow(row.uuid)}
                      />
                    </td>
                    <td className="px-2 py-2 wrap-anywhere">
                      {editingUuid === row.uuid ? (
                        <input
                          autoFocus
                          aria-label={t('bulkOrganizeRenameItem', { title })}
                          dir="auto"
                          className="border-border bg-default text-text w-full rounded border px-2 py-1 text-sm"
                          value={editingValue}
                          onChange={(event) => setEditingValue(event.target.value)}
                          onBlur={() => void commitEdit(row.uuid)}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter') {
                              void commitEdit(row.uuid)
                            } else if (event.key === 'Escape') {
                              setEditingUuid(undefined)
                            }
                          }}
                        />
                      ) : (
                        <button
                          type="button"
                          aria-label={t('bulkOrganizeRenameItem', { title })}
                          className="text-text cursor-text text-start hover:underline"
                          onClick={() => beginEdit(row)}
                        >
                          <bdi>{title}</bdi>
                        </button>
                      )}
                    </td>
                    <td className="text-passive-0 px-2 py-2 wrap-anywhere">
                      <bdi>{row.parentTitle || '—'}</bdi>
                    </td>
                    <td className="text-passive-0 px-3 py-2 text-end whitespace-nowrap">
                      {numbers.format(row.noteCount)}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      <button
                        type="button"
                        className="border-border bg-default text-text hover:bg-contrast rounded border px-2 py-1 text-xs whitespace-nowrap"
                        aria-pressed={row.hidden}
                        title={t(row.hidden ? 'bulkOrganizeHiddenTooltip' : 'bulkOrganizeShownTooltip')}
                        onClick={() => void setRowsHidden([row.uuid], !row.hidden)}
                      >
                        {t(row.hidden ? 'bulkOrganizeHidden' : 'bulkOrganizeShown')}
                      </button>
                      {row.hiddenByAncestor && (
                        <div className="text-passive-0 mt-1 text-xs">{t('bulkOrganizeParentHidden')}</div>
                      )}
                    </td>
                    <td className="w-10 px-2 py-2">
                      <button
                        type="button"
                        aria-label={t('bulkOrganizeDeleteItemLabel', { title })}
                        title={t('common:delete')}
                        className="text-danger flex items-center"
                        onClick={() => void deleteSingle(row.uuid)}
                      >
                        <Icon type="trash-filled" />
                      </button>
                    </td>
                  </tr>
                )
              })}
              {visibleRows.length === 0 && (
                <tr>
                  <td colSpan={6} className="text-passive-0 px-2 py-6 text-center">
                    {t(tab === 'folders' ? 'bulkOrganizeNoFolders' : 'bulkOrganizeNoTopics')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Modal>
    </ModalOverlay>
  )
}

export default observer(BulkOrganizeModal)
