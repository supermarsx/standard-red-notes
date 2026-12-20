import { WebApplication } from '@/Application/WebApplication'
import { ContentType, SNNote } from '@standardrednotes/snjs'
import { dismissToast, ToastType } from '@standardrednotes/toast'
import { useEffect } from 'react'
import i18n from '@/Internationalization/i18n'
import { getNoteReminders, isReminderDue, Reminder } from './reminders'
import { showNotification } from './notificationService'

/**
 * Standard Red Notes: app-wide due-reminder checker.
 *
 * Mounted once in `ApplicationView` (alongside `useConflictWarnings` /
 * `usePreferenceSyncToast`). On a fixed interval it scans every note's appData
 * reminders for ones that are due and not yet notified, then:
 *  - fires an OS notification (when permitted) + an in-app toast, and
 *  - marks that reminder `notified` (persisted to the note's appData, which
 *    syncs) so it never fires again — including on other devices after sync.
 *
 * No-spam guarantees:
 *  - `isReminderDue` excludes already-notified reminders, so each reminder
 *    fires at most once.
 *  - We also keep an in-memory `firedThisSession` set keyed by reminder id, so a
 *    reminder can't double-fire in the window between firing and the async
 *    appData write landing (e.g. two ticks close together).
 *  - The interval is opt-in by data: notes with no reminders cost a cheap array
 *    read and nothing fires until the user actually sets one.
 *
 * The timer is cleaned up on unmount.
 */

/** How often to scan for due reminders. */
export const REMINDER_CHECK_INTERVAL_MS = 30_000

/** Pure scan used by both the hook and tests: which reminders are due now. */
export function collectDueReminders(notes: SNNote[], now: number): { note: SNNote; reminder: Reminder }[] {
  const due: { note: SNNote; reminder: Reminder }[] = []
  for (const note of notes) {
    if (note.trashed || note.archived) {
      continue
    }
    for (const reminder of getNoteReminders(note)) {
      if (isReminderDue(reminder, now)) {
        due.push({ note, reminder })
      }
    }
  }
  return due
}

export const useReminderChecker = (application: WebApplication): void => {
  useEffect(() => {
    const firedThisSession = new Set<string>()

    const runCheck = () => {
      const now = Date.now()
      const notes = application.items.getItems<SNNote>(ContentType.TYPES.Note)
      const due = collectDueReminders(notes, now)

      for (const { note, reminder } of due) {
        // Key by id + dueAt so a RECURRING reminder (whose id is stable but whose
        // dueAt advances after firing) can fire again on its next occurrence; a
        // one-shot still fires at most once for its single dueAt.
        const fireKey = `${reminder.id}@${reminder.dueAt}`
        if (firedThisSession.has(fireKey)) {
          continue
        }
        firedThisSession.add(fireKey)

        showNotification(
          () => ({
            title: note.title?.trim() || i18n.t('settings:noteReminderTitle', { defaultValue: 'Reminder' }),
            body:
              reminder.message?.trim() ||
              i18n.t('settings:noteReminderAlertDue', { defaultValue: 'A reminder you set is now due.' }),
            toastActions: [
              {
                label: i18n.t('editor:assistantOpenNote', { defaultValue: 'Open note' }),
                handler: (toastId) => {
                  application.itemListController.openNote(note.uuid).catch(console.error)
                  dismissToast(toastId)
                },
              },
            ],
          }),
          {
            tag: `reminder-${reminder.id}`,
            toastType: ToastType.Regular,
            onClick: () => {
              application.itemListController.openNote(note.uuid).catch(console.error)
            },
          },
        )

        // Settle the fired reminder: a one-shot is marked notified (so it won't
        // re-fire after reload / on other devices); a recurring one advances its
        // dueAt to the next future occurrence and re-arms (and re-registers its
        // email occurrence if opted in). Fire-and-forget; the in-memory set covers
        // the interim before the appData write lands.
        application.notesController.settleFiredReminder(note, reminder.id, now).catch(console.error)
      }
    }

    // Run once shortly after mount so an already-due reminder surfaces promptly,
    // then on the interval.
    runCheck()
    const intervalId = setInterval(runCheck, REMINDER_CHECK_INTERVAL_MS)

    return () => {
      clearInterval(intervalId)
    }
  }, [application])
}
