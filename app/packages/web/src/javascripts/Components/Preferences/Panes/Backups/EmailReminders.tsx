import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { observer } from 'mobx-react-lite'
import { WebApplication } from '@/Application/WebApplication'
import { Subtitle, Text, Title } from '@/Components/Preferences/PreferencesComponents/Content'
import PreferencesGroup from '../../PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '../../PreferencesComponents/PreferencesSegment'
import Spinner from '@/Components/Spinner/Spinner'
import Switch from '@/Components/Switch/Switch'
import Button from '@/Components/Button/Button'
import {
  ServerEmailReminder,
  deleteEmailReminder,
  getEmailRemindersOptIn,
  listEmailReminders,
  setEmailRemindersOptIn,
} from '@/Reminders/emailReminders'

type Props = {
  application: WebApplication
}

const EmailReminders = ({ application }: Props) => {
  const { t, i18n } = useTranslation(['settings', 'common'])
  const locale = i18n.resolvedLanguage
  const dateTime = useMemo(() => new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }), [locale])
  const hasAccount = application.hasAccount()
  const [isLoading, setIsLoading] = useState(false)
  const [optIn, setOptIn] = useState(false)
  const [reminders, setReminders] = useState<ServerEmailReminder[]>([])

  const load = useCallback(async () => {
    if (!hasAccount) {
      return
    }
    setIsLoading(true)
    try {
      const [optInValue, list] = await Promise.all([
        getEmailRemindersOptIn(application),
        listEmailReminders(application),
      ])
      setOptIn(optInValue)
      setReminders(list)
    } finally {
      setIsLoading(false)
    }
  }, [application, hasAccount])

  useEffect(() => {
    void load()
  }, [load])

  const handleToggleOptIn = useCallback(async () => {
    const next = !optIn
    setOptIn(next)
    const ok = await setEmailRemindersOptIn(application, next)
    if (!ok) {
      setOptIn(!next)
    }
  }, [application, optIn])

  const handleDelete = useCallback(
    async (id: string) => {
      const ok = await deleteEmailReminder(application, id)
      if (ok) {
        setReminders((current) => current.filter((reminder) => reminder.uuid !== id))
      }
    },
    [application],
  )

  if (!hasAccount) {
    return null
  }

  return (
    <PreferencesGroup>
      <PreferencesSegment>
        <Title>{t('emailRemindersTitle')}</Title>
        <Text className="mb-3">{t('emailRemindersDisclosure')}</Text>

        <div className="flex items-center justify-between">
          <div className="flex flex-col">
            <Subtitle>{t('emailRemindersAllow')}</Subtitle>
            <Text>{t('emailRemindersAllowHelp')}</Text>
          </div>
          <Switch aria-label={t('emailRemindersAllow')} onChange={() => void handleToggleOptIn()} checked={optIn} />
        </div>

        <div className="mt-4">
          <Subtitle>{t('emailRemindersRegistered')}</Subtitle>
          {isLoading ? (
            <div role="status" aria-label={t('common:loading')}>
              <Spinner className="mt-2 h-4 w-4" />
            </div>
          ) : reminders.length === 0 ? (
            <Text className="mt-2">{t('emailRemindersEmpty')}</Text>
          ) : (
            reminders.map((reminder) => {
              const date = new Date(reminder.dueAt)
              const due = Number.isFinite(date.getTime()) ? dateTime.format(date) : t('reminderDeliveryUnknownDate')
              return (
                <div
                  key={reminder.uuid}
                  className="border-border mt-2 flex flex-row items-center justify-between rounded border border-solid p-3"
                >
                  <div className="flex flex-col">
                    <span className="text-base font-medium lg:text-sm" dir="auto">
                      {reminder.message}
                    </span>
                    <span className="text-passive-0 text-sm lg:text-xs">{t('reminderDeliveryDue', { date: due })}</span>
                    <span className="text-passive-0 text-sm lg:text-xs">
                      {t(reminder.sent ? 'emailRemindersSent' : 'reminderDeliveryPending')}
                    </span>
                  </div>
                  <Button label={t('common:cancel')} onClick={() => void handleDelete(reminder.uuid)} />
                </div>
              )
            })
          )}
        </div>
      </PreferencesSegment>
    </PreferencesGroup>
  )
}

export default observer(EmailReminders)
