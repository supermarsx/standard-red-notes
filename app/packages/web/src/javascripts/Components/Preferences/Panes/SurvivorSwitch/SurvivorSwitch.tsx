import { FunctionComponent, useCallback, useEffect, useMemo, useState } from 'react'
import { observer } from 'mobx-react-lite'
import { useTranslation } from 'react-i18next'
import i18n from '@/Internationalization/i18n'
import { ContentType, SNNote, isErrorResponse } from '@standardrednotes/snjs'
import { ToastType } from '@standardrednotes/toast'
import { confirmDialog } from '@standardrednotes/ui-services'

import { WebApplication } from '@/Application/WebApplication'
import { Subtitle, Text, Title } from '@/Components/Preferences/PreferencesComponents/Content'
import PreferencesGroup from '@/Components/Preferences/PreferencesComponents/PreferencesGroup'
import PreferencesPane from '@/Components/Preferences/PreferencesComponents/PreferencesPane'
import PreferencesSegment from '@/Components/Preferences/PreferencesComponents/PreferencesSegment'
import HorizontalSeparator from '@/Components/Shared/HorizontalSeparator'
import Button from '@/Components/Button/Button'
import Spinner from '@/Components/Spinner/Spinner'
import { encryptShare, SharePayload } from '@/Components/SharedView/shareCrypto'
import { achievements, METRICS } from '@/Achievements'
import type survivorSwitchDetails from '@/Internationalization/Resources/en/survivorSwitchDetails'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'

type Props = {
  application: WebApplication
}

type DeadManSwitch = {
  uuid: string
  recipientEmail: string
  message: string | null
  intervalDays: number
  deadline: number
  triggered: boolean
  lastCheckInAt: string | null
  createdAt: string
}

// Special scope value representing "the whole account" rather than a single note.
const WHOLE_ACCOUNT = '__whole_account__'

function showSwitchToast(type: ToastType, key: `settings:${keyof typeof survivorSwitchDetails}`) {
  addLocalizedToast({ type }, () => ({ message: i18n.t(key) }))
}

function createSwitchErrorKey(message?: string) {
  switch (message) {
    case 'Could not create dead man switch: share url is required.':
    case 'Could not create dead man switch: share url must be a valid URL.':
    case 'Could not create dead man switch: share url must be an https URL.':
      return 'settings:survivorSwitchHttpsRequired'
    case 'Could not create dead man switch: interval must be a whole number of at least 1 day.':
      return 'settings:survivorSwitchInvalidInterval'
    default:
      return message?.startsWith('Could not create dead man switch: Given value is not a valid email address:')
        ? 'settings:survivorSwitchInvalidEmail'
        : 'settings:survivorSwitchCreateFailed'
  }
}

