import { useTranslation } from 'react-i18next'
import { useCallback } from 'react'
import { useApplication } from '@/Components/ApplicationProvider'
import { SharedVaultInviteServerHash } from '@standardnotes/snjs'
import Icon from '@/Components/Icon/Icon'
import Button from '@/Components/Button/Button'

export const VaultModalInvites = ({
  invites,
  onChange,
  isAdmin,
}: {
  invites: SharedVaultInviteServerHash[]
  onChange: () => void
  isAdmin: boolean
}) => {
  const { t } = useTranslation('sharing')
  const application = useApplication()

  const deleteInvite = useCallback(
    async (invite: SharedVaultInviteServerHash) => {
      await application.vaultInvites.deleteInvite(invite)
      onChange()
    },
    [application.vaultInvites, onChange],
  )

  return (
    <div>
      <div className="mb-3 text-lg">{t('pendingInvites')}</div>
      <div className="space-y-3.5">
        {invites.map((invite) => {
          const contact = application.contacts.findContactForInvite(invite)
          const permission = t(`permission_${invite.permission}`, { defaultValue: t('permission_unknown') })

          return (
            <div
              key={invite.uuid}
              className="grid grid-cols-[auto_1fr] gap-x-[0.65rem] gap-y-0.5 text-base font-medium md:text-sm"
            >
              <Icon type="user" className="col-start-1 col-end-2 place-self-center" />
              <div className="flex items-center gap-2 overflow-hidden text-base font-bold text-ellipsis">
                <span>{contact?.name || invite.user_uuid}</span>
                {contact ? (
                  <div className="bg-success text-success-contrast flex items-center gap-1 rounded px-1 py-0.5 text-xs">
                    <Icon type="check-circle" size="small" />
                    {t('trusted')}
                  </div>
                ) : (
                  <div className="bg-danger text-danger-contrast flex items-center gap-1 rounded px-1 py-0.5 pr-1.5 text-xs">
                    <Icon type="clear-circle-filled" size="small" />
                    {t('untrusted')}
                  </div>
                )}
              </div>
              <div className="col-start-2 row-start-2">{permission}</div>
              {isAdmin && (
                <Button
                  label={t('cancelInvite')}
                  className="col-start-2 row-start-3 mt-1"
                  onClick={() => deleteInvite(invite)}
                  small
                />
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
