import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import Popover from '../Plugins/ToolbarPlugin/RibbonPopover'
import { RibbonGroup } from '../Plugins/ToolbarPlugin/RibbonGroup'
import { PageBandFields } from '../Layout/PageLayoutFields'
import { WatermarkFields } from '../Layout/WatermarkFields'
import {
  loadNoteLayout,
  NOTE_LAYOUT_SETTINGS_CHANGED_EVENT,
  PAGE_ZOOM_PRESETS,
  saveNoteLayout,
  type NoteLayout,
} from '../Layout/layoutSettings'

const selectClass = 'border-border bg-default text-text min-w-0 rounded border px-1 py-0.5'
const actionClass = 'border-border hover:bg-default rounded border px-2 py-1 text-start text-xs'

export function ViewPageTools({ noteUuid }: { noteUuid?: string }) {
  const { t, i18n } = useTranslation('editor')
  const [layout, setLayout] = useState(() => loadNoteLayout(noteUuid))
  const [open, setOpen] = useState<'bands' | 'watermark'>()
  const bandsAnchor = useRef<HTMLButtonElement>(null)
  const watermarkAnchor = useRef<HTMLButtonElement>(null)
  const pageMode = layout.pagedEditing ? layout.pageMovement : 'continuous'
  const showBands = layout.pagedEditing || layout.pagePreview
  useEffect(() => {
    const readLayout = () => setLayout(loadNoteLayout(noteUuid))
    readLayout()
    setOpen(undefined)
    window.addEventListener(NOTE_LAYOUT_SETTINGS_CHANGED_EVENT, readLayout)
    window.addEventListener('storage', readLayout)
    return () => {
      window.removeEventListener(NOTE_LAYOUT_SETTINGS_CHANGED_EVENT, readLayout)
      window.removeEventListener('storage', readLayout)
    }
  }, [noteUuid])
  useEffect(() => {
    if (!showBands) {
      setOpen((current) => (current === 'bands' ? undefined : current))
    }
  }, [showBands])
  const update = (patch: Partial<NoteLayout>) => {
    saveNoteLayout(noteUuid, { ...loadNoteLayout(noteUuid), ...patch })
  }
  const percent = Math.round(layout.readingZoom * 100)
  const formatter = new Intl.NumberFormat(i18n.resolvedLanguage, { style: 'percent' })
  return (
    <>
      <RibbonGroup label={t('viewPageGroup')}>
        <label className="flex items-center justify-between gap-1 text-xs">
          {t('viewPageMovement')}
          <select
            className={selectClass}
            value={pageMode}
            onChange={(event) => {
              const movement = event.target.value
              if (movement === 'vertical' || movement === 'horizontal') {
                update({ pagedEditing: true, pageMovement: movement })
              } else {
                update({ pagedEditing: false })
              }
            }}
          >
            <option value="continuous">{t('viewContinuous')}</option>
            <option value="vertical">{t('viewVerticalPages')}</option>
            <option value="horizontal">{t('viewSideToSidePages')}</option>
          </select>
        </label>
        <label className="flex items-center justify-between gap-1 text-xs">
          {t('viewPageWidth')}
          <select
            className={selectClass}
            value={layout.pageZoom}
            onChange={(event) => update({ pageZoom: Number(event.target.value) })}
          >
            {PAGE_ZOOM_PRESETS.map((zoom) => (
              <option key={zoom} value={zoom}>
                {zoom ? formatter.format(zoom) : t('viewFitPageWidth')}
              </option>
            ))}
          </select>
        </label>
        <div
          role="group"
          aria-label={t('documentZoom', { defaultValue: 'Document zoom' })}
          className="flex items-center justify-between gap-1 text-xs"
        >
          <button
            type="button"
            className={actionClass}
            aria-label={t('files:zoomOut')}
            disabled={percent <= 50}
            onClick={() => update({ readingZoom: (percent - 10) / 100 })}
          >
            −
          </button>
          <input
            type="range"
            min={50}
            max={300}
            step={5}
            value={percent}
            aria-label={t('documentZoom', { defaultValue: 'Document zoom' })}
            aria-valuetext={formatter.format(layout.readingZoom)}
            className="w-16 min-w-0 flex-1"
            onChange={(event) => update({ readingZoom: Number(event.target.value) / 100 })}
          />
          <button
            type="button"
            className={actionClass}
            aria-label={t('files:zoomIn')}
            disabled={percent >= 300}
            onClick={() => update({ readingZoom: (percent + 10) / 100 })}
          >
            +
          </button>
          <button
            type="button"
            className="hover:bg-default min-w-11 rounded px-1 py-1 tabular-nums"
            title={t('files:resetTo100', { scale: formatter.format(1) })}
            onClick={() => update({ readingZoom: 1 })}
          >
            {formatter.format(layout.readingZoom)}
          </button>
        </div>
      </RibbonGroup>
      <RibbonGroup label={t('viewGuidesGroup')}>
        {(
          [
            ['showRuler', t('viewRuler')],
            ['showGridlines', t('viewGridlines')],
            ['lineNumbers', t('viewLineNumbers', { defaultValue: 'Line numbers' })],
            ['minimap', t('viewDocumentMinimap', { defaultValue: 'Document minimap' })],
          ] as const
        ).map(([key, label]) => (
          <label key={key} className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={layout[key]}
              onChange={(event) => update({ [key]: event.target.checked })}
            />
            {label}
          </label>
        ))}
      </RibbonGroup>
      <RibbonGroup label={t('viewPageContentGroup')}>
        {showBands && (
          <button
            type="button"
            className={actionClass}
            ref={bandsAnchor}
            aria-haspopup="dialog"
            aria-expanded={open === 'bands'}
            onClick={() => setOpen(open === 'bands' ? undefined : 'bands')}
          >
            {t('viewPageBands')}
          </button>
        )}
        <button
          type="button"
          className={actionClass}
          ref={watermarkAnchor}
          aria-haspopup="dialog"
          aria-expanded={open === 'watermark'}
          onClick={() => setOpen(open === 'watermark' ? undefined : 'watermark')}
        >
          {t('watermark')}
        </button>
        <Popover
          title={open === 'bands' ? t('viewPageBands') : t('watermark')}
          anchorElement={open === 'bands' ? bandsAnchor : watermarkAnchor}
          open={open === 'watermark' || (open === 'bands' && showBands)}
          togglePopover={() => setOpen(undefined)}
          side="bottom"
          align="start"
          portal
        >
          <div className="flex max-h-[min(32rem,70dvh)] w-[min(26rem,calc(100dvw-2rem))] flex-col gap-3 overflow-y-auto p-3">
            {open === 'bands' && showBands ? (
              <PageBandFields layout={layout} onChange={update} />
            ) : (
              <WatermarkFields layout={layout} onChange={update} />
            )}
          </div>
        </Popover>
      </RibbonGroup>
    </>
  )
}
