import { useApplication } from '@/Components/ApplicationProvider'
import Button from '@/Components/Button/Button'
import Icon from '@/Components/Icon/Icon'
import ModalOverlay from '@/Components/Modal/ModalOverlay'
import { InviteRecord } from '@standardrednotes/snjs'
import { alertDialog } from '@standardrednotes/ui-services'
import { useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'
import EditContactModal from '../Contacts/EditContactModal'
import { CheckmarkCircle } from '../../../../UIElements/CheckmarkCircle'
import { describeAcceptVaultInviteFailure } from './vaultInviteErrors'

type Props = {
  inviteRecord: InviteRecord
}

const InviteItem = ({ inviteRecord }: Props) => {
  const { t } = useTranslation('sharing')
  const application = useApplication()
  const [isAddContactModalOpen, setIsAddContactModalOpen] = useState(false)

  const isTrusted = inviteRecord.trusted
  const inviteData = inviteRecord.message.data

  const addAsTrustedContact = useCallback(() => {
    setIsAddContactModalOpen(true)
  }, [])

  const acceptInvite = useCallback(async () => {
    const result = await application.vaultInvites.acceptInvite(inviteRecord)
    if (result.isFailed()) {
      await alertDialog({ text: () => describeAcceptVaultInviteFailure(result.getError()) })
    }
  }, [application, inviteRecord])

  const closeAddContactModal = () => setIsAddContactModalOpen(false)

  const collaborationId = application.contacts.getCollaborationIDFromInvite(inviteRecord.invite)

  const trustedContact = application.contacts.findSenderContactForInvite(inviteRecord.invite)

  const permission = t(`permission_${inviteRecord.invite.permission}`, { defaultValue: t('permission_unknown') })

  return (
    <>
      <ModalOverlay isOpen={isAddContactModalOpen} close={closeAddContactModal}>
        <EditContactModal fromInvite={inviteRecord} onCloseDialog={closeAddContactModal} />
      </ModalOverlay>

      <div className="border-border flex gap-3.5 rounded-lg border px-3.5 py-2.5 shadow">
        <Icon type="archive" size="custom" className="mt-1.5 h-5.5 w-5.5 flex-shrink-0" />
        <div className="flex flex-col gap-2 overflow-hidden py-1.5">
          <div className="overflow-hidden text-sm text-ellipsis">
            {t('vaultName')}: <bdi>{inviteData.metadata.name}</bdi>
          </div>
          {inviteData.metadata.description && (
            <div className="overflow-hidden text-sm text-ellipsis">
              {t('vaultModalDescription')}: <bdi>{inviteData.metadata.description}</bdi>
            </div>
          )}
          {trustedContact ? (
            <div className="flex items-center gap-1">
              <span className="overflow-hidden text-sm text-ellipsis">
                {t('vaultInviteTrustedSender')}: <bdi>{trustedContact.name}</bdi>
              </span>
              <CheckmarkCircle className="!h-4 !w-4" />
            </div>
          ) : (
            <div className="w-full overflow-hidden text-sm break-words whitespace-pre-wrap">
              {t('vaultInviteSenderId')}:{' '}
              <bdi className="font-mono text-xs" dir="ltr">
                {collaborationId}
              </bdi>
            </div>
          )}
          <div className="overflow-hidden text-sm text-ellipsis">
            {t('permissionLabel')} {permission}
          </div>
          <div>
            {isTrusted ? (
              <Button label={t('vaultInviteAccept')} className="text-xs" onClick={acceptInvite} />
            ) : (
              <div>
                <div>{t('vaultInviteUntrustedHelp')}</div>
                <Button
                  label={t('vaultInviteAddTrustedContact')}
                  className="me-3 mt-2 text-xs"
                  onClick={addAsTrustedContact}
                />
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  )
}

export default InviteItem
