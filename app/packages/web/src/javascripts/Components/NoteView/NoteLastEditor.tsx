import { useApplication } from '../ApplicationProvider'
import { useItemVaultInfo } from '@/Hooks/useItemVaultInfo'
import type { SNNote } from '@standardrednotes/snjs'
import { readNoteChangeAuthor } from './noteChangeAuthor'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

/** Shown with the modification time, including self-edits and unavailable contacts. */
export default function NoteLastEditor({ note, badge = false }: { note: SNNote; badge?: boolean }) {
  const { t } = useTranslation('sharing')
  const application = useApplication()
  const { lastEditedByContact } = useItemVaultInfo(note)
  const recorded = useMemo(() => readNoteChangeAuthor(note), [note])
  if (!note.shared_vault_uuid) {
    return null
  }
  const uuid = recorded?.userUuid ?? (recorded === null ? undefined : note.last_edited_by_uuid)
  const self = application.sessions.getUser()?.uuid
  const contact =
    recorded === null
      ? undefined
      : recorded
        ? application.contacts.findContact(recorded.userUuid)
        : uuid
          ? lastEditedByContact
          : undefined
  const name =
    uuid && uuid === self ? t('account:you') : contact?.name || recorded?.name || t('collabRosterUnknownEditor')
  return (
    <span
      data-note-last-editor=""
      title={t('collabRosterLastEditorTitle')}
      className={
        badge
          ? 'bg-info text-info-contrast inline-flex h-5 max-w-48 items-center truncate rounded px-1 text-[11px]'
          : undefined
      }
    >
      {badge ? t('collabRosterEditedBy', { name }) : ` · ${t('collabRosterBy', { name })}`}
    </span>
  )
}
