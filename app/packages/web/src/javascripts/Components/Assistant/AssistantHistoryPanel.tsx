import { useAssistantCopy } from './useAssistantCopy'
import type { AssistantSyncedChats } from '@/Assistant/assistantSyncedChats'
import { assistantChatTabTitle, assistantTabsByActivity, ChatTab, DEFAULT_TAB_TITLE } from '@/Assistant/chatTabs'
import Icon from '@/Components/Icon/Icon'
import { useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

export const assistantWorkTabIcon = (tab: ChatTab) => {
  return tab.kind === 'research' ? 'notes' : tab.kind === 'deep-research' ? 'search' : 'comment'
}

type Props = {
  tabs: ChatTab[]
  closedTabIds: string[]
  onResume: (id: string) => void
}

/** Titles come only from the active encrypted workspace; transcripts are never loaded for previews. */
export function AssistantHistoryPanel({
  tabs,
  closedTabIds,
  onResume,
  onRename,
  onDelete,
  trashedTabs,
  storageStats,
  onRestore,
  onPurge,
  onEmptyTrash,
}: Props & {
  onRename: (id: string, title: string) => void
  onDelete: (ids: string[]) => Promise<boolean>
  trashedTabs?: ChatTab[]
  storageStats?: Awaited<ReturnType<AssistantSyncedChats['getStorageStats']>>
  onRestore?: (ids: string[]) => Promise<boolean>
  onPurge?: (ids: string[]) => Promise<boolean>
  onEmptyTrash?: () => Promise<boolean>
}) {
  const copy = useAssistantCopy()
  const { i18n } = useTranslation('editor')
  const formatNumber = new Intl.NumberFormat(i18n.resolvedLanguage).format
  const formatPercent = new Intl.NumberFormat(i18n.resolvedLanguage, { style: 'percent' }).format
  const [showTrash, setShowTrash] = useState(false)
  const visibleTabs = useMemo(() => (showTrash ? (trashedTabs ?? []) : tabs), [showTrash, trashedTabs, tabs])
  const [selected, setSelected] = useState<string[]>([])
  const [editing, setEditing] = useState<{ id: string; title: string; originalTitle: string }>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const busyRef = useRef(false)
  const ordered = useMemo(() => assistantTabsByActivity(visibleTabs), [visibleTabs])
  const tabIds = useMemo(() => new Set(visibleTabs.map((tab) => tab.id)), [visibleTabs])
  const selectedIds = selected.filter((id) => tabIds.has(id))
  const selectedSet = new Set(selectedIds)
  const control = 'border-border hover:bg-contrast rounded border px-2 py-1 text-xs disabled:opacity-50'
  const perform = async (ids: string[], action: (ids: string[]) => Promise<boolean>) => {
    if (busyRef.current || !ids.length) {
      return
    }
    busyRef.current = true
    setBusy(true)
    setError(false)
    try {
      if (await action(ids)) {
        setSelected((previous) => previous.filter((id) => !ids.includes(id)))
      }
    } catch {
      setError(true)
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }
  const remove = (ids: string[]) => perform(ids, showTrash ? onPurge! : onDelete)
  return (
    <section aria-label={copy('assistantHistory')} className="flex h-full min-h-0 flex-col overflow-y-auto p-4">
      <h2 className="text-base font-semibold">{copy('assistantHistoryHeading')}</h2>
      {trashedTabs && (
        <div className="mt-2 flex items-center gap-2" role="group" aria-label={copy('assistantHistoryView')}>
          <button
            type="button"
            className={control}
            disabled={busy}
            aria-pressed={!showTrash}
            onClick={() => {
              setShowTrash(false)
              setSelected([])
              setEditing(undefined)
            }}
          >
            {copy('assistantChats')}
          </button>
          <button
            type="button"
            className={control}
            disabled={busy}
            aria-pressed={showTrash}
            onClick={() => {
              setShowTrash(true)
              setSelected([])
              setEditing(undefined)
            }}
          >
            {copy('assistantTrashCount', { count: trashedTabs.length })}
          </button>
        </div>
      )}
      {storageStats && (
        <details className="text-passive-0 mt-2 text-xs">
          <summary className="cursor-pointer">
            {copy('assistantHistoryStorageSummary', {
              active: formatNumber(storageStats.activeChats),
              trashed: formatNumber(storageStats.trashedChats),
              used: formatPercent(storageStats.budgetedSerializedUnits / storageStats.limits.serializedUnits),
            })}
          </summary>
          <p>
            {copy('assistantHistoryStorageLimits', {
              active: formatNumber(storageStats.activeChats),
              chatLimit: formatNumber(storageStats.limits.chats),
              transcriptRecords: formatNumber(storageStats.budgetedWriterRecords),
              recordLimit: formatNumber(storageStats.limits.records),
              writers: formatNumber(storageStats.limits.writersPerChat),
              unitLimit: formatNumber(storageStats.limits.recordUnits),
            })}
          </p>
          <p>
            {copy('assistantHistoryStorageUsage', {
              active: formatNumber(storageStats.budgetedSerializedUnits),
              limit: formatNumber(storageStats.limits.serializedUnits),
              retained: formatNumber(storageStats.serializedUnits),
              trashed: formatNumber(storageStats.trashedSerializedUnits),
              deleted: formatNumber(storageStats.deletedSerializedUnits),
              transcripts: formatNumber(storageStats.writerRecords),
              lifecycle: formatNumber(storageStats.lifecycleRecords),
              deletedChats: formatNumber(storageStats.deletedChats),
              residual: formatNumber(storageStats.deletedResidualRecords),
              unreadable: formatNumber(storageStats.invalidRecords),
            })}
          </p>
          <p>{copy('assistantHistoryStorageHelp', { days: formatNumber(storageStats.trashRetentionDays) })}</p>
        </details>
      )}
      {showTrash && onEmptyTrash && (
        <button
          type="button"
          className={`${control} mt-2 self-start`}
          disabled={busy || (!trashedTabs?.length && !storageStats?.deletedResidualRecords)}
          onClick={() => void perform(['empty-trash'], () => onEmptyTrash())}
        >
          {copy('assistantEmptyTrashAndHistory')}
        </button>
      )}
      <p className="text-passive-0 mt-1 text-xs">{copy('assistantHistoryDescription')}</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          className={control}
          disabled={busy || !visibleTabs.length}
          onClick={() => {
            setSelected(selectedIds.length === visibleTabs.length ? [] : visibleTabs.map((tab) => tab.id))
          }}
        >
          {selectedIds.length === visibleTabs.length && visibleTabs.length > 0
            ? copy('assistantDeselectAll')
            : copy('assistantSelectAll')}
        </button>
        <span className="text-passive-0 text-xs" role="status">
          {copy('assistantSelectedCount', { count: selectedIds.length })}
        </span>
        <button
          type="button"
          className={control}
          disabled={busy || !selectedIds.length}
          onClick={() => void remove(selectedIds)}
        >
          <Icon type="trash" size="small" className="mr-1 inline-block" />
          {busy
            ? copy('assistantWorking')
            : showTrash
              ? copy('assistantDeleteSelectedForever')
              : trashedTabs
                ? copy('assistantTrashSelected')
                : copy('assistantDeleteSelected')}
        </button>
        {showTrash && onRestore && (
          <button
            type="button"
            className={control}
            disabled={busy || !selectedIds.length}
            onClick={() => void perform(selectedIds, onRestore)}
          >
            {copy('assistantRestoreSelected')}
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="text-danger mt-2 text-xs">
          {copy('assistantWorkspaceHistoryActionFailed')}
        </p>
      )}
      <ul className="mt-3 space-y-2">
        {ordered.map((tab) => {
          const title = assistantChatTabTitle(tab, copy)
          return (
            <li key={tab.id} className="border-border flex items-center gap-2 rounded border px-2 py-1">
              <input
                type="checkbox"
                aria-label={copy('assistantSelectChat', { title })}
                checked={selectedSet.has(tab.id)}
                disabled={busy}
                onChange={(event) =>
                  setSelected((previous) => {
                    return event.target.checked ? [...previous, tab.id] : previous.filter((id) => id !== tab.id)
                  })
                }
              />
              {editing?.id === tab.id ? (
                <form
                  className="flex min-w-0 flex-1 flex-wrap items-center gap-2"
                  onSubmit={(event) => {
                    event.preventDefault()
                    if (editing.title !== editing.originalTitle) {
                      onRename(tab.id, editing.title)
                    }
                    setEditing(undefined)
                  }}
                >
                  <input
                    autoFocus
                    aria-label={copy('assistantChatTitle')}
                    className="bg-default text-text border-border min-w-0 flex-1 rounded border px-2 py-1 text-sm"
                    value={editing.title}
                    maxLength={40}
                    disabled={busy}
                    onChange={(event) => setEditing({ ...editing, title: event.target.value })}
                    onKeyDown={(event) => {
                      if (event.key === 'Escape') {
                        setEditing(undefined)
                      }
                    }}
                  />
                  <button type="submit" className={control} disabled={busy}>
                    {copy('assistantSave')}
                  </button>
                  <button type="button" className={control} disabled={busy} onClick={() => setEditing(undefined)}>
                    {copy('assistantCancel')}
                  </button>
                </form>
              ) : (
                <>
                  <button
                    type="button"
                    aria-label={`${showTrash ? copy('assistantRestore') : copy('assistantResume')} ${title}`}
                    onClick={() => (showTrash && onRestore ? void perform([tab.id], onRestore) : onResume(tab.id))}
                    disabled={busy}
                    className="hover:bg-contrast focus-visible:ring-info flex min-w-0 flex-1 items-center gap-2 rounded px-1 py-2 text-left focus-visible:ring-2"
                  >
                    <Icon type={assistantWorkTabIcon(tab)} size="small" className="text-info shrink-0" />
                    <span className="min-w-0 flex-1 truncate text-sm">{title}</span>
                    <span className="text-passive-1 shrink-0 text-xs">
                      {showTrash
                        ? copy('assistantRestore')
                        : closedTabIds.includes(tab.id)
                          ? copy('assistantHidden')
                          : copy('assistantOpen')}
                    </span>
                  </button>
                  {!showTrash && (
                    <button
                      type="button"
                      className={control}
                      disabled={busy}
                      aria-label={copy('assistantRenameChatTitle', { title })}
                      title={copy('assistantRenameChat')}
                      data-localize-tooltip=""
                      onClick={() => setEditing({ id: tab.id, title, originalTitle: title })}
                    >
                      <Icon type="pencil-filled" size="small" />
                    </button>
                  )}
                  <button
                    type="button"
                    className={control}
                    disabled={busy}
                    aria-label={`${showTrash ? copy('assistantDeleteForever') : trashedTabs ? copy('assistantMoveToTrash') : copy('assistantDelete')} ${title}`}
                    title={
                      showTrash
                        ? copy('assistantPermanentlyDeleteChat')
                        : trashedTabs
                          ? copy('assistantTrashChat')
                          : copy('assistantDeleteChat')
                    }
                    data-localize-tooltip=""
                    onClick={() => void remove([tab.id])}
                  >
                    <Icon type="trash" size="small" />
                  </button>
                </>
              )}
            </li>
          )
        })}
      </ul>
      {visibleTabs.length === 0 && (
        <p className="text-passive-0 mt-3 text-sm">
          {showTrash ? copy('assistantEmptyTrash') : copy('assistantNoConversations')}
        </p>
      )}
    </section>
  )
}

export function AssistantRecentChats({
  tabs,
  currentTabId,
  onResume,
  onMenu,
}: Omit<Props, 'closedTabIds'> & {
  currentTabId: string
  onMenu: (position: { clientX: number; clientY: number }, id: string) => void
}) {
  const copy = useAssistantCopy()
  const recent = assistantTabsByActivity(tabs)
    .filter(
      (tab) =>
        tab.id !== currentTabId && (tab.title !== DEFAULT_TAB_TITLE || tab.userRenamed || tab.isDefaultTitle === false),
    )
    .slice(0, 5)
  if (!recent.length) {
    return null
  }
  return (
    <section aria-label={copy('assistantRecentChats')} className="border-border mb-4 border-b pb-3">
      <h3 className="text-passive-0 mb-2 text-xs font-semibold">{copy('assistantRecentChats')}</h3>
      <ul className="space-y-1">
        {recent.map((tab) => {
          const title = assistantChatTabTitle(tab, copy)
          return (
            <li
              key={tab.id}
              className="flex items-center"
              onContextMenu={(event) => {
                event.preventDefault()
                onMenu(event, tab.id)
              }}
              onKeyDown={(event) => {
                if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
                  event.preventDefault()
                  const bounds = event.currentTarget.getBoundingClientRect()
                  onMenu({ clientX: bounds.left, clientY: bounds.bottom }, tab.id)
                }
              }}
            >
              <button
                type="button"
                onClick={() => onResume(tab.id)}
                className="hover:bg-contrast focus-visible:ring-info flex min-w-0 flex-1 items-center gap-2 rounded px-2 py-1.5 text-left focus-visible:ring-2"
              >
                <Icon type="comment" size="small" className="text-passive-1 shrink-0" />
                <span className="truncate text-sm">{title}</span>
              </button>
              <button
                type="button"
                aria-label={copy('assistantChatTitleActions', { title })}
                aria-haspopup="menu"
                className="hover:bg-contrast focus-visible:ring-info shrink-0 rounded p-1.5 focus-visible:ring-2"
                onClick={(event) => {
                  event.stopPropagation()
                  const bounds = event.currentTarget.getBoundingClientRect()
                  onMenu({ clientX: bounds.left, clientY: bounds.bottom }, tab.id)
                }}
              >
                <Icon type="more" size="small" />
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
