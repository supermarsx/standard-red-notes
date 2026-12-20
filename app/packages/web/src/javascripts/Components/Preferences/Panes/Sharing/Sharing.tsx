import { Trans, useTranslation } from 'react-i18next'
import { observer } from 'mobx-react-lite'
import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ContentType,
  DecryptedItemInterface,
  InviteRecord,
  ProtocolVersion,
  SharedVaultInviteServerHash,
  SharedVaultListingInterface,
  SharedVaultUserServerHash,
  TrustedContactInterface,
  VaultInviteServiceEvent,
  VaultUserServiceEvent,
  compareVersions,
  isClientDisplayableError,
} from '@standardrednotes/snjs'
import { ToastType } from '@standardrednotes/toast'
import { alertDialog, confirmDialog } from '@standardrednotes/ui-services'
import { escapeHtmlString } from '@standardrednotes/utils'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'
import appI18n from '@/Internationalization/i18n'
import { Subtitle, Text, Title } from '@/Components/Preferences/PreferencesComponents/Content'
import PreferencesGroup from '@/Components/Preferences/PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '@/Components/Preferences/PreferencesComponents/PreferencesSegment'
import PreferencesPane from '../../PreferencesComponents/PreferencesPane'
import PreferencesSubtabs, { PreferencesSubtab } from '../../PreferencesComponents/PreferencesSubtabs'
import Button from '@/Components/Button/Button'
import Icon from '@/Components/Icon/Icon'
import { PreferencesProps } from '../../PreferencesProps'
import { useTabState } from '@/Components/Tabs/useTabState'
import Shares from '../Shares/Shares'
import { describeAcceptVaultInviteFailure } from '../Vaults/Invites/vaultInviteErrors'
import { vaultAccessErrorCopy } from '../Vaults/Vaults/VaultModal/vaultAccessErrorCopy'
import {
  canLeaveVault,
  canRemoveMembers,
  deriveVaultRole,
  formatVaultRole,
  groupSharedItemsByType,
  labelForContentType,
  SharedItemLike,
  VaultRole,
} from './sharingSummary'

type SharedVaultSnapshot = {
  vault: SharedVaultListingInterface
  role: VaultRole
  members: SharedVaultUserServerHash[]
  items: SharedItemLike[]
  outboundInvites: SharedVaultInviteServerHash[]
}

/** Best-effort display title for a shared item (note title, tag name...). */
function itemTitle(item: DecryptedItemInterface): string | undefined {
  const title = (item as { title?: string }).title
  return title
}

type SharingPaneProps = Pick<PreferencesProps, 'application'>

