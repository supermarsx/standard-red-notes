import { useCallback, useEffect, useState } from 'react'
import { observer } from 'mobx-react-lite'
import { ToastType } from '@standardrednotes/toast'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'
import { useTranslation } from 'react-i18next'

import { WebApplication } from '@/Application/WebApplication'
import i18n from '@/Internationalization/i18n'
import { Subtitle, Text, Title } from '@/Components/Preferences/PreferencesComponents/Content'
import PreferencesGroup from '../../PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '../../PreferencesComponents/PreferencesSegment'
import Spinner from '@/Components/Spinner/Spinner'
import Switch from '@/Components/Switch/Switch'
import Button from '@/Components/Button/Button'
import DecoratedInput from '@/Components/Input/DecoratedInput'
import {
  DELIVERY_CHANNELS,
  DeliveryChannel,
  PublishedReminder,
  getDeliveryConfig,
  getReminderDeliveryConfig,
  getReminderDeliveryOptIn,
  listPublishedReminders,
  reminderDeliveryFailure,
  setDeliveryConfig,
  setReminderDeliveryOptIn,
  validateDestination,
} from '@/Reminders/reminderDelivery'

type Props = {
  application: WebApplication
}

const destinationFields = {
  whatsapp: {
    label: 'reminderDeliveryPhone',
    hint: 'reminderDeliveryPhoneHelp',
    placeholder: '+15551234567',
  },
  telegram: {
    label: 'reminderDeliveryTelegramId',
    hint: 'reminderDeliveryTelegramHelp',
    placeholder: '123456789',
  },
  email: {
    label: 'reminderDeliveryEmail',
    hint: 'reminderDeliveryEmailHelp',
    placeholder: 'you@example.com',
  },
} as const satisfies Record<DeliveryChannel, { label: string; hint: string; placeholder: string }>

