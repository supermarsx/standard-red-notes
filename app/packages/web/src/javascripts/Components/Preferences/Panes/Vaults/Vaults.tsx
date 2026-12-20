import { Trans, useTranslation } from 'react-i18next'
import { observer } from 'mobx-react-lite'
import { Subtitle, Text, Title } from '@/Components/Preferences/PreferencesComponents/Content'
import PreferencesGroup from '@/Components/Preferences/PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '@/Components/Preferences/PreferencesComponents/PreferencesSegment'
import Icon from '@/Components/Icon/Icon'
import { useApplication } from '@/Components/ApplicationProvider'
import ContactItem from './Contacts/ContactItem'
import CollaborationIDSection from './Contacts/CollaborationIDSection'
import ContactDiscovery from './Contacts/ContactDiscovery'
import ModalOverlay from '@/Components/Modal/ModalOverlay'
import EditContactModal from './Contacts/EditContactModal'
import { useCallback, useEffect, useState } from 'react'
import {
  VaultListingInterface,
  TrustedContactInterface,
  InviteRecord,
  ContentType,
  SharedVaultServiceEvent,
  VaultUserServiceEvent,
  RoleName,
  ProtocolVersion,
  compareVersions,
  VaultInviteServiceEvent,
} from '@standardrednotes/snjs'
import VaultItem from './Vaults/VaultItem'
import Button from '@/Components/Button/Button'
import InviteItem from './Invites/InviteItem'
import EditVaultModal from './Vaults/VaultModal/EditVaultModal'
import PreferencesPane from '../../PreferencesComponents/PreferencesPane'
import AutoVaultRulesPanel from './AutoVaultRulesPanel'
import Switch from '@/Components/Switch/Switch'
import { MISSING_SURVIVOR_ALERT, useEditorBehavior } from '@/View/editorBehavior'

