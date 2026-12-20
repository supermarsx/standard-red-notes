import { useCallback, useEffect, useMemo, useState } from 'react'
import { observer } from 'mobx-react-lite'
import { useTranslation } from 'react-i18next'
import { SNNote } from '@standardrednotes/snjs'
import { ToastType } from '@standardrednotes/toast'
import appI18n from '@/Internationalization/i18n'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'
import { WebApplication } from '@/Application/WebApplication'
import { NotesController } from '@/Controllers/NotesController/NotesController'
import Modal from '@/Components/Modal/Modal'
import ModalOverlay from '@/Components/Modal/ModalOverlay'
import {
  Reminder,
  Recurrence,
  RecurrenceFrequency,
  RecurrenceUnit,
  generateReminderId,
  getNoteReminders,
  normalizeRecurrence,
} from './reminders'
import { formatLocalizedReminderTime, formatReminderInterval, formatReminderRecurrence } from './reminderPresentation'
import { getNotificationPermission, requestNotificationPermission, notificationsSupported } from './notificationService'
import {
  createEmailReminder,
  deleteEmailReminder,
  getEmailRemindersOptIn,
  setEmailRemindersOptIn,
} from './emailReminders'

type Props = {
  application: WebApplication
  notesController: NotesController
  note: SNNote
  isOpen: boolean
  close: () => void
}

/** Convert an ISO string to the value expected by `<input type="datetime-local">`. */
function isoToLocalInputValue(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) {
    return ''
  }
  // datetime-local wants local time without timezone, trimmed to minutes.
  const offsetMs = date.getTimezoneOffset() * 60000
  return new Date(date.getTime() - offsetMs).toISOString().slice(0, 16)
}

/** Default the picker to ~1 hour from now, rounded to the minute. */
function defaultLocalInputValue(): string {
  const date = new Date(Date.now() + 60 * 60 * 1000)
  const offsetMs = date.getTimezoneOffset() * 60000
  return new Date(date.getTime() - offsetMs).toISOString().slice(0, 16)
}

