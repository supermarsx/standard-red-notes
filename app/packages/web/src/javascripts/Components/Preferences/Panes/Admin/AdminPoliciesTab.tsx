import { ToastType } from '@standardrednotes/toast'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'
import Button from '@/Components/Button/Button'
import PreferencesSegment from '@/Components/Preferences/PreferencesComponents/PreferencesSegment'
import { confirmDialog } from '@standardrednotes/ui-services'
import { escapeHtmlString, UuidGenerator } from '@standardrednotes/utils'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { type AccessPolicy, effects, limitKeys, uuid, validAccessPolicies, validDomain } from './adminAccessPolicies'
import { canonicalRoleLabel, internalRoleName } from './adminRolesUi'
import { field, PolicyPreview, PolicyUserPicker, type PolicyApi } from './PolicyUserPicker'

const path = '/v1/admin/access-policies'
type Snapshot = { policies: AccessPolicy[]; configured: boolean }
type Props = PolicyApi & { groups: { uuid: string; name: string }[]; roles: string[] }
type Draft = AccessPolicy & { domainText: string }
const valid = (data: Snapshot) => typeof data?.configured === 'boolean' && validAccessPolicies(data.policies)
const blank = (): AccessPolicy => ({
  id: UuidGenerator.GenerateUuid().toLowerCase(),
  name: '',
  enabled: true,
  everyone: false,
  users: [],
  groups: [],
  roles: [],
  domains: [],
  deny: [],
  limits: {},
})

function Selection({
  label,
  items,
  describe,
  onRemove,
}: {
  label: string
  items: string[]
  describe: (value: string) => string
  onRemove: (value: string) => void
}) {
  const { t } = useTranslation('settings')
  return (
    <div className="flex flex-wrap gap-1">
      {items.map((item) => (
        <button
          key={item}
          type="button"
          aria-label={t('policyRemove', { label, item: describe(item) })}
          title={item}
          onClick={() => onRemove(item)}
          className="bg-info-backdrop text-foreground flex max-w-full items-center gap-1 rounded-full px-3 py-1 text-xs"
        >
          <span className="break-all">{describe(item)}</span>
          <span aria-hidden>×</span>
        </button>
      ))}
    </div>
  )
}