const SharedVaultsOverview = observer(({ application }: SharingPaneProps) => {
  const { t, i18n } = useTranslation('sharing')
  const locale = i18n.resolvedLanguage ?? i18n.language
  const numbers = useMemo(() => new Intl.NumberFormat(locale), [locale])
  const hasAccount = application.hasAccount()
  const isSharedVaultsEnabled = application.featuresController.isEntitledToSharedVaults()

  // V004 protocol gate — pushed down from the former SharingWrapper so it only
  // replaces THIS subtab. The Share links subtab stays reachable regardless.
  const accountProtocolVersion = application.getUserVersion()
  const isAccountProtocolNotSupported =
    accountProtocolVersion && compareVersions(accountProtocolVersion, ProtocolVersion.V004) < 0

  const [vaultSnapshots, setVaultSnapshots] = useState<SharedVaultSnapshot[]>([])
  const overviews = useMemo(
    () =>
      vaultSnapshots.map((snapshot) => ({ ...snapshot, itemGroups: groupSharedItemsByType(snapshot.items, locale) })),
    [vaultSnapshots, locale],
  )
  const [incomingInvites, setIncomingInvites] = useState<InviteRecord[]>([])
  const [contactsByUuid, setContactsByUuid] = useState<Map<string, TrustedContactInterface>>(new Map())

  const selfUuid = application.sessions.getUser()?.uuid

  const nameForUser = useCallback(
    (userUuid: string): string => {
      if (userUuid === selfUuid) {
        return t('account:you')
      }
      return contactsByUuid.get(userUuid)?.name || userUuid
    },
    [contactsByUuid, selfUuid, t],
  )

  const refresh = useCallback(async () => {
    const contactMap = new Map<string, TrustedContactInterface>()
    for (const contact of application.contacts.getAllContacts()) {
      contactMap.set(contact.contactUuid, contact)
    }
    setContactsByUuid(contactMap)

    setIncomingInvites(application.vaultInvites.getCachedPendingInviteRecords())

    const sharedVaults = application.vaults
      .getVaults()
      .filter((vault): vault is SharedVaultListingInterface => vault.isSharedVaultListing())

    const allItems = application.items.items

    const built = await Promise.all(
      sharedVaults.map(async (vault) => {
        const members = (await application.vaultUsers.getSharedVaultUsersFromServer(vault)) || []
        const role = deriveVaultRole({
          isOwner: application.vaultUsers.isCurrentUserSharedVaultOwner(vault),
          isAdmin: application.vaultUsers.isCurrentUserSharedVaultAdmin(vault),
          isReadonly: application.vaultUsers.isCurrentUserReadonlyVaultMember(vault),
        })

        const vaultItems = allItems
          .filter((item) => item.key_system_identifier === vault.systemIdentifier)
          .map((item) => ({ uuid: item.uuid, content_type: item.content_type, title: itemTitle(item) }))

        // Outbound invites are only meaningful (and authorized) for an admin/owner.
        let outboundInvites: SharedVaultInviteServerHash[] = []
        if (canRemoveMembers(role)) {
          const result = await application.vaultInvites.getOutboundInvites(vault)
          if (!isClientDisplayableError(result)) {
            outboundInvites = result
          }
        }

        return {
          vault,
          role,
          members,
          items: vaultItems,
          outboundInvites,
        }
      }),
    )

    setVaultSnapshots(built)
  }, [application.contacts, application.items, application.vaultInvites, application.vaultUsers, application.vaults])

  useEffect(() => {
    void application.vaultInvites.downloadInboundInvites().then(() => refresh())
  }, [application.vaultInvites, refresh])

  useEffect(() => {
    return application.vaultUsers.addEventObserver((event) => {
      if (event === VaultUserServiceEvent.UsersChanged) {
        void refresh()
      }
    })
  }, [application.vaultUsers, refresh])

  useEffect(() => {
    return application.vaultInvites.addEventObserver((event) => {
      if (event === VaultInviteServiceEvent.InvitesReloaded) {
        void refresh()
      }
    })
  }, [application.vaultInvites, refresh])

  useEffect(() => {
    return application.items.streamItems(
      [ContentType.TYPES.VaultListing, ContentType.TYPES.Note, ContentType.TYPES.Tag],
      () => {
        void refresh()
      },
    )
  }, [application.items, refresh])

  const acceptInvite = useCallback(
    async (record: InviteRecord) => {
      const result = await application.vaultInvites.acceptInvite(record)
      if (result.isFailed()) {
        await alertDialog({ text: () => describeAcceptVaultInviteFailure(result.getError()) })
      } else {
        addLocalizedToast({ type: ToastType.Success }, () => ({ message: appI18n.t('sharing:overviewAccepted') }))
        void refresh()
      }
    },
    [application.vaultInvites, refresh],
  )

  const declineInvite = useCallback(
    async (record: InviteRecord) => {
      if (!(await confirmDialog({ text: () => appI18n.t('sharing:overviewDeclineConfirm') }))) {
        return
      }
      const result = await application.vaultInvites.deleteInvite(record.invite)
      if (isClientDisplayableError(result)) {
        await alertDialog({ text: () => appI18n.t('sharing:overviewDeclineFailed') })
      } else {
        addLocalizedToast({ type: ToastType.Success }, () => ({ message: appI18n.t('sharing:overviewDeclined') }))
        void refresh()
      }
    },
    [application.vaultInvites, refresh],
  )

  const cancelOutboundInvite = useCallback(
    async (invite: SharedVaultInviteServerHash) => {
      if (!(await confirmDialog({ text: () => appI18n.t('sharing:overviewCancelConfirm') }))) {
        return
      }
      const result = await application.vaultInvites.deleteInvite(invite)
      if (isClientDisplayableError(result)) {
        await alertDialog({ text: () => appI18n.t('sharing:vaultModalCancelInviteFailed') })
      } else {
        addLocalizedToast({ type: ToastType.Success }, () => ({ message: appI18n.t('sharing:overviewCancelled') }))
        void refresh()
      }
    },
    [application.vaultInvites, refresh],
  )

  const removeMember = useCallback(
    async (vault: SharedVaultListingInterface, member: SharedVaultUserServerHash) => {
      const { user_uuid: userUuid } = member
      const name = escapeHtmlString(nameForUser(userUuid))
      if (!(await confirmDialog({ text: () => appI18n.t('sharing:overviewRemoveConfirm', { name }) }))) {
        return
      }
      try {
        const result = await application.vaultUsers.removeUserFromSharedVault(vault, userUuid)
        if (result.isFailed()) {
          throw new Error(result.getError())
        }
      } catch (error) {
        await alertDialog({
          text: () => vaultAccessErrorCopy(error, appI18n.t('sharing:overviewRemoveFailed')),
        })
        return
      }
      addLocalizedToast({ type: ToastType.Success }, () => ({ message: appI18n.t('sharing:overviewRemoved') }))
      void refresh()
    },
    [application.vaultUsers, nameForUser, refresh],
  )

  const leaveVault = useCallback(
    async (vault: SharedVaultListingInterface) => {
      if (!(await confirmDialog({ text: () => appI18n.t('sharing:overviewLeaveConfirm') }))) {
        return
      }
      const result = await application.vaultUsers.leaveSharedVault(vault)
      if (isClientDisplayableError(result)) {
        await alertDialog({ text: () => appI18n.t('sharing:vaultCardLeaveFailed') })
      } else {
        addLocalizedToast({ type: ToastType.Success }, () => ({ message: appI18n.t('sharing:overviewLeft') }))
        void refresh()
      }
    },
    [application.vaultUsers, refresh],
  )

  const openVaultsPane = useCallback(() => {
    application.preferencesController.openPreferences('vaults')
  }, [application.preferencesController])

  const totalSharedItems = useMemo(
    () => overviews.reduce((sum, overview) => sum + overview.itemGroups.reduce((s, g) => s + g.count, 0), 0),
    [overviews],
  )

  if (hasAccount && isAccountProtocolNotSupported) {
    return (
      <PreferencesGroup>
        <PreferencesSegment>
          <Title>{t('accountUpdateRequired')}</Title>
          <Subtitle>{t('vaultProtocol')}</Subtitle>
        </PreferencesSegment>
      </PreferencesGroup>
    )
  }

  if (!hasAccount || !isSharedVaultsEnabled) {
    return (
      <PreferencesGroup>
        <PreferencesSegment>
          <Title>{t('settings:sharing')}</Title>
          <Subtitle>{t('overviewAbout')}</Subtitle>
          <Text className="mt-2">{hasAccount ? t('overviewPlan') : t('overviewSignIn')}</Text>
        </PreferencesSegment>
      </PreferencesGroup>
    )
  }

  return (
    <>
      {/* Disclosure / honesty banner */}
      <PreferencesGroup>
        <PreferencesSegment>
          <Title>{t('overviewTitle')}</Title>
          <Subtitle>{t('overviewLead')}</Subtitle>
          <div className="border-border bg-contrast mt-2.5 rounded border p-3 text-sm">
            <div className="mb-1.5 flex items-center gap-2 font-semibold">
              <Icon type="info" size="small" />
              {t('overviewHow')}
            </div>
            <ul className="ms-4 list-disc space-y-1">
              {(['overviewLive', 'overviewSync', 'overviewPrivacy'] as const).map((key) => (
                <li key={key}>
                  <Trans t={t} i18nKey={key} components={{ strong: <strong /> }} />
                </li>
              ))}
            </ul>
          </div>
          <Button className="mt-3" label={t('overviewManage')} onClick={openVaultsPane} />
        </PreferencesSegment>
      </PreferencesGroup>

      {/* What's shared — the lead, genuinely new visibility */}
      <PreferencesGroup>
        <PreferencesSegment>
          <Title>{t('overviewSharing')}</Title>
          <Subtitle>
            {totalSharedItems > 0
              ? t('overviewCounts', { items: totalSharedItems, vaults: overviews.length })
              : t('overviewItemsHelp')}
          </Subtitle>
          {overviews.length === 0 && <Text className="mt-2">{t('overviewNoVaults')}</Text>}
          {overviews.map((overview) => (
            <div key={overview.vault.uuid} className="border-border mt-3 rounded border p-3">
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <Icon type="safe-square" size="small" />
                <span className="font-semibold">{overview.vault.name}</span>
                <span className="bg-info text-info-contrast rounded px-1.5 py-0.5 text-xs">
                  {formatVaultRole(overview.role, t)}
                </span>
              </div>
              {overview.itemGroups.length === 0 ? (
                <Text className="text-passive-1">{t('overviewEmpty')}</Text>
              ) : (
                <div className="space-y-2">
                  {overview.itemGroups.map((group) => (
                    <div key={group.contentType}>
                      <div className="text-passive-0 text-xs font-semibold tracking-wide uppercase">
                        {labelForContentType(group.contentType, t)} ({numbers.format(group.count)})
                      </div>
                      <ul className="mt-1 space-y-0.5">
                        {group.items.slice(0, 8).map((item) => (
                          <li key={item.uuid} className="text-text truncate text-sm">
                            {item.title || t('untitled')}
                          </li>
                        ))}
                        {group.items.length > 8 && (
                          <li className="text-passive-1 text-xs">
                            {t('overviewMore', { total: group.items.length - 8 })}
                          </li>
                        )}
                      </ul>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </PreferencesSegment>
      </PreferencesGroup>

      {/* Incoming invites — natural to action on an overview */}
      {incomingInvites.length > 0 && (
        <PreferencesGroup>
          <PreferencesSegment>
            <Title>{t('incomingInvites')}</Title>
            <div className="mt-2 space-y-3">
              {incomingInvites.map((record) => {
                const meta = record.message.data.metadata
                const permission = t(`permission_${record.invite.permission}`, {
                  defaultValue: t('permission_unknown'),
                })
                return (
                  <div key={record.invite.uuid} className="border-border rounded border p-3">
                    <div className="text-sm font-semibold">{meta.name}</div>
                    {meta.description && <div className="text-passive-1 text-sm">{meta.description}</div>}
                    <div className="text-passive-1 mt-1 text-xs">
                      {t('permissionLabel')} {permission}
                    </div>
                    {record.trusted ? (
                      <div className="mt-2 flex gap-2">
                        <Button small label={t('overviewAccept')} onClick={() => acceptInvite(record)} />
                        <Button small label={t('decline')} onClick={() => declineInvite(record)} />
                      </div>
                    ) : (
                      <div className="text-passive-1 mt-2 text-xs">
                        {t('overviewUntrusted')}
                        <div className="mt-2">
                          <Button small label={t('decline')} onClick={() => declineInvite(record)} />
                        </div>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </PreferencesSegment>
        </PreferencesGroup>
      )}

      {/* Per-vault collaborators + outbound invites + leave/remove */}
      {overviews.length > 0 && (
        <PreferencesGroup>
          <PreferencesSegment>
            <Title>{t('overviewCollaborators')}</Title>
            <Subtitle>{t('overviewContactsHelp')}</Subtitle>
            <div className="mt-2 space-y-4">
              {overviews.map((overview) => (
                <div key={overview.vault.uuid} className="border-border rounded border p-3">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold">{overview.vault.name}</span>
                      <span className="bg-info text-info-contrast rounded px-1.5 py-0.5 text-xs">
                        {formatVaultRole(overview.role, t)}
                      </span>
                    </div>
                    {canLeaveVault(overview.role) && (
                      <Button
                        small
                        colorStyle="danger"
                        label={t('overviewLeave')}
                        onClick={() => leaveVault(overview.vault)}
                      />
                    )}
                  </div>

                  <div className="space-y-1.5">
                    {overview.members.map((member) => {
                      const isOwnerMember = application.vaultUsers.isVaultUserOwner(member)
                      const isSelf = member.user_uuid === selfUuid
                      return (
                        <div key={member.uuid} className="flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2">
                            <Icon type="user" size="small" />
                            <span className="truncate text-sm">{nameForUser(member.user_uuid)}</span>
                            <span className="text-passive-1 text-xs">
                              {t(`permission_${member.permission}`, { defaultValue: t('permission_unknown') })}
                              {isOwnerMember ? ` · ${t('overviewOwner')}` : ''}
                            </span>
                          </div>
                          {canRemoveMembers(overview.role) && !isOwnerMember && !isSelf && (
                            <Button
                              small
                              label={t('common:remove')}
                              onClick={() => removeMember(overview.vault, member)}
                            />
                          )}
                        </div>
                      )
                    })}
                  </div>

                  {overview.outboundInvites.length > 0 && (
                    <div className="border-border mt-2.5 border-t pt-2">
                      <div className="text-passive-0 text-xs font-semibold tracking-wide uppercase">
                        {t('overviewSent')}
                      </div>
                      <div className="mt-1 space-y-1.5">
                        {overview.outboundInvites.map((invite) => (
                          <div key={invite.uuid} className="flex items-center justify-between gap-2">
                            <span className="text-passive-1 truncate text-sm">{nameForUser(invite.user_uuid)}</span>
                            <Button small label={t('common:cancel')} onClick={() => cancelOutboundInvite(invite)} />
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </PreferencesSegment>
        </PreferencesGroup>
      )}
    </>
  )
})

/**
 * Unified Sharing pane: two subtabs.
 *  - "Shared vaults" — the shared-vault collaboration overview (with its own
 *    sign-in / entitlement / V004-protocol gating, pushed down from the former
 *    SharingWrapper so it only affects this tab).
 *  - "Share links" — the public read-only note share-link manager, reused as-is
 *    from the former standalone Shares pane. Kept reachable even when vaults are
 *    disabled (the menu entry is now registered unconditionally).
 */
const Sharing = ({ application }: SharingPaneProps) => {
  const { t } = useTranslation('sharing')
  const tabState = useTabState({ defaultTab: 'vaults' })

  const tabs: PreferencesSubtab[] = [
    {
      id: 'vaults',
      title: t('sharedVaults'),
      icon: 'safe-square',
      content: <SharedVaultsOverview application={application} />,
    },
    {
      id: 'links',
      title: t('shareLinks'),
      icon: 'link',
      content: <Shares application={application} />,
    },
  ]

  return (
    <PreferencesPane>
      <PreferencesSubtabs state={tabState} tabs={tabs} />
    </PreferencesPane>
  )
}

export default observer(Sharing)
