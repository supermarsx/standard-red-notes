import { AdminNotice } from './AdminNotice'
import { useCallback, useEffect, useRef, useState } from 'react'
import { isErrorResponse } from '@standardrednotes/snjs'
import { useTranslation } from 'react-i18next'
import type { WebApplication } from '@/Application/WebApplication'
import Button from '@/Components/Button/Button'
import { ToastType } from '@standardrednotes/toast'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'

type Limits = Record<string, number>
type Policy = Limits & { users?: Record<string, Limits> }
type Field = { key: string; bytes?: boolean }
const globalFields: Field[] = [
  { key: 'maxCountPerItem' },
  { key: 'retentionDays' },
  { key: 'maxCountPerUser' },
  { key: 'maxBytesPerUser', bytes: true },
  { key: 'maxCountTotal' },
  { key: 'maxBytesTotal', bytes: true },
  { key: 'debounceSeconds' },
  { key: 'checkpointSeconds' },
]
const userFields: Field[] = [
  { key: 'maxCountPerItem' },
  { key: 'retentionDays' },
  { key: 'maxCount' },
  { key: 'maxBytes', bytes: true },
]

type RevisionPolicyError = { kind: 'ReadFailed' | 'SaveFailed' | 'Unavailable' } | { kind: 'Invalid'; field: string }

const bytesPerMiB = 1048576

export default function AdminRevisionPolicy({
  application,
  userUuid,
  noteIfForbidden,
}: {
  application: WebApplication
  userUuid?: string
  noteIfForbidden: (response: { status?: number }) => void
}) {
  const { t, i18n } = useTranslation('settings')
  const [policy, setPolicy] = useState<Policy>()
  const [loadedFor, setLoadedFor] = useState<string>()
  const generation = useRef(0)
  const scope = userUuid ?? 'server'
  const ready = policy && loadedFor === scope
  const [values, setValues] = useState<Record<string, string>>({})
  const [error, setError] = useState<RevisionPolicyError>()
  const [saving, setSaving] = useState(false)
  const fields = userUuid ? userFields : globalFields
  const receive = useCallback(
    (candidate: unknown) => {
      if (!candidate || typeof candidate !== 'object') {
        return false
      }
      const current = candidate as Policy
      setPolicy(current)
      setLoadedFor(userUuid ?? 'server')
      const source = userUuid ? (current.users?.[userUuid] ?? {}) : current
      setValues(
        Object.fromEntries(
          (userUuid ? userFields : globalFields).map((field) => [
            field.key,
            typeof source[field.key] === 'number' ? String(source[field.key] / (field.bytes ? bytesPerMiB : 1)) : '',
          ]),
        ),
      )
      return true
    },
    [userUuid],
  )
  const load = useCallback(async () => {
    const request = ++generation.current
    setPolicy(undefined)
    setSaving(false)
    setError(undefined)
    try {
      const response = await application.legacyApi.adminGetServerSettings()
      if (request !== generation.current) {
        return
      }
      const data = response.data as { settings?: { revisions?: unknown } } | undefined
      noteIfForbidden(response)
      if (isErrorResponse(response)) {
        setError({ kind: 'ReadFailed' })
        return
      }
      if (!receive(data?.settings?.revisions)) {
        setError({ kind: 'Unavailable' })
      }
    } catch {
      if (request === generation.current) {
        setError({ kind: 'ReadFailed' })
      }
    }
  }, [application, noteIfForbidden, receive])
  const invalidateRequests = useCallback(() => {
    generation.current++
  }, [])
  useEffect(() => {
    void load()
    return invalidateRequests
  }, [load, invalidateRequests])
  const save = async (reset = false) => {
    if (!ready || saving) {
      return
    }
    const request = generation.current
    setSaving(true)
    setError(undefined)
    try {
      const limits: Record<string, number | null> = {}
      for (const field of reset ? [] : fields) {
        const value = values[field.key]?.trim() ?? ''
        const number = Number(value) * (field.bytes ? bytesPerMiB : 1)
        if (value && (!Number.isSafeInteger(number) || number < 0)) {
          setError({ kind: 'Invalid', field: field.key })
          return
        }
        limits[field.key] = value ? number : null
      }
      const revisions = userUuid ? { users: { [userUuid]: reset ? null : limits } } : limits
      const response = await application.legacyApi.adminSetServerSettings({ revisions } as Parameters<
        WebApplication['legacyApi']['adminSetServerSettings']
      >[0])
      if (request !== generation.current) {
        return
      }
      const data = response.data as { settings?: { revisions?: unknown } } | undefined
      noteIfForbidden(response)
      if (isErrorResponse(response)) {
        setError({ kind: 'SaveFailed' })
        return
      }
      if (!receive(data?.settings?.revisions)) {
        setError({ kind: 'Unavailable' })
        return
      }
      addLocalizedToast({ type: ToastType.Success }, () => ({ message: i18n.t('settings:adminRevisionPolicySaved') }))
    } catch {
      if (request === generation.current) {
        setError({ kind: 'SaveFailed' })
      }
    } finally {
      if (request === generation.current) {
        setSaving(false)
      }
    }
  }
  return (
    <section
      aria-label={t(userUuid ? 'adminRevisionPolicyUserLabel' : 'adminRevisionPolicyServerLabel')}
      className="flex flex-col gap-3"
    >
      <p className="text-passive-1 text-sm">{t('adminRevisionPolicyDefaults', { revisions: 200, days: 900 })}</p>
      <p className="text-passive-1 text-xs">{t('adminRevisionPolicySemantics')}</p>
      {!ready && !error && (
        <p role="status" className="text-passive-1 text-sm">
          {t('adminRevisionPolicyLoading')}
        </p>
      )}
      {ready && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {fields.map((field) => (
            <label key={field.key} className="flex flex-col gap-1 text-sm">
              {t(`adminRevisionPolicyField_${field.key}`)}
              <input
                type="number"
                min="0"
                step={field.bytes ? 'any' : '1'}
                value={values[field.key] ?? ''}
                placeholder={t(
                  userUuid ? 'adminRevisionPolicyInheritPlaceholder' : 'adminRevisionPolicyDefaultPlaceholder',
                )}
                disabled={saving}
                onChange={(event) => setValues((current) => ({ ...current, [field.key]: event.target.value }))}
                className="border-border bg-default text-text rounded border px-2 py-1"
              />
            </label>
          ))}
        </div>
      )}
      {error && (
        <AdminNotice
          message={
            error.kind === 'Invalid'
              ? t('adminRevisionPolicyInvalid', { field: t(`adminRevisionPolicyField_${error.field}`) })
              : t(`adminRevisionPolicy${error.kind}`)
          }
        />
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          label={t(saving ? 'adminRevisionPolicySaving' : 'adminRevisionPolicySave')}
          disabled={!ready || saving}
          onClick={() => void save()}
        />
        {userUuid && (
          <Button label={t('adminRevisionPolicyReset')} disabled={!ready || saving} onClick={() => void save(true)} />
        )}
        {error && <Button label={t('adminRevisionPolicyRetry')} onClick={() => void load()} />}
      </div>
    </section>
  )
}

export function AdminUserRevisionPolicy(props: Parameters<typeof AdminRevisionPolicy>[0]) {
  const { t } = useTranslation('settings')
  const [open, setOpen] = useState(false)
  return (
    <details className="border-border rounded-lg border p-3" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary data-settings-section="" className="cursor-pointer text-sm font-semibold">
        {t('adminRevisionPolicyTitle')}
      </summary>
      {open && (
        <div className="mt-3">
          <AdminRevisionPolicy {...props} />
        </div>
      )}
    </details>
  )
}
