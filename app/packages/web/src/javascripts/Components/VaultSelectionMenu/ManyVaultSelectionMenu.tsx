import { FunctionComponent, useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import Menu from '../Menu/Menu'
import { useApplication } from '../ApplicationProvider'
import { ContentType, VaultListingInterface } from '@standardrednotes/snjs'
import { observer } from 'mobx-react-lite'
import VaultSelectMenuItemWithOptions from './MenuItemWithVaultOption'
import Icon from '../Icon/Icon'
import MenuSwitchButtonItem from '../Menu/MenuSwitchButtonItem'

const ManyVaultSelectionMenu: FunctionComponent = () => {
  const application = useApplication()
  const { t } = useTranslation('sharing')

  const [vaults, setVaults] = useState(() => application.vaults.getVaults())
  useEffect(() => {
    return application.items.streamItems(ContentType.TYPES.VaultListing, () => {
      setVaults(application.vaults.getVaults())
    })
  }, [application.items, application.vaults])

  const isVaultVisible = useCallback(
    (vault: VaultListingInterface) => {
      return !application.vaultDisplayService.isVaultDisabledOrLocked(vault)
    },
    [application],
  )

  const toggleVault = useCallback(
    (vault: VaultListingInterface) => {
      if (isVaultVisible(vault)) {
        application.vaultDisplayService.hideVault(vault)
      } else {
        application.vaultDisplayService.unhideVault(vault)
      }
    },
    [isVaultVisible, application],
  )

  return (
    <Menu a11yLabel={t('vaultSelectionMenu')}>
      {!vaults.length && <div className="py-1 text-center">{t('noVaultsFound')}</div>}
      {vaults.map((vault) => (
        <VaultSelectMenuItemWithOptions vault={vault} key={vault.uuid}>
          <MenuSwitchButtonItem
            className="flex-grow !px-0 focus:!bg-transparent"
            onChange={() => {
              toggleVault(vault)
            }}
            checked={isVaultVisible(vault)}
          >
            <Icon type={vault.iconString} className="text-neutral mr-2" />
            <div className="flex w-full items-center gap-1">
              {vault.name}
              {application.vaultLocks.isVaultLocked(vault) && <Icon className="ml-1" type="lock" size={'small'} />}
            </div>
          </MenuSwitchButtonItem>
        </VaultSelectMenuItemWithOptions>
      ))}
    </Menu>
  )
}

export default observer(ManyVaultSelectionMenu)
