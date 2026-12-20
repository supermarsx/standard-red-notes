import { FunctionComponent, useCallback, useEffect, useMemo, useState } from 'react'
import { observer } from 'mobx-react-lite'
import { SettingName, isErrorResponse } from '@standardrednotes/snjs'
import { ToastType } from '@standardrednotes/toast'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'
import { confirmDialog } from '@standardrednotes/ui-services'
import { escapeHtmlString } from '@standardrednotes/utils'
import { useTranslation } from 'react-i18next'

import { WebApplication } from '@/Application/WebApplication'
import i18n from '@/Internationalization/i18n'
import Button from '@/Components/Button/Button'
import DecoratedInput from '@/Components/Input/DecoratedInput'
import { Subtitle, Text, Title } from '@/Components/Preferences/PreferencesComponents/Content'
import PreferencesGroup from '@/Components/Preferences/PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '@/Components/Preferences/PreferencesComponents/PreferencesSegment'
import HorizontalSeparator from '@/Components/Shared/HorizontalSeparator'
import Spinner from '@/Components/Spinner/Spinner'
import Switch from '@/Components/Switch/Switch'
import CopyButton from '../TwoFactorAuth/CopyButton'
import CalDavDueDateEvents from './CalDavDueDateEvents'
import { caldavWriteErrorKey } from './caldavErrors'
import {
  DATE_ONLY_PATTERN,
  convertTemporalInputMode,
  formatCalendarValue,
  InvalidCalendarInput,
  parseTemporalInput,
  temporalInputValue,
  temporalRangeError,
} from './caldavTime'

type Props = {
  application: WebApplication
}

type CaldavToken = {
  uuid: string
  label: string
  scope: string
  createdAt: number | string | null
  lastUsedAt: number | string | null
}

type PublishedCaldavTodo = {
  uid: string
  summary: string
  description?: string
  due?: string
  start?: string
  completed?: boolean
  completedAt?: string
  priority?: number
  createdAt?: number
  updatedAt?: number
}

const CALDAV_ENABLED_NAME = 'CALDAV_ENABLED'
const caldavEnabledSettingName = { value: CALDAV_ENABLED_NAME } as unknown as SettingName

const temporalFieldLabels = {
  start: { date: 'caldavTokensStartDate', dateTime: 'caldavTokensStartDateTime' },
  due: { date: 'caldavTokensDueDate', dateTime: 'caldavTokensDueDateTime' },
  completion: { date: 'caldavTokensCompletionDate', dateTime: 'caldavTokensCompletionDate' },
} as const

