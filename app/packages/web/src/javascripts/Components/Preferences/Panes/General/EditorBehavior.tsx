import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useApplication } from '@/Components/ApplicationProvider'
import Switch from '@/Components/Switch/Switch'
import {
  FORM_BUILDER,
  HIDE_SINGLE_TAB,
  LEGACY_NOTE_TYPES,
  LOCAL_MULTI_CURSOR,
  RECURRING_SUBTASKS,
  useEditorBehavior,
} from '@/View/editorBehavior'
import { Title, Text } from '../../PreferencesComponents/Content'
import PreferencesGroup from '../../PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '../../PreferencesComponents/PreferencesSegment'

export default function EditorBehavior() {
  const application = useApplication()
  const { t } = useTranslation('settings')
  const { policy, hideSingleTab, propagateSubtasks, localMultiCursorEnabled, showLegacyNoteTypes, formBuilderEnabled } =
    useEditorBehavior(application)
  const [error, setError] = useState(false)
  const save = (
    key:
      | typeof HIDE_SINGLE_TAB
      | typeof RECURRING_SUBTASKS
      | typeof LOCAL_MULTI_CURSOR
      | typeof LEGACY_NOTE_TYPES
      | typeof FORM_BUILDER,
    checked: boolean,
  ) => {
    void application.setPreference(key, checked).then(
      () => setError(false),
      () => setError(true),
    )
  }

  return (
    <PreferencesGroup>
      <PreferencesSegment>
        <Title>{t('editingBehavior')}</Title>
        <div className="mt-2 flex flex-col gap-3">
          <Switch
            checked={showLegacyNoteTypes}
            disabled={policy.showLegacyNoteTypes !== undefined}
            onChange={(value) => save(LEGACY_NOTE_TYPES, value)}
          >
            {t('showLegacyNoteTypes')}
          </Switch>
          <Text>{t('showLegacyNoteTypesHelp')}</Text>
          <Switch
            checked={formBuilderEnabled}
            disabled={policy.formBuilderEnabled !== undefined}
            onChange={(value) => save(FORM_BUILDER, value)}
          >
            {t('formBuilder')}
          </Switch>
          <Text>{t('formBuilderHelp')}</Text>
          <Switch
            checked={localMultiCursorEnabled}
            disabled={policy.localMultiCursorEnabled === false}
            onChange={(value) => save(LOCAL_MULTI_CURSOR, value)}
          >
            {t('localMultiCursor')}
          </Switch>
          <Text>{t('localMultiCursorHelp')}</Text>
          <Switch
            checked={hideSingleTab}
            disabled={policy.hideSingleTab !== undefined}
            onChange={(value) => save(HIDE_SINGLE_TAB, value)}
          >
            {t('hideSingleTabBar')}
          </Switch>
          <Switch
            checked={propagateSubtasks}
            disabled={policy.allowRecurringSubtasks === false}
            onChange={(value) => save(RECURRING_SUBTASKS, value)}
          >
            {t('carryRecurringSubtasks')}
          </Switch>
          <Text>{t('carryRecurringSubtasksHelp')}</Text>
          {(policy.showLegacyNoteTypes !== undefined ||
            policy.formBuilderEnabled !== undefined ||
            policy.hideSingleTab !== undefined ||
            policy.allowRecurringSubtasks === false ||
            policy.localMultiCursorEnabled === false) && <Text>{t('editorControlsManaged')}</Text>}
          {error && <p role="alert">{t('editorPreferenceSaveFailed')}</p>}
        </div>
      </PreferencesSegment>
    </PreferencesGroup>
  )
}
