import { FunctionComponent } from 'react'
import { useTranslation } from 'react-i18next'
import { classNames } from '@standardrednotes/utils'
import Icon from '../Icon/Icon'
import { TileLayout } from './TileLayout'

type Props = {
  layout: TileLayout
  onLayoutChange: (layout: TileLayout) => void
  tileCount: number
  onAddTile: () => void
  canAddTile: boolean
}

const layoutOptions = [
  { layout: TileLayout.Single, label: 'notePaneSingle' },
  { layout: TileLayout.Columns, label: 'notePaneColumns' },
  { layout: TileLayout.Rows, label: 'notePaneRows' },
  { layout: TileLayout.Grid, label: 'notePaneGrid' },
] as const

const TilesToolbar: FunctionComponent<Props> = ({ layout, onLayoutChange, tileCount, onAddTile, canAddTile }) => {
  const { t } = useTranslation('settings')
  return (
    <div className="border-border bg-default flex flex-shrink-0 flex-wrap items-center gap-2 overflow-x-auto border-b px-3 py-1.5">
      <span className="text-passive-1 text-xs font-semibold">{t('notePaneTileCount', { count: tileCount })}</span>

      <div className="border-border flex items-center overflow-hidden rounded border">
        {layoutOptions.map((option) => {
          const isActive = option.layout === layout
          return (
            <button
              key={option.layout}
              type="button"
              title={t('notePaneLayoutLabel', { layout: t(option.label) })}
              aria-pressed={isActive}
              onClick={() => onLayoutChange(option.layout)}
              className={classNames(
                'touch-manipulation px-3 py-1.5 text-xs lg:px-2 lg:py-1',
                isActive ? 'bg-info text-info-contrast' : 'bg-default text-text hover:bg-contrast',
              )}
            >
              {t(option.label)}
            </button>
          )
        })}
      </div>

      <button
        type="button"
        title={t('notePaneOpenSelectedTile')}
        onClick={onAddTile}
        disabled={!canAddTile}
        className={classNames(
          'border-border flex touch-manipulation items-center gap-1 rounded border px-3 py-1.5 text-xs lg:px-2 lg:py-1',
          canAddTile ? 'text-text hover:bg-contrast' : 'text-passive-2 cursor-not-allowed',
        )}
      >
        <Icon type="add" size="small" />
        {t('notePaneAddTile')}
      </button>
    </div>
  )
}

export default TilesToolbar
