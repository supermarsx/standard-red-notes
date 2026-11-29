import { useState } from 'react'
import { useApplication } from '@/Components/ApplicationProvider'
import Switch from '@/Components/Switch/Switch'
import { HIDE_SINGLE_TAB, RECURRING_SUBTASKS, useEditorBehavior } from '@/View/editorBehavior'
import { Title, Text } from '../../PreferencesComponents/Content'
import PreferencesGroup from '../../PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '../../PreferencesComponents/PreferencesSegment'

export default function EditorBehavior() {
  const application = useApplication()
  const { policy, hideSingleTab, propagateSubtasks } = useEditorBehavior(application)
  const [error, setError] = useState(false)
  const save = (key: typeof HIDE_SINGLE_TAB, checked: boolean) => {
    void Promise.resolve(application.setPreference(key, checked as never)).then(
      () => setError(false),
      () => setError(true),
    )
  }

  return (
    <PreferencesGroup>
      <PreferencesSegment>
        <Title>Tabs and recurring tasks</Title>
        <div className="mt-2 flex flex-col gap-3">
          <Switch
            checked={hideSingleTab}
            disabled={policy.hideSingleTab !== undefined}
            onChange={(value) => save(HIDE_SINGLE_TAB, value)}
          >
            Hide the tab bar when only one tab is open
          </Switch>
          <Switch
            checked={propagateSubtasks}
            disabled={policy.allowRecurringSubtasks === false}
            onChange={(value) => save(RECURRING_SUBTASKS, value)}
          >
            Carry subtasks into recurring occurrences
          </Switch>
          <Text>Each recurring task can turn off its own subtask propagation in the Checklist ribbon.</Text>
          {(policy.hideSingleTab !== undefined || policy.allowRecurringSubtasks === false) && (
            <Text>Disabled controls are managed by your administrator.</Text>
          )}
          {error && <p role="alert">Your editor preference could not be saved.</p>}
        </div>
      </PreferencesSegment>
    </PreferencesGroup>
  )
}
