import { useTranslation } from 'react-i18next'
import { FunctionComponent, useCallback, useEffect, useMemo, useState } from 'react'
import Modal, { ModalAction } from '@/Components/Modal/Modal'
import { useApplication } from '@/Components/ApplicationProvider'
import {
  SharedVaultListingInterface,
  TrustedContactInterface,
  SharedVaultUserPermission,
  classNames,
} from '@standardrednotes/snjs'
import Spinner from '@/Components/Spinner/Spinner'
import Dropdown from '@/Components/Dropdown/Dropdown'
import i18n from '@/Internationalization/i18n'
import { alertDialog } from '@standardrednotes/ui-services'
import { describeContactInviteFailures, sendContactInvites } from './SendContactInvites'
import EditContactModal from '../Contacts/EditContactModal'
import Button from '@/Components/Button/Button'

type Props = {
  vault: SharedVaultListingInterface
  onCloseDialog: () => void
  defaultPermission?: 'Read' | 'Write'
  allowAdminInvites?: boolean
}

type SelectedContact = {
  uuid: string
  permission: keyof typeof SharedVaultUserPermission.PERMISSIONS
}

const ContactInviteModal: FunctionComponent<Props> = ({
  vault,
  onCloseDialog,
  defaultPermission = 'Read',
  allowAdminInvites = true,
}) => {
  const { t } = useTranslation('sharing')
  const application = useApplication()

  const [selectedContacts, setSelectedContacts] = useState<SelectedContact[]>([])
  const [isLoadingContacts, setIsLoadingContacts] = useState(false)
  const [loadFailed, setLoadFailed] = useState(false)
  const [contacts, setContacts] = useState<TrustedContactInterface[]>([])
  const [isInvitingContacts, setIsInvitingContacts] = useState(false)
  const [addingContact, setAddingContact] = useState(false)
  const [contactsRevision, setContactsRevision] = useState(0)

  useEffect(() => {
    let active = true
    const loadContacts = async () => {
      setIsLoadingContacts(true)
      const available = await application.vaultInvites.getInvitableContactsForSharedVault(vault).catch(() => undefined)
      if (!active) {
        return
      }
      setLoadFailed(!available)
      const contacts = available ?? []
      setContacts(contacts)
      setSelectedContacts((selected) =>
        selected.filter((item) => contacts.some((contact) => contact.uuid === item.uuid)),
      )
      setIsLoadingContacts(false)
    }
    void loadContacts()
    return () => {
      active = false
    }
  }, [application.vaultInvites, vault, contactsRevision])

  const handleDialogClose = useCallback(() => {
    onCloseDialog()
  }, [onCloseDialog])

  const inviteSelectedContacts = useCallback(async () => {
    setIsInvitingContacts(true)

    let result
    try {
      result = await sendContactInvites({
        vault,
        contacts,
        selectedContacts: selectedContacts.map((selectedContact) => ({
          uuid: selectedContact.uuid,
          permission: SharedVaultUserPermission.PERMISSIONS[selectedContact.permission],
        })),
        invite: (sharedVault, contact, permission) =>
          application.vaultInvites.inviteContactToSharedVault(sharedVault, contact, permission),
      })
    } finally {
      setIsInvitingContacts(false)
    }

    if (result.failures.length > 0) {
      // Keep the modal open so the failure is actionable, and drop the contacts that did go out
      // so retrying the rest cannot re-invite them.
      setSelectedContacts((selectedContacts) =>
        selectedContacts.filter((selectedContact) => !result.sentContactUuids.includes(selectedContact.uuid)),
      )
      void alertDialog({
        text: () => describeContactInviteFailures(result),
        title: () => i18n.t('sharing:inviteFailed'),
      })
      return
    }

    handleDialogClose()
  }, [handleDialogClose, selectedContacts, contacts, application.vaultInvites, vault])

  const toggleContact = useCallback(
    (contact: TrustedContactInterface) => {
      const contactWithPermission: SelectedContact = {
        uuid: contact.uuid,
        permission: defaultPermission,
      }
      setSelectedContacts((selectedContacts) => {
        if (selectedContacts.find((c) => c.uuid === contact.uuid)) {
          return selectedContacts.filter((selectedContact) => selectedContact.uuid !== contact.uuid)
        } else {
          return [...selectedContacts, contactWithPermission]
        }
      })
    },
    [defaultPermission],
  )

  const modalActions = useMemo(
    (): ModalAction[] => [
      {
        label: isInvitingContacts ? (
          <Spinner contrast className="h-5 w-5" label={t('vaultInviteSending')} />
        ) : (
          t('inviteSelected')
        ),
        onClick: inviteSelectedContacts,
        type: 'primary',
        mobileSlot: 'right',
        disabled: isInvitingContacts || isLoadingContacts || !selectedContacts.length,
        hidden: contacts.length === 0,
      },
      {
        label: t('common:cancel'),
        onClick: handleDialogClose,
        type: 'cancel',
        mobileSlot: 'left',
      },
    ],
    [
      contacts.length,
      handleDialogClose,
      inviteSelectedContacts,
      isInvitingContacts,
      isLoadingContacts,
      selectedContacts.length,
      t,
    ],
  )

  if (addingContact) {
    return (
      <EditContactModal
        onCloseDialog={() => setAddingContact(false)}
        onAddContact={() => setContactsRevision((revision) => revision + 1)}
      />
    )
  }

  return (
    <Modal title={t('invitePeople')} close={handleDialogClose} actions={modalActions}>
      <div className={classNames('flex w-full flex-col gap-3 px-4.5 py-4', isLoadingContacts && 'items-center')}>
        {!isLoadingContacts && contacts.length > 0 && (
          <div className="bg-warning-faded border-warning text-warning rounded border border-solid p-3">
            <div className="text-base font-semibold">{t('inviteNoticeTitle')}</div>
            <div className="mt-1 text-sm">{t('inviteNotice')}</div>
          </div>
        )}
        {isLoadingContacts ? (
          <Spinner className="h-5 w-5" label={t('notes:loading')} />
        ) : loadFailed ? (
          <div role="alert">{t('accessLoadFailed')}</div>
        ) : contacts.length > 0 ? (
          contacts.map((contact) => {
            const selectedContact = selectedContacts.find((c) => c.uuid === contact.uuid)
            const isSelected = !!selectedContact

            return (
              <div
                className={classNames('grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5', isSelected && 'py-0.5')}
                key={contact.uuid}
              >
                <input
                  id={contact.uuid}
                  className="accent-info h-4 w-4 self-center"
                  type="checkbox"
                  checked={isSelected}
                  onChange={() => toggleContact(contact)}
                />
                <label htmlFor={contact.uuid} className="col-start-2">
                  <div className="text-sm font-semibold">
                    <bdi>{contact.name}</bdi>
                  </div>
                  <div className="opacity-90">
                    <bdi dir="ltr">{contact.contactUuid}</bdi>
                  </div>
                </label>
                {isSelected && (
                  <Dropdown
                    showLabel
                    label={t('permissionLabel')}
                    classNameOverride={{
                      wrapper: 'col-start-2',
                    }}
                    items={Object.keys(SharedVaultUserPermission.PERMISSIONS)
                      .filter((key) => allowAdminInvites || key !== 'Admin')
                      .map((key) => ({
                        label: t(`permission_${key.toLowerCase()}`, { defaultValue: t('permission_unknown') }),
                        value: key,
                      }))}
                    value={selectedContact.permission}
                    onChange={(value) => {
                      setSelectedContacts((selectedContacts) =>
                        selectedContacts.map((c) => {
                          if (c.uuid === contact.uuid) {
                            return {
                              ...c,
                              permission: value as keyof typeof SharedVaultUserPermission.PERMISSIONS,
                            }
                          } else {
                            return c
                          }
                        }),
                      )
                    }}
                  />
                )}
              </div>
            )
          })
        ) : (
          <div className="text-sm">{t('noInvitableContacts')}</div>
        )}
        <Button
          label={t('addNewContact')}
          disabled={isLoadingContacts || isInvitingContacts}
          onClick={() => setAddingContact(true)}
        />
      </div>
    </Modal>
  )
}

export default ContactInviteModal
