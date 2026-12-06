import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import Icon from '../Icon/Icon'
import Popover from '../Popover/Popover'
import Menu from '../Menu/Menu'
import MenuItem from '../Menu/MenuItem'
import MenuItemSeparator from '../Menu/MenuItemSeparator'
import MenuRadioButtonItem from '../Menu/MenuRadioButtonItem'
import { TileLayout } from './TileLayout'

export type PaneLayoutOptions = {
  layout: TileLayout
  tileCount: number
  onLayoutChange: (layout: TileLayout) => void
  onAddTile: () => void
  canAddTile: boolean
}
const layouts = [
  { value: TileLayout.Single, label: 'notePaneTabs' },
  { value: TileLayout.Columns, label: 'notePaneColumnsDescription' },
  { value: TileLayout.Rows, label: 'notePaneRowsDescription' },
  { value: TileLayout.Grid, label: 'notePaneGrid' },
] as const

export default function PaneLayoutMenu({
  layout,
  tileCount,
  onLayoutChange,
  onAddTile,
  canAddTile,
  canSplit,
}: PaneLayoutOptions & { canSplit: boolean }) {
  const { t } = useTranslation('settings')
  const [open, setOpen] = useState(false)
  const anchor = useRef<HTMLButtonElement>(null)
  const layoutTitle = t('notePaneLayouts')
  const close = () => {
    setOpen(false)
    anchor.current?.focus()
  }
  return (
    <>
      <button
        type="button"
        ref={anchor}
        aria-label={layoutTitle}
        title={layoutTitle}
        aria-haspopup="menu"
        aria-expanded={open}
        className="border-border bg-contrast text-passive-0 hover:text-text flex h-9 w-7 flex-shrink-0 touch-manipulation items-center justify-center rounded border md:h-auto md:w-auto md:p-1"
        onClick={() => setOpen((value) => !value)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown') {
            event.preventDefault()
            setOpen(true)
          }
        }}
      >
        <Icon type="chevron-down" size="small" />
      </button>
      <Popover
        title={layoutTitle}
        anchorElement={anchor}
        open={open}
        togglePopover={close}
        disableMobileFullscreenTakeover
        className="py-1"
        containerClassName="!w-64 !min-w-0"
      >
        <Menu a11yLabel={layoutTitle} closeMenu={close}>
          <li className="text-passive-1 px-3 py-1 text-xs">{t('notePaneOpenCount', { count: tileCount })}</li>
          {layouts.map(({ value, label }) => (
            <MenuRadioButtonItem
              key={value}
              checked={layout === value}
              disabled={value !== TileLayout.Single && !canSplit}
              onClick={() => {
                close()
                onLayoutChange(value)
              }}
            >
              {t(label)}
            </MenuRadioButtonItem>
          ))}
          <MenuItemSeparator />
          <MenuItem
            icon="add"
            disabled={!canAddTile || !canSplit}
            onClick={() => {
              close()
              onAddTile()
            }}
          >
            {t('notePaneOpenSelectedTile')}
          </MenuItem>
        </Menu>
      </Popover>
    </>
  )
}
