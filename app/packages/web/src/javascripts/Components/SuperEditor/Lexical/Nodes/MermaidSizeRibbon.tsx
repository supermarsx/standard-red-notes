import { useTranslation } from 'react-i18next'
import { RibbonGroup } from './ObjectRibbon'
import { MermaidMaxHeightControl, type MermaidSettingsPanelProps } from './MermaidSettingsPanel'
import {
  MAX_MERMAID_HEIGHT_PX,
  MIN_MERMAID_HEIGHT_PX,
  normalizeMermaidHeight,
  normalizeMermaidWidth,
} from './MermaidWidth'

export function MermaidSizeRibbon({
  width,
  height,
  onWidthChange,
  onHeightChange,
  settings,
  onSettingsChange,
}: MermaidSettingsPanelProps) {
  const { t } = useTranslation('editor')
  const field = (axis: 'width' | 'height') => {
    const horizontal = axis === 'width'
    const value = String((horizontal ? width : height) ?? '')
    const label = horizontal ? t('mermaidUiWidth') : t('objectHeight')
    return (
      <label>
        {label}
        <input
          key={axis + value}
          className="w-24"
          dir="ltr"
          type={horizontal ? 'text' : 'number'}
          min={horizontal ? undefined : MIN_MERMAID_HEIGHT_PX}
          max={horizontal ? undefined : MAX_MERMAID_HEIGHT_PX}
          aria-label={label}
          title={horizontal ? t('mermaidUiWidthHelp') : label}
          defaultValue={value}
          placeholder={t('objectAuto')}
          onKeyDown={(event) => {
            event.stopPropagation()
            if (event.key === 'Escape') {
              event.currentTarget.value = value
            }
            if (event.key === 'Enter' || event.key === 'Escape') {
              event.preventDefault()
              event.currentTarget.blur()
            }
          }}
          onBlur={({ currentTarget: input }) => {
            const raw = input.value.trim()
            if (raw === value) {
              return
            }
            if (horizontal) {
              const next = normalizeMermaidWidth(raw)
              input.value = next ?? (raw ? value : '')
              if (!raw || next) {
                onWidthChange(next)
              }
            } else {
              const next = raw ? normalizeMermaidHeight(Number(raw)) : undefined
              input.value = String(next ?? '')
              onHeightChange(next)
            }
          }}
        />
      </label>
    )
  }
  return (
    <RibbonGroup label={t('dataTableChartLayout')}>
      {field('width')}
      {field('height')}
      <button
        type="button"
        disabled={!width && !height}
        title={t('mermaidUiFitContainerHelp')}
        onClick={() => {
          onWidthChange(undefined)
          onHeightChange(undefined)
        }}
      >
        {t('mermaidUiFitContainer')}
      </button>
      <div className="text-passive-1 px-1">{t('mermaidUiMaxHeight')}</div>
      <MermaidMaxHeightControl
        maxHeight={settings.maxHeight}
        onChange={(maxHeight) => onSettingsChange({ maxHeight })}
      />
    </RibbonGroup>
  )
}
