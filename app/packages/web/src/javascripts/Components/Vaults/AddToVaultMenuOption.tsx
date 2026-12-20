import { observer } from 'mobx-react-lite'
import { useCallback, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import Icon from '@/Components/Icon/Icon'
import { KeyboardKey } from '@standardrednotes/ui-services'
import Popover from '../Popover/Popover'
import { classNames, DecryptedItemInterface, VaultListingInterface } from '@standardrednotes/snjs'
import { useApplication } from '../ApplicationProvider'
import MenuItem from '../Menu/MenuItem'
import Menu from '../Menu/Menu'

export const VaultMenu = observer(
  ({
    items,
    allowMovingBetweenVaults = false,
    onMoved,
  }: {
    items: DecryptedItemInterface[]
    allowMovingBetweenVaults?: boolean
    onMoved?: () => void
  }) => {
    const application = useApplication()
    const { t } = useTranslation('sharing')
    const vaults = application.vaults.getVaults()

    const addItemsToVault = useCallback(
      async (vault: VaultListingInterface) => {
        if (application.vaultLocks.isVaultLocked(vault)) {
          const unlocked = await application.vaultDisplayService.unlockVault(vault)
          if (!unlocked) {
            return
          }
        }

        for (const item of items) {
          const result = await application.vaults.moveItemToVault(vault, item)
          if (result.isFailed()) {
            console.error(result.getError())
            return
          }
        }
        onMoved?.()
      },
      [application, items, onMoved],
    )

    const removeItemsFromVault = useCallback(async () => {
      for (const item of items) {
        const vault = application.vaults.getItemVault(item)
        if (!vault) {
          continue
        }

        if (application.vaultLocks.isVaultLocked(vault)) {
          const unlocked = await application.vaultDisplayService.unlockVault(vault)
          if (!unlocked) {
            return
          }
        }
        await application.vaults.removeItemFromVault(item)
      }
      onMoved?.()
    }, [application, items, onMoved])

    const doesVaultContainItems = (vault: VaultListingInterface) => {
      return items.every((item) => item.key_system_identifier === vault.systemIdentifier)
    }

    const doSomeItemsBelongToVault = items.some((item) => application.vaults.isItemInVault(item))

    const singleItemVault = items.length === 1 ? application.vaults.getItemVault(items[0]) : undefined

    return (
      <Menu a11yLabel={t('vaultSelectionMenu')}>
        {doSomeItemsBelongToVault && (
          <MenuItem
            onClick={() => {
              void removeItemsFromVault()
            }}
          >
            <Icon type="close" className="text-neutral me-2" />
            {t('moveOutOfVault', { name: singleItemVault ? singleItemVault.name : t('vaultsFallbackName') })}
          </MenuItem>
        )}
        {!vaults.length && <div className="flex flex-col items-center justify-center py-1">{t('noVaultsFound')}</div>}
        {vaults.map((vault) => {
          if (singleItemVault && !allowMovingBetweenVaults) {
            return null
          }

          return (
            <MenuItem
              key={vault.uuid}
              onClick={() => {
                if (doesVaultContainItems(vault)) {
                  void removeItemsFromVault()
                } else {
                  void addItemsToVault(vault)
                }
              }}
              className={doesVaultContainItems(vault) ? 'font-bold' : ''}
              disabled={
                (allowMovingBetweenVaults && doesVaultContainItems(vault)) ||
                (vault.isSharedVaultListing() && application.vaultUsers.isCurrentUserReadonlyVaultMember(vault))
              }
            >
              <Icon
                type={vault.iconString}
                size="custom"
                className={classNames(
                  'text-neutral me-2 h-6 w-6 md:h-5 md:w-5',
                  doesVaultContainItems(vault) ? 'text-info' : '',
                )}
              />
              <div className="flex w-full items-center">
                {vault.name}
                {application.vaultLocks.isVaultLocked(vault) && <Icon className="ms-1" type="lock" size={'small'} />}
              </div>
            </MenuItem>
          )
        })}
      </Menu>
    )
  },
)

const AddToVaultMenuOption = ({
  iconClassName,
  items,
  disabled,
}: {
  iconClassName: string
  items: DecryptedItemInterface[]
  disabled?: boolean
}) => {
  const application = useApplication()
  const { t } = useTranslation('sharing')
  const buttonRef = useRef<HTMLButtonElement>(null)

  const [isSubMenuOpen, setIsSubMenuOpen] = useState(false)

  const toggleSubMenu = useCallback(() => {
    setIsSubMenuOpen((isOpen) => !isOpen)
  }, [])

  if (!application.featuresController.isVaultsEnabled()) {
    return null
  }

  return (
    <>
      <MenuItem
        aria-haspopup="menu"
        className="justify-between"
        onClick={toggleSubMenu}
        onKeyDown={(event) => {
          if (event.key === KeyboardKey.Escape) {
            setIsSubMenuOpen(false)
          }
        }}
        ref={buttonRef}
        disabled={disabled}
      >
        <div className="flex items-center">
          <Icon type="safe-square" className={iconClassName} />
          {t('moveToVault')}
        </div>
        <Icon type="chevron-right" className="text-neutral rtl:-scale-x-100" />
      </MenuItem>
      <Popover
        title={t('moveToVault')}
        togglePopover={toggleSubMenu}
        anchorElement={buttonRef}
        open={isSubMenuOpen}
        side="inline-end"
        align="start"
        className="py-2"
        overrideZIndex="z-modal"
      >
        <VaultMenu items={items} />
      </Popover>
    </>
  )
}

export default observer(AddToVaultMenuOption)
