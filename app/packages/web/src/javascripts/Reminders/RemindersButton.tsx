import { WebApplication } from '@/Application/WebApplication'
import Icon from '@/Components/Icon/Icon'
import Popover from '@/Components/Popover/Popover'
import StyledTooltip from '@/Components/StyledTooltip/StyledTooltip'
import { classNames } from '@standardrednotes/utils'
import { ContentType, SNNote } from '@standardrednotes/snjs'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AggregatedReminder, collectAllReminders } from './allReminders'
import { formatReminderRelativeDate } from './reminderPresentation'
import { isReminderDue, Reminder } from './reminders'

type Props = {
  application: WebApplication
}

/**
 * Standard Red Notes: a small floating control showing all upcoming/overdue
 * reminders across notes. Clicking it opens a popover listing each reminder with
 * the note title, relative due time, and open/dismiss actions.
 *
 * It reads reminders live from notes (appData) and re-scans on note streams +
 * a light interval so the relative times and overdue badge stay fresh. It does
 * NOT fire notifications — that's the job of `useReminderChecker`; this is the
 * read-only overview UI.
 */
const RemindersButton = ({ application }: Props) => {
  const { t, i18n } = useTranslation(['settings', 'editor'])
  const language = i18n.resolvedLanguage
  const [open, setOpen] = useState(false)
  const [pairs, setPairs] = useState<AggregatedReminder[]>([])
  const buttonRef = useRef<HTMLButtonElement>(null)

  const refresh = useCallback(() => {
    setPairs(collectAllReminders(application.items.getItems<SNNote>(ContentType.TYPES.Note)))
  }, [application])

  useEffect(() => {
    refresh()
    const removeObserver = application.items.streamItems<SNNote>(ContentType.TYPES.Note, () => refresh())
    const intervalId = setInterval(refresh, 30_000)
    return () => {
      removeObserver()
      clearInterval(intervalId)
    }
  }, [application, refresh])

  const togglePopover = useCallback(() => setOpen((value) => !value), [])

  const openNote = useCallback(
    (note: SNNote) => {
      application.itemListController.openNote(note.uuid).catch(console.error)
      setOpen(false)
    },
    [application],
  )

  const dismissReminder = useCallback(
    (note: SNNote, reminder: Reminder) => {
      application.notesController.removeNoteReminder(note, reminder.id).catch(console.error)
    },
    [application],
  )

  const now = Date.now()
  const overdueCount = pairs.filter(({ reminder }) => isReminderDue(reminder, now)).length
  const total = pairs.length
  const { dateTime, numbers, relative } = useMemo(
    () => ({
      dateTime: new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short' }),
      numbers: new Intl.NumberFormat(language),
      relative: new Intl.RelativeTimeFormat(language, { numeric: 'auto' }),
    }),
    [language],
  )

  if (total === 0) {
    // Stay out of the way entirely when there are no reminders (opt-in).
    return null
  }

  return (
    <div className="pointer-events-auto">
      <StyledTooltip label={t('reminders')} showOnHover>
        <button
          ref={buttonRef}
          onClick={togglePopover}
          aria-label={t('reminders')}
          className={classNames(
            'border-border bg-default relative flex items-center gap-1.5 rounded border px-2.5 py-1.5 text-sm shadow',
            'hover:bg-contrast',
          )}
        >
          <Icon type="clock" size="small" />
          <span>{numbers.format(total)}</span>
          {overdueCount > 0 && (
            <span
              aria-label={t('reminderListOverdueCount', { count: overdueCount })}
              className="bg-danger text-danger-contrast ms-0.5 rounded-full px-1.5 text-xs font-bold"
            >
              {numbers.format(overdueCount)}
            </span>
          )}
        </button>
      </StyledTooltip>

      <Popover
        open={open}
        anchorElement={buttonRef}
        togglePopover={togglePopover}
        align="end"
        side="top"
        title={t('reminders')}
        className="py-1"
      >
        <div className="max-w-[24rem] min-w-[18rem] py-1">
          <div className="text-passive-0 px-3 py-1 text-xs font-semibold uppercase">{t('reminders')}</div>
          <ul className="max-h-80 overflow-y-auto">
            {pairs.map(({ note, reminder, dueMs }) => {
              const due = isReminderDue(reminder, now)
              const title = note.title?.trim() || t('editor:assistantUntitledNote')
              const time = formatReminderRelativeDate(dueMs, now, relative)
              return (
                <li
                  key={`${note.uuid}-${reminder.id}`}
                  className="border-border flex flex-col gap-0.5 border-b px-3 py-2 last:border-b-0"
                >
                  <div className="flex items-center justify-between gap-2">
                    <button
                      className="text-text truncate text-start text-sm font-semibold hover:underline"
                      onClick={() => openNote(note)}
                      title={title}
                    >
                      {title}
                    </button>
                    <button
                      className="text-passive-0 hover:bg-contrast hover:text-danger flex-shrink-0 rounded p-1"
                      aria-label={t('reminderListDismiss')}
                      onClick={() => dismissReminder(note, reminder)}
                    >
                      <Icon type="close" size="small" />
                    </button>
                  </div>
                  <span className={classNames('text-xs', due ? 'text-danger font-semibold' : 'text-passive-0')}>
                    {dueMs < now ? t('reminderListOverdueTime', { time }) : time}
                    {' · '}
                    {dateTime.format(dueMs)}
                  </span>
                  {reminder.message && <span className="text-passive-0 text-xs">{reminder.message}</span>}
                </li>
              )
            })}
          </ul>
        </div>
      </Popover>
    </div>
  )
}

export default RemindersButton
