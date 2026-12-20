import { useTranslation } from 'react-i18next'
import { useApplication } from '@/Components/ApplicationProvider'
import Modal, { ModalAction } from '@/Components/Modal/Modal'
import Spinner from '@/Components/Spinner/Spinner'
import { SharedVaultUserServerHash, VaultListingInterface } from '@standardrednotes/snjs'
import { useCallback, useMemo, useState } from 'react'

const DesignateSurvivorModal = ({
  vault,
  members,
  closeModal,
}: {
  vault: VaultListingInterface
  members: SharedVaultUserServerHash[]
  closeModal: () => void
}) => {
  const { t } = useTranslation(['sharing', 'settings'])
  const application = useApplication()
  const [selectedSurvivor, setSelectedSurvivor] = useState<SharedVaultUserServerHash | null>(null)
  const [isDesignating, setIsDesignating] = useState(false)
  const [failedStep, setFailedStep] = useState<'designate' | 'sync'>()

  const designateSelectedSurvivor = useCallback(async () => {
    if (!selectedSurvivor) {
      return
    }

    if (!vault.isSharedVaultListing()) {
      return
    }

    let syncing = failedStep === 'sync'
    try {
      setIsDesignating(true)
      setFailedStep(undefined)
      if (!syncing) {
        const result = await application.vaultUsers.designateSurvivor(vault, selectedSurvivor.user_uuid)
        if (result.isFailed()) {
          setFailedStep('designate')
          return
        }
      }
      syncing = true
      await application.sync.sync()
      closeModal()
    } catch (error) {
      console.error(error)
      setFailedStep(syncing ? 'sync' : 'designate')
    } finally {
      setIsDesignating(false)
    }
  }, [application.sync, application.vaultUsers, closeModal, failedStep, selectedSurvivor, vault])

  const modalActions = useMemo(
    (): ModalAction[] => [
      {
        label: isDesignating ? (
          <span aria-label={t('common:loading')} role="status">
            <Spinner contrast className="h-5 w-5" />
          </span>
        ) : (
          t(failedStep === 'sync' ? 'settings:syncDiagRetry' : 'designateSurvivor')
        ),
        onClick: designateSelectedSurvivor,
        type: 'primary',
        mobileSlot: 'right',
        disabled: !selectedSurvivor || isDesignating,
        hidden: members.length === 0,
      },
      {
        label: t('common:cancel'),
        onClick: closeModal,
        type: 'cancel',
        mobileSlot: 'left',
      },
    ],
    [closeModal, designateSelectedSurvivor, failedStep, isDesignating, members.length, selectedSurvivor, t],
  )

  return (
    <Modal title={t('designateSurvivor')} close={closeModal} actions={modalActions} className="px-4.5 py-4">
      <div className="flex flex-col gap-3">
        {members.map((member) => {
          const isSelected = selectedSurvivor?.uuid === member.uuid
          const contact = application.contacts.findContactForServerUser(member)
          if (!contact) {
            return null
          }
          const isOwner = application.vaultUsers.isVaultUserOwner(member)
          if (isOwner) {
            return null
          }
          return (
            <label className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5" key={member.uuid}>
              <input
                className="accent-info h-4 w-4 self-center"
                type="radio"
                name="survivor"
                checked={isSelected}
                disabled={isDesignating || failedStep === 'sync'}
                onChange={() => {
                  setSelectedSurvivor(member)
                  setFailedStep(undefined)
                }}
              />
              <bdi className="col-start-2 text-sm font-semibold">{contact.name}</bdi>
              <bdi className="col-start-2 opacity-90">{contact.contactUuid}</bdi>
            </label>
          )
        })}
        {failedStep && (
          <p role="alert" className="text-danger text-sm">
            {t(failedStep === 'sync' ? 'designateSurvivorSyncFailed' : 'designateSurvivorFailed')}
          </p>
        )}
      </div>
    </Modal>
  )
}

export default DesignateSurvivorModal
