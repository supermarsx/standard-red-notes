import { FunctionComponent, useCallback, useEffect, useMemo, useState } from 'react'
import { caldavWriteErrorKey } from './caldavErrors'
import { useTranslation } from 'react-i18next'
import { observer } from 'mobx-react-lite'
import { isErrorResponse, PrefKey, SNNote } from '@standardrednotes/snjs'
import { ToastType } from '@standardrednotes/toast'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'
import appI18n from '@/Internationalization/i18n'

import { WebApplication } from '@/Application/WebApplication'
import Button from '@/Components/Button/Button'
import DecoratedInput from '@/Components/Input/DecoratedInput'
import { Subtitle, Text } from '@/Components/Preferences/PreferencesComponents/Content'
import PreferencesSegment from '@/Components/Preferences/PreferencesComponents/PreferencesSegment'
import HorizontalSeparator from '@/Components/Shared/HorizontalSeparator'
import Switch from '@/Components/Switch/Switch'
import { collectAllTodos } from '@/Components/TodoAggregate/allTodos'
import {
  DEFAULT_TODO_CALENDAR_PUBLICATION,
  normalizeTodoCalendarPublication,
  staleTodoCalendarUids,
  TODO_CALENDAR_MAX_ITEMS,
  TODO_CALENDAR_PUBLICATION_PREF_KEY,
  todoCalendarPublications,
  type TodoCalendarPublicationSettings,
  type TodoCalendarScopeMode,
} from '@/Components/TodoAggregate/todoCalendarPublication'
import {
  collectTodoTagOptions,
  todoRowsFromGroups,
  todoTagLabel,
  type TodoTag,
} from '@/Components/TodoAggregate/todoFilters'

/**
 * Standard Red Notes: the preferences surface for "show task due dates in my
 * calendar as events".
 *
 * There are TWO halves, and they are deliberately presented as two, because
 * they do different things and fail differently:
 *
 *  - **Scope** (this device's synced pref) decides WHICH deadlines leave
 *    end-to-end encryption at all. Narrow by default.
 *  - **Event shape** (per-user settings stored on the server) decides what the
 *    calendar DRAWS. Changing it re-renders records already published, so a
 *    client re-polls and sees the change without anything being republished.
 *
 * Both are shown read-only until CalDAV is enabled on the server AND for this
 * account, so a user can see what they have configured and why it is inactive.
 */

type Props = {
  application: WebApplication
  /** Both CalDAV gates are open, so writes are accepted. */
  canWrite: boolean
  /** A publish or unpublish happened and the parent's list should reload. */
  onPublished: () => void
}

/** Mirrors the gateway's `CalendarProjectionSettings`. */
type ProjectionSettings = {
  enabled: boolean
  allDay: 'auto' | 'always' | 'never'
  durationMinutes: number
  anchor: 'start' | 'end'
  timeZone: string
  completed: 'hide' | 'show' | 'mark'
  alarm: 'none' | 'at-time' | 'lead'
  alarmLeadMinutes: number
  recurrence: 'ignore' | 'rrule' | 'first-only'
  summaryPrefix: string
}

const DEFAULT_PROJECTION: ProjectionSettings = {
  enabled: false,
  allDay: 'auto',
  durationMinutes: 60,
  anchor: 'end',
  timeZone: '',
  completed: 'hide',
  alarm: 'none',
  alarmLeadMinutes: 15,
  recurrence: 'rrule',
  summaryPrefix: '',
}

// See `todoCalendarPublication.ts`: the literal is pinned because web resolves
// PrefKey's runtime value from a generated bundle that predates a new member.
const PUBLICATION_PREF = TODO_CALENDAR_PUBLICATION_PREF_KEY as unknown as PrefKey

const SCOPE_LABEL_KEY: Record<TodoCalendarScopeMode, string> = {
  all: 'caldavDatesAll',
  tags: 'caldavDatesTags',
  notes: 'caldavDatesNotes',
}

const selectClasses =
  'rounded border border-border bg-default px-2 py-1.5 text-sm text-foreground focus:border-info focus:outline-none'

