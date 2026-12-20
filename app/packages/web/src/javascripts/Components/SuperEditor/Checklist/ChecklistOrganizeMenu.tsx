import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { $getSelection, $isRangeSelection, BaseSelection, SKIP_DOM_SELECTION_TAG } from 'lexical'
import Icon from '@/Components/Icon/Icon'
import ToolbarButton from '../Plugins/ToolbarPlugin/ToolbarButton'
import {
  $checklistOrganizationAvailability,
  $organizeCompletedTasks,
  ChecklistOrganizationAction,
} from './ChecklistTaskOrganization'

/** Explicit organization, without changing the automatic sorting preference. */
export function ChecklistOrganizeMenu({ flushChanges }: { flushChanges?: () => void }) {
  const { t } = useTranslation('editor')
  const [editor] = useLexicalComposerContext()
  const [editable, setEditable] = useState(editor.isEditable())
  const selection = useRef<BaseSelection | null>(null)
  const [available, setAvailable] = useState({ selection: false, section: false, 'completed-section': false })
  useEffect(() => {
    selection.current = null
    const refresh = () =>
      editor.getEditorState().read(() => {
        const current = $getSelection()
        if (current) {
          selection.current = current.clone()
        }
        const next = $checklistOrganizationAvailability(selection.current)
        setAvailable((previous) => {
          const unchanged =
            previous.selection === next.selection &&
            previous.section === next.section &&
            previous['completed-section'] === next['completed-section']
          return unchanged ? previous : next
        })
      })
    refresh()
    const stop = editor.registerUpdateListener(refresh)
    const stopEditable = editor.registerEditableListener(setEditable)
    return () => {
      stop()
      stopEditable()
    }
  }, [editor])
  const organize = (action: ChecklistOrganizationAction) => {
    if (!editor.isEditable()) {
      return
    }
    editor.update(
      () => {
        if (!editor.isEditable()) {
          return
        }
        const range = $getSelection() ?? selection.current
        if (!$isRangeSelection(range) || !$checklistOrganizationAvailability(range)[action]) {
          return
        }
        $organizeCompletedTasks(range, action)
      },
      { onUpdate: flushChanges, tag: SKIP_DOM_SELECTION_TAG },
    )
  }
  return (
    <>
      {(
        [
          {
            action: 'selection',
            label: t('ribbonGroup_selection'),
            description: t('checklistPanelOrganizeSelection'),
            icon: 'arrow-down',
          },
          {
            action: 'section',
            label: t('checklistPanelSection'),
            description: t('checklistPanelOrganizeSection'),
            icon: 'sort-descending',
          },
          {
            action: 'completed-section',
            label: t('scheduleCompleted'),
            description: t('checklistPanelOrganizeCompleted'),
            icon: 'list-check',
          },
        ] as const
      ).map(({ action, label, description, icon }) => (
        <ToolbarButton
          key={action}
          name={description}
          aria-label={description}
          className="justify-self-start"
          disabled={!editable || !available[action]}
          onSelect={() => organize(action)}
        >
          <Icon type={icon} size="custom" className="super-toolbar-icon !text-current" />
          <span className="ms-1.5 text-xs whitespace-nowrap">{label}</span>
        </ToolbarButton>
      ))}
    </>
  )
}
