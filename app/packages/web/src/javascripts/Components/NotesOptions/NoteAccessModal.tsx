import { Trans, useTranslation } from 'react-i18next'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  isClientDisplayableError,
  type SharedVaultInviteServerHash,
  type SharedVaultListingInterface,
  type SharedVaultUserServerHash,
  type SNNote,
} from '@standardrednotes/snjs'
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
  const { t } = useTranslation('sharing')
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
      setError('accessLoadFailed')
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
        setError('signInToShare')
        return
      }
      const existing = sharedVaultForNote(application, current)
      if (existing) {
        setVault(existing)
        return
      }
      if (application.protections.requiresPasscode(current)) {
        setError('removePinToShare')
        return
      }
      if (
        application.items.getItemLinkedFiles(current).length ||
        application.items.getItemLinkedNotes(current).length ||
        application.items.getUnsortedTagsForItem(current).length
      ) {
        setError('removeLinksToShare')
        return
      }
      if (!provisioning.current) {
        const created = await application.sharedVaults.createSharedVault({
          name: current.title.trim() || t('sharedNote'),
          iconString: 'safe-square',
          userInputtedPassword: undefined,
        })
        if (isClientDisplayableError(created) || !created.isSharedVaultListing()) {
          setError('createVaultFailed')
          return
        }
        provisioning.current = created
      }
      const latest = application.items.findItem<SNNote>(note.uuid)
      if (!latest || application.sessions.getUser()?.uuid !== owner || sharedVaultForNote(application, latest)) {
        setError('noteChangedWhileSharing')
        return
      }
      const result = await application.vaults.moveItemToVault(provisioning.current, latest)
      if (result.isFailed()) {
        setError('moveToSharedVaultFailed')
        return
      }
      setVault(provisioning.current)
    } catch {
      setError('enableSharingFailed')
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
          title={t('manageNoteAccess')}
          close={closeDialog}
          actions={[{ label: t('common:done'), type: 'cancel', onClick: closeDialog, disabled: busy }]}
        >
          <div className="space-y-3 p-4">
            {vault ? (
              <>
                <p>
                  <Trans
                    t={t}
                    i18nKey="accessVaultDescription"
                    values={{ name: vault.name }}
                    components={{ strong: <strong /> }}
                  />
                </p>
                {isAdmin && <Button label={t('invitePeople')} onClick={() => setInviting(true)} />}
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
                <p>{t('createVaultForNote')}</p>
                <Button
                  label={busy ? t('enablingSharing') : t('enableSharing')}
                  disabled={busy}
                  onClick={() => void enableSharing()}
                />
              </>
            )}
            {error && <p role="alert">{t(error)}</p>}
          </div>
        </Modal>
      )}
    </ModalOverlay>
  )
}
