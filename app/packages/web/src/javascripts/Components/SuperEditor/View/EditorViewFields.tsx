import { EditorViewPreferences } from '@/View/editorViewPreferences'
import layoutExtras from '@/Internationalization/Resources/en/layoutExtras'
import { Fragment } from 'react'
import { useTranslation } from 'react-i18next'
import { RibbonGroup } from '../Plugins/ToolbarPlugin/RibbonGroup'

export function EditorViewFields({
  value,
  onChange,
  ribbon = false,
}: {
  value: EditorViewPreferences
  onChange: (patch: Partial<EditorViewPreferences>) => void
  ribbon?: boolean
}) {
  const { t } = useTranslation('editor')
  const check = (
    key: 'tocVisible' | 'tocToggle' | 'bookmarks' | 'commentsVisible' | 'compactTitle' | 'compactTabs',
    label: string,
  ) => (
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" checked={value[key]} onChange={(event) => onChange({ [key]: event.target.checked })} />
      {label}
    </label>
  )
  const fields = [
    check('tocVisible', t('viewOpenToc', { defaultValue: 'Show table of contents' })),
    check('tocToggle', t('viewFloatingTocButton', { defaultValue: 'Show floating table-of-contents button' })),
    <label className={ribbon ? 'flex items-center justify-between gap-2 text-xs' : 'flex flex-col gap-1 text-sm'}>
      {ribbon
        ? t('viewTocShortPlacement', { defaultValue: 'Placement' })
        : t('viewTocPlacement', { defaultValue: 'Contents placement' })}
      <select
        aria-label={t('viewTocPanelPlacement', { defaultValue: 'Contents panel placement' })}
        className="border-border bg-default text-text rounded border px-2 py-1"
        value={value.tocMode}
        onChange={(event) => onChange({ tocMode: event.target.value as EditorViewPreferences['tocMode'] })}
      >
        <option value="right">{t('viewTocRight', { defaultValue: 'Right sidebar' })}</option>
        <option value="left">{t('viewTocLeft', { defaultValue: 'Left sidebar' })}</option>
        <option value="floating">{t('viewTocFloating', { defaultValue: 'Floating popup' })}</option>
      </select>
    </label>,
    check('bookmarks', t('viewTocBookmarks', { defaultValue: 'Include bookmarks' })),
    ...(['tocWidth', 'tocHeight'] as const).map((key) => (
      <label key={key} className="flex items-center justify-between gap-2 text-xs">
        {key === 'tocWidth'
          ? t('viewTocWidth', { defaultValue: 'Contents width' })
          : ribbon
            ? t('viewTocPopupHeight', { defaultValue: 'Popup height' })
            : t('viewTocFloatingHeight', { defaultValue: 'Floating contents height' })}
        <input
          className="border-border bg-default text-text w-20 rounded border px-2 py-1"
          type="number"
          min={key === 'tocWidth' ? 200 : 160}
          max={key === 'tocWidth' ? 600 : 900}
          value={value[key]}
          onChange={(event) => {
            if (event.target.value !== '') {
              onChange({ [key]: Number(event.target.value) })
            }
          }}
        />
      </label>
    )),
    check('commentsVisible', t('viewOpenComments', { defaultValue: 'Show comments panel' })),
    check('compactTitle', t('viewCompactTitle', { defaultValue: 'Compact title while writing' })),
    check('compactTabs', t('viewCompactTabs', { defaultValue: 'Compact note tabs while writing' })),
    <label className="flex items-center justify-between gap-2 text-xs">
      {t('viewChecklistBoxSizing', { defaultValue: 'Checklist box sizing' })}
      <select
        className="border-border bg-default text-text rounded border px-1 py-0.5"
        value={value.checklistBoxSizing}
        onChange={(event) => onChange({ checklistBoxSizing: event.target.value as 'font' | 'fixed' })}
      >
        <option value="font">{t('viewChecklistBoxFont', { defaultValue: 'Match item font' })}</option>
        <option value="fixed">{t('viewChecklistBoxFixed', { defaultValue: 'Fixed size' })}</option>
      </select>
    </label>,
    <label className="flex items-center justify-between gap-2 text-xs">
      {t('viewChecklistBoxScale', { defaultValue: 'Box scale (%)' })}
      <input
        type="number"
        min={50}
        max={200}
        step={5}
        disabled={value.checklistBoxSizing !== 'font'}
        className="border-border bg-default text-text w-20 rounded border px-2 py-1 disabled:opacity-40"
        value={value.checklistBoxScale}
        onChange={(event) => event.target.value && onChange({ checklistBoxScale: Number(event.target.value) })}
      />
    </label>,
    <label className="flex items-center justify-between gap-2 text-xs">
      {t('viewChecklistBoxPx', { defaultValue: 'Fixed box size (px)' })}
      <input
        type="number"
        min={10}
        max={64}
        disabled={value.checklistBoxSizing !== 'fixed'}
        className="border-border bg-default text-text w-20 rounded border px-2 py-1 disabled:opacity-40"
        value={value.checklistBoxSize}
        onChange={(event) => event.target.value && onChange({ checklistBoxSize: Number(event.target.value) })}
      />
    </label>,
  ]
  if (ribbon) {
    return (
      <>
        {(['viewTocGroup', 'viewTocSizeGroup', 'viewPanelsWritingGroup', 'viewChecklistBoxesGroup'] as const).map(
          (group, index) => (
            <RibbonGroup key={group} label={t(group, { defaultValue: layoutExtras[group] })}>
              {fields.slice(index * 3, index * 3 + 3).map((field, position) => (
                <Fragment key={position}>{field}</Fragment>
              ))}
            </RibbonGroup>
          ),
        )}
      </>
    )
  }
  return (
    <div className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
      {fields.map((field, index) => (
        <Fragment key={index}>{field}</Fragment>
      ))}
    </div>
  )
}