const CalDavTokens: FunctionComponent<Props> = ({ application }: Props) => {
  const { t } = useTranslation(['settings', 'common', 'editor'])
  const [isLoading, setIsLoading] = useState(false)
  const [loadError, setLoadError] = useState(false)
  const [serverEnabled, setServerEnabled] = useState(false)
  const [optIn, setOptIn] = useState(false)
  const [basePath, setBasePath] = useState('/dav')
  const [tokens, setTokens] = useState<CaldavToken[]>([])
  const [todos, setTodos] = useState<PublishedCaldavTodo[]>([])
  const [label, setLabel] = useState('')
  const [creating, setCreating] = useState(false)
  const [createdToken, setCreatedToken] = useState<string | null>(null)
  const [editingUid, setEditingUid] = useState<string | undefined>()
  const [summary, setSummary] = useState('')
  const [description, setDescription] = useState('')
  const [startLocal, setStartLocal] = useState('')
  const [startDateOnly, setStartDateOnly] = useState(false)
  const [dueLocal, setDueLocal] = useState('')
  const [dueDateOnly, setDueDateOnly] = useState(false)
  const [completed, setCompleted] = useState(false)
  const [completedAtLocal, setCompletedAtLocal] = useState('')
  const [priority, setPriority] = useState('')
  const [publishing, setPublishing] = useState(false)

  const userUuid = application.sessions.getUser()?.uuid
  const subscriptionUrl = useMemo(() => {
    return userUuid
      ? `${application.legacyApi.getHost().replace(/\/$/, '')}${basePath}/calendars/${encodeURIComponent(
          userUuid,
        )}/todos/`
      : ''
  }, [application, basePath, userUuid])

  const loadTokens = useCallback(async (): Promise<boolean> => {
    try {
      const response = await application.legacyApi.listCaldavTokens()
      if (!isErrorResponse(response)) {
        const data = (response as { data?: { tokens?: CaldavToken[] } }).data
        setTokens(data?.tokens ?? [])
        return true
      }
    } catch (error) {
      console.error(error)
    }
    setTokens([])
    return false
  }, [application])

  const loadTodos = useCallback(async (): Promise<boolean> => {
    try {
      const response = await application.legacyApi.listCaldavTodos()
      if (!isErrorResponse(response)) {
        const data = (response as { data?: { todos?: PublishedCaldavTodo[] } }).data
        setTodos(data?.todos ?? [])
        return true
      }
    } catch (error) {
      console.error(error)
    }
    setTodos([])
    return false
  }, [application])

  const load = useCallback(async () => {
    setIsLoading(true)
    setLoadError(false)
    try {
      const response = await application.legacyApi.getCaldavConfig()
      if (!isErrorResponse(response)) {
        const data = (
          response as {
            data?: { caldavEnabled?: boolean; allowed?: boolean; basePath?: string }
          }
        ).data
        setServerEnabled(Boolean(data?.caldavEnabled))
        setOptIn(Boolean(data?.allowed))
        if (typeof data?.basePath === 'string' && data.basePath.startsWith('/')) {
          setBasePath(data.basePath.replace(/\/+$/, ''))
        }
      } else {
        setServerEnabled(false)
        setOptIn(false)
        setBasePath('/dav')
        setLoadError(true)
      }
      // Listing is deliberately available when the feature is disabled so users
      // can still remove retained plaintext and revoke credentials.
      const [tokensLoaded, todosLoaded] = await Promise.all([loadTokens(), loadTodos()])
      setLoadError((current) => current || !tokensLoaded || !todosLoaded)
    } catch (error) {
      console.error(error)
      setServerEnabled(false)
      setOptIn(false)
      setBasePath('/dav')
      setTokens([])
      setTodos([])
      setLoadError(true)
    } finally {
      setIsLoading(false)
    }
  }, [application, loadTodos, loadTokens])

  useEffect(() => {
    void load()
  }, [load])

  const handleToggleOptIn = useCallback(async () => {
    const next = !optIn
    try {
      if (!next) {
        // Revoke first: if the setting update later fails, no credential remains
        // live. Cleanup is server-supported even while either gate is disabled.
        const revokeResponse = await application.legacyApi.deleteAllCaldavTokens()
        if (isErrorResponse(revokeResponse)) {
          throw new Error('The server could not revoke existing CalDAV tokens.')
        }
        setTokens([])
        setCreatedToken(null)
      }
      await application.settings.updateSetting(caldavEnabledSettingName, next ? 'true' : 'false', false)
      setOptIn(next)
    } catch (error) {
      console.error(error)
      addLocalizedToast({ type: ToastType.Error }, () => ({
        message: i18n.t(next ? 'settings:caldavTokensEnableFailed' : 'settings:caldavTokensDisableFailed'),
      }))
    }
  }, [application, optIn])

  const handleCreate = useCallback(async () => {
    const trimmed = label.trim()
    if (trimmed.length === 0) {
      addLocalizedToast({ type: ToastType.Error }, () => ({ message: i18n.t('settings:caldavTokensLabelRequired') }))
      return
    }
    setCreating(true)
    try {
      const response = await application.legacyApi.createCaldavToken({ label: trimmed })
      if (isErrorResponse(response)) {
        const key = caldavWriteErrorKey(response.data, 'caldavTokensCreateFailed')
        addLocalizedToast({ type: ToastType.Error }, () => ({ message: i18n.t(`settings:${key}`) }))
        return
      }
      const data = (response as { data?: { token?: { token?: string } } }).data
      const token = data?.token?.token
      if (!token) {
        addLocalizedToast({ type: ToastType.Error }, () => ({ message: i18n.t('settings:caldavTokensNoSecret') }))
        return
      }
      setCreatedToken(token)
      setLabel('')
      await loadTokens()
    } catch (error) {
      console.error(error)
      addLocalizedToast({ type: ToastType.Error }, () => ({ message: i18n.t('settings:caldavTokensCreateFailed') }))
    } finally {
      setCreating(false)
    }
  }, [application, label, loadTokens])

  const handleDeleteToken = useCallback(
    async (tokenUuid: string) => {
      const confirmed = await confirmDialog({
        text: () => i18n.t('settings:caldavTokensRevokeConfirmation'),
        title: () => i18n.t('settings:caldavTokensRevokeTitle'),
        confirmButtonText: () => i18n.t('settings:caldavTokensRevoke'),
      })
      if (!confirmed) {
        return
      }
      try {
        const response = await application.legacyApi.deleteCaldavToken(tokenUuid)
        if (isErrorResponse(response)) {
          addLocalizedToast({ type: ToastType.Error }, () => ({ message: i18n.t('settings:caldavTokensRevokeFailed') }))
          return
        }
        await loadTokens()
      } catch (error) {
        console.error(error)
        addLocalizedToast({ type: ToastType.Error }, () => ({ message: i18n.t('settings:caldavTokensRevokeFailed') }))
      }
    },
    [application, loadTokens],
  )

  const clearTodoForm = useCallback(() => {
    setEditingUid(undefined)
    setSummary('')
    setDescription('')
    setStartLocal('')
    setStartDateOnly(false)
    setDueLocal('')
    setDueDateOnly(false)
    setCompleted(false)
    setCompletedAtLocal('')
    setPriority('')
  }, [])

  const handlePublish = useCallback(async () => {
    const trimmedSummary = summary.trim()
    if (!trimmedSummary) {
      addLocalizedToast({ type: ToastType.Error }, () => ({ message: i18n.t('settings:caldavTokensSummaryRequired') }))
      return
    }
    let start: string | undefined
    let due: string | undefined
    let completedAt: string | undefined
    try {
      start = parseTemporalInput(startLocal, 'start', startDateOnly)
      due = parseTemporalInput(dueLocal, 'due', dueDateOnly)
      completedAt = completed ? parseTemporalInput(completedAtLocal, 'completion') : undefined
    } catch (error) {
      const field =
        error instanceof InvalidCalendarInput
          ? temporalFieldLabels[error.field][error.dateOnly ? 'date' : 'dateTime']
          : undefined
      addLocalizedToast({ type: ToastType.Error }, () => ({
        message: field
          ? i18n.t('settings:caldavTokensInvalidTemporal', { field: i18n.t(`settings:${field}`) })
          : i18n.t('settings:caldavTokensPublishFailed'),
      }))
      return
    }
    const rangeError = temporalRangeError(start, due, startDateOnly, dueDateOnly)
    if (rangeError) {
      addLocalizedToast({ type: ToastType.Error }, () => ({ message: i18n.t(`settings:${rangeError}`) }))
      return
    }
    let parsedPriority: number | undefined
    if (priority !== '') {
      parsedPriority = Number(priority)
      if (!Number.isInteger(parsedPriority) || parsedPriority < 0 || parsedPriority > 9) {
        addLocalizedToast({ type: ToastType.Error }, () => ({
          message: i18n.t('settings:caldavTokensInvalidPriority'),
        }))
        return
      }
    }
    setPublishing(true)
    try {
      const response = await application.legacyApi.publishCaldavTodo({
        ...(editingUid ? { uid: editingUid } : {}),
        summary: trimmedSummary,
        ...(description.length > 0 ? { description } : {}),
        ...(start ? { start } : {}),
        ...(due ? { due } : {}),
        completed,
        ...(completedAt ? { completedAt } : {}),
        ...(parsedPriority !== undefined ? { priority: parsedPriority } : {}),
      })
      if (isErrorResponse(response)) {
        const key = caldavWriteErrorKey(response.data, 'caldavTokensPublishFailed')
        addLocalizedToast({ type: ToastType.Error }, () => ({ message: i18n.t(`settings:${key}`) }))
        return
      }
      clearTodoForm()
      await loadTodos()
    } catch (error) {
      console.error(error)
      addLocalizedToast({ type: ToastType.Error }, () => ({ message: i18n.t('settings:caldavTokensPublishFailed') }))
    } finally {
      setPublishing(false)
    }
  }, [
    application,
    clearTodoForm,
    completed,
    completedAtLocal,
    description,
    dueLocal,
    editingUid,
    loadTodos,
    priority,
    dueDateOnly,
    startLocal,
    startDateOnly,
    summary,
  ])

  const handleEditTodo = useCallback((todo: PublishedCaldavTodo) => {
    const existingStartDateOnly = Boolean(todo.start && DATE_ONLY_PATTERN.test(todo.start))
    const existingDueDateOnly = Boolean(todo.due && DATE_ONLY_PATTERN.test(todo.due))
    setEditingUid(todo.uid)
    setSummary(todo.summary)
    setDescription(todo.description ?? '')
    setStartLocal(temporalInputValue(todo.start))
    setStartDateOnly(existingStartDateOnly)
    setDueLocal(temporalInputValue(todo.due))
    setDueDateOnly(existingDueDateOnly)
    setCompleted(Boolean(todo.completed))
    setCompletedAtLocal(temporalInputValue(todo.completedAt))
    setPriority(todo.priority === undefined ? '' : `${todo.priority}`)
  }, [])

  const handleUnpublish = useCallback(
    async (todo: PublishedCaldavTodo) => {
      const name = escapeHtmlString(todo.summary)
      const confirmed = await confirmDialog({
        text: () => i18n.t('settings:caldavTokensUnpublishConfirmation', { name }),
        title: () => i18n.t('settings:caldavTokensUnpublishTitle'),
        confirmButtonText: () => i18n.t('settings:caldavTokensUnpublish'),
      })
      if (!confirmed) {
        return
      }
      try {
        const response = await application.legacyApi.deleteCaldavTodo(todo.uid)
        if (isErrorResponse(response)) {
          addLocalizedToast({ type: ToastType.Error }, () => ({
            message: i18n.t('settings:caldavTokensUnpublishFailed'),
          }))
          return
        }
        if (editingUid === todo.uid) {
          clearTodoForm()
        }
        await loadTodos()
      } catch (error) {
        console.error(error)
        addLocalizedToast({ type: ToastType.Error }, () => ({
          message: i18n.t('settings:caldavTokensUnpublishFailed'),
        }))
      }
    },
    [application, clearTodoForm, editingUid, loadTodos],
  )

  const canAddData = serverEnabled && optIn && !isLoading
  const calendarPresentation = {
    locale: i18n.resolvedLanguage,
    never: t('never'),
    unknown: t('caldavTokensUnknownDate'),
  }
  const localizedCalendarValue = (value: number | string | null | undefined) =>
    formatCalendarValue(value, calendarPresentation)

  return (
    <PreferencesGroup>
      <PreferencesSegment>
        <Title>{t('caldavTokensTitle')}</Title>
        <Text>{t('caldavTokensIntro')}</Text>
        <div className="border-warning bg-warning-faded mt-3 rounded border border-solid p-3">
          <Subtitle className="text-warning">{t('caldavTokensPrivacyTitle')}</Subtitle>
          <Text className="mt-1">{t('caldavTokensPrivacyHelp')}</Text>
        </div>

        {isLoading ? (
          <div className="mt-3" role="status" aria-label={t('common:loading')}>
            <Spinner className="h-4 w-4" />
          </div>
        ) : loadError ? (
          <div className="border-warning bg-warning-faded mt-3 rounded border border-solid p-3">
            <Subtitle className="text-warning">{t('caldavTokensStatusUnavailable')}</Subtitle>
            <Text className="mt-1">{t('caldavTokensStatusHelp')}</Text>
            <Button className="mt-2" label={t('caldavTokensRetry')} onClick={() => void load()} />
          </div>
        ) : !serverEnabled ? (
          <Text className="mt-2">{t('caldavTokensServerDisabled')}</Text>
        ) : (
          <div className="mt-4 flex items-center justify-between">
            <div className="flex flex-col">
              <Subtitle>{t('caldavTokensAllow')}</Subtitle>
              <Text>{t('caldavTokensAllowHelp')}</Text>
            </div>
            <Switch aria-label={t('caldavTokensAllow')} onChange={() => void handleToggleOptIn()} checked={optIn} />
          </div>
        )}
      </PreferencesSegment>

      {canAddData && (
        <>
          <HorizontalSeparator classes="my-4" />
          <PreferencesSegment>
            <Subtitle>{t(editingUid ? 'caldavTokensEditTodo' : 'caldavTokensPublishTodo')}</Subtitle>
            <Text className="mb-2">{t('caldavTokensPublishHelp')}</Text>
            <div className="flex flex-col gap-2">
              <DecoratedInput
                aria-label={t('caldavTokensSummary')}
                placeholder={t('caldavTokensSummary')}
                value={summary}
                onChange={setSummary}
                disabled={publishing}
              />
              <DecoratedInput
                aria-label={t('caldavTokensDescription')}
                placeholder={t('caldavTokensDescription')}
                value={description}
                onChange={setDescription}
                disabled={publishing}
              />
              <div className="flex items-center justify-between">
                <Text>{t('caldavTokensStartDateOnly')}</Text>
                <Switch
                  checked={startDateOnly}
                  aria-label={t('caldavTokensStartDateOnly')}
                  onChange={() => {
                    const next = !startDateOnly
                    setStartLocal((current) => convertTemporalInputMode(current, next))
                    setStartDateOnly(next)
                  }}
                />
              </div>
              <DecoratedInput
                aria-label={t(startDateOnly ? 'caldavTokensStartDate' : 'caldavTokensStartDateTime')}
                title={t(startDateOnly ? 'caldavTokensStartDate' : 'caldavTokensStartDateTime')}
                type={startDateOnly ? 'date' : 'datetime-local'}
                value={startLocal}
                onChange={setStartLocal}
                disabled={publishing}
              />
              <div className="flex items-center justify-between">
                <Text>{t('caldavTokensDueDateOnly')}</Text>
                <Switch
                  checked={dueDateOnly}
                  aria-label={t('caldavTokensDueDateOnly')}
                  onChange={() => {
                    const next = !dueDateOnly
                    setDueLocal((current) => convertTemporalInputMode(current, next))
                    setDueDateOnly(next)
                  }}
                />
              </div>
              <DecoratedInput
                aria-label={t(dueDateOnly ? 'caldavTokensDueDate' : 'caldavTokensDueDateTime')}
                title={t(dueDateOnly ? 'caldavTokensDueDate' : 'caldavTokensDueDateTime')}
                type={dueDateOnly ? 'date' : 'datetime-local'}
                value={dueLocal}
                onChange={setDueLocal}
                disabled={publishing}
              />
              <DecoratedInput
                title={t('caldavTokensPriorityHelp')}
                aria-label={t('caldavTokensPriority')}
                type="number"
                placeholder={t('caldavTokensPriority')}
                value={priority}
                onChange={setPriority}
                disabled={publishing}
              />
              <div className="flex items-center justify-between">
                <Text>{t('editor:scheduleCompleted')}</Text>
                <Switch
                  checked={completed}
                  aria-label={t('editor:scheduleCompleted')}
                  onChange={() => {
                    setCompleted((current) => !current)
                    if (completed) {
                      setCompletedAtLocal('')
                    }
                  }}
                />
              </div>
              {completed && (
                <DecoratedInput
                  aria-label={t('caldavTokensCompletionDate')}
                  title={t('caldavTokensCompletionDate')}
                  type="datetime-local"
                  value={completedAtLocal}
                  onChange={setCompletedAtLocal}
                  disabled={publishing}
                />
              )}
              <div className="flex flex-row gap-2">
                <Button
                  label={editingUid ? t('common:save') : t('caldavTokensPublish')}
                  primary
                  disabled={publishing}
                  onClick={() => void handlePublish()}
                />
                {editingUid && <Button label={t('common:cancel')} disabled={publishing} onClick={clearTodoForm} />}
              </div>
            </div>
          </PreferencesSegment>

          <HorizontalSeparator classes="my-4" />
          <PreferencesSegment>
            <Subtitle>{t('caldavTokensCreate')}</Subtitle>
            <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center">
              <DecoratedInput
                className={{ container: 'min-w-0 flex-grow' }}
                aria-label={t('caldavTokensTokenLabel')}
                placeholder={t('caldavTokensTokenLabel')}
                value={label}
                onChange={setLabel}
                disabled={creating}
              />
              <Button
                className="flex-shrink-0"
                label={t('common:create')}
                primary
                disabled={creating}
                onClick={handleCreate}
              />
            </div>

            {createdToken && (
              <div className="border-border mt-3 rounded border border-solid p-3">
                <Subtitle>{t('caldavTokensCopySecret')}</Subtitle>
                <Text className="mb-2">{t('caldavTokensSecretOnce')}</Text>
                <div className="flex flex-row items-center gap-2">
                  <code dir="ltr" className="bg-contrast rounded px-2 py-1 text-sm break-all select-text">
                    {createdToken}
                  </code>
                  <CopyButton copyValue={createdToken} />
                </div>
              </div>
            )}
          </PreferencesSegment>
        </>
      )}

      {serverEnabled && subscriptionUrl && (
        <>
          <HorizontalSeparator classes="my-4" />
          <PreferencesSegment>
            <Subtitle>{t('caldavTokensUrl')}</Subtitle>
            <Text className="mb-2">{t('caldavTokensUrlHelp')}</Text>
            <div className="flex flex-row items-center gap-2">
              <code dir="ltr" className="bg-contrast rounded px-2 py-1 text-sm break-all select-text">
                {subscriptionUrl}
              </code>
              <CopyButton copyValue={subscriptionUrl} />
            </div>
          </PreferencesSegment>
        </>
      )}

      <HorizontalSeparator classes="my-4" />
      <PreferencesSegment>
        <Subtitle>{t('caldavTokensPublished')}</Subtitle>
        {todos.length === 0 && <Text className="mt-2">{t('caldavTokensNoTodos')}</Text>}
        {todos.map((todo) => (
          <div
            key={todo.uid}
            className="border-border mt-2 flex flex-col gap-2 rounded border border-solid p-3 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex min-w-0 flex-col">
              <span className="text-base font-medium break-words lg:text-sm">{todo.summary}</span>
              <span className="text-passive-0 text-sm break-words lg:text-xs">
                {t('caldavTokensTodoDates', {
                  due: todo.due
                    ? t('caldavTokensDueAt', { date: localizedCalendarValue(todo.due) })
                    : t('caldavTokensNoDue'),
                  updated: localizedCalendarValue(todo.updatedAt),
                })}
              </span>
            </div>
            <div className="flex flex-row gap-2">
              {canAddData && (
                <Button className="flex-shrink-0" label={t('common:edit')} onClick={() => handleEditTodo(todo)} />
              )}
              <Button
                className="flex-shrink-0"
                label={t('caldavTokensUnpublish')}
                onClick={() => void handleUnpublish(todo)}
              />
            </div>
          </div>
        ))}
      </PreferencesSegment>

      <CalDavDueDateEvents application={application} canWrite={canAddData} onPublished={() => void loadTodos()} />

      <HorizontalSeparator classes="my-4" />
      <PreferencesSegment>
        <Subtitle>{t('caldavTokensMine')}</Subtitle>
        {tokens.length === 0 && <Text className="mt-2">{t('caldavTokensNoTokens')}</Text>}
        {tokens.map((token) => (
          <div
            key={token.uuid}
            className="border-border mt-2 flex flex-col gap-2 rounded border border-solid p-3 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex min-w-0 flex-col">
              <span className="text-base font-medium break-words lg:text-sm">{token.label}</span>
              <span className="text-passive-0 text-sm break-words lg:text-xs">
                {t('caldavTokensTokenDates', {
                  created: localizedCalendarValue(token.createdAt),
                  used: localizedCalendarValue(token.lastUsedAt),
                })}
              </span>
            </div>
            <Button
              className="flex-shrink-0"
              label={t('caldavTokensRevoke')}
              onClick={() => void handleDeleteToken(token.uuid)}
            />
          </div>
        ))}
      </PreferencesSegment>
    </PreferencesGroup>
  )
}

export default observer(CalDavTokens)
