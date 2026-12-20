import { FunctionComponent, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import Modal, { ModalAction } from '@/Components/Modal/Modal'
import DecoratedInput from '@/Components/Input/DecoratedInput'
import { useApplication } from '@/Components/ApplicationProvider'
import {
  ChangeVaultKeyOptionsDTO,
  KeySystemPasswordType,
  KeySystemRootKeyStorageMode,
  SharedVaultInviteServerHash,
  SharedVaultUserServerHash,
  VaultListingInterface,
  VectorIconNameOrEmoji,
  isClientDisplayableError,
} from '@standardrednotes/snjs'
import { VaultModalMembers } from './VaultModalMembers'
import { VaultModalInvites } from './VaultModalInvites'
import { PasswordTypePreference } from './PasswordTypePreference'
import { KeyStoragePreference } from './KeyStoragePreference'
import useItem from '@/Hooks/useItem'
import Button from '@/Components/Button/Button'
import Icon from '@/Components/Icon/Icon'
import StyledTooltip from '@/Components/StyledTooltip/StyledTooltip'
import Popover from '@/Components/Popover/Popover'
import IconPicker from '@/Components/Icon/IconPicker'
import ModalOverlay from '@/Components/Modal/ModalOverlay'
import { Disclosure, DisclosureContent, useDisclosureStore } from '@ariakit/react'
import Spinner from '@/Components/Spinner/Spinner'

const EditVaultModalContent: FunctionComponent<{
  existingVaultUuid?: string
  creatingSharedVault?: boolean
  onCloseDialog: () => void
}> = ({ onCloseDialog, existingVaultUuid, creatingSharedVault }) => {
  const application = useApplication()
  const { t } = useTranslation('sharing')

  const existingVault = useItem<VaultListingInterface>(existingVaultUuid)

  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [iconString, setIconString] = useState<VectorIconNameOrEmoji>('safe-square')
  const [members, setMembers] = useState<SharedVaultUserServerHash[]>([])
  const [invites, setInvites] = useState<SharedVaultInviteServerHash[]>([])
  const [isLoadingCollaborationInfo, setIsLoadingCollaborationInfo] = useState(false)
  const [isAdmin, setIsAdmin] = useState(true)
  const [passwordType, setPasswordType] = useState<KeySystemPasswordType>(KeySystemPasswordType.Randomized)
  const [keyStorageMode, setKeyStorageMode] = useState<KeySystemRootKeyStorageMode>(KeySystemRootKeyStorageMode.Synced)
  const [customPassword, setCustomPassword] = useState<string | undefined>(undefined)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<'vaultModalPasswordRequired' | 'vaultModalSaveFailed'>()

  const nameInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (existingVault) {
      setName(existingVault.name ?? '')
      setDescription(existingVault.description ?? '')
      setIconString(existingVault.iconString)
      setPasswordType(existingVault.rootKeyParams.passwordType)
      setKeyStorageMode(existingVault.keyStorageMode)
    }
  }, [application.vaults, existingVault])

  const reloadVaultInfo = useCallback(async () => {
    if (!existingVault) {
      return
    }

    if (existingVault.isSharedVaultListing()) {
      setIsLoadingCollaborationInfo(true)
      const users = await application.vaultUsers.getSharedVaultUsersFromServer(existingVault)
      if (users) {
        setMembers(users)
      }

      // AFTER the member fetch, deliberately. `isCurrentUserSharedVaultAdmin` resolves the signed-in
      // user's permission out of the VaultUserCache, and the only thing that fills that cache is the
      // fetch above. Asked first, it saw an empty cache and fell back to "am I the owner?", so an
      // admin member who does not own the vault was told they were not an admin for the whole life of
      // the modal and never saw the admin-only controls.
      setIsAdmin(application.vaultUsers.isCurrentUserSharedVaultAdmin(existingVault))

      const invites = await application.vaultInvites.getOutboundInvites(existingVault)
      if (!isClientDisplayableError(invites)) {
        setInvites(invites)
      }
      setIsLoadingCollaborationInfo(false)
    }
  }, [application, existingVault])

  useEffect(() => {
    void reloadVaultInfo()
  }, [application.vaults, reloadVaultInfo])

  const handleDialogClose = useCallback(() => {
    onCloseDialog()
  }, [onCloseDialog])

  const saveExistingVault = useCallback(
    async (vault: VaultListingInterface) => {
      if (!name) {
        nameInputRef.current?.focus()
        return
      }

      if (vault.name !== name || vault.description !== description || vault.iconString !== iconString) {
        await application.vaults.changeVaultMetadata(vault, {
          name: name,
          description: description,
          iconString: iconString,
        })
      }

      const isChangingPasswordType = vault.keyPasswordType !== passwordType
      const isChangingKeyStorageMode = vault.keyStorageMode !== keyStorageMode

      const getPasswordTypeParams = (): ChangeVaultKeyOptionsDTO['newPasswordOptions'] => {
        if (!isChangingPasswordType) {
          throw new Error('Password type is not changing')
        }

        if (passwordType === KeySystemPasswordType.UserInputted) {
          if (!customPassword) {
            throw new Error('Custom password is not set')
          }
          return {
            passwordType,
            userInputtedPassword: customPassword,
          }
        } else {
          return {
            passwordType,
          }
        }
      }

      if (isChangingPasswordType || isChangingKeyStorageMode) {
        await application.vaults.changeVaultKeyOptions({
          vault,
          newPasswordOptions: isChangingPasswordType ? getPasswordTypeParams() : undefined,
          newStorageMode: isChangingKeyStorageMode ? keyStorageMode : undefined,
        })
      }

      handleDialogClose()
    },
    [
      application.vaults,
      customPassword,
      description,
      handleDialogClose,
      iconString,
      keyStorageMode,
      name,
      passwordType,
    ],
  )

  const createNewVault = useCallback(async () => {
    if (!name) {
      nameInputRef.current?.focus()
      return
    }

    if (passwordType === KeySystemPasswordType.UserInputted) {
      if (!customPassword) {
        throw new Error('Custom key is not set')
      }
      if (creatingSharedVault) {
        await application.sharedVaults.createSharedVault({
          name,
          description,
          iconString: iconString,
          storagePreference: keyStorageMode,
          userInputtedPassword: customPassword,
        })
      } else {
        await application.vaults.createUserInputtedPasswordVault({
          name,
          description,
          iconString: iconString,
          storagePreference: keyStorageMode,
          userInputtedPassword: customPassword,
        })
      }
    } else if (creatingSharedVault) {
      await application.sharedVaults.createSharedVault({
        name,
        description,
        iconString: iconString,
        storagePreference: keyStorageMode,
        userInputtedPassword: undefined,
      })
    } else {
      await application.vaults.createRandomizedVault({
        name,
        description,
        iconString: iconString,
      })
    }

    handleDialogClose()
  }, [
    application.sharedVaults,
    application.vaults,
    creatingSharedVault,
    customPassword,
    description,
    handleDialogClose,
    iconString,
    keyStorageMode,
    name,
    passwordType,
  ])

  const handleSubmit = useCallback(async () => {
    if (isSubmitting) {
      return
    }

    if (!name) {
      nameInputRef.current?.focus()
      return
    }

    const needsNewPassword =
      passwordType === KeySystemPasswordType.UserInputted && existingVault?.keyPasswordType !== passwordType
    if (needsNewPassword && !customPassword) {
      setSubmitError('vaultModalPasswordRequired')
      return
    }

    setSubmitError(undefined)
    setIsSubmitting(true)
    try {
      if (existingVault) {
        await saveExistingVault(existingVault)
      } else {
        await createNewVault()
      }
    } catch {
      setSubmitError('vaultModalSaveFailed')
    } finally {
      setIsSubmitting(false)
    }
  }, [isSubmitting, name, passwordType, existingVault, customPassword, saveExistingVault, createNewVault])

  const modalActions = useMemo(
    (): ModalAction[] => [
      {
        label: t(existingVault ? 'vaultModalSave' : creatingSharedVault ? 'createSharedVault' : 'createVault'),
        onClick: handleSubmit,
        type: 'primary',
        mobileSlot: 'right',
        disabled: isSubmitting,
      },
      {
        label: t('common:cancel'),
        onClick: handleDialogClose,
        type: 'cancel',
        mobileSlot: 'left',
      },
    ],
    [creatingSharedVault, existingVault, handleDialogClose, handleSubmit, isSubmitting, t],
  )

  const [shouldShowIconPicker, setShouldShowIconPicker] = useState(false)
  const iconPickerButtonRef = useRef<HTMLButtonElement>(null)
  const toggleIconPicker = useCallback(() => {
    setShouldShowIconPicker((shouldShow) => !shouldShow)
  }, [])

  const advancedOptionsDisclosure = useDisclosureStore()
  const isShowingAdvancedOptions = advancedOptionsDisclosure.useState('open')

  if (existingVault && application.vaultLocks.isVaultLocked(existingVault)) {
    return <div role="status">{t('vaultModalLocked')}</div>
  }

  return (
    <Modal
      title={t(existingVault ? 'editVault' : creatingSharedVault ? 'createSharedVault' : 'vaultModalCreateTitle')}
      close={handleDialogClose}
      actions={modalActions}
    >
      <div className="flex w-full flex-col space-y-3.5 px-4.5 py-4">
        <div>
          <div className="text-lg">{t('vaultModalInfo')}</div>
          <div className="mt-1">{t('vaultModalEncryptionHelp')}</div>

          <div className="mt-3.5 flex items-center gap-3">
            <StyledTooltip className="!z-modal" label={t('notes:changeIcon')} localizeLabel={false}>
              <Button
                className="!px-1.5"
                ref={iconPickerButtonRef}
                onClick={toggleIconPicker}
                aria-label={t('notes:changeIcon')}
                aria-expanded={shouldShowIconPicker}
              >
                <Icon type={iconString} />
              </Button>
            </StyledTooltip>
            <Popover
              title={t('notes:changeIcon')}
              open={shouldShowIconPicker}
              anchorElement={iconPickerButtonRef}
              togglePopover={toggleIconPicker}
              align="start"
              overrideZIndex="z-modal"
              hideOnClickInModal
            >
              <div className="p-2">
                <IconPicker
                  selectedValue={iconString || 'safe-square'}
                  onIconChange={(value?: VectorIconNameOrEmoji) => {
                    setIconString(value ?? 'safe-square')
                    toggleIconPicker()
                  }}
                  platform={application.platform}
                  useIconGrid={true}
                />
              </div>
            </Popover>
            <DecoratedInput
              className={{
                container: 'flex-grow',
              }}
              ref={nameInputRef}
              value={name}
              placeholder={t('vaultName')}
              aria-label={t('vaultName')}
              onChange={(value) => {
                setName(value)
              }}
            />
          </div>

          <DecoratedInput
            className={{ container: 'mt-3' }}
            value={description}
            placeholder={t('vaultModalDescription')}
            aria-label={t('vaultModalDescription')}
            onChange={(value) => {
              setDescription(value)
            }}
          />
        </div>
        {existingVault ? (
          isLoadingCollaborationInfo ? (
            <div role="status" className="flex items-center gap-3 py-2 text-base">
              <Spinner className="h-5 w-5" />
              {t('vaultModalLoadingMembers')}
            </div>
          ) : (
            <>
              {members.length > 0 && (
                <VaultModalMembers
                  vault={existingVault}
                  members={members}
                  onChange={reloadVaultInfo}
                  isCurrentUserAdmin={isAdmin}
                />
              )}
              {invites.length > 0 && (
                <VaultModalInvites invites={invites} onChange={reloadVaultInfo} isAdmin={isAdmin} />
              )}
            </>
          )
        ) : null}
        <Disclosure
          store={advancedOptionsDisclosure}
          className="flex items-center justify-between focus:shadow-none focus:outline-none"
        >
          <div className="text-lg">{t('auth:advancedOptions')}</div>
          <Icon type={isShowingAdvancedOptions ? 'chevron-up' : 'chevron-down'} />
        </Disclosure>
        <DisclosureContent className="space-y-3.5 pb-3" store={advancedOptionsDisclosure}>
          <PasswordTypePreference
            value={passwordType}
            onChange={setPasswordType}
            onCustomKeyChange={setCustomPassword}
          />
          <KeyStoragePreference value={keyStorageMode} onChange={setKeyStorageMode} />
        </DisclosureContent>
        {submitError && (
          <p className="text-danger" role="alert">
            {t(submitError)}
          </p>
        )}
      </div>
    </Modal>
  )
}

const EditVaultModal = ({
  isVaultModalOpen,
  closeVaultModal,
  vault,
  creatingSharedVault,
}: {
  isVaultModalOpen: boolean
  closeVaultModal: () => void
  vault?: VaultListingInterface
  creatingSharedVault?: boolean
}) => {
  const { t } = useTranslation('sharing')
  const label = t(vault ? 'editVault' : creatingSharedVault ? 'createSharedVault' : 'vaultModalCreateTitle')
  return (
    <ModalOverlay aria-label={label} className="md:max-h-[70vh]" isOpen={isVaultModalOpen} close={closeVaultModal}>
      <EditVaultModalContent
        creatingSharedVault={creatingSharedVault}
        existingVaultUuid={vault?.uuid}
        onCloseDialog={closeVaultModal}
      />
    </ModalOverlay>
  )
}

export default EditVaultModal
