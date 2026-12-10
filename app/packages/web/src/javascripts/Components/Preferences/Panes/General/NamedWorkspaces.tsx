import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { WorkspaceStartupService } from '@/Services/WorkspaceStartup/WorkspaceStartupService'
import Button from '@/Components/Button/Button'
import Modal from '@/Components/Modal/Modal'
import ModalOverlay from '@/Components/Modal/ModalOverlay'

export function NamedWorkspaceDialog({ service, close }: { service: WorkspaceStartupService; close: () => void }) {
  const { t } = useTranslation(['editor', 'common'])
  const title = t('workspaceNamed')
  return (
    <ModalOverlay isOpen close={close} aria-label={title}>
      <Modal title={title} close={close} actions={[{ label: t('common:done'), type: 'cancel', onClick: close }]}>
        <div className="p-4">
          <NamedWorkspaces service={service} onOpen={close} />
        </div>
      </Modal>
    </ModalOverlay>
  )
}

export function NamedWorkspaces({ service, onOpen }: { service: WorkspaceStartupService; onOpen?: () => void }) {
  const { t } = useTranslation('editor')
  const [entries, setEntries] = useState(() => service.namedWorkspaces())
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState<{ key: string; count?: number }>()
  const control = 'border-border bg-default text-text rounded border px-2 py-1 text-sm'

  async function restore(id: string) {
    setBusy(true)
    try {
      const result = await service.loadNamedWorkspace(id)
      setFeedback({
        key: result.opened ? (result.skipped ? 'workspaceSkipped' : 'workspaceLoaded') : 'workspaceLoadFailed',
        count: result.skipped,
      })
      if (result.opened && !result.skipped) {
        onOpen?.()
      }
    } catch {
      setFeedback({ key: 'workspaceLoadFailed' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="border-border mt-4 space-y-3 border-t pt-4" aria-label={t('workspaceNamed')}>
      <h3 className="text-sm font-semibold">{t('workspaceNamed')}</h3>
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          if (!service.saveNamedWorkspace(name)) {
            setFeedback({ key: 'workspaceSaveFailed' })
            return
          }
          setName('')
          setEntries(service.namedWorkspaces())
          setFeedback({ key: 'workspaceSaved' })
        }}
      >
        <label className="flex min-w-0 flex-col gap-1 text-sm">
          {t('workspaceName')}
          <input className={control} maxLength={100} value={name} onChange={(event) => setName(event.target.value)} />
        </label>
        <Button type="submit" disabled={!name.trim() || busy}>
          {t('workspaceSaveCurrent')}
        </Button>
      </form>
      {entries.length > 0 && (
        <ul className="space-y-2">
          {entries.map((entry) => (
            <li
              key={entry.id}
              className="border-border flex flex-wrap items-center justify-between gap-2 rounded border p-2"
            >
              <strong className="min-w-0 text-sm break-words">{entry.name}</strong>
              <div className="flex flex-wrap gap-1">
                <Button small disabled={busy} onClick={() => void restore(entry.id)}>
                  {t('workspaceOpen')}
                </Button>
                <Button
                  small
                  disabled={busy}
                  onClick={() => {
                    service.saveNamedWorkspace(entry.name, entry.id)
                    setEntries(service.namedWorkspaces())
                    setFeedback({ key: 'workspaceSaved' })
                  }}
                >
                  {t('workspaceUpdate')}
                </Button>
                <Button
                  small
                  disabled={busy}
                  onClick={() => {
                    service.removeNamedWorkspace(entry.id)
                    setEntries(service.namedWorkspaces())
                    setFeedback({ key: 'workspaceRemoved' })
                  }}
                >
                  {t('workspaceRemove')}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <Button
        small
        disabled={busy || !service.canReopenClosedItem()}
        onClick={async () => {
          setBusy(true)
          try {
            const opened = await service.reopenClosedItem()
            setFeedback({ key: opened ? 'workspaceTabReopened' : 'workspaceTabReopenFailed' })
            if (opened) {
              onOpen?.()
            }
          } catch {
            setFeedback({ key: 'workspaceTabReopenFailed' })
          } finally {
            setBusy(false)
          }
        }}
      >
        {t('workspaceReopenTab')}
      </Button>
      {feedback && (
        <p role="status" className="text-sm">
          {t(feedback.key, { count: feedback.count })}
        </p>
      )}
    </section>
  )
}
