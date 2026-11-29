import { useCallback, useEffect, useRef, useState } from 'react'
import {
  isClientDisplayableError,
  type SharedVaultInviteServerHash,
  type SharedVaultListingInterface,
  type SharedVaultUserServerHash,
  type SNNote,
} from '@standardnotes/snjs'
import type { WebApplication } from '@/Application/WebApplication'
import Button from '../Button/Button'
import Modal from '../Modal/Modal'
import ModalOverlay from '../Modal/ModalOverlay'
import ContactInviteModal from '../Preferences/Panes/Vaults/Invites/ContactInviteModal'
import { VaultModalInvites } from '../Preferences/Panes/Vaults/Vaults/VaultModal/VaultModalInvites'
import { VaultModalMembers } from '../Preferences/Panes/Vaults/Vaults/VaultModal/VaultModalMembers'

function sharedVaultForNote(application: WebApplication, note: SNNote): SharedVaultListingInterface | undefined {
  const vault = application.vaults.getItemVault(note)
  return vault?.isSharedVaultListing() ? vault : undefined
}

export default function NoteAccessModal({
  application,
  note,
  close,
}: {
  application: WebApplication
  note: SNNote
  close: () => void
}) {
  const [vault, setVault] = useState(() => sharedVaultForNote(application, note))
  const provisioning = useRef<SharedVaultListingInterface | undefined>(undefined)
  const creating = useRef(false)
  const [busy, setBusy] = useState(false)
  const [inviting, setInviting] = useState(false)
  const [members, setMembers] = useState<SharedVaultUserServerHash[]>([])
  const [invites, setInvites] = useState<SharedVaultInviteServerHash[]>([])
  const [isAdmin, setIsAdmin] = useState(false)
  const [error, setError] = useState<string>()

  const reload = useCallback(async () => {
    if (!vault) {
      return
    }
    try {
      const currentMembers = await application.vaultUsers.getSharedVaultUsersFromServer(vault)
      setMembers(currentMembers ?? [])
      const admin = application.vaultUsers.isCurrentUserSharedVaultAdmin(vault)
      setIsAdmin(admin)
      if (admin) {
        const pending = await application.vaultInvites.getOutboundInvites(vault)
        setInvites(isClientDisplayableError(pending) ? [] : pending)
      }
    } catch {
      setError('Could not load sharing access. Reopen this dialog to try again.')
    }
  }, [application, vault])

  useEffect(() => {
    void reload()
  }, [reload])

  async function enableSharing() {
    if (creating.current) {
      return
    }
    creating.current = true
    setBusy(true)
    setError(undefined)
    try {
      const current = application.items.findItem<SNNote>(note.uuid)
      const owner = application.sessions.getUser()?.uuid
      if (!current || !owner) {
        setError('Sign in and open the note to enable sharing.')
        return
      }
      const existing = sharedVaultForNote(application, current)
      if (existing) {
        setVault(existing)
        return
      }
      if (application.protections.requiresPasscode(current)) {
        setError('Remove PIN protection or move the note out of its protected folder before sharing it.')
        return
      }
      if (
        application.items.getItemLinkedFiles(current).length ||
        application.items.getItemLinkedNotes(current).length ||
        application.items.getUnsortedTagsForItem(current).length
      ) {
        setError(
          'This note has linked files, notes, or tags. Remove those links first, or share the related items together from Vaults.',
        )
        return
      }
      if (!provisioning.current) {
        const created = await application.sharedVaults.createSharedVault({
          name: current.title.trim() || 'Shared note',
          iconString: 'safe-square',
          userInputtedPassword: undefined,
        })
        if (isClientDisplayableError(created) || !created.isSharedVaultListing()) {
          setError('Could not create a shared vault for this note.')
          return
        }
        provisioning.current = created
      }
      const latest = application.items.findItem<SNNote>(note.uuid)
      if (!latest || application.sessions.getUser()?.uuid !== owner || sharedVaultForNote(application, latest)) {
        setError('This note changed while sharing was being set up. Reopen it to check access.')
        return
      }
      const result = await application.vaults.moveItemToVault(provisioning.current, latest)
      if (result.isFailed()) {
        setError('Could not move the note into its shared vault. Choose Enable sharing to retry.')
        return
      }
      setVault(provisioning.current)
    } catch {
      setError('Could not enable sharing. Try again once your connection is available.')
    } finally {
      creating.current = false
      setBusy(false)
    }
  }

  const closeDialog = () => {
    if (!busy) {
      close()
    }
  }
  return (
    <ModalOverlay isOpen close={closeDialog}>
      {inviting && vault ? (
        <ContactInviteModal
          vault={vault}
          defaultPermission="Write"
          allowAdminInvites={false}
          onCloseDialog={() => {
            setInviting(false)
            void reload()
          }}
        />
      ) : (
        <Modal
          title="Manage note access"
          close={closeDialog}
          actions={[{ label: 'Done', type: 'cancel', onClick: closeDialog, disabled: busy }]}
        >
          <div className="space-y-3 p-4">
            {vault ? (
              <>
                <p>
                  Access follows the shared vault <strong>{vault.name}</strong> and applies to its contents.
                </p>
                {isAdmin && <Button label="Invite people" onClick={() => setInviting(true)} />}
                <VaultModalMembers
                  vault={vault}
                  members={members}
                  isCurrentUserAdmin={isAdmin}
                  onChange={() => void reload()}
                />
                {isAdmin && invites.length > 0 && (
                  <VaultModalInvites invites={invites} isAdmin onChange={() => void reload()} />
                )}
              </>
            ) : (
              <>
                <p>
                  Create an encrypted shared vault for this note. You’ll own the vault and can invite trusted contacts
                  to read or edit.
                </p>
                <Button
                  label={busy ? 'Enabling sharing…' : 'Enable sharing'}
                  disabled={busy}
                  onClick={() => void enableSharing()}
                />
              </>
            )}
            {error && <p role="alert">{error}</p>}
          </div>
        </Modal>
      )}
    </ModalOverlay>
  )
}
