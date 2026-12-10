import { useTranslation } from 'react-i18next'
import { useEffect, useState } from 'react'
import { Title, Text } from '../../PreferencesComponents/Content'
import PreferencesGroup from '../../PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '../../PreferencesComponents/PreferencesSegment'
import { PageLayoutFields } from '@/Components/SuperEditor/Layout/PageLayoutFields'
import {
  DEFAULT_NOTE_LAYOUT,
  loadLayoutDefaults,
  NOTE_LAYOUT_SETTINGS_CHANGED_EVENT,
  normalizeNoteLayout,
  NoteLayout,
  saveLayoutDefaults,
} from '@/Components/SuperEditor/Layout/layoutSettings'

export default function PageLayoutDefaults() {
  const { t } = useTranslation(['settings', 'editor'])
  const [layout, setLayout] = useState(loadLayoutDefaults)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const reload = () => setLayout(loadLayoutDefaults())
    window.addEventListener(NOTE_LAYOUT_SETTINGS_CHANGED_EVENT, reload)
    window.addEventListener('storage', reload)
    return () => {
      window.removeEventListener(NOTE_LAYOUT_SETTINGS_CHANGED_EVENT, reload)
      window.removeEventListener('storage', reload)
    }
  }, [])
  const update = (patch: Partial<NoteLayout>) => {
    const next = normalizeNoteLayout({ ...layout, ...patch })
    setLayout(next)
    setFailed(!saveLayoutDefaults(next))
  }
  return (
    <PreferencesGroup>
      <PreferencesSegment>
        <Title>{t('prefsPageLayoutDefaults')}</Title>
        <Text>
          {t('prefsPageLayoutDefaultsHelp', {
            layout: t('editor:ribbonTab_layout'),
            pageSize: t('editor:layoutPageSize'),
            reset: t('editor:layoutReset'),
          })}
        </Text>
        <Text>{t('prefsPageLayoutExportHelp')}</Text>
        <div className="mt-4">
          <PageLayoutFields layout={layout} onChange={update} />
        </div>
        {failed && (
          <p role="alert" className="text-danger mt-2 text-sm">
            {t('prefsPageLayoutSaveFailed')}
          </p>
        )}
        <button type="button" className="text-info mt-4 text-sm underline" onClick={() => update(DEFAULT_NOTE_LAYOUT)}>
          {t('prefsPageLayoutRestore')}
        </button>
      </PreferencesSegment>
    </PreferencesGroup>
  )
}
