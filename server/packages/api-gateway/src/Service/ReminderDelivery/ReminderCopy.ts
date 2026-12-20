import { formatUtcReminderTimestamp, type EmailLocale } from '@standardrednotes/domain-core'

const english = { subject: 'Reminder', due: 'Reminder (due {{date}})' }

const REMINDER_COPY = {
  'en-US': english,
  'en-GB': english,
  ar: { subject: 'تذكير', due: 'تذكير (الموعد {{date}})' },
  de: { subject: 'Erinnerung', due: 'Erinnerung (fällig am {{date}})' },
  es: { subject: 'Recordatorio', due: 'Recordatorio (previsto para el {{date}})' },
  fr: { subject: 'Rappel', due: 'Rappel (prévu le {{date}})' },
  it: { subject: 'Promemoria', due: 'Promemoria (previsto per il {{date}})' },
  ja: { subject: 'リマインダー', due: 'リマインダー（予定日時：{{date}}）' },
  ko: { subject: '알림', due: '알림 (예정 시각: {{date}})' },
  nl: { subject: 'Herinnering', due: 'Herinnering (gepland voor {{date}})' },
  pl: { subject: 'Przypomnienie', due: 'Przypomnienie (termin: {{date}})' },
  'pt-BR': { subject: 'Lembrete', due: 'Lembrete (agendado para {{date}})' },
  'pt-PT': { subject: 'Lembrete', due: 'Lembrete (agendado para {{date}})' },
  ru: { subject: 'Напоминание', due: 'Напоминание (запланировано на {{date}})' },
  tr: { subject: 'Hatırlatıcı', due: 'Hatırlatıcı (planlanan zaman: {{date}})' },
  uk: { subject: 'Нагадування', due: 'Нагадування (заплановано на {{date}})' },
  'zh-CN': { subject: '提醒', due: '提醒（预定时间：{{date}}）' },
} satisfies Record<EmailLocale, typeof english>

export type ReminderLocale = keyof typeof REMINDER_COPY

export function isReminderLocale(value: unknown): value is ReminderLocale {
  return typeof value === 'string' && Object.hasOwn(REMINDER_COPY, value)
}

export function reminderSubject(locale: ReminderLocale = 'en-US'): string {
  return REMINDER_COPY[locale].subject
}

export function reminderHeading(dueAt: number, locale: ReminderLocale = 'en-US'): string {
  const copy = REMINDER_COPY[locale]
  const timestamp = formatUtcReminderTimestamp(dueAt, locale)
  return timestamp ? copy.due.replace('{{date}}', () => timestamp) : copy.subject
}
