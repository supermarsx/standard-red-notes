import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import type { SessionListEntry } from '@standardnotes/responses'
import { presentActivity } from './sessionPresentation'

export function useSessionCopy() {
  const { t, i18n } = useTranslation(['settings', 'common'])
  const language = i18n.resolvedLanguage
  const { dateFormat, relativeFormat } = useMemo(
    () => ({
      dateFormat: new Intl.DateTimeFormat(language, { dateStyle: 'short', timeStyle: 'medium' }),
      relativeFormat: new Intl.RelativeTimeFormat(language),
    }),
    [language],
  )

  const formatActivity = ({ statusKey, lastSeen }: ReturnType<typeof presentActivity>) => {
    const time =
      lastSeen.kind === 'date'
        ? dateFormat.format(lastSeen.value)
        : lastSeen.kind === 'minutes'
          ? relativeFormat.format(-lastSeen.value, 'minute')
          : t(lastSeen.kind)
    return { status: t(statusKey), lastSeen: t('sessionLastSeen', { time }) }
  }

  const formatDate = (value?: string | null) => {
    const date = value ? Date.parse(value) : NaN
    return Number.isFinite(date) ? dateFormat.format(date) : t('sessionDateUnavailable')
  }

  const deviceLabel = (session: SessionListEntry) => session.device_info?.trim() || t('sessionUnknownDevice')

  return { t, formatActivity, formatDate, deviceLabel }
}
