import { ButtonType, VaultListingInterface, isClientDisplayableError } from '@standardnotes/snjs'
import { useCallback, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'

import { useApplication } from '@/Components/ApplicationProvider'
import Button from '@/Components/Button/Button'
import Icon from '@/Components/Icon/Icon'
import ModalOverlay from '@/Components/Modal/ModalOverlay'
import ContactInviteModal from '../Invites/ContactInviteModal'
import EditVaultModal from './VaultModal/EditVaultModal'
import { useVault } from '@/Hooks/useVault'
import i18n from '@/Internationalization/i18n'
import { formatBytes } from '@/Utils/StorageQuota'

type Props = {
  vault: VaultListingInterface
}

const VaultItem = ({ vault }: Props) => {
  const application = useApplication()
  const { t } = useTranslation('sharing')

  const canEnableCollaboration = application.hasAccount() && application.featuresController.isEntitledToSharedVaults()

  const [isInviteModalOpen, setIsAddContactModalOpen] = useState(false)
  const closeInviteModal = () => setIsAddContactModalOpen(false)

  const [isVaultModalOpen, setIsVaultModalOpen] = useState(false)
  const closeVaultModal = () => setIsVaultModalOpen(false)

  const { isCurrentUserAdmin, isCurrentUserOwner, isLocked, canShowLockOption, toggleLock, ensureVaultIsUnlocked } =
    useVault(vault)

  const deleteVault = useCallback(async () => {
    const confirm = await application.alerts.confirm(
      i18n.t('sharing:vaultCardDeleteWarning'),
      i18n.t('sharing:vaultCardDeleteConfirm'),
      undefined,
      ButtonType.Danger,
    )

    if (!confirm) {
      return
    }

    const authorized = await application.vaults.authorizeVaultDeletion(vault)

    if (!authorized.getValue()) {
      return
    }

    if (vault.isSharedVaultListing()) {
      const result = await application.sharedVaults.deleteSharedVault(vault)
      if (isClientDisplayableError(result)) {
        const servicePrefix = 'Failed to delete vault '
        if (result.text.startsWith(servicePrefix)) {
          void application.alerts.alert(
            i18n.t('sharing:vaultCardDeleteFailedDetail', { detail: result.text.slice(servicePrefix.length) }),
            result.title,
          )
        } else {
          void application.alerts.showErrorAlert(result)
        }
      }
    } else {
      const success = await application.vaults.deleteVault(vault)
      if (!success) {
        void application.alerts.alert(i18n.t('sharing:vaultCardDeleteFailed'))
      }
    }
  }, [application.alerts, application.sharedVaults, application.vaults, vault])

  const leaveVault = useCallback(async () => {
    if (!vault.isSharedVaultListing()) {
      return
    }

    const confirm = await application.alerts.confirm(
      i18n.t('sharing:vaultCardLeaveWarning'),
      i18n.t('sharing:vaultCardLeaveConfirm'),
      undefined,
      ButtonType.Danger,
    )
    if (!confirm) {
      return
    }

    const response = await application.vaultUsers.leaveSharedVault(vault)
    if (isClientDisplayableError(response)) {
      void application.alerts.alert(i18n.t('sharing:vaultCardLeaveFailed'))
      console.error(response)
    }
  }, [application, vault])

  const convertToSharedVault = useCallback(async () => {
    await application.sharedVaults.convertVaultToSharedVault(vault)
  }, [application.sharedVaults, vault])

  const openEditModal = useCallback(async () => {
    if (!(await ensureVaultIsUnlocked())) {
      return
    }

    setIsVaultModalOpen(true)
  }, [ensureVaultIsUnlocked])

  const openInviteModal = useCallback(async () => {
    if (!(await ensureVaultIsUnlocked())) {
      return
    }

    setIsAddContactModalOpen(true)
  }, [ensureVaultIsUnlocked])

  return (
    <>
      {vault.isSharedVaultListing() && (
        <ModalOverlay isOpen={isInviteModalOpen} close={closeInviteModal}>
          <ContactInviteModal vault={vault} onCloseDialog={closeInviteModal} />
        </ModalOverlay>
      )}

      <EditVaultModal vault={vault} isVaultModalOpen={isVaultModalOpen} closeVaultModal={closeVaultModal} />

      <div className="border-border flex flex-row gap-3.5 rounded-lg border px-3.5 py-2.5 shadow-sm">
        <Icon type={vault.iconString} size="custom" className="mt-2.5 h-5.5 w-5.5 flex-shrink-0" />
        <div className="flex flex-col gap-1.5 py-1.5">
          <bdi className="overflow-hidden text-base font-bold text-ellipsis">{vault.name}</bdi>
          {vault.description && <bdi className="overflow-hidden text-sm text-ellipsis">{vault.description}</bdi>}
          <span className="overflow-hidden text-sm text-ellipsis">
            <Trans
              t={t}
              i18nKey="vaultCardId"
              values={{ id: vault.systemIdentifier }}
              components={{ identifier: <bdi dir="ltr" /> }}
            />
          </span>
          {!!vault.sharing?.fileBytesUsed && (
            <span className="overflow-hidden text-sm text-ellipsis">
              {t('vaultCardStorage', { size: formatBytes(vault.sharing.fileBytesUsed, i18n.resolvedLanguage) })}
            </span>
          )}
          <div className="mt-2 flex w-full flex-wrap gap-3">
            <Button label={t('common:edit')} onClick={openEditModal} />
            {canShowLockOption && (
              <Button label={t(isLocked ? 'vaultCardUnlock' : 'vaultCardLock')} onClick={toggleLock} />
            )}
            {isCurrentUserOwner && <Button colorStyle="danger" label={t('common:delete')} onClick={deleteVault} />}
            {!isCurrentUserOwner && vault.isSharedVaultListing() && (
              <Button label={t('vaultCardLeave')} onClick={leaveVault} />
            )}
            {isCurrentUserAdmin ? (
              vault.isSharedVaultListing() ? (
                <Button colorStyle="info" label={t('vaultCardInvite')} onClick={openInviteModal} />
              ) : canEnableCollaboration ? (
                <Button colorStyle="info" label={t('vaultCardEnableCollaboration')} onClick={convertToSharedVault} />
              ) : null
            ) : null}
          </div>
        </div>
      </div>
    </>
  )
}

export default VaultItem
