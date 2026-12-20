import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useApplication } from '@/Components/ApplicationProvider'
import { ApplicationEvent, SNNote } from '@standardrednotes/snjs'
import {
  EDITOR_VIEW_CHANGED,
  EditorViewPreferences,
  normalizeViewOverrides,
  noteViewOverrides,
  readEditorViewDefaults,
  mergeEditorView,
} from '@/View/editorViewPreferences'
import { loadNoteLayout, NOTE_LAYOUT_SETTINGS_CHANGED_EVENT } from '../Layout/layoutSettings'

export function useNoteViewPreferences(noteUuid: string | undefined, writable: boolean) {
  const { t } = useTranslation('editor')
  const application = useApplication()
  const read = useCallback(() => {
    const note = noteUuid ? application.items.findItem<SNNote>(noteUuid) : undefined
    const legacy = loadNoteLayout(noteUuid).navigation
    const overrides = noteViewOverrides(note)
    return {
      overrides,
      settings: mergeEditorView(readEditorViewDefaults(application), {
        ...(legacy.visible ? { tocVisible: true } : {}),
        ...(!legacy.showBookmarks ? { bookmarks: false } : {}),
        ...overrides,
      }),
    }
  }, [application, noteUuid])
  const [snapshot, setSnapshot] = useState(read)
  const latest = useRef(snapshot)
  const [saveFailed, setSaveFailed] = useState(false)
  useEffect(() => {
    const publish = (value: typeof snapshot) => {
      latest.current = value
      setSnapshot(value)
    }
    const reload = () => publish(read())
    const changed = (event: Event) => {
      const detail = (event as CustomEvent<{ noteUuid?: string; overrides?: unknown }>).detail
      if (detail?.noteUuid === noteUuid && detail.overrides) {
        const overrides = normalizeViewOverrides(detail.overrides)
        publish({
          overrides,
          settings: mergeEditorView(readEditorViewDefaults(application), { ...read().settings, ...overrides }),
        })
      } else if (!detail?.noteUuid) {
        reload()
      }
    }
    reload()
    window.addEventListener(EDITOR_VIEW_CHANGED, changed)
    window.addEventListener(NOTE_LAYOUT_SETTINGS_CHANGED_EVENT, reload)
    const stop = application.addEventObserver?.(async () => reload(), ApplicationEvent.PreferencesChanged)
    const stopItems = application.items.addObserver?.(['Note'], ({ changed: changedItems, inserted, unerrored }) => {
      if ([...changedItems, ...inserted, ...unerrored].some((item) => item.uuid === noteUuid)) {
        reload()
      }
    })
    return () => {
      window.removeEventListener(EDITOR_VIEW_CHANGED, changed)
      window.removeEventListener(NOTE_LAYOUT_SETTINGS_CHANGED_EVENT, reload)
      stop?.()
      stopItems?.()
    }
  }, [application, noteUuid, read])
  const update = useCallback(
    (patch: Partial<EditorViewPreferences>) => {
      const overrides = normalizeViewOverrides({ ...latest.current.overrides, ...patch })
      latest.current = {
        overrides,
        settings: mergeEditorView(readEditorViewDefaults(application), { ...latest.current.settings, ...overrides }),
      }
      setSnapshot(latest.current)
      window.dispatchEvent(new CustomEvent(EDITOR_VIEW_CHANGED, { detail: { noteUuid, overrides } }))
      const note = noteUuid ? application.items.findItem<SNNote>(noteUuid) : undefined
      if (writable && note && !note.locked && application.notesController?.patchNoteViewPreferences) {
        void application.notesController
          .patchNoteViewPreferences(note, patch)
          .then(() => setSaveFailed(false))
          .catch(() => setSaveFailed(true))
      }
    },
    [application, noteUuid, writable],
  )
  const error = saveFailed
    ? t('viewNoteSettingsSaveError', {
        defaultValue: 'The view is available, but its settings could not be saved to this note.',
      })
    : ''
  return { ...snapshot, update, error }
}