const SetReminderModalContent = observer(({ application, notesController, note, close }: Omit<Props, 'isOpen'>) => {
  const { t, i18n } = useTranslation(['settings', 'editor', 'common'])
  const language = i18n.resolvedLanguage
  const existing = useMemo(() => getNoteReminders(note), [note])
  const editing: Reminder | undefined = existing[0]

  const [dueLocal, setDueLocal] = useState<string>(() => {
    return editing ? isoToLocalInputValue(editing.dueAt) : defaultLocalInputValue()
  })
  const [message, setMessage] = useState<string>(editing?.message ?? '')
  const [permission, setPermission] = useState(() => getNotificationPermission())

  // Recurrence selector state, seeded from the existing reminder (normalized so
  // legacy reminders with no recurrence start as one-shot 'none').
  const editingRecurrence = useMemo(() => normalizeRecurrence(editing?.recurrence), [editing])
  const [frequency, setFrequency] = useState<RecurrenceFrequency>(editingRecurrence.frequency)
  const [customInterval, setCustomInterval] = useState<number>(
    editingRecurrence.frequency === 'custom' ? (editingRecurrence.interval ?? 1) : 1,
  )
  const [customUnit, setCustomUnit] = useState<RecurrenceUnit>(
    editingRecurrence.frequency === 'custom' ? (editingRecurrence.unit ?? 'day') : 'week',
  )

  const recurrence: Recurrence = useMemo(() => {
    if (frequency === 'custom') {
      return { frequency: 'custom', interval: Math.max(1, customInterval), unit: customUnit }
    }
    return { frequency }
  }, [frequency, customInterval, customUnit])

  const recurrenceSummary = formatReminderRecurrence(recurrence, language)

  // Email-reminder opt-in state. `emailMe` is the per-reminder checkbox; it starts
  // checked if this reminder was already registered for email (has an id).
  const hasAccount = application.hasAccount()
  const [emailMe, setEmailMe] = useState<boolean>(Boolean(editing?.emailReminderId))
  const [accountOptIn, setAccountOptIn] = useState<boolean>(false)

  useEffect(() => {
    if (!hasAccount) {
      return
    }
    void getEmailRemindersOptIn(application).then(setAccountOptIn)
  }, [application, hasAccount])

  const now = Date.now()

  const enableNotifications = useCallback(async () => {
    const result = await requestNotificationPermission()
    setPermission(result)
    if (result === 'denied') {
      addLocalizedToast({ type: ToastType.Regular }, () => ({
        message: appI18n.t('settings:noteReminderDesktopBlocked'),
      }))
    }
  }, [])

  const save = useCallback(async () => {
    if (!dueLocal) {
      addLocalizedToast({ type: ToastType.Error }, () => ({ message: appI18n.t('settings:noteReminderDateRequired') }))
      return
    }
    const dueDate = new Date(dueLocal)
    if (Number.isNaN(dueDate.getTime())) {
      addLocalizedToast({ type: ToastType.Error }, () => ({ message: appI18n.t('settings:noteReminderDateInvalid') }))
      return
    }

    const dueIso = dueDate.toISOString()
    const trimmedMessage = message.trim()

    const reminder: Reminder = {
      id: editing?.id ?? generateReminderId(),
      dueAt: dueIso,
      message: trimmedMessage || undefined,
      // Editing a reminder's time resets the notified flag so it can fire again.
      notified: editing && editing.dueAt === dueIso ? editing.notified : false,
      // Persist the repeat schedule (omit it entirely for a one-shot to keep the
      // stored payload minimal and backward-compatible).
      recurrence: recurrence.frequency === 'none' ? undefined : recurrence,
      emailReminderId: editing?.emailReminderId,
    }

    // Reconcile the server-side email reminder with the checkbox.
    //  - turning email OFF (or any save when previously on): cancel the old server
    //    record (best-effort) so we never email a stale time/message.
    //  - turning email ON: register a fresh server record (its time + message leave
    //    end-to-end encryption — disclosed in the UI below).
    const previousEmailId = editing?.emailReminderId
    if (emailMe && hasAccount) {
      if (previousEmailId) {
        await deleteEmailReminder(application, previousEmailId)
      }
      // Ensure the account-level opt-in is on so the server is allowed to email it.
      if (!accountOptIn) {
        const enabled = await setEmailRemindersOptIn(application, true)
        if (enabled) {
          setAccountOptIn(true)
        }
      }
      const emailText = trimmedMessage || appI18n.t('settings:noteReminderTitle')
      const newId = await createEmailReminder(application, dueIso, emailText)
      if (newId) {
        reminder.emailReminderId = newId
      } else {
        reminder.emailReminderId = undefined
        addLocalizedToast({ type: ToastType.Error }, () => ({ message: appI18n.t('settings:noteReminderEmailFailed') }))
      }
    } else if (previousEmailId) {
      // Email turned off (or no account): cancel the server record.
      await deleteEmailReminder(application, previousEmailId)
      reminder.emailReminderId = undefined
    }

    try {
      await notesController.upsertNoteReminder(note, reminder)
      addLocalizedToast({ type: ToastType.Success }, () => ({
        message: appI18n.t('settings:noteReminderSaved', {
          time: new Intl.DateTimeFormat(appI18n.resolvedLanguage, { dateStyle: 'medium', timeStyle: 'short' }).format(
            dueDate,
          ),
        }),
      }))
      close()
    } catch (error) {
      addLocalizedToast({ type: ToastType.Error }, () => ({ message: appI18n.t('settings:noteReminderSaveFailed') }))
      console.error(error)
    }
  }, [
    accountOptIn,
    application,
    close,
    dueLocal,
    editing,
    emailMe,
    hasAccount,
    message,
    note,
    notesController,
    recurrence,
  ])

  const clear = useCallback(async () => {
    try {
      // Best-effort cancel of the server email reminder so a cleared in-app reminder
      // is never emailed.
      if (editing?.emailReminderId) {
        await deleteEmailReminder(application, editing.emailReminderId)
      }
      await notesController.clearNoteReminders(note)
      addLocalizedToast({ type: ToastType.Regular }, () => ({ message: appI18n.t('settings:noteReminderCleared') }))
      close()
    } catch (error) {
      addLocalizedToast({ type: ToastType.Error }, () => ({ message: appI18n.t('settings:noteReminderClearFailed') }))
      console.error(error)
    }
  }, [application, close, editing, note, notesController])

  const previewIso = (() => {
    if (!dueLocal) {
      return undefined
    }
    const d = new Date(dueLocal)
    return Number.isNaN(d.getTime()) ? undefined : d.toISOString()
  })()

  return (
    <Modal
      title={t(editing ? 'noteReminderEdit' : 'noteReminderSet')}
      className="p-4"
      close={close}
      actions={[
        {
          label: editing ? t('common:save') : t('noteReminderSet'),
          type: 'primary',
          onClick: () => void save(),
          mobileSlot: 'right',
        },
        {
          label: t('common:cancel'),
          type: 'cancel',
          onClick: close,
          mobileSlot: 'left',
        },
      ]}
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <label className="text-sm font-semibold" htmlFor="reminder-due">
            {t('noteReminderDueAt')}
          </label>
          <input
            id="reminder-due"
            type="datetime-local"
            lang={language}
            className="border-border bg-default rounded border px-2 py-1.5 text-sm"
            value={dueLocal}
            onChange={(event) => setDueLocal(event.target.value)}
          />
          {previewIso && (
            <span className="text-passive-0 text-xs">{formatLocalizedReminderTime(previewIso, now, language)}</span>
          )}
        </div>

        <div className="flex flex-col gap-1">
          <label className="text-sm font-semibold" htmlFor="reminder-message">
            {t('noteReminderMessage')}
          </label>
          <input
            id="reminder-message"
            type="text"
            maxLength={200}
            placeholder={t('noteReminderMessagePlaceholder')}
            className="border-border bg-default rounded border px-2 py-1.5 text-sm"
            value={message}
            onChange={(event) => setMessage(event.target.value)}
          />
        </div>

        <div className="flex flex-col gap-1">
          <label className="text-sm font-semibold" htmlFor="reminder-recurrence">
            {t('editor:scheduleRepeatField')}
          </label>
          <select
            id="reminder-recurrence"
            className="border-border bg-default rounded border px-2 py-1.5 text-sm"
            value={frequency}
            onChange={(event) => setFrequency(event.target.value as RecurrenceFrequency)}
          >
            <option value="none">{t('editor:scheduleRepeat_none')}</option>
            <option value="daily">{t('editor:scheduleRepeat_daily')}</option>
            <option value="weekly">{t('editor:scheduleRepeat_weekly')}</option>
            <option value="monthly">{t('editor:scheduleRepeat_monthly')}</option>
            <option value="yearly">{t('editor:scheduleRepeat_yearly')}</option>
            <option value="custom">{t('editor:scheduleRepeat_custom')}</option>
          </select>

          {frequency === 'custom' && (
            <div className="mt-1 flex items-center gap-2">
              <span className="text-passive-0 text-sm">{t('editor:scheduleEveryField')}</span>
              <input
                type="number"
                lang={language}
                min={1}
                aria-label={t('editor:scheduleCustomInterval')}
                className="border-border bg-default w-16 rounded border px-2 py-1.5 text-sm"
                value={customInterval}
                onChange={(event) => {
                  const parsed = parseInt(event.target.value, 10)
                  setCustomInterval(Number.isFinite(parsed) && parsed >= 1 ? parsed : 1)
                }}
              />
              <select
                aria-label={t('editor:scheduleCustomUnit')}
                className="border-border bg-default rounded border px-2 py-1.5 text-sm"
                value={customUnit}
                onChange={(event) => setCustomUnit(event.target.value as RecurrenceUnit)}
              >
                {(['day', 'week', 'month', 'year'] as const).map((unit) => (
                  <option value={unit} key={unit}>
                    {formatReminderInterval(customInterval, unit, language).find((part) => part.type === 'unit')?.value}
                  </option>
                ))}
              </select>
            </div>
          )}

          {recurrenceSummary && (
            <span className="text-passive-0 text-xs">{t('noteReminderInterval', { interval: recurrenceSummary })}</span>
          )}
        </div>

        {/* Opt-in email delivery for THIS reminder. Only meaningful with an account
              (an email address is required to receive one). */}
        {hasAccount && (
          <div className="border-border flex flex-col gap-1 rounded border p-3">
            <label className="flex items-center gap-2 text-sm font-semibold">
              <input type="checkbox" checked={emailMe} onChange={(event) => setEmailMe(event.target.checked)} />
              {t('noteReminderEmail')}
            </label>
            <p className="text-passive-0 text-xs">{t('noteReminderEmailHelp')}</p>
          </div>
        )}

        {/* Opt-in OS notifications. Permission is only requested on this gesture. */}
        {notificationsSupported() ? (
          permission === 'granted' ? (
            <p className="text-passive-0 text-xs">{t('noteReminderDesktopEnabled')}</p>
          ) : permission === 'denied' ? (
            <p className="text-passive-0 text-xs">{t('noteReminderDesktopBlocked')}</p>
          ) : (
            <button
              type="button"
              onClick={() => void enableNotifications()}
              className="border-border text-info self-start rounded border px-3 py-1.5 text-sm hover:underline"
            >
              {t('noteReminderDesktopEnable')}
            </button>
          )
        ) : (
          <p className="text-passive-0 text-xs">{t('noteReminderDesktopUnsupported')}</p>
        )}

        {editing && (
          <button
            type="button"
            onClick={() => void clear()}
            className="text-danger self-start rounded px-2 py-1.5 text-sm hover:underline"
          >
            {t('noteReminderClear')}
          </button>
        )}
      </div>
    </Modal>
  )
})

const SetReminderModal = ({ application, notesController, note, isOpen, close }: Props) => {
  return (
    <ModalOverlay isOpen={isOpen} close={close} className="md:max-w-[30rem]">
      <SetReminderModalContent application={application} notesController={notesController} note={note} close={close} />
    </ModalOverlay>
  )
}

export default observer(SetReminderModal)
