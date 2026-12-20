import { FunctionComponent, useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Subtitle, Text, Title } from '@/Components/Preferences/PreferencesComponents/Content'
import PreferencesSegment from '@/Components/Preferences/PreferencesComponents/PreferencesSegment'
import HorizontalSeparator from '@/Components/Shared/HorizontalSeparator'
import Button from '@/Components/Button/Button'
import DecoratedInput from '@/Components/Input/DecoratedInput'
import { ToastType } from '@standardrednotes/toast'
import i18n from '@/Internationalization/i18n'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'
import { AdminAssignmentsView } from './adminHelpers'
import { MaskedAiProfile } from './aiProfiles'
import { ASSIGNMENT_ROLE_NAMES, canonicalRoleLabel } from './adminRolesUi'

type Props = {
  profiles: MaskedAiProfile[]
  assignments: AdminAssignmentsView
  busy: boolean
  onSave: (update: { assignments: AdminAssignmentsView }) => Promise<boolean>
}

type UserRow = { identifier: string; profileId: string }

const signatureOf = (assignments: AdminAssignmentsView): string => JSON.stringify(assignments)

/**
 * Standard Red Notes: assign an assistant profile to specific users (by email or
 * uuid) and to the canonical roles. At request time the gateway resolves the
 * effective profile with precedence USER > ROLE > server default.
 */
const ProfileAssignmentsSection: FunctionComponent<Props> = ({ profiles, assignments, busy, onSave }) => {
  const { t } = useTranslation('settings')
  const signature = useMemo(() => signatureOf(assignments), [assignments])
  const [userRows, setUserRows] = useState<UserRow[]>(() =>
    Object.entries(assignments.users ?? {}).map(([identifier, profileId]) => ({ identifier, profileId })),
  )
  const [roleMap, setRoleMap] = useState<Record<string, string>>(() => ({ ...(assignments.roles ?? {}) }))
  const [dirty, setDirty] = useState(false)

  useEffect(() => {
    setUserRows(Object.entries(assignments.users ?? {}).map(([identifier, profileId]) => ({ identifier, profileId })))
    setRoleMap({ ...(assignments.roles ?? {}) })
    setDirty(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature])

  const enabledProfiles = useMemo(() => profiles.filter((profile) => profile.enabled), [profiles])

  const mutateUserRow = useCallback((index: number, patch: Partial<UserRow>) => {
    setUserRows((current) => current.map((row, i) => (i === index ? { ...row, ...patch } : row)))
    setDirty(true)
  }, [])

  const addUserRow = useCallback(() => {
    setUserRows((current) => [...current, { identifier: '', profileId: enabledProfiles[0]?.id ?? '' }])
    setDirty(true)
  }, [enabledProfiles])

  const removeUserRow = useCallback((index: number) => {
    setUserRows((current) => current.filter((_, i) => i !== index))
    setDirty(true)
  }, [])

  const setRole = useCallback((roleName: string, profileId: string) => {
    setRoleMap((current) => {
      const next = { ...current }
      if (profileId === '') {
        delete next[roleName]
      } else {
        next[roleName] = profileId
      }
      return next
    })
    setDirty(true)
  }, [])

  const handleSave = useCallback(async () => {
    const users: Record<string, string> = {}
    for (const row of userRows) {
      const identifier = row.identifier.trim().toLowerCase()
      if (identifier === '') {
        continue
      }
      if (row.profileId === '') {
        addLocalizedToast({ type: ToastType.Error }, () => ({
          message: i18n.t('settings:adminProfileAssignMissingProfile', { identifier: row.identifier }),
        }))
        return
      }
      users[identifier] = row.profileId
    }
    await onSave({ assignments: { users, roles: roleMap } })
  }, [userRows, roleMap, onSave])

  const profileOptions = (includeNone: boolean) => (
    <>
      {includeNone && <option value="">{t('adminProfileAssignDefault')}</option>}
      {enabledProfiles.map((profile) => (
        <option key={profile.id} value={profile.id}>
          {profile.name || profile.id}
        </option>
      ))}
    </>
  )

  return (
    <PreferencesSegment>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Title>{t('adminProfileAssignTitle')}</Title>
        <div className="flex items-center gap-2">
          <Button label={t('adminProfileAssignAddUser')} onClick={addUserRow} disabled={busy} />
          <Button
            label={t(busy ? 'adminProfilesSaving' : 'adminProfileAssignSave')}
            primary
            onClick={() => void handleSave()}
            disabled={busy || !dirty}
          />
        </div>
      </div>
      <Text className="mt-1">{t('adminProfileAssignHelp')}</Text>

      <Subtitle className="mt-4">{t('adminProfileAssignByUser')}</Subtitle>
      {userRows.length === 0 && <Text className="text-passive-1 mt-1">{t('adminProfileAssignEmpty')}</Text>}
      {userRows.map((row, index) => (
        <div key={index} className="mt-2 flex flex-wrap items-center gap-2">
          <DecoratedInput
            className={{ container: 'w-72' }}
            placeholder={t('adminProfileAssignUserId')}
            aria-label={t('adminProfileAssignUserId')}
            value={row.identifier}
            onChange={(value) => mutateUserRow(index, { identifier: value })}
            disabled={busy}
          />
          <select
            aria-label={t('adminProfileAssignProfile')}
            className="border-border bg-default text-foreground rounded border px-2 py-1.5"
            value={row.profileId}
            onChange={(event) => mutateUserRow(index, { profileId: event.target.value })}
            disabled={busy}
          >
            {profileOptions(false)}
          </select>
          <Button label={t('common:remove')} colorStyle="danger" onClick={() => removeUserRow(index)} disabled={busy} />
        </div>
      ))}

      <Subtitle className="mt-4">{t('adminProfileAssignByRole')}</Subtitle>
      <div className="mt-2 grid grid-cols-1 gap-2 md:grid-cols-2">
        {ASSIGNMENT_ROLE_NAMES.map((role) => (
          <label key={role} className="border-border flex items-center justify-between gap-2 rounded border p-2">
            <span className="text-foreground text-sm font-medium">{canonicalRoleLabel(role, t)}</span>
            <select
              className="border-border bg-default text-foreground rounded border px-2 py-1.5"
              value={roleMap[role] ?? ''}
              onChange={(event) => setRole(role, event.target.value)}
              disabled={busy}
            >
              {profileOptions(true)}
            </select>
          </label>
        ))}
      </div>

      <HorizontalSeparator classes="my-4" />
    </PreferencesSegment>
  )
}

export default ProfileAssignmentsSection
