import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import type { SessionListEntry } from '@standardrednotes/responses'
import { presentActivity } from './sessionPresentation'

export function useSessionCopy() {
  const { t, i18n } = useTranslation(['settings', 'common', 'auth', 'files'])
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

  const deviceLabel = (session: SessionListEntry) => {
    const legacy = session.device_info?.trim()
    const [legacyClient, legacyOs, ...remainder] = legacy?.split(' on ') ?? []
    const { client, os } =
      session.device_details ??
      (legacyOs && remainder.length === 0 ? { client: legacyClient, os: legacyOs } : { client: legacy })
    const knownClient = client === 'Unknown Client' || client === 'Unknown OS' ? undefined : client
    const knownOs = os === 'Unknown OS' ? undefined : os
    return knownClient && knownOs
      ? t('sessionDeviceClientOnOs', { client: knownClient, os: knownOs })
      : knownClient || knownOs || t('sessionUnknownDevice')
  }

  return { t, formatActivity, formatDate, deviceLabel }
}
