import layoutExtras from '@/Internationalization/Resources/en/layoutExtras'
import { useTranslation } from 'react-i18next'
import { NoteLayout } from './layoutSettings'

/** Screen-only controls shared by the Layout ribbon; no editor mutations. */
export function ScreenNavigationControls({
  layout,
  onChange,
}: {
  layout: NoteLayout
  onChange: (patch: Partial<NoteLayout>) => void
}) {
  const { t } = useTranslation('editor')
  return (
    <fieldset className="border-border mt-3 flex flex-col gap-2 rounded-md border p-3">
      <legend className="px-1 text-sm font-medium">
        {t('layoutEditorNavigation', { defaultValue: 'Editor navigation' })}
      </legend>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={layout.lineNumbers}
          onChange={(event) => onChange({ lineNumbers: event.target.checked })}
        />
        {t('viewLineNumbers', { defaultValue: 'Line numbers' })}
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={layout.minimap}
          onChange={(event) => onChange({ minimap: event.target.checked })}
        />
        {t('layoutNavigationMinimap', { defaultValue: 'Minimap' })}
      </label>
      <p className="text-passive-1 text-xs">
        {t('layoutNavigationHelp', {
          defaultValue: layoutExtras.layoutNavigationHelp,
        })}
      </p>
    </fieldset>
  )
}