const CalDavDueDateEvents: FunctionComponent<Props> = ({ application, canWrite, onPublished }: Props) => {
  const { t, i18n } = useTranslation('settings')
  const locale = i18n.resolvedLanguage ?? i18n.language
  const [projection, setProjection] = useState<ProjectionSettings>(DEFAULT_PROJECTION)
  const [publication, setPublication] = useState<TodoCalendarPublicationSettings>(() =>
    normalizeTodoCalendarPublication(undefined),
  )
  const [saving, setSaving] = useState(false)
  const [publishing, setPublishing] = useState(false)
  const [loadError, setLoadError] = useState(false)

  const loadProjection = useCallback(async () => {
    try {
      const response = await application.legacyApi.getCaldavProjection()
      if (isErrorResponse(response)) {
        setLoadError(true)
        return
      }
      const data = (response as { data?: { projection?: Partial<ProjectionSettings> } }).data
      // Merge onto the defaults rather than replacing: a server one field behind
      // must not blank the controls it did not send.
      setProjection({ ...DEFAULT_PROJECTION, ...(data?.projection ?? {}) })
      setLoadError(false)
    } catch (error) {
      console.error(error)
      setLoadError(true)
    }
  }, [application])

  useEffect(() => {
    void loadProjection()
  }, [loadProjection])

  useEffect(() => {
    setPublication(
      normalizeTodoCalendarPublication(
        application.getPreference(PUBLICATION_PREF, DEFAULT_TODO_CALENDAR_PUBLICATION as never),
      ),
    )
  }, [application])

  const notes = useMemo(() => application.items.getDisplayableNotes(), [application])

  /**
   * The same tag shape the Todos view builds: `longTitle` is the full ancestor
   * path, without which two folders both named "Personal" under different
   * parents are indistinguishable in the scope list — the exact case nesting
   * exists for.
   */
  const tagsForNote = useCallback(
    (note: SNNote): TodoTag[] =>
      application.items.getSortedTagsForItem(note).map((tag) => ({
        uuid: tag.uuid,
        title: tag.title,
        longTitle: application.items.getTagLongTitle(tag),
      })),
    [application],
  )

  const noteOptions = useMemo(() => collectAllTodos(notes as SNNote[], undefined, locale), [notes, locale])
  const tagOptions = useMemo<TodoTag[]>(
    () => collectTodoTagOptions(todoRowsFromGroups(noteOptions, tagsForNote), locale),
    [noteOptions, tagsForNote, locale],
  )

  const reportWriteError = useCallback(
    (data: { error?: { tag?: string; message?: string } } | undefined, fallbackKey: string, summary?: string) => {
      const key = caldavWriteErrorKey(data, fallbackKey)
      const detail = key === fallbackKey && data?.error?.message
      addLocalizedToast({ type: ToastType.Error }, () => {
        const message = appI18n.t(`settings:${key}`, { summary })
        return detail ? { title: message, message: detail } : { message }
      })
    },
    [],
  )

  const saveProjection = useCallback(
    async (next: ProjectionSettings) => {
      setProjection(next)
      setSaving(true)
      try {
        const response = await application.legacyApi.putCaldavProjection(next as unknown as Record<string, unknown>)
        if (isErrorResponse(response)) {
          reportWriteError(response.data, 'caldavDatesProjectionError')
          await loadProjection()
          return
        }
        const stored = (response as { data?: { projection?: Partial<ProjectionSettings> } }).data?.projection
        // Echo the EFFECTIVE values: a clamped duration or a rejected time zone
        // must be visible immediately rather than looking saved.
        setProjection({ ...DEFAULT_PROJECTION, ...(stored ?? {}) })
      } catch (error) {
        console.error(error)
        addLocalizedToast({ type: ToastType.Error }, () => ({
          message: appI18n.t('settings:caldavDatesProjectionError'),
        }))
        await loadProjection()
      } finally {
        setSaving(false)
      }
    },
    [application, loadProjection, reportWriteError],
  )

  const savePublication = useCallback(
    async (next: TodoCalendarPublicationSettings) => {
      const normalized = normalizeTodoCalendarPublication(next)
      setPublication(normalized)
      try {
        await application.setPreference(PUBLICATION_PREF, { version: 1, ...normalized } as never)
      } catch (error) {
        console.error(error)
        addLocalizedToast({ type: ToastType.Error }, () => ({ message: appI18n.t('settings:caldavDatesScopeError') }))
      }
    },
    [application],
  )

  const handleSync = useCallback(async () => {
    setPublishing(true)
    try {
      const publishT = i18n.getFixedT(i18n.resolvedLanguage ?? i18n.language, 'settings')
      const groups = collectAllTodos(notes as SNNote[])
      const rows = todoRowsFromGroups(groups, tagsForNote, publishT('sharing:untitled'))
      const publications = todoCalendarPublications(rows, publication, (title) =>
        publishT('caldavDatesTaskDescription', { title }),
      )

      const existing = await application.legacyApi.listCaldavTodos()
      const publishedUids = isErrorResponse(existing)
        ? []
        : (((existing as { data?: { todos?: { uid: string }[] } }).data?.todos ?? []).map(
            (todo) => todo.uid,
          ) as string[])

      let published = 0
      for (const item of publications) {
        const response = await application.legacyApi.publishCaldavTodo(item)
        if (isErrorResponse(response)) {
          reportWriteError(response.data, 'caldavDatesItemError', item.summary)
          return
        }
        published += 1
      }

      // Anything this pass no longer owns is removed, so narrowing the scope or
      // finishing a task actually takes the event OFF the calendar instead of
      // leaving a stale copy behind.
      const stale = staleTodoCalendarUids(publishedUids, publications)
      let removed = 0
      for (const uid of stale) {
        const response = await application.legacyApi.deleteCaldavTodo(uid)
        if (!isErrorResponse(response)) {
          removed += 1
        }
      }

      onPublished()
      addLocalizedToast({ type: ToastType.Success }, () => ({
        message: appI18n.t('settings:caldavDatesPublished', { published, removed }),
      }))
    } catch (error) {
      console.error(error)
      addLocalizedToast({ type: ToastType.Error }, () => ({ message: appI18n.t('settings:caldavDatesPublishError') }))
    } finally {
      setPublishing(false)
    }
  }, [application, i18n, notes, onPublished, publication, reportWriteError, tagsForNote])

  const toggleScopeId = useCallback(
    (key: 'tagUuids' | 'noteUuids', uuid: string) => {
      const current = publication[key]
      const next = current.includes(uuid) ? current.filter((entry) => entry !== uuid) : [...current, uuid]
      void savePublication({ ...publication, [key]: next })
    },
    [publication, savePublication],
  )

  const disabled = !canWrite || saving

  return (
    <>
      <HorizontalSeparator classes="my-4" />
      <PreferencesSegment>
        <Subtitle>{t('caldavDatesTitle')}</Subtitle>
        <Text className="mb-2">{t('caldavDatesIntro')}</Text>
        {loadError && (
          <div className="border-warning bg-warning-faded mt-2 rounded border border-solid p-3">
            <Text>{t('caldavDatesLoadError')}</Text>
            <Button className="mt-2" label={t('adminProfilesRetry')} onClick={() => void loadProjection()} />
          </div>
        )}

        <div className="mt-3 flex items-center justify-between">
          <div className="flex flex-col">
            <Subtitle>{t('caldavDatesEnabled')}</Subtitle>
            <Text>{t('caldavDatesEnabledHelp')}</Text>
          </div>
          <Switch
            disabled={disabled}
            aria-label={t('caldavDatesEnabled')}
            checked={projection.enabled}
            onChange={() => void saveProjection({ ...projection, enabled: !projection.enabled })}
          />
        </div>

        <div className="mt-4 flex flex-col gap-3">
          <label className="flex items-center justify-between gap-3">
            <Text>{t('caldavDatesAllDay')}</Text>
            <select
              className={selectClasses}
              disabled={disabled}
              value={projection.allDay}
              onChange={(event) =>
                void saveProjection({ ...projection, allDay: event.target.value as ProjectionSettings['allDay'] })
              }
            >
              <option value="auto">{t('caldavDatesAuto')}</option>
              <option value="always">{t('caldavDatesAlways')}</option>
              <option value="never">{t('caldavDatesNever')}</option>
            </select>
          </label>
          <Text className="-mt-2">{t('caldavDatesMidnight')}</Text>

          <label className="flex items-center justify-between gap-3">
            <Text>{t('caldavDatesAnchor')}</Text>
            <select
              className={selectClasses}
              disabled={disabled}
              value={projection.anchor}
              onChange={(event) =>
                void saveProjection({ ...projection, anchor: event.target.value as ProjectionSettings['anchor'] })
              }
            >
              <option value="end">{t('caldavDatesEnd')}</option>
              <option value="start">{t('caldavDatesStart')}</option>
            </select>
          </label>

          <label className="flex items-center justify-between gap-3">
            <Text>{t('caldavDatesDuration')}</Text>
            <DecoratedInput
              type="number"
              disabled={disabled}
              value={`${projection.durationMinutes}`}
              onChange={(value) =>
                void saveProjection({ ...projection, durationMinutes: Number.parseInt(value, 10) || 60 })
              }
            />
          </label>

          <label className="flex items-center justify-between gap-3">
            <Text>{t('caldavDatesZone')}</Text>
            <DecoratedInput
              placeholder={t('caldavDatesZoneExample')}
              disabled={disabled}
              value={projection.timeZone}
              onChange={(value) => setProjection((current) => ({ ...current, timeZone: value }))}
            />
          </label>
          <Button
            className="self-start"
            disabled={disabled}
            label={t('caldavDatesApplyZone')}
            onClick={() => void saveProjection(projection)}
          />
          <Text className="-mt-1">{t('caldavDatesZoneHelp')}</Text>

          <label className="flex items-center justify-between gap-3">
            <Text>{t('caldavDatesCompleted')}</Text>
            <select
              className={selectClasses}
              disabled={disabled}
              value={projection.completed}
              onChange={(event) =>
                void saveProjection({
                  ...projection,
                  completed: event.target.value as ProjectionSettings['completed'],
                })
              }
            >
              <option value="hide">{t('caldavDatesHide')}</option>
              <option value="show">{t('caldavDatesShow')}</option>
              <option value="mark">{t('caldavDatesMark')}</option>
            </select>
          </label>

          <label className="flex items-center justify-between gap-3">
            <Text>{t('caldavDatesAlarm')}</Text>
            <select
              className={selectClasses}
              disabled={disabled}
              value={projection.alarm}
              onChange={(event) =>
                void saveProjection({ ...projection, alarm: event.target.value as ProjectionSettings['alarm'] })
              }
            >
              <option value="none">{t('editor:none')}</option>
              <option value="at-time">{t('caldavDatesAtTime')}</option>
              <option value="lead">{t('caldavDatesLead')}</option>
            </select>
          </label>
          {projection.alarm === 'lead' && (
            <label className="flex items-center justify-between gap-3">
              <Text>{t('caldavDatesLeadMinutes')}</Text>
              <DecoratedInput
                type="number"
                disabled={disabled}
                value={`${projection.alarmLeadMinutes}`}
                onChange={(value) =>
                  void saveProjection({ ...projection, alarmLeadMinutes: Number.parseInt(value, 10) || 0 })
                }
              />
            </label>
          )}

          <label className="flex items-center justify-between gap-3">
            <Text>{t('caldavDatesRepeat')}</Text>
            <select
              className={selectClasses}
              disabled={disabled}
              value={projection.recurrence}
              onChange={(event) =>
                void saveProjection({
                  ...projection,
                  recurrence: event.target.value as ProjectionSettings['recurrence'],
                })
              }
            >
              <option value="rrule">{t('caldavDatesRrule')}</option>
              <option value="first-only">{t('caldavDatesFirstOnly')}</option>
              <option value="ignore">{t('caldavDatesIgnore')}</option>
            </select>
          </label>
          <Text className="-mt-2">{t('caldavDatesRepeatHelp')}</Text>

          <label className="flex items-center justify-between gap-3">
            <Text>{t('caldavDatesPrefix')}</Text>
            <DecoratedInput
              placeholder={t('caldavDatesPrefixExample')}
              disabled={disabled}
              value={projection.summaryPrefix}
              onChange={(value) => setProjection((current) => ({ ...current, summaryPrefix: value }))}
            />
          </label>
          <Button
            className="self-start"
            disabled={disabled}
            label={t('caldavDatesApplyPrefix')}
            onClick={() => void saveProjection(projection)}
          />
        </div>
      </PreferencesSegment>

      <HorizontalSeparator classes="my-4" />
      <PreferencesSegment>
        <Subtitle>{t('caldavDatesScopeTitle')}</Subtitle>
        <Text className="mb-2">{t('caldavDatesScopeHelp')}</Text>

        <label className="mt-2 flex items-center justify-between gap-3">
          <Text>{t('caldavDatesScope')}</Text>
          <select
            className={selectClasses}
            disabled={!canWrite}
            value={publication.scope}
            onChange={(event) =>
              void savePublication({ ...publication, scope: event.target.value as TodoCalendarScopeMode })
            }
          >
            {(['tags', 'notes', 'all'] as TodoCalendarScopeMode[]).map((mode) => (
              <option key={mode} value={mode}>
                {t(SCOPE_LABEL_KEY[mode])}
              </option>
            ))}
          </select>
        </label>

        {publication.scope === 'tags' && (
          <div className="mt-3 flex flex-col gap-1">
            {tagOptions.length === 0 ? (
              <Text>{t('caldavDatesNoTags')}</Text>
            ) : (
              tagOptions.map((tag) => (
                <label key={tag.uuid} className="flex items-center justify-between gap-3">
                  <Text>{todoTagLabel(tag)}</Text>
                  <Switch
                    disabled={!canWrite}
                    aria-label={todoTagLabel(tag)}
                    checked={publication.tagUuids.includes(tag.uuid)}
                    onChange={() => toggleScopeId('tagUuids', tag.uuid)}
                  />
                </label>
              ))
            )}
          </div>
        )}

        {publication.scope === 'notes' && (
          <div className="mt-3 flex flex-col gap-1">
            {noteOptions.length === 0 ? (
              <Text>{t('caldavDatesNoNotes')}</Text>
            ) : (
              noteOptions.map((group) => (
                <label key={group.note.uuid} className="flex items-center justify-between gap-3">
                  <Text>{group.note.title?.trim() || t('sharing:untitled')}</Text>
                  <Switch
                    disabled={!canWrite}
                    aria-label={group.note.title?.trim() || t('sharing:untitled')}
                    checked={publication.noteUuids.includes(group.note.uuid)}
                    onChange={() => toggleScopeId('noteUuids', group.note.uuid)}
                  />
                </label>
              ))
            )}
          </div>
        )}

        <div className="mt-3 flex items-center justify-between">
          <Text>{t('caldavDatesIncludeCompleted')}</Text>
          <Switch
            disabled={!canWrite}
            aria-label={t('caldavDatesIncludeCompleted')}
            checked={publication.includeCompleted}
            onChange={() => void savePublication({ ...publication, includeCompleted: !publication.includeCompleted })}
          />
        </div>
        <div className="mt-2 flex items-center justify-between">
          <Text>{t('caldavDatesDateOnly')}</Text>
          <Switch
            disabled={!canWrite}
            aria-label={t('caldavDatesDateOnly')}
            checked={publication.dateOnlyAtLocalMidnight}
            onChange={() =>
              void savePublication({ ...publication, dateOnlyAtLocalMidnight: !publication.dateOnlyAtLocalMidnight })
            }
          />
        </div>
        <div className="mt-2 flex items-center justify-between">
          <Text>{t('caldavDatesCategories')}</Text>
          <Switch
            disabled={!canWrite}
            aria-label={t('caldavDatesCategories')}
            checked={publication.includeTagsAsCategories}
            onChange={() =>
              void savePublication({ ...publication, includeTagsAsCategories: !publication.includeTagsAsCategories })
            }
          />
        </div>
        <label className="mt-2 flex items-center justify-between gap-3">
          <Text>{t('caldavDatesMaximum', { minimum: 1, maximum: TODO_CALENDAR_MAX_ITEMS })}</Text>
          <DecoratedInput
            type="number"
            disabled={!canWrite}
            value={`${publication.maximumItems}`}
            onChange={(value) =>
              void savePublication({ ...publication, maximumItems: Number.parseInt(value, 10) || 1 })
            }
          />
        </label>

        <Button
          className="mt-3"
          primary
          disabled={!canWrite || publishing}
          label={t(publishing ? 'caldavDatesPublishing' : 'caldavDatesPublish')}
          onClick={() => void handleSync()}
        />
      </PreferencesSegment>
    </>
  )
}

export default observer(CalDavDueDateEvents)
