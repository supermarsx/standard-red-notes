import SidebarButton from './SidebarButton'
import { ContentType } from '@standardrednotes/snjs'
import { useEffect, useState, useId } from 'react'
import { useTranslation } from 'react-i18next'
import { observer } from 'mobx-react-lite'
import { useApplication } from '../ApplicationProvider'
import Icon from '../Icon/Icon'

export default observer(function VaultsSection() {
  const app = useApplication()
  const { t } = useTranslation('settings')
  const id = useId()
  const [expanded, setExpanded] = useState(true)
  const [vaults, setVaults] = useState(() => app.vaults.getVaults())
  useEffect(() => app.items.streamItems(ContentType.TYPES.VaultListing, () => setVaults(app.vaults.getVaults())), [app])
  if (!vaults.length) {
    return null
  }
  const display = app.vaultDisplayService
  return (
    <section>
      <div className="section-title-bar">
        <div className="section-title-bar-header">
          <button
            type="button"
            className="hover:text-text flex min-w-0 items-center gap-1 text-start text-base font-bold md:text-sm"
            aria-controls={id}
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
          >
            <Icon
              type={expanded ? 'menu-arrow-down-alt' : 'menu-arrow-right'}
              className={expanded ? '' : 'rtl:-scale-x-100'}
            />
            {t('vaults')}
          </button>
          <button
            type="button"
            className="ms-auto me-2"
            aria-label={t('sharing:openVaultSettings')}
            onClick={() => app.preferencesController.openPreferences('vaults')}
          >
            <Icon type="settings" size="small" />
          </button>
        </div>
      </div>
      <div id={id} hidden={!expanded} className="mx-2">
        {vaults.map((vault) => {
          const selected = display.isVaultExclusivelyShown(vault)
          return (
            <SidebarButton
              menuTitle={vault.name}
              actionLabel={selected ? t('sharing:selectionModeMultiple') : t('common:open')}
              actions={() => [
                {
                  label: t('sharing:openVaultSettings'),
                  run: () => app.preferencesController.openPreferences('vaults'),
                },
              ]}
              key={vault.uuid}
              type="button"
              aria-pressed={selected}
              className="hover:bg-contrast aria-pressed:bg-info-backdrop aria-pressed:text-info flex w-full items-center gap-2 rounded px-3 py-1.5 text-start text-sm"
              onClick={() => (selected ? display.changeToMultipleVaultDisplayMode() : display.showOnlyVault(vault))}
            >
              <Icon type="safe-square" size="small" />
              <bdi className="truncate">{vault.name}</bdi>
              {app.vaultLocks.isVaultLocked(vault) && <Icon type="lock" size="small" className="ms-auto" />}
            </SidebarButton>
          )
        })}
      </div>
    </section>
  )
})
