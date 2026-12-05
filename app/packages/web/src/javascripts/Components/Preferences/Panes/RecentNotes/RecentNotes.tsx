import { FunctionComponent, useCallback, useMemo } from 'react'
import { observer } from 'mobx-react-lite'
import { useTranslation } from 'react-i18next'

import { WebApplication } from '@/Application/WebApplication'
import { Subtitle, Text, Title } from '@/Components/Preferences/PreferencesComponents/Content'
import PreferencesGroup from '@/Components/Preferences/PreferencesComponents/PreferencesGroup'
import PreferencesPane from '@/Components/Preferences/PreferencesComponents/PreferencesPane'
import PreferencesSegment from '@/Components/Preferences/PreferencesComponents/PreferencesSegment'
import HorizontalSeparator from '@/Components/Shared/HorizontalSeparator'
import Button from '@/Components/Button/Button'

import { ResolvedRecentNote } from './RecentNotesState'

type Props = {
  application: WebApplication
}

/**
 * Renders an opened-at timestamp as a short relative string ("just now", "5m ago",
 * "3h ago", "2d ago"), falling back to a localized date for older entries.
 */
const formatRelativeTime = (
  openedAt: number,
  now: number,
  relativeFormat: Intl.RelativeTimeFormat,
  dateFormat: Intl.DateTimeFormat,
): string => {
  const date = new Date(openedAt)
  if (Number.isNaN(date.getTime())) {
    return '—'
  }
  const seconds = Math.floor((now - openedAt) / 1000)
  const minutes = Math.floor(seconds / 60)
  if (minutes < 1) {
    return relativeFormat.format(0, 'second')
  }
  if (minutes < 60) {
    return relativeFormat.format(-minutes, 'minute')
  }
  const hours = Math.floor(minutes / 60)
  if (hours < 24) {
    return relativeFormat.format(-hours, 'hour')
  }
  const days = Math.floor(hours / 24)
  if (days < 7) {
    return relativeFormat.format(-days, 'day')
  }
  return dateFormat.format(date)
}

const RecentNoteRow: FunctionComponent<{
  entry: ResolvedRecentNote
  opened: string
  onOpen: (uuid: string) => void
}> = ({ entry, opened, onOpen }) => {
  const { t } = useTranslation(['settings', 'tooltips'])
  const isAvailable = entry.note != undefined
  const title = entry.note?.title?.trim() || t(isAvailable ? 'recentNotesUntitled' : 'recentNotesUnavailable')

  const handleOpen = useCallback(() => {
    if (isAvailable) {
      onOpen(entry.uuid)
    }
  }, [isAvailable, onOpen, entry.uuid])

  return (
    <button
      className={`border-border flex w-full items-center justify-between gap-3 rounded border border-solid px-3 py-2 text-start ${
        isAvailable ? 'hover:bg-contrast cursor-pointer' : 'cursor-default opacity-60'
      }`}
      onClick={handleOpen}
      disabled={!isAvailable}
      title={t(isAvailable ? 'tooltips:open this note' : 'tooltips:this note is no longer available')}
      data-localize-tooltip=""
    >
      <span className={`min-w-0 flex-grow truncate ${isAvailable ? 'text-text' : 'text-passive-1 italic'}`}>
        <bdi>{title}</bdi>
      </span>
      <span className="text-passive-1 flex-shrink-0 text-xs">{opened}</span>
    </button>
  )
}

const RecentNotes: FunctionComponent<Props> = ({ application }: Props) => {
  const { t, i18n } = useTranslation('settings')
  const state = application.recentNotesState
  const recentNotes = state.resolvedNotes
  const locale = i18n.resolvedLanguage
  const { relativeFormat, dateFormat } = useMemo(
    () => ({
      relativeFormat: new Intl.RelativeTimeFormat(locale, { style: 'short', numeric: 'auto' }),
      dateFormat: new Intl.DateTimeFormat(locale),
    }),
    [locale],
  )
  const now = Date.now()

  const openNote = useCallback(
    (uuid: string) => {
      void application.itemListController.openNote(uuid)
      // Close the preferences modal so the user lands on the opened note.
      application.preferencesController.closePreferences()
    },
    [application],
  )

  const clearHistory = useCallback(() => {
    state.clear()
  }, [state])

  return (
    <PreferencesPane>
      <PreferencesGroup>
        <PreferencesSegment>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Title>{t('recentNotes')}</Title>
            {recentNotes.length > 0 && <Button label={t('recentNotesClear')} onClick={clearHistory} />}
          </div>
          <Text>{t('recentNotesDescription')}</Text>
        </PreferencesSegment>

        <HorizontalSeparator classes="my-4" />

        <PreferencesSegment>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={state.recordingEnabled}
              onChange={(event) => {
                void state.setRecordingEnabled(event.target.checked)
              }}
            />
            {t('recentNotesRecord')}
          </label>
          <Text className="mt-2">{t('recentNotesRecordHelp')}</Text>
          <label className="mt-3 flex items-center gap-2">
            {t('recentNotesLimit')}
            <select
              aria-label={t('recentNotesLimit')}
              value={state.historyLimit}
              onChange={(event) => {
                void state.setHistoryLimit(Number(event.target.value))
              }}
            >
              {[10, 25, 50, 100].map((limit) => (
                <option key={limit} value={limit}>
                  {t('recentNotesLimitValue', { limit })}
                </option>
              ))}
            </select>
          </label>
        </PreferencesSegment>

        <HorizontalSeparator classes="my-4" />

        <PreferencesSegment>
          <Subtitle>
            {recentNotes.length > 0
              ? t('recentNotesHistoryCount', { total: recentNotes.length })
              : t('recentNotesHistory')}
          </Subtitle>
          {recentNotes.length === 0 ? (
            <Text className="mt-2">{t(state.recordingEnabled ? 'recentNotesEmpty' : 'recentNotesRecordingOff')}</Text>
          ) : (
            <div className="mt-3 flex flex-col gap-2">
              {recentNotes.map((entry) => (
                <RecentNoteRow
                  key={entry.uuid}
                  entry={entry}
                  opened={formatRelativeTime(entry.openedAt, now, relativeFormat, dateFormat)}
                  onOpen={openNote}
                />
              ))}
            </div>
          )}
        </PreferencesSegment>
      </PreferencesGroup>
    </PreferencesPane>
  )
}

export default observer(RecentNotes)
