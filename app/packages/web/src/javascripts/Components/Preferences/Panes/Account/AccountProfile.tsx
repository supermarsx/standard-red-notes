import { type FormEvent, useEffect, useRef, useState } from 'react'
import { observer } from 'mobx-react-lite'
import { type AccountProfilePreference, PrefKey } from '@standardrednotes/snjs'
import { useTranslation } from 'react-i18next'
import { type WebApplication } from '@/Application/WebApplication'
import Button from '@/Components/Button/Button'
import usePreference from '@/Hooks/usePreference'
import { Text, Title } from '../../PreferencesComponents/Content'
import PreferencesGroup from '../../PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '../../PreferencesComponents/PreferencesSegment'

const PROFILE_LIMITS = { displayName: 100, organization: 100, bio: 300 } as const
type ProfileField = keyof typeof PROFILE_LIMITS
const PROFILE_FIELDS: ProfileField[] = ['displayName', 'organization', 'bio']

function normalizeProfile(profile: AccountProfilePreference | undefined): AccountProfilePreference {
  const normalized: AccountProfilePreference = {}
  for (const field of PROFILE_FIELDS) {
    const raw = profile?.[field]
    if (typeof raw === 'string') {
      const value = raw.slice(0, PROFILE_LIMITS[field]).trim()
      if (value) {
        normalized[field] = value
      }
    }
  }
  return normalized
}

function profilesMatch(a: AccountProfilePreference, b: AccountProfilePreference) {
  return PROFILE_FIELDS.every((field) => a[field] === b[field])
}

const inputClass = 'border-border bg-default text-text w-full rounded border px-3 py-2 text-sm'

function AccountProfileForm({ application, accountUuid }: { application: WebApplication; accountUuid: string }) {
  const { t } = useTranslation(['settings', 'common'])
  const saved = normalizeProfile(usePreference(PrefKey.AccountProfile))
  const [draft, setDraft] = useState<AccountProfilePreference>()
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  const values = { ...saved, ...draft }
  const normalized = normalizeProfile(values)
  const changed = !profilesMatch(saved, normalized)
  const saving = status === 'saving'

  const edit = (field: ProfileField, value: string) => {
    setDraft({ ...draft, [field]: value })
    setStatus('idle')
  }

  const reset = () => {
    setDraft(undefined)
    setStatus('idle')
  }

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!changed || saving || application.sessions.getUser()?.uuid !== accountUuid) {
      return
    }
    setStatus('saving')
    try {
      await application.setPreference(PrefKey.AccountProfile, normalized)
      if (!mounted.current || application.sessions.getUser()?.uuid !== accountUuid) {
        return
      }
      const persisted = normalizeProfile(application.getPreference(PrefKey.AccountProfile))
      if (!profilesMatch(persisted, normalized)) {
        setStatus('error')
        return
      }
      setDraft(undefined)
      setStatus('saved')
    } catch {
      if (mounted.current && application.sessions.getUser()?.uuid === accountUuid) {
        setStatus('error')
      }
    }
  }

  return (
    <PreferencesGroup>
      <PreferencesSegment>
        <Title>{t('accountProfileTitle')}</Title>
        <Text>{t('accountProfileDescription')}</Text>
        <form className="mt-3 flex max-w-xl flex-col gap-3" onSubmit={(event) => void save(event)}>
          <label className="flex flex-col gap-1 text-sm">
            {t('accountProfileDisplayName')}
            <input
              className={inputClass}
              dir="auto"
              autoComplete="nickname"
              maxLength={PROFILE_LIMITS.displayName}
              value={values.displayName ?? ''}
              disabled={saving}
              onChange={(event) => edit('displayName', event.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            {t('accountProfileOrganization')}
            <input
              className={inputClass}
              dir="auto"
              autoComplete="organization"
              maxLength={PROFILE_LIMITS.organization}
              value={values.organization ?? ''}
              disabled={saving}
              onChange={(event) => edit('organization', event.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            {t('accountProfileBio')}
            <textarea
              className={inputClass}
              dir="auto"
              rows={3}
              maxLength={PROFILE_LIMITS.bio}
              value={values.bio ?? ''}
              disabled={saving}
              onChange={(event) => edit('bio', event.target.value)}
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" label={t('common:save')} primary disabled={!changed || saving} loading={saving} />
            <Button label={t('common:cancel')} onClick={reset} disabled={!draft || saving} />
          </div>
          {status === 'saved' && (
            <p role="status" className="text-sm">
              {t('accountProfileSaved')}
            </p>
          )}
          {status === 'error' && (
            <p role="alert" className="text-danger text-sm">
              {t('accountProfileSaveFailed')}
            </p>
          )}
        </form>
      </PreferencesSegment>
    </PreferencesGroup>
  )
}

export default observer(function AccountProfile({ application }: { application: WebApplication }) {
  const uuid = application.sessions.getUser()?.uuid
  return uuid ? (
    <AccountProfileForm key={`${application.identifier}:${uuid}`} application={application} accountUuid={uuid} />
  ) : null
})
