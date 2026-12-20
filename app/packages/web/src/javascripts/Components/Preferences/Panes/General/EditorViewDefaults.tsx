import { useTranslation } from 'react-i18next'
import { useEffect, useState } from 'react'
import { ApplicationEvent } from '@standardrednotes/snjs'
import { useApplication } from '@/Components/ApplicationProvider'
import {
  EDITOR_VIEW_CHANGED,
  EDITOR_VIEW_DEFAULTS_KEY,
  EditorViewPreferences,
  normalizeEditorView,
  readEditorViewDefaults,
} from '@/View/editorViewPreferences'
import { EditorViewFields } from '@/Components/SuperEditor/View/EditorViewFields'
import PreferencesGroup from '../../PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '../../PreferencesComponents/PreferencesSegment'
import { Title, Text } from '../../PreferencesComponents/Content'

export default function EditorViewDefaults() {
  const { t } = useTranslation(['settings', 'editor'])
  const application = useApplication()
  const [value, setValue] = useState(() => readEditorViewDefaults(application))
  const [error, setError] = useState(false)
  useEffect(() => {
    const reload = () => setValue(readEditorViewDefaults(application))
    const remove = application.addEventObserver?.(async () => reload(), ApplicationEvent.PreferencesChanged)
    return () => {
      remove?.()
    }
  }, [application])
  const update = (patch: Partial<EditorViewPreferences>) => {
    const next = normalizeEditorView({ ...value, ...patch })
    setValue(next)
    void application
      .setPreference(EDITOR_VIEW_DEFAULTS_KEY, JSON.stringify(next))
      .then(() => {
        setError(false)
        window.dispatchEvent(new CustomEvent(EDITOR_VIEW_CHANGED))
      })
      .catch(() => setError(true))
  }
  return (
    <PreferencesGroup>
      <PreferencesSegment>
        <Title>{t('prefsEditorViewDefaults')}</Title>
        <Text>{t('prefsEditorViewDefaultsHelp', { view: t('editor:ribbonTab_view') })}</Text>
        <div className="mt-4">
          <EditorViewFields value={value} onChange={update} />
        </div>
        {error && <p role="alert">{t('prefsEditorViewSaveFailed')}</p>}
      </PreferencesSegment>
    </PreferencesGroup>
  )
}
