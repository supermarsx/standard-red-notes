import {
  DEFAULT_SELECTION_ACTIONS,
  LANGUAGE_PLACEHOLDER,
  type BuiltInSelectionActionId,
  type SelectionAction,
} from './selectionActions'

const presentation: Record<BuiltInSelectionActionId, [string, string?]> = {
  refine: ['assistantActionRefine', 'assistantPromptRefine'],
  expand: ['editor:viewExpandCommentsAction', 'assistantPromptExpand'],
  summarize: ['editor:contextSummarizeAI', 'assistantPromptSummarize'],
  translate: ['assistantActionTranslate', 'assistantPromptTranslate'],
  organize: ['notes:organize', 'assistantPromptOrganize'],
  ask: ['editor:contextAskAI'],
  explain: ['editor:contextExplainAI', 'assistantPromptExplain'],
  'organize-checklist': ['assistantActionOrganizeChecklist', 'assistantPromptOrganizeChecklist'],
  'categorize-tasks': ['assistantActionCategorizeTasks', 'assistantPromptCategorizeTasks'],
  'improve-tasks': ['assistantActionImproveTasks', 'assistantPromptImproveTasks'],
  'split-tasks': ['assistantActionSplitTasks', 'assistantPromptSplitTasks'],
}

/** Project built-in defaults into the current language without persisting a translated prompt on unrelated edits. */
export function presentSelectionAction(
  action: SelectionAction,
  copy: (key: string, values: Record<string, string>) => string,
): Pick<SelectionAction, 'label' | 'prompt'> {
  const original = !action.custom && DEFAULT_SELECTION_ACTIONS.find((item) => item.id === action.id)
  if (!original) {
    return { label: action.label, prompt: action.prompt }
  }
  const [labelKey, promptKey] = presentation[original.id as BuiltInSelectionActionId]
  return {
    label: copy(labelKey, { defaultValue: original.label }),
    prompt:
      promptKey && action.prompt === original.prompt
        ? copy(promptKey, { defaultValue: original.prompt, token: LANGUAGE_PLACEHOLDER })
        : action.prompt,
  }
}
