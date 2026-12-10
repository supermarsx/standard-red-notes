import i18n from '@/Internationalization/i18n'
import labels from '@/Internationalization/Resources/en/ribbonAndChecklist'
import todoLabels from '@/Internationalization/Resources/en/todoAggregate'
import checklistPanelLabels from '@/Internationalization/Resources/en/checklistPanel'
import { checklistOccurrenceSummaryText, type ChecklistOccurrenceSummary } from './checklistBackfill'
import { checklistDueExportText, formatChecklistDue } from './checklistDueDate'
import {
  checklistRecurrenceSummary,
  normalizeChecklistRecurrence,
  type ChecklistRecurrence,
} from './checklistRecurrence'

const english = { ...labels, ...todoLabels, ...checklistPanelLabels }
export type ScheduleLabel = keyof typeof english

export function checklistScheduleText(
  key: ScheduleLabel,
  values: Record<string, string | number> = {},
  locale?: string,
): string {
  return i18n.isInitialized
    ? i18n.t(key, { ns: 'editor', lng: locale, ...values })
    : english[key].replace(/{{(\w+)(?:, number)?}}/g, (placeholder, name: string) =>
        String(values[name] ?? placeholder),
      )
}

function activeLocale() {
  return i18n.resolvedLanguage ?? i18n.language
}

export function formatChecklistOccurrenceSummary(
  summary: ChecklistOccurrenceSummary,
  locale = activeLocale(),
  timeZone?: string,
  translate = (key: 'todoRecordOne' | 'todoRecordMany', values: Record<string, string | number>): string =>
    checklistScheduleText(key, values, locale),
): string | undefined {
  return checklistOccurrenceSummaryText(summary, locale, timeZone, (n, oldest, newest) => {
    return n === 1 ? translate('todoRecordOne', { date: oldest }) : translate('todoRecordMany', { n, oldest, newest })
  })
}

export function localizedChecklistDue(value: string, checked: boolean, now: number, locale = activeLocale()) {
  const formatUnit =
    locale && !locale.startsWith('en')
      ? (amount: number, unit: string) => formatChecklistScheduleUnit(locale, amount, unit)
      : undefined
  const dueDateLabels = {
    completed: () => checklistScheduleText('scheduleCompleted', undefined, locale),
    overdue: (duration: string) => checklistScheduleText('scheduleOverdue', { duration }, locale),
    remaining: (duration: string) => checklistScheduleText('scheduleRemaining', { duration }, locale),
    summary: (date: string, status: string) => checklistScheduleText('scheduleSummary', { date, status }, locale),
  }
  return formatChecklistDue(value, checked, now, locale, dueDateLabels, formatUnit)
}

export function localizedChecklistRecurrence(value: unknown, locale = activeLocale()): string | undefined {
  const rule = normalizeChecklistRecurrence(value)
  return locale && !locale.startsWith('en') && rule
    ? formatChecklistRecurrenceText(rule, locale, (key, values) => checklistScheduleText(key, values, locale))
    : checklistRecurrenceSummary(rule, true)
}

export function checklistExportLabels(
  dueAt: string | undefined,
  checked: boolean,
  recurrence: unknown,
  now: number,
  flags?: { pinned: boolean; priority: 'normal' | 'high' | 'low' },
  locale = activeLocale(),
): string[] {
  let dueText: string | undefined
  if (dueAt && locale && !locale.startsWith('en')) {
    const display = localizedChecklistDue(dueAt, checked, now, locale)
    if (display) {
      dueText = checklistScheduleText(
        'scheduleBadge',
        { date: `${display.dateLabel} [${display.dueAt}]`, status: display.relativeLabel },
        locale,
      )
    }
  } else if (dueAt) {
    dueText = checklistDueExportText(dueAt, checked, now, locale)
  }
  return [
    flags?.pinned ? checklistScheduleText('checklistPanelPinned', undefined, locale) : undefined,
    flags && flags.priority !== 'normal'
      ? checklistScheduleText(`checklistPriority_${flags.priority}`, undefined, locale)
      : undefined,
    dueText,
    localizedChecklistRecurrence(recurrence, locale),
  ].filter((label): label is string => Boolean(label))
}

type RecurrenceCopy =
  `scheduleRepeat_${Exclude<ChecklistRecurrence['frequency'], 'custom'>}` | 'todoEveryInterval' | 'todoRecurrenceZone'

const formatters = new Map<string, Intl.NumberFormat>()

export function formatChecklistScheduleUnit(locale: string, amount: number, unit: string): string {
  const key = `${locale}:${unit}`
  let formatter = formatters.get(key)
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale, { style: 'unit', unit, unitDisplay: 'short' })
    formatters.set(key, formatter)
  }
  return formatter.format(amount)
}

export function formatChecklistRecurrenceText(
  recurrence: ChecklistRecurrence,
  locale: string,
  t: (key: RecurrenceCopy, values?: Record<string, string>) => string,
): string {
  const rule =
    recurrence.frequency === 'custom'
      ? t('todoEveryInterval', { interval: formatChecklistScheduleUnit(locale, recurrence.interval, recurrence.unit) })
      : t(`scheduleRepeat_${recurrence.frequency}`)
  return t('todoRecurrenceZone', { rule, zone: recurrence.anchor.timeZone })
}