const SurvivorSwitch: FunctionComponent<Props> = ({ application }: Props) => {
  const { t, i18n: activeI18n } = useTranslation(['settings', 'common'])
  const language = activeI18n.resolvedLanguage ?? activeI18n.language
  const dayFormat = useMemo(
    () => new Intl.NumberFormat(language, { style: 'unit', unit: 'day', unitDisplay: 'long' }),
    [language],
  )
  const formatDateTime = (value: number | string | null): string => {
    if (value === null || value === undefined || value === '') {
      return t('never')
    }
    const date = new Date(value)
    return Number.isNaN(date.getTime()) ? t('survivorSwitchUnknownDate') : date.toLocaleString(language)
  }

  const [switches, setSwitches] = useState<DeadManSwitch[]>([])
  const [loading, setLoading] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  const [scope, setScope] = useState<string>(WHOLE_ACCOUNT)
  const [recipientEmail, setRecipientEmail] = useState('')
  const [intervalDays, setIntervalDays] = useState(30)
  const [message, setMessage] = useState('')

  const notes = useMemo(() => {
    return application.items
      .getItems<SNNote>(ContentType.TYPES.Note)
      .filter((note) => !note.trashed && !note.archived)
      .sort((a, b) => (a.title || '').localeCompare(b.title || ''))
  }, [application])

  const loadSwitches = useCallback(async () => {
    setLoading(true)
    try {
      const response = await application.legacyApi.listDeadManSwitches()
      if (!isErrorResponse(response)) {
        const data = (response as { data?: { deadManSwitches?: DeadManSwitch[] } }).data
        setSwitches(data?.deadManSwitches ?? [])
      }
    } catch (error) {
      console.error(error)
    } finally {
      setLoading(false)
    }
  }, [application])

  useEffect(() => {
    void loadSwitches()
  }, [loadSwitches])

  const buildPayload = useCallback((): SharePayload | null => {
    if (scope === WHOLE_ACCOUNT) {
      return {
        kind: 'tag',
        // The recipient sees this as the shared collection's title, frozen in the sender's language.
        title: i18n.t('settings:survivorSwitchAllNotesTitle'),
        notes: notes.map((note) => ({ title: note.title, text: note.text })),
      }
    }

    const note = notes.find((candidate) => candidate.uuid === scope)
    if (!note) {
      return null
    }
    return { kind: 'note', title: note.title, text: note.text }
  }, [scope, notes])

  const handleSubmit = useCallback(async () => {
    if (!recipientEmail.trim()) {
      showSwitchToast(ToastType.Error, 'settings:survivorSwitchMissingEmail')
      return
    }
    if (!Number.isFinite(intervalDays) || intervalDays < 1) {
      showSwitchToast(ToastType.Error, 'settings:survivorSwitchInvalidInterval')
      return
    }

    const payload = buildPayload()
    if (!payload) {
      showSwitchToast(ToastType.Error, 'settings:survivorSwitchMissingNote')
      return
    }

    setSubmitting(true)
    try {
      const { encryptedPayload, keyHex } = await encryptShare(payload)

      const shareType = scope === WHOLE_ACCOUNT ? 'account' : 'note'
      const shareResponse = await application.legacyApi.createShare({ type: shareType, encryptedPayload })
      if (isErrorResponse(shareResponse)) {
        showSwitchToast(ToastType.Error, 'settings:survivorSwitchShareFailed')
        return
      }

      const shareId = (shareResponse as { data?: { shareId?: string } }).data?.shareId
      if (!shareId) {
        showSwitchToast(ToastType.Error, 'settings:survivorSwitchMissingShareLink')
        return
      }

      const shareUrl = `${window.location.origin}/?shared=${shareId}#${keyHex}`

      const response = await application.legacyApi.createDeadManSwitch({
        recipientEmail: recipientEmail.trim(),
        shareUrl,
        message: message.trim() || undefined,
        intervalDays,
      })
      if (isErrorResponse(response)) {
        showSwitchToast(ToastType.Error, createSwitchErrorKey(response.data?.error?.message))
        return
      }

      achievements.markEvent(METRICS.survivorSwitchEnabled)
      showSwitchToast(ToastType.Success, 'settings:survivorSwitchCreated')
      setRecipientEmail('')
      setMessage('')
      await loadSwitches()
    } catch (error) {
      console.error(error)
      showSwitchToast(ToastType.Error, 'settings:survivorSwitchCreateFailed')
    } finally {
      setSubmitting(false)
    }
  }, [application, recipientEmail, intervalDays, message, scope, buildPayload, loadSwitches])

  const handleCheckIn = useCallback(
    async (id: string) => {
      try {
        const response = await application.legacyApi.checkInDeadManSwitch(id)
        if (isErrorResponse(response)) {
          showSwitchToast(ToastType.Error, 'settings:survivorSwitchCheckInFailed')
          return
        }
        showSwitchToast(ToastType.Success, 'settings:survivorSwitchCheckedIn')
        await loadSwitches()
      } catch (error) {
        console.error(error)
        showSwitchToast(ToastType.Error, 'settings:survivorSwitchCheckInFailed')
      }
    },
    [application, loadSwitches],
  )

  const handleDelete = useCallback(
    async (id: string) => {
      const confirmed = await confirmDialog({
        text: () => i18n.t('settings:survivorSwitchConfirmDelete'),
        title: () => i18n.t('settings:survivorSwitchConfirmDeleteTitle'),
        confirmButtonText: () => i18n.t('common:delete'),
      })
      if (!confirmed) {
        return
      }

      try {
        const response = await application.legacyApi.deleteDeadManSwitch(id)
        if (isErrorResponse(response)) {
          showSwitchToast(ToastType.Error, 'settings:survivorSwitchDeleteFailed')
          return
        }
        await loadSwitches()
      } catch (error) {
        console.error(error)
        showSwitchToast(ToastType.Error, 'settings:survivorSwitchDeleteFailed')
      }
    },
    [application, loadSwitches],
  )

  return (
    <PreferencesPane>
      <PreferencesGroup>
        <PreferencesSegment>
          <Title>{t('survivorSwitch')}</Title>
          <Text>{t('survivorSwitchIntro')}</Text>

          <div className="border-warning bg-warning-faded mt-4 rounded border border-solid p-3">
            <Subtitle className="text-warning">{t('survivorSwitchWarningTitle')}</Subtitle>
            <Text className="mt-1">{t('survivorSwitchWarning')}</Text>
          </div>
        </PreferencesSegment>

        <HorizontalSeparator classes="my-4" />

        <PreferencesSegment>
          <Subtitle>{t('survivorSwitchCreateTitle')}</Subtitle>

          <label className="mt-3 block">
            <span className="text-sm font-medium lg:text-xs">{t('survivorSwitchScope')}</span>
            <select
              className="border-border bg-default text-text mt-1 block w-full rounded border border-solid px-2 py-1.5 text-base lg:text-sm"
              value={scope}
              onChange={(event) => setScope(event.target.value)}
              disabled={submitting}
            >
              <option value={WHOLE_ACCOUNT}>{t('survivorSwitchWholeAccount', { count: notes.length })}</option>
              {notes.map((note) => (
                <option key={note.uuid} value={note.uuid}>
                  {note.title || t('recentNotesUntitled')}
                </option>
              ))}
            </select>
          </label>

          <label className="mt-3 block">
            <span className="text-sm font-medium lg:text-xs">{t('survivorSwitchRecipient')}</span>
            <input
              type="email"
              className="border-border bg-default text-text mt-1 block w-full rounded border border-solid px-2 py-1.5 text-base lg:text-sm"
              value={recipientEmail}
              onChange={(event) => setRecipientEmail(event.target.value)}
              placeholder="someone@example.com"
              disabled={submitting}
            />
          </label>

          <label className="mt-3 block">
            <span className="text-sm font-medium lg:text-xs">{t('survivorSwitchIntervalInput')}</span>
            <input
              type="number"
              min={1}
              className="border-border bg-default text-text mt-1 block w-full rounded border border-solid px-2 py-1.5 text-base lg:text-sm"
              value={intervalDays}
              onChange={(event) => setIntervalDays(Number(event.target.value))}
              disabled={submitting}
            />
          </label>

          <label className="mt-3 block">
            <span className="text-sm font-medium lg:text-xs">{t('survivorSwitchMessage')}</span>
            <textarea
              className="border-border bg-default text-text mt-1 block w-full rounded border border-solid px-2 py-1.5 text-base lg:text-sm"
              rows={3}
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              placeholder={t('survivorSwitchMessagePlaceholder')}
              disabled={submitting}
            />
          </label>

          <Button
            className="mt-4"
            primary
            label={t(submitting ? 'survivorSwitchCreating' : 'survivorSwitchCreate')}
            disabled={submitting}
            onClick={() => void handleSubmit()}
          />
        </PreferencesSegment>

        <HorizontalSeparator classes="my-4" />

        <PreferencesSegment>
          <Subtitle>{t('survivorSwitchList')}</Subtitle>
          {loading && <Spinner className="mt-2 h-4 w-4" label={t('common:loading')} />}
          {!loading && switches.length === 0 && <Text className="mt-2">{t('survivorSwitchEmpty')}</Text>}
          {!loading &&
            switches.map((item) => (
              <div
                key={item.uuid}
                className="border-border mt-2 flex flex-row items-center justify-between rounded border border-solid p-3"
              >
                <div className="flex flex-col">
                  <span className="text-base font-medium lg:text-sm">{item.recipientEmail}</span>
                  <span className="text-passive-0 text-sm lg:text-xs">
                    {t('survivorSwitchIntervalStatus', { interval: dayFormat.format(item.intervalDays) })}
                  </span>
                  <span className="text-passive-0 text-sm lg:text-xs">
                    {item.triggered
                      ? t('survivorSwitchSent')
                      : t('survivorSwitchDeadline', { date: formatDateTime(item.deadline) })}
                  </span>
                  <span className="text-passive-0 text-sm lg:text-xs">
                    {t('survivorSwitchLastCheckIn', { date: formatDateTime(item.lastCheckInAt) })}
                  </span>
                </div>
                <div className="flex flex-row items-center gap-2">
                  {!item.triggered && (
                    <Button label={t('survivorSwitchCheckIn')} onClick={() => void handleCheckIn(item.uuid)} />
                  )}
                  <Button label={t('common:delete')} onClick={() => void handleDelete(item.uuid)} />
                </div>
              </div>
            ))}
        </PreferencesSegment>
      </PreferencesGroup>
    </PreferencesPane>
  )
}

export default observer(SurvivorSwitch)
