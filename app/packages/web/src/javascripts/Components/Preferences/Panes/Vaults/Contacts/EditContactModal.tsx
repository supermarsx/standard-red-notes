import { useTranslation } from 'react-i18next'
import { FunctionComponent, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Modal, { ModalAction } from '@/Components/Modal/Modal'
import ModalOverlay from '@/Components/Modal/ModalOverlay'
import DecoratedInput from '@/Components/Input/DecoratedInput'
import Icon from '@/Components/Icon/Icon'
import StyledTooltip from '@/Components/StyledTooltip/StyledTooltip'
import { useApplication } from '@/Components/ApplicationProvider'
import { ClientDisplayableError, InviteRecord, TrustedContactInterface } from '@standardrednotes/snjs'
import { alertDialog } from '@standardrednotes/ui-services'
import { ToastType } from '@standardrednotes/toast'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'
import i18n from '@/Internationalization/i18n'
import ScanCollaborationIDModal, { isQRScanningSupported } from './ScanCollaborationIDModal'
import ContactDiscovery from './ContactDiscovery'

type Props = {
  fromInvite?: InviteRecord
  editContactUuid?: string
  onCloseDialog: () => void
  onAddContact?: (contact: TrustedContactInterface) => void
}

const EditContactModal: FunctionComponent<Props> = ({ onCloseDialog, fromInvite, onAddContact, editContactUuid }) => {
  const { t } = useTranslation('sharing')
  const application = useApplication()

  const [name, setName] = useState<string>('')
  const [collaborationID, setCollaborationID] = useState<string>('')
  const [editingContact, setEditingContact] = useState<TrustedContactInterface | undefined>(undefined)
  const [isSaving, setIsSaving] = useState(false)
  const [byEmail, setByEmail] = useState(false)
  const saving = useRef(false)

  const [isQRScanAvailable, setIsQRScanAvailable] = useState(false)
  const [isScanModalOpen, setIsScanModalOpen] = useState(false)
  const closeScanModal = useCallback(() => setIsScanModalOpen(false), [])

  useEffect(() => {
    let mounted = true
    isQRScanningSupported()
      .then((supported) => {
        if (mounted) {
          setIsQRScanAvailable(supported)
        }
      })
      .catch(() => undefined)
    return () => {
      mounted = false
    }
  }, [])

  const handleScannedCollaborationID = useCallback((scannedID: string) => {
    setCollaborationID(scannedID)
    setIsScanModalOpen(false)
    addLocalizedToast({ type: ToastType.Success }, () => ({
      message: i18n.t('sharing:collaborationIdScanned'),
    }))
  }, [])

  const handleDialogClose = useCallback(() => {
    onCloseDialog()
  }, [onCloseDialog])

  useEffect(() => {
    if (fromInvite) {
      setCollaborationID(application.contacts.getCollaborationIDFromInvite(fromInvite.invite))
    }
  }, [application.contacts, fromInvite])

  useEffect(() => {
    if (editContactUuid) {
      const contact = application.contacts.findContact(editContactUuid)
      if (!contact) {
        throw new Error(`Contact with uuid ${editContactUuid} not found`)
      }

      setEditingContact(contact)
      setName(contact.name)
      setCollaborationID(application.contacts.getCollaborationIDForTrustedContact(contact))
    }
  }, [application.contacts, application.vaults, editContactUuid])

  const handleSubmit = useCallback(async () => {
    if (saving.current || byEmail || !collaborationID.trim()) {
      return
    }
    saving.current = true
    setIsSaving(true)
    try {
      if (editingContact) {
        await application.contacts.editTrustedContactFromCollaborationID(editingContact, { name, collaborationID })
      } else {
        const contact = await application.contacts.addTrustedContactFromCollaborationID(
          collaborationID.trim(),
          name.trim(),
        )
        if (!contact) {
          void alertDialog({ text: () => i18n.t('sharing:contactCreateFailed') })
          return
        }
        onAddContact?.(contact)
      }
      handleDialogClose()
    } catch (error) {
      let key = editingContact ? 'sharing:contactEditFailed' : 'sharing:contactCreateFailed'
      if (error instanceof ClientDisplayableError && error.text === 'You cannot add yourself as a trusted contact') {
        key = 'sharing:contactCannotAddSelf'
      } else if (
        error instanceof Error &&
        error.message === "Collaboration ID's user uuid does not match contact UUID"
      ) {
        key = 'sharing:contactMismatchedId'
      }
      void alertDialog({ text: () => i18n.t(key) })
    } finally {
      saving.current = false
      setIsSaving(false)
    }
  }, [byEmail, editingContact, application.contacts, name, collaborationID, handleDialogClose, onAddContact])

  const modalActions = useMemo(
    (): ModalAction[] => [
      {
        label: editContactUuid ? t('saveContact') : t('addContact'),
        onClick: handleSubmit,
        type: 'primary',
        hidden: byEmail,
        disabled: isSaving || !collaborationID.trim(),
        mobileSlot: 'right',
      },
      {
        label: t('common:cancel'),
        onClick: handleDialogClose,
        type: 'cancel',
        mobileSlot: 'left',
      },
    ],
    [byEmail, collaborationID, editContactUuid, handleDialogClose, handleSubmit, isSaving, t],
  )

  const focusInput = useCallback((input: HTMLInputElement | null) => {
    if (input) {
      setTimeout(() => {
        input.focus()
      })
    }
  }, [])

  return (
    <Modal
      title={editContactUuid ? t('editContact') : t('addNewContact')}
      close={handleDialogClose}
      actions={modalActions}
    >
      <div className="mb-3 flex w-full flex-col gap-4 px-4.5 pt-4 pb-1.5">
        {!editContactUuid && !fromInvite && (
          <ContactDiscovery
            picker={{
              active: byEmail,
              toggle: () => setByEmail(!byEmail),
              onAdded: (contact) => {
                onAddContact?.(contact)
                handleDialogClose()
              },
            }}
          />
        )}
        {!byEmail && (
          <>
            <label>
              <div className="mb-1">{t('contactName')}</div>
              <DecoratedInput
                id="invite-name-input"
                value={name}
                onChange={(value) => {
                  setName(value)
                }}
                ref={focusInput}
                onEnter={handleSubmit}
              />
            </label>

            {!editingContact?.isMe && (
              <label>
                <div className="mb-1">{t('contactCollaborationIdLabel')}</div>
                <DecoratedInput
                  id="invite-email-input"
                  aria-label={t('contactCollaborationIdLabel')}
                  value={collaborationID}
                  onChange={(value) => {
                    setCollaborationID(value)
                  }}
                  onEnter={handleSubmit}
                  right={
                    isQRScanAvailable
                      ? [
                          <StyledTooltip label={t('scanQr')}>
                            <button
                              type="button"
                              className="text-neutral hover:text-info flex cursor-pointer border-0 bg-transparent p-0"
                              aria-label={t('scanQr')}
                              onClick={() => setIsScanModalOpen(true)}
                            >
                              <Icon type="camera" size="medium" />
                            </button>
                          </StyledTooltip>,
                        ]
                      : undefined
                  }
                />
              </label>
            )}

            {!editContactUuid && (
              <p>
                {t('addContactHelp')} {isQRScanAvailable && t('scanContactHelp')}
              </p>
            )}
          </>
        )}
      </div>
      <ModalOverlay isOpen={isScanModalOpen} close={closeScanModal}>
        <ScanCollaborationIDModal onScan={handleScannedCollaborationID} close={closeScanModal} />
      </ModalOverlay>
    </Modal>
  )
}

export default EditContactModal