export default function AdminPoliciesTab({ application, noteIfForbidden, groups, roles }: Props) {
  const { t, i18n } = useTranslation('settings')
  const [snapshot, setSnapshot] = useState<Snapshot>()
  const [directory, setDirectory] = useState<Props['groups']>([])
  const [revision, setRevision] = useState(0)
  const [draft, setDraft] = useState<Draft>()
  const [query, setQuery] = useState('')
  const [users, setUsers] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<'policyLoadFailed' | 'policyConflict'>()
  const notify = (key: 'policySaved' | 'policySaveFailed' | 'policyTooLarge') =>
    addLocalizedToast({ type: key === 'policySaved' ? ToastType.Success : ToastType.Error }, () => ({
      message: i18n.t('settings:' + key),
    }))
  const api = { application, noteIfForbidden }
  useEffect(() => {
    const controller = new AbortController()
    // The gateway directory is optional. Its absence must not drop saved selectors.
    setDirectory([])
    void application
      .httpOnlyJsonRequest<{ enforced: boolean; groups: Props['groups'] }>(
        'GET',
        '/v1/authentik/groups',
        undefined,
        controller.signal,
      )
      .then(({ ok, data }) => {
        if (!controller.signal.aborted && ok && data?.enforced === true && Array.isArray(data.groups)) {
          setDirectory(
            data.groups.filter(
              (group) =>
                typeof group?.uuid === 'string' &&
                uuid.test(group.uuid) &&
                typeof group.name === 'string' &&
                group.name.trim(),
            ),
          )
        }
      })
      .catch(() => undefined)
    void application
      .serverGetJsonRequest<Snapshot>(path, controller.signal)
      .then((response) => {
        if (controller.signal.aborted) {
          return
        }
        if (!response.ok || !valid(response.data)) {
          noteIfForbidden(response)
          setNotice('policyLoadFailed')
          return
        }
        setSnapshot(response.data)
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setNotice('policyLoadFailed')
        }
      })
    return () => controller.abort()
  }, [application, noteIfForbidden, revision])

  const reload = () => {
    setNotice(undefined)
    setSnapshot(undefined)
    setDraft(undefined)
    setRevision((value) => value + 1)
  }
  if (!snapshot) {
    return (
      <PreferencesSegment>
        {notice ? (
          <div role="alert" className="space-y-2">
            <p>{t(notice)}</p>
            <Button small label={t('policyReload')} onClick={reload} />
          </div>
        ) : (
          <div role="status">{t('common:loading')}</div>
        )}
      </PreferencesSegment>
    )
  }
  const { policies, configured } = snapshot
  const writable = configured && !busy && notice !== 'policyConflict'
  const edit = (policy: AccessPolicy) => {
    setNotice(undefined)
    setDraft({ ...policy, domainText: policy.domains.join(', ') })
  }
  const persist = async (next: AccessPolicy[], remove?: AccessPolicy) => {
    if (!writable || !validAccessPolicies(next)) {
      return
    }
    setBusy(true)
    try {
      if (
        remove &&
        !(await confirmDialog({
          title: () => i18n.t('settings:policyDelete'),
          text: () => i18n.t('settings:policyDeleteConfirm', { name: escapeHtmlString(remove.name) }),
          confirmButtonText: () => i18n.t('settings:policyDelete'),
          cancelButtonText: () => i18n.t('common:cancel'),
          confirmButtonStyle: 'danger',
        }))
      ) {
        return
      }
      const result = await application.serverJsonRequestWithMethod<Snapshot>(path, 'PUT', {
        policies: next,
        previous: policies,
      })
      if (!result.ok || !valid(result.data)) {
        noteIfForbidden(result)
        if (result.status === 409) {
          setNotice('policyConflict')
        } else {
          notify(result.status === 413 ? 'policyTooLarge' : 'policySaveFailed')
        }
        return
      }
      setSnapshot(result.data)
      setDraft(undefined)
      setQuery('')
      notify('policySaved')
    } catch {
      notify('policySaveFailed')
    } finally {
      setBusy(false)
    }
  }

  const userLabel = (id: string) => users[id] ?? id
  const groupLabels = new Map(groups.map((group) => [group.uuid, group.name]))
  for (const group of directory) {
    if (!groupLabels.has(group.uuid)) {
      groupLabels.set(group.uuid, t('policyAuthentikGroup', { name: group.name }))
    }
  }
  const groupLabel = (id: string) => groupLabels.get(id) ?? id
  const roleLabel = (role: string) => {
    const label = canonicalRoleLabel(role, t)
    return label === role ? role : label + ' (' + internalRoleName(role) + ')'
  }
  const targets = (policy: AccessPolicy) => {
    return policy.everyone
      ? t('policyEveryone')
      : [
          ...policy.users.map(userLabel),
          ...policy.groups.map(groupLabel),
          ...policy.roles.map(roleLabel),
          ...policy.domains.map((domain) => '@' + domain),
        ].join(' · ')
  }
  const summary = ({ deny, limits }: Pick<AccessPolicy, 'deny' | 'limits'>) =>
    [
      ...(deny.length ? [t('policyDenied', { items: deny.map((key) => t('policyFeature_' + key)).join(', ') })] : []),
      ...limitKeys
        .filter((key) => limits[key] !== undefined)
        .map((key) => t('policyCap_' + key) + ' ≤ ' + limits[key]!.toLocaleString(i18n.resolvedLanguage)),
    ].join(' · ')
  const feedback = notice && (
    <div role="alert" className="bg-contrast my-3 space-y-2 rounded p-3 text-sm">
      <p>{t(notice)}</p>
      {notice === 'policyConflict' && (
        <Button small label={t(draft ? 'policyDiscardReload' : 'policyReload')} onClick={reload} />
      )}
    </div>
  )

  if (draft) {
    const { domainText, ...values } = draft
    const domains = domainText.trim()
      ? domainText
          .trim()
          .toLowerCase()
          .split(/[,;\s]+/)
          .filter(Boolean)
      : []
    const candidate: AccessPolicy = {
      ...values,
      name: draft.name.trim(),
      domains,
      ...(draft.everyone ? { users: [], groups: [], roles: [], domains: [] } : {}),
    }
    const existing = policies.some((policy) => policy.id === candidate.id)
    const next = existing
      ? policies.map((policy) => (policy.id === candidate.id ? candidate : policy))
      : [...policies, candidate]
    const noTargets =
      !candidate.everyone &&
      ![candidate.users, candidate.groups, candidate.roles, candidate.domains].some((list) => list.length)
    const noEffects = !candidate.deny.length && !Object.keys(candidate.limits).length
    const badDomain =
      !candidate.everyone &&
      (domains.some((domain) => !validDomain(domain)) ||
        new Set(domains).size !== domains.length ||
        domains.length > 100)
    const invalidLimit = (n: number | undefined) => n !== undefined && (!Number.isInteger(n) || n < 1 || n > 2147483647)
    const saveable = validAccessPolicies(next)
    const update = (patch: Partial<Draft>) => setDraft({ ...draft, ...patch })
    const toggle = (key: 'users' | 'groups' | 'roles' | 'deny', id: string) => {
      const current = draft[key]
      update({ [key]: current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id] })
    }
    return (
      <PreferencesSegment>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-semibold">{t(existing ? 'policyEdit' : 'policyCreate')}</h3>
          <Button
            small
            label={t('common:cancel')}
            disabled={busy}
            onClick={() => {
              setDraft(undefined)
              if (notice !== 'policyConflict') {
                setNotice(undefined)
              }
            }}
          />
        </div>
        <fieldset disabled={!writable} className="mt-4 min-w-0 space-y-5 text-sm">
          <div className="flex flex-wrap items-end gap-3">
            <label className="min-w-0 flex-1 space-y-1">
              <span>{t('policyName')}</span>
              <input
                name="name"
                className={field}
                maxLength={80}
                value={draft.name}
                onChange={(e) => update({ name: e.target.value })}
              />
            </label>
            <label className="flex items-center gap-2 py-2">
              <input type="checkbox" checked={draft.enabled} onChange={(e) => update({ enabled: e.target.checked })} />
              {t('policyEnabled')}
            </label>
          </div>
          <section className="space-y-3">
            <h4 className="font-semibold">{t('policyTargets')}</h4>
            <div className="flex flex-wrap gap-4">
              {[false, true].map((all) => (
                <label key={String(all)} className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="audience"
                    checked={draft.everyone === all}
                    onChange={() => update({ everyone: all })}
                  />
                  {t(all ? 'policyEveryone' : 'policyAny')}
                </label>
              ))}
            </div>
            {draft.everyone ? (
              <p className="bg-warning-faded rounded p-2">{t('policyAllHelp')}</p>
            ) : (
              <>
                <p className="text-passive-1">{t('policyTargetHelp')}</p>
                <div className="space-y-2">
                  <div>{t('policyUsers')}</div>
                  <Selection
                    label={t('policyUsers')}
                    items={draft.users}
                    describe={userLabel}
                    onRemove={(id) => toggle('users', id)}
                  />
                  <PolicyUserPicker
                    {...api}
                    selected={draft.users}
                    onPick={(user) => {
                      setUsers({ ...users, [user.uuid]: user.email })
                      toggle('users', user.uuid)
                    }}
                  />
                </div>
                <div className="grid gap-3 md:grid-cols-2">
                  {(['groups', 'roles'] as const).map((key) => {
                    const describe = key === 'groups' ? groupLabel : roleLabel
                    const options = key === 'groups' ? [...groupLabels.keys()] : roles
                    const label = t(key === 'groups' ? 'adminGroupGroups' : 'adminGroupRoles')
                    return (
                      <div key={key} className="min-w-0 space-y-2">
                        <label className="block space-y-1">
                          {label}
                          <select
                            className={field}
                            value=""
                            disabled={draft[key].length >= 100}
                            onChange={(e) => toggle(key, e.target.value)}
                          >
                            <option value="" disabled>
                              {t('policySelect')}
                            </option>
                            {options
                              .filter((item) => !draft[key].includes(item))
                              .map((item) => (
                                <option key={item} value={item}>
                                  {describe(item)}
                                </option>
                              ))}
                          </select>
                        </label>
                        <Selection
                          label={label}
                          items={draft[key]}
                          describe={describe}
                          onRemove={(id) => toggle(key, id)}
                        />
                      </div>
                    )
                  })}
                </div>
                {draft.roles.includes('PRO_USER') && (
                  <p className="bg-warning-faded rounded p-2">{t('policyFullRole')}</p>
                )}
                <label className="block space-y-1">
                  {t('policyDomains')}
                  <input
                    name="domains"
                    className={field}
                    dir="ltr"
                    value={domainText}
                    aria-invalid={badDomain}
                    placeholder="example.org, example.com"
                    onChange={(e) => update({ domainText: e.target.value })}
                  />
                </label>
                {badDomain && <p className="text-danger">{t('policyDomainError')}</p>}
              </>
            )}
          </section>
          <section className="border-border space-y-3 border-t pt-4">
            <h4 className="font-semibold">{t('policyBlock')}</h4>
            <div className="grid gap-2 md:grid-cols-2">
              {[...effects].map((key) => (
                <label key={key} className="border-border flex cursor-pointer items-start gap-2 rounded border p-2">
                  <input
                    type="checkbox"
                    name={key}
                    className="mt-1"
                    checked={draft.deny.includes(key)}
                    onChange={() => toggle('deny', key)}
                  />
                  <span>
                    {t('policyFeature_' + key)}
                    {(key === 'liveSync' || key === 'caldav') && (
                      <small className="text-passive-1 block">{t('policyHelp_' + key)}</small>
                    )}
                  </span>
                </label>
              ))}
            </div>
            <h4 className="font-semibold">{t('policyLimits')}</h4>
            <p className="text-passive-1">{t('policyLimitHelp')}</p>
            <div className="grid gap-3 md:grid-cols-3">
              {limitKeys.map((key) => (
                <label key={key} className="flex min-w-0 flex-col justify-between gap-1">
                  {t('policyCap_' + key)}
                  <input
                    type="number"
                    min={1}
                    max={2147483647}
                    step={1}
                    name={key}
                    className={field}
                    value={draft.limits[key] ?? ''}
                    aria-invalid={invalidLimit(draft.limits[key])}
                    onChange={(event) => {
                      const limits = { ...draft.limits }
                      if (!event.target.value) {
                        delete limits[key]
                      } else {
                        limits[key] = Number(event.target.value)
                      }
                      update({ limits })
                    }}
                  />
                </label>
              ))}
            </div>
            {Object.values(draft.limits).some(invalidLimit) && <p className="text-danger">{t('policyLimitError')}</p>}
          </section>
        </fieldset>
        <div className="bg-contrast mt-4 space-y-1 rounded-lg p-3 text-sm break-words" aria-live="polite">
          <strong>{t(draft.enabled ? 'policyEnabled' : 'policyDisabled')}</strong>
          <p>{noTargets ? t('policyNeedTarget') : targets(candidate)}</p>
          <p>{noEffects ? t('policyNeedEffect') : summary(candidate)}</p>
        </div>
        {feedback}
        <div className="mt-3 flex justify-end">
          <Button
            primary
            disabled={!writable || !saveable}
            label={t('policySave')}
            onClick={() => void persist(next)}
          />
        </div>
        {saveable && <PolicyPreview {...api} policies={next} summary={summary} />}
      </PreferencesSegment>
    )
  }

  const shown = policies.filter((policy) =>
    [policy.name, policy.id, targets(policy), summary(policy), ...policy.groups, ...policy.users, ...policy.deny]
      .join(' ')
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  )
  return (
    <PreferencesSegment>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-base font-semibold">
          {t('policyCount', { enabled: policies.filter((p) => p.enabled).length, total: policies.length })}
        </h3>
        <Button
          primary
          small
          label={t('policyCreate')}
          disabled={!writable || policies.length >= 100}
          onClick={() => edit(blank())}
        />
      </div>
      <p className="mt-2 text-sm">{t('policyIntro')}</p>
      {!configured && (
        <div role="status" className="bg-warning-faded mt-3 rounded p-3 text-sm">
          {t('policyUnavailable')}
        </div>
      )}
      {policies.length >= 100 && <p>{t('policyFull')}</p>}
      {feedback}
      <div className="my-3 flex items-center gap-2">
        <input
          type="search"
          className={field}
          aria-label={t('policySearch')}
          placeholder={t('policySearch')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <Button small disabled={busy} label={t('policyReload')} onClick={reload} />
      </div>
      <div className="border-border overflow-x-auto rounded-lg border">
        <table className="w-full text-start text-sm" aria-label={t('policyTab')}>
          <thead className="bg-contrast">
            <tr>
              {['policyName', 'policyTargets', 'policyRestrictions', 'adminGroupActions'].map((key) => (
                <th key={key} scope="col" className="p-3 text-start font-medium">
                  {t(key)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((policy) => (
              <tr key={policy.id} className="border-border hover:bg-contrast border-t align-top">
                <td className="max-w-48 p-3 break-words">
                  <div className="font-semibold">{policy.name}</div>
                  <span className={policy.enabled ? 'text-success text-xs' : 'text-passive-1 text-xs'}>
                    {t(policy.enabled ? 'policyEnabled' : 'policyDisabled')}
                  </span>
                </td>
                <td className="max-w-60 p-3 break-words">
                  <div className="line-clamp-3" title={targets(policy)}>
                    {targets(policy)}
                  </div>
                </td>
                <td className="max-w-64 p-3 break-words">{summary(policy)}</td>
                <td className="p-3">
                  <div className="flex flex-wrap gap-2">
                    <Button small disabled={!writable} label={t('policyEdit')} onClick={() => edit(policy)} />
                    <Button
                      small
                      colorStyle="danger"
                      disabled={!writable}
                      label={t('policyDelete')}
                      onClick={() =>
                        void persist(
                          policies.filter((entry) => entry.id !== policy.id),
                          policy,
                        )
                      }
                    />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!shown.length && (
          <div className="text-passive-1 p-6 text-center text-sm">
            {t(policies.length ? 'policyNoResults' : 'policyEmpty')}
          </div>
        )}
      </div>
      <PolicyPreview {...api} policies={policies} summary={summary} />
    </PreferencesSegment>
  )
}
