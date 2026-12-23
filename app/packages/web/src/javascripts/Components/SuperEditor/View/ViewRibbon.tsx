import { useEffect, useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'
import { useLexicalEditable } from '@lexical/react/useLexicalEditable'
import { EditorViewFields } from './EditorViewFields'
import { useNoteViewPreferences } from './useNoteViewPreferences'
import { useEditorControlsState } from '../EditorControlsContext'
import { ViewPageTools } from './ViewPageTools'
import { ViewBookmarks } from './ViewBookmarks'
import { useApplication } from '@/Components/ApplicationProvider'
import { EDITOR_VIEW_DEFAULTS_KEY } from '@/View/editorViewPreferences'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { installChecklistBoxSizing } from './checklistBoxSizing'

export function NoteViewPreferencesBridge({ noteUuid }: { noteUuid?: string }) {
  const [editor] = useLexicalComposerContext()
  const application = useApplication()
  const editable = useLexicalEditable()
  const { settings, overrides } = useNoteViewPreferences(noteUuid, editable)
  const controls = useEditorControlsState()
  const defaultsConfigured = application.getPreference?.(EDITOR_VIEW_DEFAULTS_KEY, undefined) !== undefined
  useEffect(
    () =>
      installChecklistBoxSizing(editor, {
        checklistBoxSizing: settings.checklistBoxSizing,
        checklistBoxScale: settings.checklistBoxScale,
        checklistBoxSize: settings.checklistBoxSize,
      }),
    [editor, settings.checklistBoxSizing, settings.checklistBoxScale, settings.checklistBoxSize],
  )
  useEffect(() => {
    if (defaultsConfigured || overrides.commentsVisible !== undefined || settings.commentsVisible) {
      controls.setCommentsLayout({ commentsOpen: settings.commentsVisible })
    }
  }, [controls, defaultsConfigured, overrides.commentsVisible, settings.commentsVisible])
  return null
}
export default function ViewRibbon({ noteUuid }: { noteUuid?: string }) {
  const { t } = useTranslation('editor')
  const editable = useLexicalEditable()
  const { settings, update, error } = useNoteViewPreferences(noteUuid, editable)
  const controls = useEditorControlsState()
  const state = useSyncExternalStore(controls.subscribe, controls.getSnapshot)
  return (
    <div
      role="toolbar"
      aria-label={t('viewRibbonTools', { defaultValue: 'View tools' })}
      className="flex w-full min-w-0 flex-none flex-col"
    >
      <div className="super-toolbar flex w-full min-w-0 flex-nowrap items-start gap-1.5 overflow-x-auto overflow-y-hidden p-1">
        <ViewPageTools noteUuid={noteUuid} />
        <ViewBookmarks key={noteUuid} noteUuid={noteUuid} editable={editable} />
        <EditorViewFields
          ribbon
          value={{ ...settings, commentsVisible: state.commentsOpen }}
          onChange={(patch) => {
            if (patch.commentsVisible !== undefined) {
              controls.setCommentsLayout({ commentsOpen: patch.commentsVisible })
            }
            update(patch)
          }}
        />
      </div>
      {!editable && (
        <p role="status" className="text-passive-1 px-2 pb-1 text-xs leading-snug">
          {t('viewReadOnlyScope', { defaultValue: 'View changes apply to this open read-only note.' })}
        </p>
      )}
      {error && (
        <p role="alert" className="text-danger px-2 pb-1 text-xs leading-snug">
          {error}
        </p>
      )}
    </div>
  )
}
