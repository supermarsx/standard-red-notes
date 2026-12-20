import { useTranslation } from 'react-i18next'
import Button from '@/Components/Button/Button'
import Icon from '@/Components/Icon/Icon'
import ModalOverlay from '@/Components/Modal/ModalOverlay'
import { TrustedContactInterface, classNames } from '@standardrednotes/snjs'
import { alertDialog, confirmDialog } from '@standardrednotes/ui-services'
import i18n from '@/Internationalization/i18n'
import EditContactModal from './EditContactModal'
import { useCallback, useState } from 'react'
import { useApplication } from '@/Components/ApplicationProvider'
import { VisuallyHidden } from '@ariakit/react'
import StyledTooltip from '@/Components/StyledTooltip/StyledTooltip'

type Props = {
  contact: TrustedContactInterface
}

const ContactItem = ({ contact }: Props) => {
  const { t } = useTranslation('sharing')
  const application = useApplication()

  const [isContactModalOpen, setIsContactModalOpen] = useState(false)
  const closeContactModal = () => setIsContactModalOpen(false)

  const collaborationID = application.contacts.getCollaborationIDForTrustedContact(contact)

  const deleteContact = useCallback(async () => {
    if (!(await confirmDialog({ text: () => i18n.t('sharing:contactDeleteConfirm') }))) {
      return
    }
    try {
      const result = await application.contacts.deleteContact(contact)
      if (result.isFailed()) {
        const key =
          result.getError() === 'Cannot delete contact that belongs to an owned vault'
            ? 'sharing:contactDeleteInVault'
            : 'sharing:contactDeleteFailed'
        void alertDialog({ text: () => i18n.t(key) })
      }
    } catch (error) {
      console.error(error)
      void alertDialog({ text: () => i18n.t('sharing:contactDeleteFailed') })
    }
  }, [application.contacts, contact])

  return (
    <>
      <ModalOverlay isOpen={isContactModalOpen} close={closeContactModal}>
        <EditContactModal editContactUuid={contact.contactUuid} onCloseDialog={closeContactModal} />
      </ModalOverlay>

      <div className="border-border flex items-start gap-3.5 rounded-lg border px-3.5 py-2.5 shadow-sm">
        <div className="grid grid-cols-[1fr_auto] grid-rows-2 place-items-center gap-x-3.5 gap-y-1 overflow-hidden">
          <Icon type="user" size="custom" className="h-5 w-5 flex-shrink-0" />
          <span
            className={classNames(
              'w-full overflow-hidden text-base font-bold text-ellipsis',
              contact.isMe ? 'text-info' : '',
            )}
          >
            {contact.name}
          </span>
          <span className="col-start-2 w-full overflow-hidden text-sm text-ellipsis brightness-75">
            {collaborationID}
          </span>
        </div>
        <div className="flex gap-3">
          <StyledTooltip label={t('editContactTooltip')}>
            <Button className="!px-2 py-2" onClick={() => setIsContactModalOpen(true)}>
              <VisuallyHidden>{t('common:edit')}</VisuallyHidden>
              <Icon type="pencil-filled" size="medium" />
            </Button>
          </StyledTooltip>
          {!contact.isMe && (
            <StyledTooltip label={t('deleteContactTooltip')}>
              <Button className="!px-2 py-2" onClick={deleteContact}>
                <VisuallyHidden>{t('common:delete')}</VisuallyHidden>
                <Icon type="trash-filled" className="text-danger" size="medium" />
              </Button>
            </StyledTooltip>
          )}
        </div>
      </div>
    </>
  )
}

export default ContactItem
