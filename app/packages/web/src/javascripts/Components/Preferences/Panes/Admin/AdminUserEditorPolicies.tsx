import { AdminNotice } from './AdminNotice'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { WebApplication } from '@/Application/WebApplication'
import { refreshEditorBehavior, type UserEditorPolicy } from '@/View/editorBehavior'
import { Text } from '../../PreferencesComponents/Content'
import AdminUserSubheading from './AdminUserSubheading'

export default function AdminUserEditorPolicies({
  application,
  userUuid,
}: {
  application: WebApplication
  userUuid: string
}) {
  const { t } = useTranslation(['settings', 'sharing'])
  const [policy, setPolicy] = useState<UserEditorPolicy>()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<'load' | 'save'>()
  const path = `/v1/admin/users/${encodeURIComponent(userUuid)}/editor-policy`

  useEffect(() => {
    const controller = new AbortController()
    void application.serverGetJsonRequest<UserEditorPolicy>(path, controller.signal).then(
      (response) => {
        if (!controller.signal.aborted) {
          if (response.ok) {
            setPolicy(response.data)
          } else {
            setError('load')
          }
        }
      },
      () => {
        if (!controller.signal.aborted) {
          setError('load')
        }
      },
    )
    return () => controller.abort()
  }, [application, path])

  async function save(key: keyof UserEditorPolicy, value: string) {
    setSaving(true)
    setError(undefined)
    try {
      const response = await application.serverJsonRequestWithMethod<UserEditorPolicy>(path, 'PUT', {
        [key]: value === 'inherit' ? null : value === 'true',
      })
      if (!response.ok) {
        setError('save')
        return
      }
      setPolicy(response.data)
      if (application.sessions.getUser()?.uuid === userUuid) {
        await refreshEditorBehavior(application, true)
      }
    } catch {
      setError('save')
    } finally {
      setSaving(false)
    }
  }

  const fields = [
    ['showMissingSurvivorAlert', t('sharing:showMissingSurvivorAlert'), t('hideForAccount'), t('showForAccount')],
    ['showLegacyNoteTypes', t('showLegacyNoteTypes'), t('hideForAccount'), t('showForAccount')],
    ['formBuilderEnabled', t('formBuilder'), t('hideForAccount'), t('showForAccount')],
    ['notesPanelEnabled', t('notesPresentation'), t('notesExplorerTab'), t('notesSidePanel')],
    ['hideSingleTab', t('singleTabBar'), t('showForAccount'), t('hideForAccount')],
    ['useSkeletonLoaders', t('loadingAppearance'), t('accountPolicySpinners'), t('accountPolicySkeletons')],
  ] as const

  return (
    <section aria-label={t('accountEditorPolicies')} className="border-border my-3 rounded border p-3">
      <AdminUserSubheading>{t('accountEditorPolicies')}</AdminUserSubheading>
      <Text>{t('accountEditorPoliciesHelp')}</Text>
      {fields.map(([key, label, off, on]) => (
        <label key={key} className="my-2 flex flex-wrap items-center gap-2">
          {label}
          <select
            disabled={!policy || saving}
            value={policy?.[key] === undefined ? 'inherit' : String(policy[key])}
            onChange={({ currentTarget: { value } }) => void save(key, value)}
          >
            <option value="inherit">{t('inheritServerPolicy')}</option>
            <option value="false">{off}</option>
            <option value="true">{on}</option>
          </select>
        </label>
      ))}
      {error && (
        <AdminNotice
          message={t(error === 'load' ? 'accountEditorPoliciesLoadError' : 'accountEditorPoliciesSaveError')}
        />
      )}
    </section>
  )
}
