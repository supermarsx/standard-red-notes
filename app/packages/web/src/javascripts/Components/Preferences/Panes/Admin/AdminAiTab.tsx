import { AdminNotice } from './AdminNotice'
import { FunctionComponent, useCallback, useEffect, useState } from 'react'
import { isErrorResponse } from '@standardrednotes/snjs'

import { WebApplication } from '@/Application/WebApplication'
import { Subtitle, Text, Title } from '@/Components/Preferences/PreferencesComponents/Content'
import PreferencesSegment from '@/Components/Preferences/PreferencesComponents/PreferencesSegment'
import HorizontalSeparator from '@/Components/Shared/HorizontalSeparator'
import Button from '@/Components/Button/Button'
import DecoratedInput from '@/Components/Input/DecoratedInput'
import Spinner from '@/Components/Spinner/Spinner'
import { ToastType } from '@standardrednotes/toast'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'
import { confirmDialog } from '@standardrednotes/ui-services'
import { useTranslation } from 'react-i18next'
import i18n from '@/Internationalization/i18n'
import type { adminAiConfiguration } from '@/Internationalization/Resources/en/adminAiConfiguration'
import {
  AdminAiProfileView,
  AdminAssignmentsView,
  AdminBackendProfileView,
  AdminServerSettings,
  AdminServerSettingsResponse,
  buildApiKeySettingUpdate,
  buildDailyLimitSettingUpdate,
  buildTokenLimitSettingUpdate,
  buildUrlSettingUpdate,
} from './adminHelpers'
import SettingSourceChip from './SettingSourceChip'
import AiProfilesSection from './AiProfilesSection'
import AssistantInternetAccessSetting from './AssistantInternetAccessSetting'
import BackendProfilesSection from './BackendProfilesSection'
import ProfileAssignmentsSection from './ProfileAssignmentsSection'
import CodexPairingWizard from './CodexPairingWizard'
import AdminSubscriptionUsageCard from './AdminSubscriptionUsageCard'
import { AiProfilePayload, MaskedAiProfile } from './aiProfiles'
import { BackendProfilePayload } from './aiBackendProfiles'

type Props = {
  application: WebApplication
  noteIfForbidden: (response: { status?: number }) => void
}

type ServerSettingsPartial = Parameters<WebApplication['legacyApi']['adminSetServerSettings']>[0]
type AiMessageKey = keyof typeof adminAiConfiguration

const notifyAiSettingError = (key: AiMessageKey) =>
  addLocalizedToast({ type: ToastType.Error }, () => ({ message: i18n.t(`settings:${key}`) }))

/** Green/neutral "Configured" badge for a provider whose secret is write-only. */
const ConfiguredBadge: FunctionComponent<{ configured: boolean | undefined }> = ({ configured }) => {
  const { t } = useTranslation('settings')
  return (
    <span
      className={`inline-block rounded px-2 py-0.5 text-xs font-bold whitespace-nowrap ${
        configured ? 'bg-success text-success-contrast' : 'bg-passive-4 text-foreground'
      }`}
    >
      {t(configured ? 'adminSecurityConfigured' : 'adminSecurityNotConfigured')}
    </span>
  )
}

/**
 * Admin AI tab: server-wide AI provider configuration backed by the
 * /v1/admin/server-settings endpoint. Secrets (API keys) are WRITE-ONLY —
 * the server only ever reports "configured" booleans, never the keys — and an
 * explicit Clear sends null to remove a persisted value. Loaded lazily; if the
 * endpoint is missing (older server) the whole tab degrades to a notice.
 */
