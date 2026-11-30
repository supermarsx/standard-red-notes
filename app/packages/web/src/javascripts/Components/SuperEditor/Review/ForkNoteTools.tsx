import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { SNNote } from '@standardnotes/snjs'
import { useApplication } from '@/Components/ApplicationProvider'
import ToolbarButton from '../Plugins/ToolbarPlugin/ToolbarButton'
import { canForkNote, forkNote, noteForkSource } from './noteFork'
import { ForkManager } from './ForkManager'

export function ForkNoteTools({ note }: { note: SNNote }) {
  const application = useApplication()
  const { t } = useTranslation('editor')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const [managerOpen, setManagerOpen] = useState(false)
  const source = noteForkSource(note)
  async function createFork() {
    if (busy) return
    setBusy(true)
    setError(false)
    try {
      const fork = await forkNote(application, note, (current) => t('forkNoteTitle', { title: current.title }))
      if (!fork) {
        setError(true)
        return
      }
      await application.itemListController.selectItem(fork.uuid, true)
    } catch {
      setError(true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      role="group"
      aria-label={t('forkNoteGroup')}
      className="super-toolbar-group bg-contrast flex shrink-0 flex-col rounded-lg px-1 py-0.5"
    >
      <ToolbarButton
        name={t('forkNote')}
        disabled={busy || !canForkNote(application, note)}
        onSelect={() => void createFork()}
      >
        <span className="px-1 text-xs">{t('forkNote')}</span>
      </ToolbarButton>
      <ToolbarButton name={t('forkManage')} onSelect={() => setManagerOpen(true)}>
        <span className="px-1 text-xs">{t('forkManage')}</span>
      </ToolbarButton>
      {source && application.items.findItem<SNNote>(source) && (
        <ToolbarButton
          name={t('forkNoteOpenSource')}
          onSelect={() => {
            const item = application.items.findItem<SNNote>(source)
            if (item && application.isAuthorizedToRenderItem(item)) {
              void application.itemListController.selectItem(source, true).catch(() => setError(true))
            }
          }}
        >
          <span className="px-1 text-xs">{t('forkNoteOpenSource')}</span>
        </ToolbarButton>
      )}
      {error && (
        <span role="alert" className="text-danger max-w-36 text-xs">
          {t('forkNoteFailed')}
        </span>
      )}
      {managerOpen && <ForkManager key={note.uuid} note={note} close={() => setManagerOpen(false)} />}
    </div>
  )
}
