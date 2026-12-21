import type { WebApplication } from '@/Application/WebApplication'
import Button from '@/Components/Button/Button'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { resolveAccessPolicies, type AccessPolicy } from './adminAccessPolicies'

export type PolicyUser = { uuid: string; email: string }
export type PolicyApi = { application: WebApplication; noteIfForbidden: (response: { status?: number }) => void }
export const field =
  'bg-default border-border text-text w-full min-w-0 rounded border px-3 py-2 text-sm focus:border-info'
const pageSize = 10

export function PolicyUserPicker({
  application,
  noteIfForbidden,
  onPick,
  selected = [],
}: PolicyApi & {
  onPick: (user: PolicyUser) => void
  selected?: string[]
}) {
  const { t } = useTranslation('settings')
  const [query, setQuery] = useState('')
  const [offset, setOffset] = useState(0)
  const [result, setResult] = useState<{ users: PolicyUser[]; total: number }>()
  const [failed, setFailed] = useState(false)
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    setResult(undefined)
    setFailed(false)
    if (!query.trim()) {
      return
    }
    let active = true
    const timer = setTimeout(() => {
      void application.legacyApi
        .adminListUsers({ email: query.trim(), limit: pageSize, offset })
        .then((response) => {
          if (!active) {
            return
          }
          const data = response.data as { users: PolicyUser[]; total: number } | undefined
          if (!Array.isArray(data?.users)) {
            noteIfForbidden(response)
            setFailed(true)
            return
          }
          setResult(data)
        })
        .catch(() => {
          if (active) {
            setFailed(true)
          }
        })
    }, 300)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [application, noteIfForbidden, query, offset, retry])

  return (
    <div className="space-y-2">
      <input
        type="search"
        className={field}
        aria-label={t('policyFindUser')}
        placeholder={t('policyFindUser')}
        value={query}
        onChange={(event) => {
          setOffset(0)
          setQuery(event.target.value)
        }}
      />
      {failed ? (
        <Button small label={t('policyLookupRetry')} onClick={() => setRetry(retry + 1)} />
      ) : query.trim() && !result ? (
        <div role="status">{t('common:loading')}</div>
      ) : null}
      {result && (
        <div className="border-border max-h-56 divide-y overflow-auto rounded border">
          {!result.users.length && <div className="p-2">{t('policyNoUsers')}</div>}
          {result.users.map((user) => (
            <button
              key={user.uuid}
              type="button"
              disabled={selected.includes(user.uuid) || selected.length >= 100}
              className="hover:bg-contrast flex w-full flex-col items-start bg-transparent px-3 py-2 text-left break-all disabled:opacity-50"
              onClick={() => {
                onPick({ uuid: user.uuid, email: user.email })
                setQuery('')
                setOffset(0)
              }}
            >
              <span>{user.email}</span>
              <span className="text-passive-1 text-xs">{user.uuid}</span>
            </button>
          ))}
          {result.total > pageSize && (
            <div className="flex justify-between p-2">
              <Button
                small
                label={t('policyPrevious')}
                disabled={!offset}
                onClick={() => setOffset(offset - pageSize)}
              />
              <Button
                small
                label={t('policyNext')}
                disabled={offset + pageSize >= result.total}
                onClick={() => setOffset(offset + pageSize)}
              />
            </div>
          )}
        </div>
      )}
    </div>
  )
}

type Subject = Parameters<typeof resolveAccessPolicies>[1]

export function PolicyPreview({
  application,
  noteIfForbidden,
  policies,
  summary,
}: PolicyApi & {
  policies: AccessPolicy[]
  summary: (effects: Pick<AccessPolicy, 'deny' | 'limits'>) => string
}) {
  const { t } = useTranslation('settings')
  const [user, setUser] = useState<PolicyUser>()
  const [subject, setSubject] = useState<Subject>()
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    setSubject(undefined)
    setFailed(false)
    if (!user) {
      return
    }
    let active = true
    const load = async () => {
      const response = await application.legacyApi.adminGetUserEffectivePermissions(user.uuid)
      if (!active) {
        return
      }
      // The server adds implicit roles and resolves local memberships. Do
      // not approximate this from the directory row or permission labels.
      const identity = (response.data as { policySubject?: Subject } | undefined)?.policySubject
      if (
        !identity ||
        identity.userUuid !== user.uuid ||
        typeof identity.email !== 'string' ||
        !Array.isArray(identity.roles) ||
        !identity.roles.every((role) => typeof role === 'string') ||
        !Array.isArray(identity.groups) ||
        !identity.groups.every((group) => typeof group === 'string')
      ) {
        noteIfForbidden(response)
        throw new Error()
      }
      setSubject(identity)
    }
    void load().catch(() => {
      if (active) {
        setFailed(true)
      }
    })
    return () => {
      active = false
    }
  }, [application, noteIfForbidden, user])

  const result = subject && subject.userUuid === user?.uuid && resolveAccessPolicies(policies, subject)
  return (
    <section className="border-border mt-5 space-y-3 rounded-lg border p-4 text-sm">
      <h3 className="font-semibold">{t('policyPreview')}</h3>
      <p>{t('policyPreviewHelp')}</p>
      <PolicyUserPicker application={application} noteIfForbidden={noteIfForbidden} onPick={setUser} />
      {user && (
        <div aria-live="polite" className="bg-contrast space-y-2 rounded p-3 break-words">
          <strong>{result ? subject?.email : user.email}</strong>
          {failed ? (
            <Button small label={t('policyPreviewUnavailable')} onClick={() => setUser({ ...user })} />
          ) : !result ? (
            <div>{t('common:loading')}</div>
          ) : result.matched.length ? (
            <>
              <div>{t('policyMatched', { count: result.matched.length })}</div>
              <ul className="list-disc ps-5">
                {policies
                  .filter((p) => result.matched.includes(p.id))
                  .map((p) => (
                    <li key={p.id}>{p.name}</li>
                  ))}
              </ul>
              <div className="border-border border-t pt-2 font-medium">{summary(result)}</div>
            </>
          ) : (
            <p>{t('policyNoMatches')}</p>
          )}
        </div>
      )}
    </section>
  )
}