const AdminAiTab: FunctionComponent<Props> = ({ application, noteIfForbidden }) => {
  const { t } = useTranslation(['settings', 'common'])
  const [settings, setSettings] = useState<AdminServerSettings | null>(null)
  const [sources, setSources] = useState<Record<string, string> | null>(null)
  const [loading, setLoading] = useState(true)
  const [notAvailable, setNotAvailable] = useState(false)
  const [loadError, setLoadError] = useState(false)

  // Write-only secret inputs (never prefilled — the server never returns keys).
  const [anthropicKey, setAnthropicKey] = useState('')
  const [openaiKey, setOpenaiKey] = useState('')
  // Non-secret fields, prefilled from the GET view.
  const [openaiBaseUrl, setOpenaiBaseUrl] = useState('')
  const [ollamaUrl, setOllamaUrl] = useState('')
  const [dailyLimit, setDailyLimit] = useState('')
  // Standard Red Notes: per-user rolling-window TOKEN limits (0/empty = unlimited).
  const [fiveHourTokenLimit, setFiveHourTokenLimit] = useState('')
  const [weeklyTokenLimit, setWeeklyTokenLimit] = useState('')
  // Standard Red Notes: MULTIPLE named profiles (masked view) + default selector.
  const [profiles, setProfiles] = useState<MaskedAiProfile[]>([])
  const [defaultProfileId, setDefaultProfileId] = useState<string | null>(null)
  // Standard Red Notes: decoupled backend profiles + user/role assignments.
  const [backendProfiles, setBackendProfiles] = useState<AdminBackendProfileView[]>([])
  const [assignments, setAssignments] = useState<AdminAssignmentsView>({ users: {}, roles: {} })

  const [savingSection, setSavingSection] = useState<string | null>(null)

  const applyView = useCallback((data: AdminServerSettingsResponse | undefined) => {
    const next = data?.settings ?? null
    setSettings(next)
    setSources(data?.sources ?? null)
    setOpenaiBaseUrl(next?.ai?.openaiBaseUrl ?? '')
    setOllamaUrl(next?.ai?.ollamaUrl ?? '')
    const limit = next?.ai?.dailyRequestLimit
    setDailyLimit(limit != null && limit > 0 ? String(limit) : '')
    const fiveHour = next?.ai?.fiveHourTokenLimit
    setFiveHourTokenLimit(fiveHour != null && fiveHour > 0 ? String(fiveHour) : '')
    const weekly = next?.ai?.weeklyTokenLimit
    setWeeklyTokenLimit(weekly != null && weekly > 0 ? String(weekly) : '')
    setProfiles((next?.ai?.profiles ?? []) as AdminAiProfileView[] as MaskedAiProfile[])
    setDefaultProfileId(next?.ai?.defaultProfileId ?? null)
    setBackendProfiles((next?.ai?.backendProfiles ?? []) as AdminBackendProfileView[])
    setAssignments(next?.ai?.assignments ?? { users: {}, roles: {} })
  }, [])

  const load = useCallback(async () => {
    setLoading(true)
    setLoadError(false)
    try {
      const response = await application.legacyApi.adminGetServerSettings()
      if (isErrorResponse(response)) {
        noteIfForbidden(response)
        // The snjs HttpStatusCode enum has no NotFound member; compare numerically.
        if (Number(response.status) === 404) {
          setNotAvailable(true)
        } else {
          setLoadError(true)
        }
        return
      }
      setNotAvailable(false)
      applyView((response as { data?: AdminServerSettingsResponse }).data)
    } catch (error) {
      console.error(error)
      setLoadError(true)
    } finally {
      setLoading(false)
    }
  }, [application, noteIfForbidden, applyView])

  useEffect(() => {
    void load()
  }, [load])

  /**
   * Send a partial update and re-apply the returned view. Returns true on
   * success so callers can clear write-only inputs.
   */
  const save = useCallback(
    async (section: string, partial: ServerSettingsPartial, successMessage: AiMessageKey): Promise<boolean> => {
      setSavingSection(section)
      try {
        const response = await application.legacyApi.adminSetServerSettings(partial)
        if (isErrorResponse(response)) {
          noteIfForbidden(response)
          notifyAiSettingError('adminAiConfigSaveFailed')
          return false
        }
        applyView((response as { data?: AdminServerSettingsResponse }).data)
        addLocalizedToast({ type: ToastType.Success }, () => ({ message: i18n.t(`settings:${successMessage}`) }))
        return true
      } catch (error) {
        console.error(error)
        notifyAiSettingError('adminAiConfigSaveFailed')
        return false
      } finally {
        setSavingSection(null)
      }
    },
    [application, noteIfForbidden, applyView],
  )

  // Standard Red Notes: persist the whole named-profiles set + default via the
  // existing server-settings PUT (ai.profiles / ai.defaultProfileId). The payload
  // type on legacyApi predates profiles, so we widen it at the call boundary.
  const saveProfiles = useCallback(
    async (update: { profiles: AiProfilePayload[]; defaultProfileId: string | null }): Promise<boolean> => {
      return save('profiles', { ai: update } as unknown as ServerSettingsPartial, 'adminAiConfigProfilesSaved')
    },
    [save],
  )

  // Standard Red Notes: persist the decoupled backend profiles + assignments via
  // the same server-settings PUT. The legacyApi payload type predates them, so we
  // widen at the call boundary (as elsewhere in this tab).
  const saveBackendProfiles = useCallback(
    async (update: { backendProfiles: BackendProfilePayload[] }): Promise<boolean> => {
      return save('backend-profiles', { ai: update } as unknown as ServerSettingsPartial, 'adminAiConfigBackendsSaved')
    },
    [save],
  )

  const saveAssignments = useCallback(
    async (update: { assignments: AdminAssignmentsView }): Promise<boolean> => {
      return save('assignments', { ai: update } as unknown as ServerSettingsPartial, 'adminAiConfigAssignmentsSaved')
    },
    [save],
  )

  const saveAnthropicKey = useCallback(async () => {
    const update = buildApiKeySettingUpdate(anthropicKey)
    if (!update.ok) {
      notifyAiSettingError('adminAiConfigKeyRequired')
      return
    }
    if (await save('anthropic', { ai: { anthropicApiKey: update.value } }, 'adminAiConfigKeySaved')) {
      setAnthropicKey('')
    }
  }, [anthropicKey, save])

  const clearAnthropicKey = useCallback(async () => {
    if (
      await confirmDialog({
        title: () => i18n.t('settings:adminAiConfigClearKeyFor', { provider: 'Anthropic' }),
        text: () => i18n.t('settings:adminAiConfigClearKeyHelp'),
        confirmButtonText: () => i18n.t('settings:adminAiConfigClearKey'),
        confirmButtonStyle: 'danger',
      })
    ) {
      await save('anthropic', { ai: { anthropicApiKey: null } }, 'adminAiConfigKeyCleared')
    }
  }, [save])

  const saveOpenaiKey = useCallback(async () => {
    const update = buildApiKeySettingUpdate(openaiKey)
    if (!update.ok) {
      notifyAiSettingError('adminAiConfigKeyRequired')
      return
    }
    if (await save('openai-key', { ai: { openaiApiKey: update.value } }, 'adminAiConfigKeySaved')) {
      setOpenaiKey('')
    }
  }, [openaiKey, save])

  const clearOpenaiKey = useCallback(async () => {
    if (
      await confirmDialog({
        title: () =>
          i18n.t('settings:adminAiConfigClearKeyFor', {
            provider: i18n.t('settings:adminAiConfigOpenaiCompatible'),
          }),
        text: () => i18n.t('settings:adminAiConfigClearKeyHelp'),
        confirmButtonText: () => i18n.t('settings:adminAiConfigClearKey'),
        confirmButtonStyle: 'danger',
      })
    ) {
      await save('openai-key', { ai: { openaiApiKey: null } }, 'adminAiConfigKeyCleared')
    }
  }, [save])

  const saveOpenaiBaseUrl = useCallback(async () => {
    const update = buildUrlSettingUpdate(openaiBaseUrl)
    if (!update.ok) {
      notifyAiSettingError('adminAiConfigInvalidUrl')
      return
    }
    await save(
      'openai-url',
      { ai: { openaiBaseUrl: update.value } },
      update.value === null ? 'adminAiConfigUrlCleared' : 'adminAiConfigUrlSaved',
    )
  }, [openaiBaseUrl, save])

  const saveOllamaUrl = useCallback(async () => {
    const update = buildUrlSettingUpdate(ollamaUrl)
    if (!update.ok) {
      notifyAiSettingError('adminAiConfigInvalidUrl')
      return
    }
    await save(
      'ollama',
      { ai: { ollamaUrl: update.value } },
      update.value === null ? 'adminAiConfigUrlCleared' : 'adminAiConfigUrlSaved',
    )
  }, [ollamaUrl, save])

  const saveDailyLimit = useCallback(async () => {
    const update = buildDailyLimitSettingUpdate(dailyLimit)
    if (!update.ok) {
      notifyAiSettingError('adminAiConfigInvalidDailyLimit')
      return
    }
    await save(
      'limit',
      { ai: { dailyRequestLimit: update.value } },
      update.value === null ? 'adminAiConfigLimitCleared' : 'adminAiConfigLimitSaved',
    )
  }, [dailyLimit, save])

  const saveFiveHourTokenLimit = useCallback(async () => {
    const update = buildTokenLimitSettingUpdate(fiveHourTokenLimit)
    if (!update.ok) {
      notifyAiSettingError('adminAiConfigInvalidTokenLimit')
      return
    }
    await save(
      'five-hour-tokens',
      { ai: { fiveHourTokenLimit: update.value } } as unknown as ServerSettingsPartial,
      update.value === null ? 'adminAiConfigLimitCleared' : 'adminAiConfigLimitSaved',
    )
  }, [fiveHourTokenLimit, save])

  const saveWeeklyTokenLimit = useCallback(async () => {
    const update = buildTokenLimitSettingUpdate(weeklyTokenLimit)
    if (!update.ok) {
      notifyAiSettingError('adminAiConfigInvalidTokenLimit')
      return
    }
    await save(
      'weekly-tokens',
      { ai: { weeklyTokenLimit: update.value } } as unknown as ServerSettingsPartial,
      update.value === null ? 'adminAiConfigLimitCleared' : 'adminAiConfigLimitSaved',
    )
  }, [weeklyTokenLimit, save])

  // Only show the full-page spinner on the INITIAL load, when there is nothing to
  // render yet. Later reloads (Refresh, or a pairing transition from a child) keep
  // the already-rendered content mounted and update it in place, so the pane never
  // unmounts+remounts its children and flashes back to a bare spinner.
  if (loading && settings === null && !notAvailable && !loadError) {
    return (
      <PreferencesSegment>
        <Title>{t('adminAiConfigTitle')}</Title>
        <div className="mt-3" role="status" aria-label={t('common:loading')}>
          <Spinner className="h-5 w-5" />
        </div>
      </PreferencesSegment>
    )
  }

  if (notAvailable) {
    return (
      <PreferencesSegment>
        <Title>{t('adminAiConfigTitle')}</Title>
        <Text className="mt-2">{t('adminAiConfigUnavailable', { endpoint: '/v1/admin/server-settings' })}</Text>
      </PreferencesSegment>
    )
  }

  if (loadError) {
    return (
      <PreferencesSegment>
        <Title>{t('adminAiConfigTitle')}</Title>
        <AdminNotice message={t('adminAiConfigLoadError')} />
        <div className="mt-3">
          <Button label={t('adminProfilesRetry')} onClick={() => void load()} />
        </div>
      </PreferencesSegment>
    )
  }

  const ai = settings?.ai
  const busy = savingSection !== null

  return (
    <>
      <PreferencesSegment>
        <div className="flex items-center justify-between gap-2">
          <Title>{t('adminAiConfigTitle')}</Title>
          <Button label={t('adminServerRefresh')} onClick={() => void load()} disabled={busy} />
        </div>
        <Text>{t('adminAiConfigIntro')}</Text>
      </PreferencesSegment>

      <HorizontalSeparator classes="my-4" />

      {/* Standard Red Notes: decoupled backend (provider/connection) profiles */}
      <BackendProfilesSection
        application={application}
        backendProfiles={backendProfiles}
        busy={busy}
        onSave={saveBackendProfiles}
      />

      {/* Standard Red Notes: MULTIPLE named profiles (may reference a backend) */}
      <AiProfilesSection
        application={application}
        profiles={profiles}
        defaultProfileId={defaultProfileId}
        backendProfiles={backendProfiles}
        busy={busy}
        onSave={saveProfiles}
      />

      {/* Standard Red Notes: assign profiles to users/roles (user > role > default) */}
      <ProfileAssignmentsSection profiles={profiles} assignments={assignments} busy={busy} onSave={saveAssignments} />

      {/* Guided ChatGPT / Codex subscription pairing wizard (supports MULTIPLE) */}
      <CodexPairingWizard application={application} onStatusChange={() => void load()} />

      {/* SRN-side metered subscription token usage per subscription (admin) */}
      <AdminSubscriptionUsageCard application={application} onChange={() => void load()} />

      <HorizontalSeparator classes="my-4" />

      <PreferencesSegment>
        <Subtitle>{t('adminAiConfigSingleProvider')}</Subtitle>
        <Text className="text-passive-1 mt-1">{t('adminAiConfigSingleProviderHelp')}</Text>
      </PreferencesSegment>

      {/* Anthropic */}
      <PreferencesSegment>
        <div className="border-border rounded border p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Subtitle>Anthropic (Claude)</Subtitle>
            <div className="flex items-center gap-2">
              <SettingSourceChip sources={sources} keys={['ai.anthropicApiKey', 'anthropicApiKey']} />
              <ConfiguredBadge configured={ai?.anthropicConfigured} />
            </div>
          </div>
          <Text className="mt-1">{t('adminAiConfigAnthropicHelp')}</Text>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <DecoratedInput
              className={{ container: 'w-80' }}
              type="password"
              placeholder={t('adminAiConfigKeyPlaceholder')}
              aria-label={t('adminAiConfigProviderKey', { provider: 'Anthropic' })}
              value={anthropicKey}
              onChange={setAnthropicKey}
              onEnter={() => void saveAnthropicKey()}
              disabled={busy}
            />
            <Button
              label={t(savingSection === 'anthropic' ? 'adminProfilesSaving' : 'adminAiConfigSaveKey')}
              primary
              onClick={() => void saveAnthropicKey()}
              disabled={busy || anthropicKey.trim() === ''}
            />
            <Button
              label={t('common:clear')}
              colorStyle="danger"
              onClick={() => void clearAnthropicKey()}
              disabled={busy || !ai?.anthropicConfigured}
            />
          </div>
        </div>
      </PreferencesSegment>

      {/* OpenAI-compatible */}
      <PreferencesSegment>
        <div className="border-border rounded border p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Subtitle>{t('adminAiConfigOpenaiCompatible')}</Subtitle>
            <div className="flex items-center gap-2">
              <SettingSourceChip sources={sources} keys={['ai.openaiApiKey', 'openaiApiKey']} />
              <ConfiguredBadge configured={ai?.openaiConfigured} />
            </div>
          </div>
          <Text className="mt-1">{t('adminAiConfigOpenaiHelp')}</Text>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <DecoratedInput
              className={{ container: 'w-80' }}
              type="password"
              placeholder={t('adminAiConfigKeyPlaceholder')}
              aria-label={t('adminAiConfigProviderKey', { provider: t('adminAiConfigOpenaiCompatible') })}
              value={openaiKey}
              onChange={setOpenaiKey}
              onEnter={() => void saveOpenaiKey()}
              disabled={busy}
            />
            <Button
              label={t(savingSection === 'openai-key' ? 'adminProfilesSaving' : 'adminAiConfigSaveKey')}
              primary
              onClick={() => void saveOpenaiKey()}
              disabled={busy || openaiKey.trim() === ''}
            />
            <Button
              label={t('common:clear')}
              colorStyle="danger"
              onClick={() => void clearOpenaiKey()}
              disabled={busy || !ai?.openaiConfigured}
            />
          </div>
          <div className="mt-3">
            <div className="flex items-center gap-2">
              <Subtitle>{t('adminAiConfigBaseUrl')}</Subtitle>
              <SettingSourceChip sources={sources} keys={['ai.openaiBaseUrl', 'openaiBaseUrl']} />
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <DecoratedInput
                className={{ container: 'w-80' }}
                aria-label={t('adminAiConfigBaseUrl')}
                placeholder="https://openrouter.ai/api/v1"
                value={openaiBaseUrl}
                onChange={setOpenaiBaseUrl}
                onEnter={() => void saveOpenaiBaseUrl()}
                disabled={busy}
              />
              <Button
                label={t(savingSection === 'openai-url' ? 'adminProfilesSaving' : 'adminAiConfigSaveUrl')}
                onClick={() => void saveOpenaiBaseUrl()}
                disabled={busy}
              />
            </div>
            <Text className="mt-1 text-xs">{t('adminAiConfigBaseUrlHelp')}</Text>
            <div className="mt-1 text-xs" dir="ltr">
              LM Studio <code>http://localhost:1234/v1</code> · Ollama <code>http://localhost:11434/v1</code> ·{' '}
              OpenRouter <code>https://openrouter.ai/api/v1</code>
            </div>
          </div>
        </div>
      </PreferencesSegment>

      {/* Ollama native */}
      <PreferencesSegment>
        <div className="border-border rounded border p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Subtitle>{t('adminAiConfigOllama')}</Subtitle>
            <div className="flex items-center gap-2">
              <SettingSourceChip sources={sources} keys={['ai.ollamaUrl', 'ollamaUrl']} />
              <ConfiguredBadge configured={Boolean(ai?.ollamaUrl)} />
            </div>
          </div>
          <Text className="mt-1">{t('adminAiConfigOllamaHelp')}</Text>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <DecoratedInput
              className={{ container: 'w-80' }}
              aria-label={t('adminAiConfigOllama')}
              placeholder="http://localhost:11434"
              value={ollamaUrl}
              onChange={setOllamaUrl}
              onEnter={() => void saveOllamaUrl()}
              disabled={busy}
            />
            <Button
              label={t(savingSection === 'ollama' ? 'adminProfilesSaving' : 'adminAiConfigSaveUrl')}
              onClick={() => void saveOllamaUrl()}
              disabled={busy}
            />
          </div>
        </div>
      </PreferencesSegment>

      <HorizontalSeparator classes="my-4" />

      <PreferencesSegment>
        <AssistantInternetAccessSetting
          enabled={
            typeof settings?.ai?.internetAccessEnabled === 'boolean' ? settings.ai.internetAccessEnabled : undefined
          }
          busy={busy}
          onChange={(enabled) =>
            void save('internet-access', { ai: { internetAccessEnabled: enabled } }, 'adminAiConfigInternetSaved')
          }
          onReset={() =>
            void save('internet-access', { ai: { internetAccessEnabled: null } }, 'adminAiConfigInternetReset')
          }
        />
        <SettingSourceChip sources={sources} keys={['ai.internetAccessEnabled']} />
      </PreferencesSegment>
      <HorizontalSeparator classes="my-4" />

      {/* Limits */}
      <PreferencesSegment>
        <div className="flex items-center gap-2">
          <Title>{t('adminAiConfigLimits')}</Title>
          <SettingSourceChip sources={sources} keys={['ai.dailyRequestLimit', 'dailyRequestLimit']} />
        </div>
        <Text className="mt-1">{t('adminAiConfigDailyHelp')}</Text>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <DecoratedInput
            className={{ container: 'w-40' }}
            type="number"
            placeholder={t('deviceStorageUnlimited')}
            aria-label={t('adminAiConfigDailyLimit')}
            value={dailyLimit}
            onChange={setDailyLimit}
            onEnter={() => void saveDailyLimit()}
            disabled={busy}
          />
          <Button
            label={t(savingSection === 'limit' ? 'adminProfilesSaving' : 'adminAiConfigSaveLimit')}
            onClick={() => void saveDailyLimit()}
            disabled={busy}
          />
        </div>

        <div className="mt-4 flex items-center gap-2">
          <Subtitle>{t('adminAiConfigTokenLimits')}</Subtitle>
          <SettingSourceChip sources={sources} keys={['ai.fiveHourTokenLimit', 'fiveHourTokenLimit']} />
          <SettingSourceChip sources={sources} keys={['ai.weeklyTokenLimit', 'weeklyTokenLimit']} />
        </div>
        <Text className="mt-1">{t('adminAiConfigTokensHelp')}</Text>
        <div className="mt-3 flex flex-wrap items-end gap-4">
          <div>
            <div className="text-passive-1 mb-1 text-sm">{t('adminAiConfigFiveHours')}</div>
            <div className="flex flex-wrap items-center gap-2">
              <DecoratedInput
                className={{ container: 'w-40' }}
                type="number"
                placeholder={t('deviceStorageUnlimited')}
                aria-label={t('adminAiConfigFiveHours')}
                value={fiveHourTokenLimit}
                onChange={setFiveHourTokenLimit}
                onEnter={() => void saveFiveHourTokenLimit()}
                disabled={busy}
              />
              <Button
                label={t(savingSection === 'five-hour-tokens' ? 'adminProfilesSaving' : 'common:save')}
                onClick={() => void saveFiveHourTokenLimit()}
                disabled={busy}
              />
            </div>
          </div>
          <div>
            <div className="text-passive-1 mb-1 text-sm">{t('adminAiConfigWeek')}</div>
            <div className="flex flex-wrap items-center gap-2">
              <DecoratedInput
                className={{ container: 'w-40' }}
                type="number"
                placeholder={t('deviceStorageUnlimited')}
                aria-label={t('adminAiConfigWeek')}
                value={weeklyTokenLimit}
                onChange={setWeeklyTokenLimit}
                onEnter={() => void saveWeeklyTokenLimit()}
                disabled={busy}
              />
              <Button
                label={t(savingSection === 'weekly-tokens' ? 'adminProfilesSaving' : 'common:save')}
                onClick={() => void saveWeeklyTokenLimit()}
                disabled={busy}
              />
            </div>
          </div>
        </div>
      </PreferencesSegment>
    </>
  )
}

export default AdminAiTab
