import { IconType, classNames } from '@standardrednotes/snjs'
import { ElementFormatType } from 'lexical'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import IconButton from '@/Components/Button/IconButton'
import StyledTooltip from '@/Components/StyledTooltip/StyledTooltip'
import { ImageAlignmentOptions } from '@/Components/FilePreview/ImageAlignmentOptions'
import { getOverflows } from '@/Components/Popover/Utils/Collisions'
import { ownSuperEditorContentElement } from '../../ownSuperEditorElements'
import { ImageFloat, ImageSizePreset } from './ImageToolsTypes'

export type ImageToolbarProps = {
  /** Whether the toolbar is shown (image selected/hovered). */
  visible: boolean
  alignment: ElementFormatType
  onAlignmentChange: (format: ElementFormatType) => void
  onPresetSelect: (preset: ImageSizePreset) => void
  float: ImageFloat
  onFloatChange: (float: ImageFloat) => void
  captionEnabled: boolean
  onToggleCaption: () => void
  /**
   * The element the toolbar should be kept within. Defaults to the Super editor content
   * element this toolbar is rendered inside — resolved from the toolbar's own node, never
   * by id: every open note renders `#super-editor-content`, so an id lookup would clamp
   * this toolbar to a DIFFERENT note's editor box (t112).
   */
  boundaryElement?: HTMLElement | null
}

const Presets: ImageSizePreset[] = ['small', 'medium', 'large', 'full']

/**
 * Word-style floating image toolbar shown above a selected image. Groups:
 *   - alignment (left / center / right) via the shared ImageAlignmentOptions
 *   - size presets (Small / Medium / Large / Full width)
 *   - text-wrap / float toggle (none / left / right) — see ImageToolsTypes for
 *     why this is a margin-based float and NOT true Word text-wrap
 *   - caption toggle
 *
 * Reuses IconButton + StyledTooltip for visual consistency and stays within the
 * editor viewport via getOverflows (so it remains usable on mobile).
 */
export default function ImageToolbar({
  visible,
  alignment,
  onAlignmentChange,
  onPresetSelect,
  float,
  onFloatChange,
  captionEnabled,
  onToggleCaption,
  boundaryElement,
}: ImageToolbarProps) {
  const { t } = useTranslation('editor')
  const [showPresets, setShowPresets] = useState(false)

  if (!visible) {
    return null
  }

  const cycleFloat = () => {
    const next: ImageFloat = float === 'none' ? 'left' : float === 'left' ? 'right' : 'none'
    onFloatChange(next)
  }

  const floatLabel = t(`editorControlsImageFloat_${float}`)
  const resizeLabel = t('editorControlsImageResize')
  const captionLabel = t(captionEnabled ? 'editorControlsImageRemoveCaption' : 'editorControlsImageAddCaption')

  return (
    <div
      data-image-toolbar="true"
      className="absolute bottom-full left-1/2 z-30 w-max -translate-x-1/2 px-1 pb-1"
      onClick={(e) => {
        e.preventDefault()
        e.stopPropagation()
      }}
      onMouseDown={(e) => e.preventDefault()}
      ref={(popover) => {
        const editorRoot = boundaryElement ?? ownSuperEditorContentElement(popover)
        if (!popover || !editorRoot) {
          return
        }
        const editorRootRect = editorRoot.getBoundingClientRect()
        const popoverRect = popover.getBoundingClientRect()
        const overflows = getOverflows(popoverRect, editorRootRect)
        if (overflows.top > 0) {
          popover.style.setProperty('--tw-translate-y', `${overflows.top}px`)
        }
      }}
    >
      <div className="divide-border border-border bg-default flex flex-wrap items-center gap-0.5 divide-x rounded border shadow-md">
        <div className="flex items-center gap-1 px-1 py-0.5">
          <ImageAlignmentOptions alignment={alignment} changeAlignment={onAlignmentChange} />
        </div>

        <div className="relative flex items-center px-1 py-0.5">
          <StyledTooltip label={resizeLabel} localizeLabel={false}>
            <IconButton
              className="hover:bg-contrast rounded p-1"
              icon={'image' as IconType}
              title={resizeLabel}
              focusable={true}
              onClick={(e) => {
                e.preventDefault()
                e.stopPropagation()
                setShowPresets((v) => !v)
              }}
              onMouseDown={(e) => e.preventDefault()}
            />
          </StyledTooltip>
          {showPresets && (
            <div className="border-border bg-default absolute top-full left-0 z-40 mt-1 flex flex-col rounded border py-1 shadow-md">
              {Presets.map((preset) => (
                <button
                  key={preset}
                  className="hover:bg-contrast px-3 py-1.5 text-left text-sm"
                  onClick={(e) => {
                    e.preventDefault()
                    e.stopPropagation()
                    onPresetSelect(preset)
                    setShowPresets(false)
                  }}
                  onMouseDown={(e) => e.preventDefault()}
                >
                  {t(`editorControlsImageSize_${preset}`)}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center px-1 py-0.5">
          <StyledTooltip label={floatLabel} localizeLabel={false}>
            <IconButton
              className={classNames('hover:bg-contrast rounded p-1', float !== 'none' && '!bg-info text-info-contrast')}
              icon={'line-width' as IconType}
              title={floatLabel}
              focusable={true}
              onClick={(e) => {
                e.preventDefault()
                e.stopPropagation()
                cycleFloat()
              }}
              onMouseDown={(e) => e.preventDefault()}
            />
          </StyledTooltip>
        </div>

        <div className="flex items-center px-1 py-0.5">
          <StyledTooltip label={captionLabel} localizeLabel={false}>
            <IconButton
              className={classNames('hover:bg-contrast rounded p-1', captionEnabled && '!bg-info text-info-contrast')}
              icon={'text-paragraph-long' as IconType}
              title={captionLabel}
              focusable={true}
              onClick={(e) => {
                e.preventDefault()
                e.stopPropagation()
                onToggleCaption()
              }}
              onMouseDown={(e) => e.preventDefault()}
            />
          </StyledTooltip>
        </div>
      </div>
    </div>
  )
}
