import { ComponentPropsWithoutRef, forwardRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ToastType } from '@standardrednotes/toast'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'
import type { WebApplication } from '@/Application/WebApplication'
import type { AppPaneId } from '../Panes/AppPaneMetadata'
import Menu from '../Menu/Menu'
import MenuItem from '../Menu/MenuItem'
import Popover from '../Popover/Popover'
import { sidebarMenuHandlers } from './sidebarMenuHandlers'

export type SidebarAction = {
  label: string
  run: () => void
  disabled?: boolean
  danger?: boolean
}

type Props = Omit<ComponentPropsWithoutRef<'button'>, 'onClick'> & {
  onClick: () => void
  actionLabel?: string
  menuTitle: string
  actions?: () => SidebarAction[]
  pane?: { controller: WebApplication['paneController']; id: AppPaneId }
}

const SidebarButton = forwardRef<HTMLButtonElement, Props>(
  ({ menuTitle, actionLabel, actions, pane, ...props }, ref) => {
    const { t } = useTranslation('common')
    const [anchor, setAnchor] = useState<{ x: number; y: number; button: HTMLElement } | null>(null)
    const close = () => {
      setAnchor(null)
      anchor?.button.focus({ preventScroll: true })
    }
    const items: SidebarAction[] = []
    if (anchor) {
      items.push({ label: actionLabel ?? t('open'), run: props.onClick })
      if (pane?.controller.viewTabs.some((tab) => tab.id === pane.id)) {
        items.push({
          label: t('settings:closeTab', { title: menuTitle }),
          run: () => pane.controller.closeViewTab(pane.id),
        })
      }
      items.push(...(actions?.() ?? []))
      items.push({
        label: t('copy'),
        run: async () => {
          try {
            await navigator.clipboard.writeText(menuTitle)
          } catch {
            addLocalizedToast({ type: ToastType.Error }, () => ({ message: t('settings:copyToClipboardFailed') }))
          }
        },
      })
    }
    return (
      <>
        <button
          type="button"
          ref={ref}
          {...props}
          {...sidebarMenuHandlers((x, y, button) => setAnchor({ x, y, button }))}
        />
        {anchor && (
          <Popover compactMenu title={menuTitle} open anchorPoint={anchor} togglePopover={close} className="py-2">
            <Menu a11yLabel={menuTitle} closeMenu={close}>
              {items.map((item) => (
                <MenuItem
                  key={item.label}
                  disabled={item.disabled}
                  onClick={() => {
                    close()
                    item.run()
                  }}
                >
                  <span className={item.danger ? 'text-danger' : undefined}>{item.label}</span>
                </MenuItem>
              ))}
            </Menu>
          </Popover>
        )}
      </>
    )
  },
)
export default SidebarButton
