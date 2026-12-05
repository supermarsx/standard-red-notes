import type { TFunction } from 'i18next'
import { checklistOccurrenceSummaryText } from '../SuperEditor/Checklist/checklistBackfill'
import { formatChecklistDue } from '../SuperEditor/Checklist/checklistDueDate'
import type { TodoItem } from './allTodos'

/** Reused for all rows in the view or printout. Keep editable data and ISO dates untouched. */
export function createTodoPresentation(t: TFunction<'editor'>, locale: string) {
  const units = new Map<string, Intl.NumberFormat>()
  const formatUnit = (amount: number, unit: string) => {
    let formatter = units.get(unit)
    if (!formatter) {
      formatter = new Intl.NumberFormat(locale, { style: 'unit', unit, unitDisplay: 'short' })
      units.set(unit, formatter)
    }
    return formatter.format(amount)
  }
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
      if (!recurrence) {
        return undefined
      }
      const rule =
        recurrence.frequency === 'custom'
          ? t('todoEveryInterval', { interval: formatUnit(recurrence.interval, recurrence.unit) })
          : t(`scheduleRepeat_${recurrence.frequency}`)
      return t('todoRecurrenceZone', { rule, zone: recurrence.anchor.timeZone })
    },
    rowLabel: (item: TodoItem) =>
      (item.occurrenceSummary &&
        checklistOccurrenceSummaryText(item.occurrenceSummary, locale, undefined, (n, oldest, newest) => {
          return n === 1 ? t('todoRecordOne', { date: oldest }) : t('todoRecordMany', { n, oldest, newest })
        })) ||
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
