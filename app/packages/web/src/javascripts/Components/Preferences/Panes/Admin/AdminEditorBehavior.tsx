import { AdminNotice } from './AdminNotice'
import TrashAlerts from '../General/TrashAlerts'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { WebApplication } from '@/Application/WebApplication'
import Switch from '@/Components/Switch/Switch'
import { refreshEditorBehavior, useEditorBehavior, type ContactDiscoveryMode } from '@/View/editorBehavior'
import { SUPPORTED_LOCALES } from '@/Internationalization/Locales'
import { refreshInterfaceLanguagePolicy, useInterfaceLanguageChoice } from '@/Internationalization/useInterfaceLanguage'
import { Title } from '../../PreferencesComponents/Content'
import PreferencesGroup from '../../PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '../../PreferencesComponents/PreferencesSegment'

export default function AdminEditorBehavior({ application }: { application: WebApplication }) {
  const { policy } = useEditorBehavior(application)
  const appearance = policy.instanceAppearance ?? policy
  const { policy: languagePolicy } = useInterfaceLanguageChoice(application)
  const { t } = useTranslation(['settings', 'sharing', 'common'])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(false)
  async function save(editor: {
    hideSingleTab?: boolean | null
    allowRecurringSubtasks?: boolean
    localMultiCursorEnabled?: boolean
    useSkeletonLoaders?: boolean | null
    notesPanelEnabled?: boolean | null
    showLegacyNoteTypes?: boolean | null
    formBuilderEnabled?: boolean | null
    showMissingSurvivorAlert?: boolean | null
    contactDiscovery?: ContactDiscoveryMode
    allowContactDiscoveryAvatars?: boolean
    interfaceLanguage?: string | null
    trashAlertItems?: number | null
    trashAlertMiB?: number | null
  }) {
    setSaving(true)
    setError(false)
    try {
      const response = await application.legacyApi.adminSetServerSettings({ editor } as Parameters<
        WebApplication['legacyApi']['adminSetServerSettings']
      >[0])
      if (response.status < 200 || response.status >= 300) {
        setError(true)
        return
      }
      await Promise.all([
        refreshEditorBehavior(application, true),
        editor.interfaceLanguage !== undefined ? refreshInterfaceLanguagePolicy(application, true) : undefined,
      ])
    } catch {
      setError(true)
    } finally {
      setSaving(false)
    }
  }
  return (
    <PreferencesGroup>
      <PreferencesSegment>
        <Title>{t('applicationPolicies')}</Title>
        <label className="my-3 flex items-center gap-2">
          {t('sharing:showMissingSurvivorAlert')}
          <select
            disabled={saving}
            value={
              appearance.showMissingSurvivorAlert === undefined
                ? 'account'
                : appearance.showMissingSurvivorAlert
                  ? 'show'
                  : 'hide'
            }
            onChange={({ currentTarget: { value } }) =>
              void save({ showMissingSurvivorAlert: value === 'account' ? null : value === 'show' })
            }
          >
            <option value="account">{t('loadingAppearanceUserChoice')}</option>
            <option value="hide">{t('hideLegacyNoteTypesForEveryone')}</option>
            <option value="show">{t('showLegacyNoteTypesForEveryone')}</option>
          </select>
        </label>
        <label className="my-3 flex items-center gap-2">
          {t('notesPresentation')}
          <select
            disabled={saving}
            value={
              appearance.notesPanelEnabled === undefined
                ? 'account'
                : appearance.notesPanelEnabled
                  ? 'panel'
                  : 'explorer'
            }
            onChange={({ currentTarget: { value } }) =>
              void save({ notesPanelEnabled: value === 'account' ? null : value === 'panel' })
            }
          >
            <option value="account">{t('loadingAppearanceUserChoice')}</option>
            <option value="explorer">{t('notesExplorerTab')}</option>
            <option value="panel">{t('notesSidePanel')}</option>
          </select>
        </label>
        <label className="my-3 flex items-center gap-2">
          {t('showLegacyNoteTypes')}
          <select
            disabled={saving}
            value={
              appearance.showLegacyNoteTypes === undefined
                ? 'account'
                : appearance.showLegacyNoteTypes
                  ? 'show'
                  : 'hide'
            }
            onChange={({ currentTarget: { value } }) =>
              void save({ showLegacyNoteTypes: value === 'account' ? null : value === 'show' })
            }
          >
            <option value="account">{t('loadingAppearanceUserChoice')}</option>
            <option value="hide">{t('hideLegacyNoteTypesForEveryone')}</option>
            <option value="show">{t('showLegacyNoteTypesForEveryone')}</option>
          </select>
        </label>
        <label className="my-3 flex items-center gap-2">
          {t('formBuilder')}
          <select
            disabled={saving}
            value={appearance.formBuilderEnabled === undefined ? 'account' : String(appearance.formBuilderEnabled)}
            onChange={({ currentTarget: { value } }) =>
              void save({ formBuilderEnabled: value === 'account' ? null : value === 'true' })
            }
          >
            <option value="account">{t('loadingAppearanceUserChoice')}</option>
            <option value="false">{t('formBuilderDisableForEveryone')}</option>
            <option value="true">{t('formBuilderEnableForEveryone')}</option>
          </select>
        </label>
        <label className="my-3 flex items-center gap-2">
          {t('singleTabBar')}
          <select
            disabled={saving}
            value={appearance.hideSingleTab === undefined ? 'account' : appearance.hideSingleTab ? 'hide' : 'show'}
            onChange={({ currentTarget: { value } }) =>
              void save({ hideSingleTab: value === 'account' ? null : value === 'hide' })
            }
          >
            <option value="account">{t('loadingAppearanceUserChoice')}</option>
            <option value="hide">{t('hideLegacyNoteTypesForEveryone')}</option>
            <option value="show">{t('showLegacyNoteTypesForEveryone')}</option>
          </select>
        </label>
        <label className="my-3 flex items-center gap-2">
          {t('loadingAppearance')}
          <select
            disabled={saving}
            value={
              appearance.useSkeletonLoaders === undefined
                ? 'account'
                : appearance.useSkeletonLoaders
                  ? 'skeleton'
                  : 'spinner'
            }
            onChange={({ currentTarget: { value } }) =>
              void save({ useSkeletonLoaders: value === 'account' ? null : value === 'skeleton' })
            }
          >
            <option value="account">{t('loadingAppearanceUserChoice')}</option>
            <option value="skeleton">{t('loadingAppearanceSkeletons')}</option>
            <option value="spinner">{t('loadingAppearanceSpinners')}</option>
          </select>
        </label>
        <label className="my-3 flex items-center gap-2">
          {t('interfaceLanguagePolicy')}
          <select
            disabled={saving}
            value={languagePolicy ?? 'account'}
            onChange={({ currentTarget: { value } }) =>
              void save({ interfaceLanguage: value === 'account' ? null : value })
            }
          >
            <option value="account">{t('interfaceLanguageUserChoice')}</option>
            <option value="auto">{t('interfaceLanguageAutoForEveryone')}</option>
            {SUPPORTED_LOCALES.map(({ code, nativeName }) => (
              <option key={code} value={code}>
                {nativeName}
              </option>
            ))}
          </select>
        </label>
        <Switch
          checked={policy.localMultiCursorEnabled !== false}
          disabled={saving}
          onChange={(value) => void save({ localMultiCursorEnabled: value })}
        >
          {t('allowLocalMultiCursor')}
        </Switch>
        <Switch
          checked={policy.allowRecurringSubtasks !== false}
          disabled={saving}
          onChange={(value) => void save({ allowRecurringSubtasks: value })}
        >
          {t('carryRecurringSubtasks')}
        </Switch>
        <label className="my-3 flex items-center gap-2">
          {t('sharing:discoveryTitle')}
          <select
            disabled={saving}
            value={policy.contactDiscovery ?? 'off'}
            onChange={({ currentTarget }) => {
              const mode = currentTarget.value
              if (mode === 'off' || mode === 'mutual' || mode === 'approval' || mode === 'open') {
                void save({ contactDiscovery: mode })
              }
            }}
          >
            <option value="off">{t('common:off')}</option>
            <option value="mutual">{t('contactDiscoveryMutualOnly')}</option>
            <option value="approval">{t('contactDiscoveryApprovalAndMutual')}</option>
            <option value="open">{t('contactDiscoveryAllowOpen')}</option>
          </select>
        </label>
        <Switch
          checked={policy.allowContactDiscoveryAvatars === true}
          disabled={saving || !policy.contactDiscovery || policy.contactDiscovery === 'off'}
          onChange={(value) => void save({ allowContactDiscoveryAvatars: value })}
        >
          {t('sharing:allowContactDiscoveryAvatars')}
        </Switch>
        <TrashAlerts application={application} save={save} disabled={saving} />
        {error && <AdminNotice message={t('editorPolicySaveError')} />}
      </PreferencesSegment>
    </PreferencesGroup>
  )
}
