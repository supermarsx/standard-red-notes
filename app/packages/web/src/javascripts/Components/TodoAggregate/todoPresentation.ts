import type { TFunction } from 'i18next'
import { formatChecklistDue } from '../SuperEditor/Checklist/checklistDueDate'
import {
  formatChecklistOccurrenceSummary,
  formatChecklistRecurrenceText,
  formatChecklistScheduleUnit,
} from '../SuperEditor/Checklist/checklistSchedulePresentation'
import type { TodoItem } from './allTodos'

/** Reused for all rows in the view or printout. Keep editable data and ISO dates untouched. */
export function createTodoPresentation(t: TFunction<'editor'>, locale: string) {
  const formatUnit = (amount: number, unit: string) => formatChecklistScheduleUnit(locale, amount, unit)
  const dueLabels = {
    completed: () => t('scheduleCompleted'),
    remaining: (duration: string) => t('scheduleRemaining', { duration }),
    overdue: (duration: string) => t('scheduleOverdue', { duration }),
    summary: (date: string, status: string) => t('scheduleSummary', { date, status }),
  }
  return {
    due: (item: TodoItem, now: number) => {
      return item.dueAt ? formatChecklistDue(item.dueAt, item.checked, now, locale, dueLabels, formatUnit) : undefined
    },
    recurrence: ({ recurrence }: TodoItem) => {
      return recurrence
        ? formatChecklistRecurrenceText(recurrence, locale, (key, values) => t(key, values ?? {}))
        : undefined
    },
    rowLabel: (item: TodoItem) =>
      (item.occurrenceSummary &&
        formatChecklistOccurrenceSummary(item.occurrenceSummary, locale, undefined, (key, values) => t(key, values))) ||
      item.text,
  }
}

/** Bridge failures originate in the shared checklist editor. Keep the saved reason language-neutral. */
const bridgeReasons: Record<string, string> = {
  'The todo could not be updated.': 'todoUpdateFailed',
  'The source note editor is not ready for this action.': 'todoEditorNotReady',
  'This todo is unavailable or read-only.': 'todoReadOnly',
  'Choose a valid due date and time.': 'todoInvalidDateTime',
  'Choose a valid recurrence.': 'todoInvalidRecurrence',
  'This todo changed before the action could be applied.': 'todoTaskChanged',
  'The source note editor changed while the update was being saved.': 'todoOwnerChanged',
  'The source note editor is no longer the active mutation owner.': 'todoOwnerChanged',
  'The checklist update could not be saved safely.': 'todoSaveUnsafe',
}

export function todoBridgeReason(reason: string): string {
  return bridgeReasons[reason] ?? 'todoUpdateFailed'
}