const Vaults = observer(() => {
  const { t } = useTranslation('sharing')
  const application = useApplication()
  const { policy, showMissingSurvivorAlert } = useEditorBehavior(application)
  const [alertSettingError, setAlertSettingError] = useState(false)

  const hasAccount = application.hasAccount()
  const isSharedVaultsEnabled = application.featuresController.isEntitledToSharedVaults()

  const [vaults, setVaults] = useState<VaultListingInterface[]>([])
  const [canCreateMoreVaults, setCanCreateMoreVaults] = useState(true)
  const [invites, setInvites] = useState<InviteRecord[]>([])
  const [contacts, setContacts] = useState<TrustedContactInterface[]>([])

  const [isAddContactModalOpen, setIsAddContactModalOpen] = useState(false)
  const closeAddContactModal = () => setIsAddContactModalOpen(false)

  const [isCreatingSharedVault, setIsCreatingSharedVault] = useState(false)
  const [isVaultModalOpen, setIsVaultModalOpen] = useState(false)
  const closeVaultModal = () => {
    setIsVaultModalOpen(false)
    setIsCreatingSharedVault(false)
  }

  const vaultService = application.vaults
  const contactService = application.contacts
  const featuresService = application.features

  const updateVaults = useCallback(async () => {
    const vaults = vaultService.getVaults()
    const ownedVaults = vaults.filter((vault) => {
      return !vault.isSharedVaultListing() ? true : application.vaultUsers.isCurrentUserSharedVaultOwner(vault)
    })

    if (featuresService.hasMinimumRole(RoleName.NAMES.ProUser)) {
      setCanCreateMoreVaults(true)
    } else if (featuresService.hasMinimumRole(RoleName.NAMES.PlusUser)) {
      setCanCreateMoreVaults(ownedVaults.length < 3)
    } else {
      setCanCreateMoreVaults(ownedVaults.length < 1)
    }

    setVaults(vaults)
  }, [vaultService, featuresService, application.vaultUsers])

  const updateInvites = useCallback(async () => {
    setInvites(application.vaultInvites.getCachedPendingInviteRecords())
  }, [application.vaultInvites])
  useEffect(() => {
    return application.vaultInvites.addEventObserver((event) => {
      if (event === VaultInviteServiceEvent.InvitesReloaded) {
        void updateInvites()
      }
    })
  }, [application.vaultInvites, updateInvites])

  const updateContacts = useCallback(async () => {
    setContacts(contactService.getAllContacts())
  }, [contactService])

  const updateAllData = useCallback(async () => {
    await Promise.all([updateVaults(), updateInvites(), updateContacts()])
  }, [updateContacts, updateInvites, updateVaults])

  useEffect(() => {
    return application.sharedVaults.addEventObserver((event) => {
      if (event === SharedVaultServiceEvent.SharedVaultStatusChanged) {
        void updateAllData()
      }
    })
  }, [application.sharedVaults, updateAllData])

  useEffect(() => {
    return application.sharedVaults.addEventObserver((event) => {
      if (event === SharedVaultServiceEvent.SharedVaultFileStorageUsageChanged) {
        void updateAllData()
      }
    })
  }, [application.sharedVaults, updateAllData])

  useEffect(() => {
    return application.vaultUsers.addEventObserver((event) => {
      if (event === VaultUserServiceEvent.UsersChanged) {
        void updateAllData()
      }
    })
  }, [application.vaultUsers, updateAllData])

  useEffect(() => {
    return application.vaultInvites.addEventObserver(() => {
      void updateAllData()
    })
  }, [application.vaultInvites, updateAllData])

  useEffect(() => {
    return application.items.streamItems([ContentType.TYPES.VaultListing, ContentType.TYPES.TrustedContact], () => {
      void updateAllData()
    })
  }, [application, updateAllData])

  useEffect(() => {
    void application.vaultInvites.downloadInboundInvites()
    void updateAllData()
  }, [updateAllData, application.vaultInvites])

  const createNewVault = useCallback(async () => {
    setIsVaultModalOpen(true)
  }, [])

  const createNewSharedVault = useCallback(async () => {
    setIsCreatingSharedVault(true)
    setIsVaultModalOpen(true)
  }, [])

  const createNewContact = useCallback(() => {
    setIsAddContactModalOpen(true)
  }, [])

  return (
    <PreferencesPane>
      <ModalOverlay isOpen={isAddContactModalOpen} close={closeAddContactModal}>
        <EditContactModal onCloseDialog={closeAddContactModal} />
      </ModalOverlay>
      <EditVaultModal
        isVaultModalOpen={isVaultModalOpen}
        creatingSharedVault={isCreatingSharedVault}
        closeVaultModal={closeVaultModal}
      />
      <PreferencesGroup>
        <PreferencesSegment>
          <Title>{t('vaults')}</Title>
          {canCreateMoreVaults && (
            <div className="mt-2.5 flex flex-wrap gap-3">
              <Button primary label={t('createVault')} onClick={createNewVault} />
              {hasAccount && isSharedVaultsEnabled && (
                <Button label={t('createSharedVault')} onClick={createNewSharedVault} />
              )}
            </div>
          )}
          {vaults.length > 0 && (
            <div className="my-2 flex flex-col gap-3.5">
              {vaults.map((vault) => {
                return <VaultItem vault={vault} key={vault.uuid} />
              })}
            </div>
          )}
          {hasAccount && isSharedVaultsEnabled && (
            <div className="border-border mt-4 space-y-1 border-t pt-3">
              <Switch
                className="flex items-center gap-3 font-medium"
                aria-label={t('showMissingSurvivorAlert')}
                checked={showMissingSurvivorAlert}
                disabled={policy.showMissingSurvivorAlert !== undefined}
                onChange={(checked) =>
                  void application.setPreference(MISSING_SURVIVOR_ALERT, checked).then(
                    () => setAlertSettingError(false),
                    () => setAlertSettingError(true),
                  )
                }
              >
                {t('showMissingSurvivorAlert')}
              </Switch>
              <Text>{t('showMissingSurvivorAlertHelp')}</Text>
              {policy.showMissingSurvivorAlert !== undefined && <Text>{t('survivorAlertManaged')}</Text>}
              {alertSettingError && <p role="alert">{t('survivorAlertSaveError')}</p>}
            </div>
          )}
        </PreferencesSegment>
      </PreferencesGroup>
      {/* Keep guidance available without pushing the contacts below a long introduction. */}
      <PreferencesGroup>
        <PreferencesSegment>
          <details>
            <summary className="text-info cursor-pointer font-semibold">{t('whatAreVaults')}</summary>
            <Subtitle>{t('vaultExplanation')}</Subtitle>
            <div className="border-border bg-contrast mt-2.5 rounded border p-3 text-sm">
              <div className="mb-1.5 flex items-center gap-2 font-semibold">
                <Icon type="info" size="small" />
                {t('howVaultsHelp')}
              </div>
              <ul className="ml-4 list-disc space-y-1">
                <li>
                  <Trans t={t} i18nKey="vaultKeys" components={{ strong: <strong /> }} />
                </li>
                <li>
                  <Trans t={t} i18nKey="vaultLocking" components={{ strong: <strong /> }} />
                </li>
                <li>
                  <Trans t={t} i18nKey="vaultSharing" components={{ strong: <strong /> }} />
                </li>
              </ul>
              <Text className="mt-2">{t('vaultExamples')}</Text>
            </div>
          </details>
        </PreferencesSegment>
      </PreferencesGroup>
      {invites.length > 0 && (
        <PreferencesGroup>
          <PreferencesSegment>
            <Title>{t('incomingInvites')}</Title>
            <div className="my-2 flex flex-col gap-3.5">
              {invites.map((invite) => {
                return <InviteItem inviteRecord={invite} key={invite.invite.uuid} />
              })}
            </div>
          </PreferencesSegment>
        </PreferencesGroup>
      )}
      {hasAccount && isSharedVaultsEnabled && (
        <PreferencesGroup>
          <PreferencesSegment>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Title>{t('contacts')}</Title>
              <Button primary label={t('addNewContact')} onClick={createNewContact} />
            </div>
            {contacts.length > 0 && (
              <div className="my-2 flex flex-col gap-3.5">
                {contacts.map((contact) => {
                  return <ContactItem contact={contact} key={contact.uuid} />
                })}
              </div>
            )}
            <ContactDiscovery />
          </PreferencesSegment>
        </PreferencesGroup>
      )}
      {hasAccount && isSharedVaultsEnabled && <CollaborationIDSection />}
      <AutoVaultRulesPanel />
    </PreferencesPane>
  )
})

const VaultsWrapper = () => {
  const { t } = useTranslation('sharing')
  const application = useApplication()
  const hasAccount = application.hasAccount()
  const accountProtocolVersion = application.getUserVersion()
  const isAccountProtocolNotSupported =
    accountProtocolVersion && compareVersions(accountProtocolVersion, ProtocolVersion.V004) < 0

  if (hasAccount && isAccountProtocolNotSupported) {
    return (
      <PreferencesPane>
        <PreferencesGroup>
          <Title>{t('accountUpdateRequired')}</Title>
          <Subtitle>{t('vaultProtocol')}</Subtitle>
          <Button primary className="mt-3" onClick={() => application.upgradeProtocolVersion().catch(console.error)}>
            {t('updateAccount')}
          </Button>
        </PreferencesGroup>
      </PreferencesPane>
    )
  }

  return <Vaults />
}

export default observer(VaultsWrapper)
