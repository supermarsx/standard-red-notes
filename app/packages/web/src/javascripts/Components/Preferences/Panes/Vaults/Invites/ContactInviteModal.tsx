import { FunctionComponent, useCallback, useEffect, useMemo, useState } from 'react'
import Modal, { ModalAction } from '@/Components/Modal/Modal'
import { useApplication } from '@/Components/ApplicationProvider'
import {
  SharedVaultListingInterface,
  TrustedContactInterface,
  SharedVaultUserPermission,
  classNames,
} from '@standardnotes/snjs'
import Spinner from '@/Components/Spinner/Spinner'
import Dropdown from '@/Components/Dropdown/Dropdown'
import { describeContactInviteFailures, sendContactInvites } from './SendContactInvites'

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
  const application = useApplication()

  const [selectedContacts, setSelectedContacts] = useState<SelectedContact[]>([])
  const [isLoadingContacts, setIsLoadingContacts] = useState(false)
  const [contacts, setContacts] = useState<TrustedContactInterface[]>([])
  const [isInvitingContacts, setIsInvitingContacts] = useState(false)

  useEffect(() => {
    const loadContacts = async () => {
      setIsLoadingContacts(true)
      const contacts = await application.vaultInvites.getInvitableContactsForSharedVault(vault)
      setContacts(contacts)
      setIsLoadingContacts(false)
    }
    void loadContacts()
  }, [application.vaultInvites, vault])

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
      void application.alerts.alert(describeContactInviteFailures(result), 'Could not send invites')
      return
    }

    handleDialogClose()
  }, [handleDialogClose, selectedContacts, contacts, application.vaultInvites, application.alerts, vault])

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
        label: isInvitingContacts ? <Spinner contrast className="h-5 w-5" /> : 'Invite Selected Contacts',
        onClick: inviteSelectedContacts,
        type: 'primary',
        mobileSlot: 'right',
        disabled: isInvitingContacts,
        hidden: contacts.length === 0,
      },
      {
        label: 'Cancel',
        onClick: handleDialogClose,
        type: 'cancel',
        mobileSlot: 'left',
      },
    ],
    [contacts.length, handleDialogClose, inviteSelectedContacts, isInvitingContacts],
  )

  return (
    <Modal title="Add New Contact" close={handleDialogClose} actions={modalActions}>
      <div className={classNames('flex w-full flex-col gap-3 px-4.5 py-4', isLoadingContacts && 'items-center')}>
        {!isLoadingContacts && contacts.length > 0 && (
          <div className="border-warning bg-warning-faded text-warning rounded border border-solid p-3">
            <div className="text-base font-semibold">Inviting a contact shares this vault's notes with them</div>
            <div className="mt-1 text-sm">
              The contacts you invite will be able to access the notes and files in this shared vault, according to the
              permission you grant. The server relays the vault's encrypted items and group key material between members
              so they can decrypt the shared content. Only invite people you trust with this vault, and remove a member
              to revoke their future access.
            </div>
          </div>
        )}
        {isLoadingContacts ? (
          <Spinner className="h-5 w-5" />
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
                  <div className="text-sm font-semibold">{contact.name}</div>
                  <div className="opacity-90">{contact.contactUuid}</div>
                </label>
                {isSelected && (
                  <Dropdown
                    showLabel
                    label={'Permission:'}
                    classNameOverride={{
                      wrapper: 'col-start-2',
                    }}
                    items={Object.keys(SharedVaultUserPermission.PERMISSIONS)
                      .filter((key) => allowAdminInvites || key !== 'Admin')
                      .map((key) => ({
                        label: application.vaultUsers.getFormattedMemberPermission(key.toLowerCase()),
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
          <div className="text-sm">No contacts available to invite.</div>
        )}
      </div>
    </Modal>
  )
}

export default ContactInviteModal