const ReminderDelivery = ({ application }: Props) => {
  const { t } = useTranslation(['settings', 'account', 'common', 'files'])
  const hasAccount = application.hasAccount()

  const [isLoading, setIsLoading] = useState(false)
  const [serverEnabled, setServerEnabled] = useState(false)
  const [optIn, setOptIn] = useState(false)

  const [channel, setChannel] = useState<DeliveryChannel>('whatsapp')
  const [destination, setDestination] = useState('')
  const [destinationTouched, setDestinationTouched] = useState(false)
  const [deliveryEnabled, setDeliveryEnabled] = useState(false)
  const [saving, setSaving] = useState(false)
  const [published, setPublished] = useState<PublishedReminder[]>([])

  const destinationError =
    destination.trim().length > 0 || destinationTouched ? validateDestination(channel, destination) : null
  const destinationField = destinationFields[channel]
  const channelLabels = { whatsapp: 'WhatsApp', telegram: 'Telegram', email: t('account:email') }

  const load = useCallback(async () => {
    if (!hasAccount) {
      return
    }
    setIsLoading(true)
    try {
      const [config, optInValue] = await Promise.all([
        getReminderDeliveryConfig(application),
        getReminderDeliveryOptIn(application),
      ])
      setServerEnabled(config.reminderDeliveryEnabled)
      setOptIn(optInValue || config.allowed)

      if (config.available) {
        const [delivery, publishedList] = await Promise.all([
          getDeliveryConfig(application),
          listPublishedReminders(application),
        ])
        if (delivery) {
          setChannel(delivery.channel)
          setDestination(delivery.destination)
          setDeliveryEnabled(delivery.enabled)
        }
        setPublished(publishedList)
      }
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
    const ok = await setReminderDeliveryOptIn(application, next)
    if (!ok) {
      setOptIn(!next)
      addLocalizedToast({ type: ToastType.Error }, () => ({ message: i18n.t('settings:reminderDeliveryOptInFailed') }))
      return
    }
    // Opting in unlocks the server delivery config; opting out disables delivery.
    if (next) {
      const delivery = await getDeliveryConfig(application)
      if (delivery) {
        setChannel(delivery.channel)
        setDestination(delivery.destination)
        setDeliveryEnabled(delivery.enabled)
      }
    } else {
      setDeliveryEnabled(false)
      setDestination('')
      setDestinationTouched(false)
      setPublished([])
    }
  }, [application, optIn])

  const handleSave = useCallback(async () => {
    const trimmed = destination.trim()
    if (deliveryEnabled) {
      const error = validateDestination(channel, trimmed)
      if (error) {
        addLocalizedToast({ type: ToastType.Error }, () => ({ message: i18n.t(`settings:${error}`) }))
        return
      }
    }
    setSaving(true)
    try {
      const saved = await setDeliveryConfig(application, {
        channel,
        destination: trimmed,
        enabled: deliveryEnabled,
      })
      if (!saved) {
        addLocalizedToast({ type: ToastType.Error }, () => ({ message: i18n.t('settings:reminderDeliverySaveFailed') }))
        return
      }
      setChannel(saved.channel)
      setDestination(saved.destination)
      setDeliveryEnabled(saved.enabled)
      addLocalizedToast({ type: ToastType.Success }, () => ({ message: i18n.t('settings:reminderDeliverySaved') }))
      setPublished(await listPublishedReminders(application))
    } finally {
      setSaving(false)
    }
  }, [application, channel, destination, deliveryEnabled])

  if (!hasAccount) {
    return null
  }

  return (
    <PreferencesGroup>
      <PreferencesSegment>
        <Title>{t('reminderDeliveryTitle')}</Title>
        <Text className="mb-3">{t('reminderDeliveryDescription')}</Text>

        {isLoading ? (
          <Spinner className="mt-2 h-4 w-4" label={t('common:loading')} />
        ) : !serverEnabled && !optIn ? (
          <Text className="mt-2">{t('reminderDeliveryUnavailable')}</Text>
        ) : (
          <>
            {!serverEnabled && <Text className="mb-3">{t('reminderDeliveryRevocationOnly')}</Text>}
            <div className="flex items-center justify-between">
              <div className="flex flex-col">
                <Subtitle>{t('reminderDeliveryOptIn')}</Subtitle>
                <Text>{t('reminderDeliveryOptInHelp')}</Text>
              </div>
              <Switch
                aria-label={t('reminderDeliveryOptIn')}
                onChange={() => void handleToggleOptIn()}
                checked={optIn}
              />
            </div>

            {serverEnabled && optIn && (
              <div className="mt-4 flex flex-col gap-3">
                <div className="flex flex-col">
                  <Subtitle>{t('reminderDeliveryChannel')}</Subtitle>
                  <div className="mt-1 flex flex-col" role="radiogroup" aria-label={t('reminderDeliveryChannel')}>
                    {DELIVERY_CHANNELS.map((option) => (
                      <label key={option} className="flex items-center text-sm">
                        <input
                          className="me-2"
                          type="radio"
                          name="reminder-delivery-channel"
                          checked={channel === option}
                          onChange={() => setChannel(option)}
                          disabled={saving}
                        />
                        {channelLabels[option]}
                      </label>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col">
                  <Subtitle>{t(destinationField.label)}</Subtitle>
                  <DecoratedInput
                    className={{ container: 'mt-1' }}
                    aria-label={t(destinationField.label)}
                    dir="ltr"
                    placeholder={destinationField.placeholder}
                    value={destination}
                    onChange={(value) => {
                      setDestination(value)
                      setDestinationTouched(true)
                    }}
                    disabled={saving}
                  />
                  <Text className="text-passive-0 mt-1">{t(destinationField.hint)}</Text>
                  {destinationError && <Text className="text-danger mt-1">{t(destinationError)}</Text>}
                </div>

                <div className="flex items-center justify-between">
                  <div className="flex flex-col">
                    <Subtitle>{t('reminderDeliveryEnable')}</Subtitle>
                    <Text>{t('reminderDeliveryEnableHelp')}</Text>
                  </div>
                  <Switch
                    aria-label={t('reminderDeliveryEnable')}
                    onChange={() => setDeliveryEnabled((current) => !current)}
                    checked={deliveryEnabled}
                    disabled={saving}
                  />
                </div>

                <div>
                  <Button label={t('common:save')} primary disabled={saving} onClick={handleSave} />
                </div>

                <div className="mt-2">
                  <Subtitle>{t('reminderDeliveryPublished')}</Subtitle>
                  <Text className="text-passive-0 mb-1">{t('reminderDeliveryPublishedHelp')}</Text>
                  {published.length === 0 ? (
                    <Text className="mt-1">{t('reminderDeliveryEmpty')}</Text>
                  ) : (
                    published.map((reminder) => {
                      const failure =
                        !reminder.sent && typeof reminder.error === 'string' && reminder.error
                          ? reminderDeliveryFailure(reminder.error)
                          : undefined
                      const date = new Date(reminder.dueAtUtc)
                      const formattedDate = Number.isNaN(date.getTime())
                        ? t('reminderDeliveryUnknownDate')
                        : date.toLocaleString(i18n.resolvedLanguage)
                      return (
                        <div
                          key={reminder.id}
                          className="border-border mt-2 flex flex-row items-center justify-between rounded border border-solid p-3"
                        >
                          <div className="flex min-w-0 flex-col">
                            <span className="text-base font-medium break-words lg:text-sm" dir="auto">
                              {reminder.message}
                            </span>
                            <span className="text-passive-0 text-sm break-words lg:text-xs">
                              {t('reminderDeliveryDue', { date: `\u2068${formattedDate}\u2069` })}
                            </span>
                            <span className="text-passive-0 text-sm break-words lg:text-xs">
                              {t(reminder.sent ? 'reminderDeliveryDelivered' : 'reminderDeliveryPending')}
                              {failure && <> — {t(failure.key, { ...failure.values })}</>}
                            </span>
                            {failure?.detail && (
                              <details className="text-passive-0 text-sm lg:text-xs">
                                <summary className="cursor-pointer">{t('files:fileTechnicalDetails')}</summary>
                                <bdi className="break-words">{failure.detail}</bdi>
                              </details>
                            )}
                          </div>
                        </div>
                      )
                    })
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </PreferencesSegment>
    </PreferencesGroup>
  )
}

export default observer(ReminderDelivery)
