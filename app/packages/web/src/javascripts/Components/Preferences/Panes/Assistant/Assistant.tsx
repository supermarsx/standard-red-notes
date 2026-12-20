import { useTranslation } from 'react-i18next'
import PersonalSubscription from './PersonalSubscription'
import { personalPreferences } from '@/Assistant/personalChatGPT'
import DevicePairing from './DevicePairing'
import AssistantBehaviorSettings from './AssistantBehaviorSettings'
import { useAdminProfileCopy } from '@/Internationalization/useAdminProfileCopy'
import { SkeletonList } from '@/Components/Skeleton/Skeleton'
import TelegramBridgeSetting from './TelegramBridgeSetting'
import AssistantWebAccessSetting from './AssistantWebAccessSetting'
import DeepResearchLimitsSetting from '@/Components/Assistant/DeepResearchLimitsSetting'
import {
  AssistantWebAccessMode,
  getAssistantWebAccessMode,
  ASSISTANT_WEB_ACCESS_MODE_PREF_KEY,
} from '@/Assistant/assistantWebAccessPolicy'
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { observer } from 'mobx-react-lite'
import { ApplicationEvent, isErrorResponse, PrefKey, VectorIconNameOrEmoji } from '@standardrednotes/snjs'
import { AssistantSubscriptionStatus, WebApplication } from '@/Application/WebApplication'
import PreferencesPane from '../../PreferencesComponents/PreferencesPane'
import PreferencesGroup from '../../PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '../../PreferencesComponents/PreferencesSegment'
import { Title, Subtitle, Text } from '../../PreferencesComponents/Content'
import SettingsTabBar from '../../PreferencesComponents/SettingsTabBar'
import Tab from '@/Components/Tabs/Tab'
import TabPanel from '@/Components/Tabs/TabPanel'
import { useTabState } from '@/Components/Tabs/useTabState'
import Icon from '@/Components/Icon/Icon'
import HorizontalSeparator from '@/Components/Shared/HorizontalSeparator'
import Switch from '@/Components/Switch/Switch'
import Button from '@/Components/Button/Button'
import {
  createCustomSelectionAction,
  getSelectionActions,
  LANGUAGE_PLACEHOLDER,
  SelectionAction,
  SelectionActionId,
  serializeSelectionActions,
} from '@/Assistant/selectionActions'
import { presentSelectionAction } from '@/Assistant/selectionActionPresentation'
import AgentRuntimeSettings from '@/Components/Assistant/AgentRuntimeSettings'
import NarrationSettings from '@/Components/Narration/NarrationSettings'
import SttModelSettings from '@/Components/AudioRecorder/SttModelSettings'
import {
  CreditsProviderKind,
  CreditsResult,
  creditsProviderLabel,
  describeCreditsResult,
  fetchDirectProviderCredits,
  supportsCreditsLookup,
} from '@/Assistant/providerCredits'
import { loadDictationSettings, saveDictationSettings, DictationSettings } from '@/Assistant/dictationSettings'
import { getSttAvailability, getSpeechRecognitionCtor } from '@/Assistant/transcription'
import { loadContextualSearchSettings, saveContextualSearchSettings } from '@/Assistant/contextualSearchSettings'
import { AssistantToolPermissionMode, legacyConfirmBeforeWriteForMode } from '@/Assistant/assistantActionReview'
import {
  DEFAULT_ASSISTANT_SUBSCRIPTION_ID,
  isValidAssistantPairingState,
  safeAssistantAuthorizeUrl,
  formatSubscriptionExpiry,
  subscriptionStatusTranslationKey,
} from '@/Assistant/subscriptionPairing'
import { confirmDialog } from '@standardrednotes/ui-services'
import {
  createPersonaProfile,
  getAssistantAccountScope,
  loadPersonaProfiles,
  loadPersonaSettings,
  PersonaProfile,
  savePersonaProfiles,
  savePersonaSettings,
  PERSONA_PRESETS,
  PERSONA_MAX_LENGTH,
  PROFILE_NAME_MAX_LENGTH,
} from '@/Assistant/personaSettings'
import {
  clampMaxTokens,
  clampTemperature,
  clampTopP,
  loadSamplingSettings,
  MAX_TOKENS_MAX,
  SamplingSettings,
  saveSamplingSettings,
  TEMPERATURE_MAX,
  TEMPERATURE_MIN,
  TOP_P_MAX,
  TOP_P_MIN,
} from '@/Assistant/samplingSettings'
import { normalizeOpenAICompatibleBaseURL } from '@/Assistant/OpenAICompatibleEndpoint'
import { describeDirectModelIssue, discoverDirectModels, type DirectModelIssue } from './discoverDirectModels'
import { ServerManagedAssistantConfiguration } from './ServerManagedAssistantConfiguration'
import { useServerManagedAssistantConfig } from './useServerManagedAssistantConfig'

type ConnectionMode = 'direct' | 'proxy'

// Raw server-setting name for the search-index default. A string literal (not
// SettingName.NAMES) because the published @standardnotes/domain-core bundle the
// web client consumes does not carry Standard Red Notes' added setting names; it
// must match the server's SettingName.NAMES value exactly. Same pattern as the
// Conflicts pane / Admin.tsx.
const SEARCH_INDEX_ENABLED_SETTING = 'SEARCH_INDEX_ENABLED'

const PRESETS: { label: string; baseURL: string }[] = [
  { label: 'LM Studio', baseURL: 'http://localhost:1234/v1' },
  { label: 'Ollama', baseURL: 'http://localhost:11434/v1' },
  { label: 'OpenRouter', baseURL: 'https://openrouter.ai/api/v1' },
  { label: 'OpenAI', baseURL: 'https://api.openai.com/v1' },
]

// Poll cadence + ceiling for the pairing popup. Polling /status is the PRIMARY
// signal that the OAuth round-trip finished. The external tab has no opener.
const PAIR_POLL_INTERVAL_MS = 2000
const PAIR_POLL_TIMEOUT_MS = 120000

/**
 * Admin-only "Pair ChatGPT / Codex subscription" section. Kept as a self-contained
 * component (own hooks/state) so it drops into exactly one <PreferencesGroup> and is
 * trivial to merge. Talks only to the server /v1/assistant/subscription/* endpoints;
 * the OAuth tokens live server-side and are never seen here.
 */
export const SubscriptionPairing = ({
  application,
  onUseServerProxy,
}: {
  application: WebApplication
  onUseServerProxy: () => void
}) => {
  const { t, i18n } = useTranslation('settings')
  const locale = i18n.resolvedLanguage ?? i18n.language
  const [status, setStatus] = useState<AssistantSubscriptionStatus | null>(null)
  const [loading, setLoading] = useState(false)
  const [pairing, setPairing] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const pollRef = useRef<number | null>(null)
  const timeoutRef = useRef<number | null>(null)
  const mountedRef = useRef(true)

  const refreshStatus = useCallback(async () => {
    const result = await application.assistantSubscriptionStatus(DEFAULT_ASSISTANT_SUBSCRIPTION_ID)
    if (mountedRef.current) {
      setStatus(result)
    }
    return result
  }, [application])

  const stopPolling = useCallback(() => {
    if (pollRef.current !== null) {
      window.clearInterval(pollRef.current)
      pollRef.current = null
    }
    if (timeoutRef.current !== null) {
      window.clearTimeout(timeoutRef.current)
      timeoutRef.current = null
    }
    if (mountedRef.current) {
      setPairing(false)
    }
  }, [])

  // Initial status load + teardown of any live interval/timeout on unmount.
  useEffect(() => {
    mountedRef.current = true
    setLoading(true)
    void refreshStatus().finally(() => {
      if (mountedRef.current) {
        setLoading(false)
      }
    })
    return () => {
      mountedRef.current = false
      if (pollRef.current !== null) {
        window.clearInterval(pollRef.current)
      }
      if (timeoutRef.current !== null) {
        window.clearTimeout(timeoutRef.current)
      }
    }
  }, [refreshStatus])

  const handlePair = useCallback(async () => {
    setError(null)
    setPairing(true)
    try {
      const {
        ok,
        data,
        status: httpStatus,
      } = await application.assistantSubscriptionStart(DEFAULT_ASSISTANT_SUBSCRIPTION_ID)
      if (!mountedRef.current) {
        return
      }
      if (!ok) {
        stopPolling()
        const current = httpStatus === 503 ? await refreshStatus() : undefined
        if (mountedRef.current && !current?.reason) {
          setError('assistantPairRequestFailed')
        }
        return
      }
      if (
        !data?.authorizeUrl ||
        !isValidAssistantPairingState(data.state) ||
        data.subscriptionId !== DEFAULT_ASSISTANT_SUBSCRIPTION_ID
      ) {
        stopPolling()
        setError('assistantPairInvalid')
        return
      }
      const authorizeUrl = safeAssistantAuthorizeUrl(data.authorizeUrl, data.state)
      if (!authorizeUrl) {
        stopPolling()
        setError('assistantPairUnsafe')
        return
      }
      window.open(authorizeUrl, '_blank', 'noopener,noreferrer,width=520,height=720')
      let checking = false
      const timer = window.setInterval(() => {
        if (checking) return
        checking = true
        void refreshStatus()
          .then((result) => {
            if (pollRef.current !== timer || !mountedRef.current) return
            if (result.reason && !result.paired) {
              stopPolling()
              setError('assistantPairRequestFailed')
            } else if (result.paired) {
              stopPolling()
              onUseServerProxy()
            }
          })
          .catch(() => {
            if (pollRef.current === timer && mountedRef.current) {
              stopPolling()
              setError('assistantPairRequestFailed')
            }
          })
          .finally(() => {
            checking = false
          })
      }, PAIR_POLL_INTERVAL_MS)
      pollRef.current = timer
      timeoutRef.current = window.setTimeout(() => {
        stopPolling()
        if (mountedRef.current) {
          setError('assistantPairTimeout')
        }
      }, PAIR_POLL_TIMEOUT_MS)
    } catch {
      stopPolling()
      if (mountedRef.current) {
        setError('assistantPairRequestFailed')
      }
    }
  }, [application, onUseServerProxy, refreshStatus, stopPolling])

  const handleUnpair = useCallback(async () => {
    setError(null)
    if (status?.profileReferencesKnown === false) {
      setError('assistantPairReferences')
      return
    }
    const total = status?.referencedByProfiles?.length ?? 0
    if (
      !(await confirmDialog({
        title: () => i18n.t('settings:assistantPairConfirm'),
        text:
          total > 0
            ? () => i18n.t('settings:assistantPairConfirmReferences', { total })
            : () => i18n.t('settings:assistantPairConfirmHelp'),
        confirmButtonText: () => i18n.t('settings:assistantPairRemove'),
        confirmButtonStyle: 'danger',
      }))
    ) {
      return
    }
    setLoading(true)
    try {
      const { ok } = await application.assistantSubscriptionUnpair(DEFAULT_ASSISTANT_SUBSCRIPTION_ID, total > 0)
      if (!ok) {
        if (mountedRef.current) {
          setError('assistantPairRejected')
        }
        return
      }
      await refreshStatus()
    } catch {
      if (mountedRef.current) {
        setError('assistantPairRequestFailed')
      }
    } finally {
      if (mountedRef.current) {
        setLoading(false)
      }
    }
  }, [application, refreshStatus, status?.profileReferencesKnown, status?.referencedByProfiles, i18n])

  const deviceOnly = status?.deviceOnly === true
  const paired = status?.paired === true
  const expiry = formatSubscriptionExpiry(locale, status?.expiresAt)
  const account = status?.accountLabel || status?.accountId
  const reasonKey = status?.reason ? subscriptionStatusTranslationKey(status.reason) : undefined

  return (
    <PreferencesGroup>
      <PreferencesSegment>
        <Title>{t('assistantPairTitle')}</Title>
        <Text>{t('assistantPairHelp')}</Text>

        <div className="border-warning bg-warning-faded mt-4 rounded border border-solid p-3">
          <Subtitle className="text-warning">{t('assistantPairNotice')}</Subtitle>
          <Text className="mt-1">{t('assistantPairNoticeHelp')}</Text>
          {!deviceOnly && (
            <Text className="mt-1">
              {t('assistantPairRedirect', {
                client: 'ASSISTANT_CHATGPT_OAUTH_CLIENT_ID',
                redirect: 'ASSISTANT_CHATGPT_OAUTH_REDIRECT_URI',
              })}
            </Text>
          )}
        </div>

        <HorizontalSeparator classes="my-4" />

        <Subtitle>{t('adminSignupStatus')}</Subtitle>
        {loading && !status ? (
          <SkeletonList count={3} label={t('assistantPairLoading')} />
        ) : paired ? (
          <>
            <Text>{account ? t('assistantPairAccount', { account }) : t('assistantPairPaired')}</Text>
            {expiry && <Text className="text-passive-1 mt-1">{t('assistantPairExpiry', { date: expiry })}</Text>}
            {status?.needsRepair && <Text className="text-warning mt-1">{t('assistantPairRepair')}</Text>}
            {!status?.needsRepair && status?.refreshRetryAt && status.refreshRetryAt > Date.now() && (
              <Text className="text-warning mt-1">
                {t('assistantPairRetry', { date: new Date(status.refreshRetryAt).toLocaleString(locale) })}
              </Text>
            )}
            {status?.profileReferencesKnown === false && (
              <Text className="text-danger mt-1">{t('assistantPairReferences')}</Text>
            )}
            {status?.usingEnvFallback && <Text className="text-passive-1 mt-1">{t('assistantPairFallback')}</Text>}
          </>
        ) : (
          <>
            {!reasonKey && <Text>{t('assistantPairNone')}</Text>}
            {status?.usingEnvFallback && <Text className="text-passive-1 mt-1">{t('assistantPairFallback')}</Text>}
            {reasonKey && <Text className="text-passive-1 mt-1">{t(reasonKey)}</Text>}
          </>
        )}

        {error && <Text className="text-danger mt-2">{t(error)}</Text>}

        <HorizontalSeparator classes="my-4" />

        <DevicePairing
          application={application}
          subscriptionId={DEFAULT_ASSISTANT_SUBSCRIPTION_ID}
          disabled={pairing || loading || reasonKey === 'assistantPairStorage'}
          onPaired={() => {
            setError(null)
            void refreshStatus()
            onUseServerProxy()
          }}
        />
        <div className="flex flex-wrap items-center gap-2">
          {!deviceOnly && (
            <Button
              label={t(pairing ? 'assistantPairWaiting' : paired ? 'assistantPairAgain' : 'assistantPairStart')}
              onClick={() => void handlePair()}
              disabled={pairing || loading || reasonKey === 'assistantPairStorage'}
            />
          )}
          {pairing && <Button label={t('common:cancel')} onClick={stopPolling} />}
          <Button
            label={t('assistantPairRefresh')}
            onClick={() => {
              setError(null)
              void refreshStatus()
            }}
            disabled={loading}
          />
          {paired && <Button label={t('assistantPairUse')} onClick={onUseServerProxy} disabled={loading || pairing} />}
          {paired && (
            <Button
              label={t('assistantPairRemove')}
              onClick={() => void handleUnpair()}
              disabled={loading || pairing}
            />
          )}
        </div>
      </PreferencesSegment>
    </PreferencesGroup>
  )
}

// 2nd-level sub-tabs for the Assistant pane, mirroring the Admin pane's sticky
// sub-tab bar. Each long stacked section below is wrapped in a TabPanel with the
// matching id; only the active subtab's sections are mounted at a time.
const ASSISTANT_TABS: { id: string; titleKey: string; icon: VectorIconNameOrEmoji }[] = [
  { id: 'connection', titleKey: 'assistantTabConnection', icon: 'link' },
  { id: 'behavior', titleKey: 'assistantTabBehavior', icon: 'tune' },
  { id: 'model', titleKey: 'adminProfilesModel', icon: 'box' },
  { id: 'search', titleKey: 'common:search', icon: 'search' },
  { id: 'voice', titleKey: 'assistantTabVoice', icon: 'mic' },
  { id: 'actions', titleKey: 'notes:actionsMenu', icon: 'tasks' },
]

const Assistant = ({ application }: { application: WebApplication }) => {
  const { t, i18n } = useTranslation('settings')
  const creditCopy = useAdminProfileCopy()
  const creditPresentation = { copy: creditCopy, locale: i18n?.resolvedLanguage ?? i18n?.language }
  const samplingNumber = useMemo(
    () => new Intl.NumberFormat(creditPresentation.locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
    [creditPresentation.locale],
  )
  const tabState = useTabState({ defaultTab: 'connection' })
  const request = application.preferencesController?.paneRequest
  const requested = application.preferencesController?.requestedSubtab
  const { setActiveTab } = tabState
  useEffect(() => {
    if (requested === 'behavior') {
      setActiveTab(requested)
    }
  }, [request, requested, setActiveTab])
  const [assistantAccountScope, setAssistantAccountScope] = useState(() => getAssistantAccountScope(application))
  const assistantAccountScopeRef = useRef(assistantAccountScope)

  const [connectionMode, setConnectionMode] = useState<ConnectionMode>(() =>
    application.getPreference(PrefKey.AssistantConnectionMode, 'direct'),
  )
  const [personalEnabled, setPersonalEnabled] = useState(() => personalPreferences(application).enabled)
  const personalActive = personalEnabled && connectionMode === 'proxy'
  const { config, loadError } = useServerManagedAssistantConfig(
    application,
    connectionMode === 'proxy' && !personalActive,
  )
  const [baseURL, setBaseURL] = useState(() => application.getPreference(PrefKey.AssistantBaseUrl, ''))
  const [apiKey, setApiKey] = useState(() => application.getPreference(PrefKey.AssistantApiKey, ''))
  const [authMode, setAuthMode] = useState<'api-key' | 'subscription'>(() =>
    application.getPreference(PrefKey.AssistantAuthMode, 'api-key'),
  )
  const [subscriptionToken, setSubscriptionToken] = useState(() =>
    application.getPreference(PrefKey.AssistantSubscriptionToken, ''),
  )
  const [extraHeaders, setExtraHeaders] = useState(() => application.getPreference(PrefKey.AssistantExtraHeaders, ''))
  const [model, setModel] = useState(() => application.getPreference(PrefKey.AssistantModel, ''))
  const [imageCapability, setImageCapability] = useState(() =>
    application.getPreference(PrefKey.AssistantImageInputCapability, ''),
  )
  const [internetAccess, setInternetAccess] = useState(() =>
    application.getPreference(PrefKey.AssistantInternetAccessEnabled, true),
  )
  const [webAccessMode, setWebAccessMode] = useState<AssistantWebAccessMode>(() =>
    getAssistantWebAccessMode(application),
  )
  const [webAccessSaving, setWebAccessSaving] = useState(false)
  const [webAccessError, setWebAccessError] = useState(false)
  const imageCapabilityValue = JSON.stringify({ baseURL: baseURL.trim().replace(/\/+$/, ''), model: model.trim() })
  const [toolPermissionMode, setToolPermissionMode] = useState<AssistantToolPermissionMode>(() =>
    application.getPreference(PrefKey.AssistantToolPermissionMode, 'allow-read'),
  )

  useEffect(
    () =>
      application.addEventObserver(async (event) => {
        if (
          event === ApplicationEvent.PreferencesChanged ||
          event === ApplicationEvent.SignedIn ||
          event === ApplicationEvent.SignedOut
        ) {
          setToolPermissionMode(application.getPreference(PrefKey.AssistantToolPermissionMode, 'allow-read'))
          setImageCapability(application.getPreference(PrefKey.AssistantImageInputCapability, ''))
          setInternetAccess(application.getPreference(PrefKey.AssistantInternetAccessEnabled, true))
          setWebAccessMode(getAssistantWebAccessMode(application))
        }
      }),
    [application],
  )
  const [aiSearch, setAiSearch] = useState(() => application.getPreference(PrefKey.AiPoweredSearchEnabled, false))

  // AI-assisted CONTEXTUAL search (provider re-rank of top candidates). Web-local
  // (localStorage), DEFAULT OFF. Distinct from the local-only "AI-powered search"
  // toggle above, which never sends anything off-device.
  const [contextualSearch, setContextualSearch] = useState(() => loadContextualSearchSettings().enabled)

  const [searchIndexEnabled, setSearchIndexEnabled] = useState(() =>
    application.getPreference(PrefKey.SearchIndexEnabled, true),
  )
  const [searchCacheSize, setSearchCacheSize] = useState(() =>
    application.getPreference(PrefKey.SearchQueryCacheSize, 50),
  )
  const [searchMinQueryLength, setSearchMinQueryLength] = useState(() =>
    application.getPreference(PrefKey.SearchMinQueryLength, 2),
  )
  const [serverSearchIndexDefault, setServerSearchIndexDefault] = useState<boolean | undefined>(undefined)

  const [availableModels, setAvailableModels] = useState<string[]>([])
  const [modelsError, setModelsError] = useState<DirectModelIssue | null>(null)
  const [baseURLError, setBaseURLError] = useState<string | null>(null)
  const baseURLIssueId = useId()
  const [fetchingModels, setFetchingModels] = useState(false)

  // Direct-mode remaining credit. On demand only — no timer, no fetch at
  // startup, none when this pane opens.
  const [directCredits, setDirectCredits] = useState<CreditsResult | null>(null)
  const [checkingCredits, setCheckingCredits] = useState(false)
  // Subscription mode targets the Codex backend, which publishes no balance.
  const directCreditsKind: CreditsProviderKind =
    authMode === 'subscription' ? 'codex-subscription' : 'openai-compatible'
  const directCreditsProvider = creditsProviderLabel(directCreditsKind, baseURL)
  const directCreditsSupported = supportsCreditsLookup(directCreditsKind, baseURL)

  const handleConnectionModeChange = useCallback(
    (value: ConnectionMode) => {
      setConnectionMode(value)
      void application.setPreference(PrefKey.AssistantConnectionMode, value)
    },
    [application],
  )

  const useAutomaticServerProxy = useCallback(() => {
    setConnectionMode('proxy')
    setAvailableModels([])
    setModelsError(null)
    return Promise.all([
      application.setPreference(PrefKey.AssistantConnectionMode, 'proxy'),
      application.setPreference(PrefKey.AssistantProvider, ''),
    ])
  }, [application])

  const handleBaseURLChange = useCallback(
    (value: string) => {
      setBaseURL(value)
      setBaseURLError(null)
      void application.setPreference(PrefKey.AssistantBaseUrl, value)
    },
    [application],
  )

  const handleBaseURLBlur = useCallback(() => {
    try {
      const normalized = normalizeOpenAICompatibleBaseURL(baseURL, (key) => key)
      setBaseURLError(null)
      if (normalized !== baseURL) {
        setBaseURL(normalized)
        void application.setPreference(PrefKey.AssistantBaseUrl, normalized)
      }
    } catch (error) {
      setBaseURLError(error instanceof Error ? error.message : 'assistantProviderFullUrl')
    }
  }, [application, baseURL])

  const handleApiKeyChange = useCallback(
    (value: string) => {
      setApiKey(value)
      void application.setPreference(PrefKey.AssistantApiKey, value)
    },
    [application],
  )

  const handleAuthModeChange = useCallback(
    (value: 'api-key' | 'subscription') => {
      setAuthMode(value)
      void application.setPreference(PrefKey.AssistantAuthMode, value)
    },
    [application],
  )

  const handleSubscriptionTokenChange = useCallback(
    (value: string) => {
      setSubscriptionToken(value)
      void application.setPreference(PrefKey.AssistantSubscriptionToken, value)
    },
    [application],
  )

  const handleExtraHeadersChange = useCallback(
    (value: string) => {
      setExtraHeaders(value)
      void application.setPreference(PrefKey.AssistantExtraHeaders, value)
    },
    [application],
  )

  const handleModelChange = useCallback(
    (value: string) => {
      setModel(value)
      void application.setPreference(PrefKey.AssistantModel, value)
    },
    [application],
  )

  const handleToolPermissionModeChange = useCallback(
    (value: AssistantToolPermissionMode) => {
      setToolPermissionMode(value)
      // Keep the legacy boolean aligned for older clients. New clients use the
      // richer permission mode, but an older client must never silently become
      // less restrictive than the user's selection.
      void Promise.all([
        application.setPreference(PrefKey.AssistantToolPermissionMode, value),
        // Legacy clients cannot perform the Allow-all safety preflight, so keep
        // their ask-before-write fallback enabled for every richer mode.
        application.setPreference(PrefKey.AssistantConfirmBeforeWrite, legacyConfirmBeforeWriteForMode(value)),
      ])
    },
    [application],
  )

  const handleAiSearchToggle = useCallback(
    (value: boolean) => {
      setAiSearch(value)
      void application.setPreference(PrefKey.AiPoweredSearchEnabled, value)
    },
    [application],
  )

  const handleContextualSearchToggle = useCallback((value: boolean) => {
    setContextualSearch(value)
    saveContextualSearchSettings({ enabled: value })
  }, [])

  const handleSearchIndexToggle = useCallback(
    (value: boolean) => {
      setSearchIndexEnabled(value)
      void application.setPreference(PrefKey.SearchIndexEnabled, value)
    },
    [application],
  )

  const handleSearchCacheSizeChange = useCallback(
    (value: number) => {
      const clamped = Number.isFinite(value) && value > 0 ? Math.floor(value) : 50
      setSearchCacheSize(clamped)
      void application.setPreference(PrefKey.SearchQueryCacheSize, clamped)
    },
    [application],
  )

  const handleSearchMinQueryLengthChange = useCallback(
    (value: number) => {
      const clamped = Number.isFinite(value) && value > 0 ? Math.floor(value) : 2
      setSearchMinQueryLength(clamped)
      void application.setPreference(PrefKey.SearchMinQueryLength, clamped)
    },
    [application],
  )

  // Read the server-provided SEARCH_INDEX_ENABLED default once (for display). The
  // client pref always wins; this is shown only to explain effective behavior.
  useEffect(() => {
    let cancelled = false
    const load = async () => {
      try {
        const user = application.sessions.getUser()
        if (!user) {
          return
        }
        const response = await application.legacyApi.getSetting(user.uuid, SEARCH_INDEX_ENABLED_SETTING)
        if (isErrorResponse(response)) {
          return
        }
        const value = (response as { data?: { setting?: { value?: string | null } } }).data?.setting?.value
        if (!cancelled && (value === 'true' || value === 'false')) {
          setServerSearchIndexDefault(value === 'true')
        }
      } catch {
        /* server default is optional; ignore */
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [application])

  const handleFetchModels = useCallback(async () => {
    setModelsError(null)
    setFetchingModels(true)
    try {
      const bearer = authMode === 'subscription' ? subscriptionToken.trim() : apiKey.trim()
      const { models, issue } = await discoverDirectModels(baseURL, bearer)
      if (models) {
        setAvailableModels(models)
      }
      setModelsError(issue ?? null)
    } finally {
      setFetchingModels(false)
    }
  }, [baseURL, apiKey, authMode, subscriptionToken])

  /**
   * Asks the configured endpoint for the remaining credit on this browser's own
   * key. The key never leaves this browser — it is the same credential already
   * sent to the same host on every assistant turn. Never throws: a refusal, a
   * CORS block or a timeout all land in a typed, specific rendered state.
   */
  const handleCheckCredits = useCallback(async () => {
    setCheckingCredits(true)
    try {
      setDirectCredits(
        await fetchDirectProviderCredits({
          kind: directCreditsKind,
          baseUrl: baseURL,
          apiKey: apiKey,
        }),
      )
    } finally {
      setCheckingCredits(false)
    }
  }, [directCreditsKind, baseURL, apiKey])

  // Dictation / speech-to-text settings (device-local; persisted in localStorage).
  // dictationEnabled is DEFAULT OFF — it gates the editor mic toggle.
  const [dictation, setDictation] = useState<DictationSettings>(() => loadDictationSettings())
  const sttAvailability = useMemo(() => getSttAvailability(application), [application])
  const speechRecognitionSupported = useMemo(() => getSpeechRecognitionCtor() !== undefined, [])
  const updateDictation = useCallback((patch: Partial<DictationSettings>) => {
    setDictation((prev) => {
      const next = { ...prev, ...patch }
      saveDictationSettings(next)
      return next
    })
  }, [])

  // Assistant PERSONA ("soul"): free-text tone/personality guidance layered onto the
  // assistant's system prompt as STYLE ONLY (never overrides safety/anti-injection
  // rules). Web-local (localStorage), DEFAULT empty (neutral default voice).
  const [persona, setPersona] = useState(() => loadPersonaSettings(assistantAccountScope).persona)
  const updatePersona = useCallback((value: string) => {
    const next = value.slice(0, PERSONA_MAX_LENGTH)
    setPersona(next)
    savePersonaSettings(assistantAccountScopeRef.current, { persona: next })
  }, [])

  // Persona PROFILES: named bundles of (persona + model + baseURL + sampling) with
  // one active. When a profile is active it overrides the global persona/model/
  // sampling for assistant runs. Device-local (localStorage).
  const [personaProfiles, setPersonaProfiles] = useState(() => loadPersonaProfiles(assistantAccountScope))
  const persistPersonaProfiles = useCallback((next: ReturnType<typeof loadPersonaProfiles>) => {
    setPersonaProfiles(next)
    savePersonaProfiles(assistantAccountScopeRef.current, next)
  }, [])
  const updatePersonaProfile = useCallback((id: string, patch: Partial<PersonaProfile>) => {
    setPersonaProfiles((prev) => {
      const next = {
        ...prev,
        profiles: prev.profiles.map((profile) => (profile.id === id ? { ...profile, ...patch } : profile)),
      }
      savePersonaProfiles(assistantAccountScopeRef.current, next)
      return next
    })
  }, [])
  const addPersonaProfile = useCallback(() => {
    setPersonaProfiles((prev) => {
      const created = createPersonaProfile(prev.profiles, t('assistantModelNewProfile'))
      const next = { activeId: created.id, profiles: [...prev.profiles, created] }
      savePersonaProfiles(assistantAccountScopeRef.current, next)
      return next
    })
  }, [t])
  const removePersonaProfile = useCallback((id: string) => {
    setPersonaProfiles((prev) => {
      const profiles = prev.profiles.filter((profile) => profile.id !== id)
      const activeId = prev.activeId === id ? (profiles[0]?.id ?? '') : prev.activeId
      const next = { activeId, profiles }
      savePersonaProfiles(assistantAccountScopeRef.current, next)
      return next
    })
  }, [])
  const setActiveProfile = useCallback(
    (id: string) => {
      persistPersonaProfiles({ ...personaProfiles, activeId: id })
    },
    [persistPersonaProfiles, personaProfiles],
  )
  const activeProfile = personaProfiles.profiles.find((p) => p.id === personaProfiles.activeId)

  // Model SAMPLING params + agent-loop step cap (device-local; localStorage).
  // temperature/top_p/max_tokens flow into every model request body; maxSteps is
  // the default agent-loop step cap read by agent.ts.
  const [sampling, setSampling] = useState<SamplingSettings>(() => loadSamplingSettings(assistantAccountScope))
  const updateSampling = useCallback((patch: Partial<SamplingSettings>) => {
    setSampling((prev) => {
      const next = { ...prev, ...patch }
      saveSamplingSettings(assistantAccountScopeRef.current, next)
      return next
    })
  }, [])

  useEffect(() => {
    const reloadScopedSettings = () => {
      const nextScope = getAssistantAccountScope(application)
      assistantAccountScopeRef.current = nextScope
      setAssistantAccountScope(nextScope)
      setPersonalEnabled(personalPreferences(application).enabled)
      setConnectionMode(application.getPreference(PrefKey.AssistantConnectionMode, 'direct'))
      setPersona(loadPersonaSettings(nextScope).persona)
      setPersonaProfiles(loadPersonaProfiles(nextScope))
      setSampling(loadSamplingSettings(nextScope))
    }

    reloadScopedSettings()
    return application.addEventObserver(async (event) => {
      if (event === ApplicationEvent.SignedIn || event === ApplicationEvent.SignedOut) {
        reloadScopedSettings()
      }
    })
  }, [application])

  const [selectionActions, setSelectionActions] = useState(() => getSelectionActions(application))
  const persistSelectionActions = useCallback(
    (next: SelectionAction[]) => {
      void application.setPreference(PrefKey.AssistantSelectionActions, serializeSelectionActions(next))
    },
    [application],
  )
  const updateSelectionAction = useCallback(
    (id: SelectionActionId, patch: Partial<Pick<SelectionAction, 'enabled' | 'prompt' | 'label' | 'icon'>>) => {
      setSelectionActions((prev) => {
        const next = prev.map((action) => {
          if (action.id !== id) {
            return action
          }
          const merged = { ...action, ...patch }
          // For custom actions, derive language-prompting from the {language} placeholder
          // so the editor asks for a target language whenever the template uses it.
          if (action.custom && patch.prompt !== undefined) {
            merged.needsLanguage = patch.prompt.includes('{language}')
          }
          return merged
        })
        persistSelectionActions(next)
        return next
      })
    },
    [persistSelectionActions],
  )
  const addCustomSelectionAction = useCallback(() => {
    setSelectionActions((prev) => {
      const next = [...prev, createCustomSelectionAction(prev, t('assistantActionNew'))]
      persistSelectionActions(next)
      return next
    })
  }, [persistSelectionActions, t])
  const removeSelectionAction = useCallback(
    (id: SelectionActionId) => {
      setSelectionActions((prev) => {
        const next = prev.filter((action) => action.id !== id)
        persistSelectionActions(next)
        return next
      })
    },
    [persistSelectionActions],
  )

  return (
    <PreferencesPane>
      {/* Sticky 2nd-level sub-tab bar, built from the raw TabList/Tab primitives so
          `position: sticky` is not trapped by an overflow-hidden wrapper — same
          pattern as the Admin pane. */}
      <SettingsTabBar state={tabState}>
        {ASSISTANT_TABS.map(({ id, titleKey, icon }) => (
          <Tab key={id} id={id} className="inline-flex items-center gap-1.5 whitespace-nowrap first:rounded-tl-md">
            <Icon type={icon} size="medium" />
            {t(titleKey)}
          </Tab>
        ))}
      </SettingsTabBar>

      <TabPanel state={tabState} id="connection">
        <PreferencesGroup>
          <PreferencesSegment>
            <Title>{t('assistant')}</Title>
            <Text>{t('assistantConnectLocal')}</Text>
            <Text className="mt-2">
              {t(connectionMode === 'direct' ? 'assistantConnectDirect' : 'assistantConnectProxy')}
            </Text>

            <div className="border-warning bg-warning-faded mt-4 rounded border border-solid p-3">
              <Subtitle className="text-warning">{t('assistantConnectWarning')}</Subtitle>
              <Text className="mt-1">{t('assistantConnectWarningHelp')}</Text>
            </div>

            <HorizontalSeparator classes="my-4" />

            <Subtitle>{t('assistantConnectMode')}</Subtitle>
            <select
              className="border-border bg-default mt-2 rounded border px-2 py-1.5 text-sm"
              value={connectionMode}
              aria-label={t('assistantConnectMode')}
              onChange={(event) => handleConnectionModeChange(event.target.value as ConnectionMode)}
            >
              <option value="direct">{t('assistantConnectDirectChoice')}</option>
              <option value="proxy">{t('assistantConnectProxyChoice')}</option>
            </select>
          </PreferencesSegment>
        </PreferencesGroup>

        {connectionMode === 'direct' && (
          <PreferencesGroup>
            <PreferencesSegment>
              <Subtitle>{t('assistantEndpointPresets')}</Subtitle>
              <div className="mt-2 flex flex-wrap gap-2">
                {PRESETS.map((preset) => (
                  <Button key={preset.label} label={preset.label} onClick={() => handleBaseURLChange(preset.baseURL)} />
                ))}
              </div>

              <HorizontalSeparator classes="my-4" />

              <Subtitle>{t('adminProfilesBaseUrl')}</Subtitle>
              <Text>
                {t('assistantEndpointBaseHelp', { example: 'http://localhost:1234/v1', route: '/chat/completions' })}
              </Text>
              <input
                className="border-border bg-default mt-2 w-full rounded border px-2 py-1.5 text-sm"
                type="text"
                value={baseURL}
                aria-label={t('adminProfilesBaseUrl')}
                aria-invalid={Boolean(baseURLError)}
                aria-describedby={baseURLError ? baseURLIssueId : undefined}
                dir="ltr"
                placeholder="http://localhost:1234/v1"
                onChange={(event) => handleBaseURLChange(event.target.value)}
                onBlur={handleBaseURLBlur}
              />
              {baseURLError && (
                <Text className="text-danger mt-2">
                  <span id={baseURLIssueId}>{t(baseURLError)}</span>
                </Text>
              )}

              <HorizontalSeparator classes="my-4" />

              <Subtitle>{t('assistantConnectAuth')}</Subtitle>
              <Text>{t('assistantConnectAuthHelp')}</Text>
              <select
                className="border-border bg-default mt-2 rounded border px-2 py-1.5 text-sm"
                value={authMode}
                aria-label={t('assistantConnectAuth')}
                onChange={(event) => handleAuthModeChange(event.target.value as 'api-key' | 'subscription')}
              >
                <option value="api-key">{t('adminProfilesApiKey')}</option>
                <option value="subscription">{t('adminProfilesSubscriptionLabel')}</option>
              </select>

              <HorizontalSeparator classes="my-4" />

              {authMode === 'api-key' ? (
                <>
                  <Subtitle>{t('adminProfilesApiKey')}</Subtitle>
                  <Text>{t('assistantConnectKeyHelp')}</Text>
                  <input
                    className="border-border bg-default mt-2 w-full rounded border px-2 py-1.5 text-sm"
                    type="password"
                    value={apiKey}
                    aria-label={t('adminProfilesApiKey')}
                    placeholder={t('assistantConnectLocalEmpty')}
                    onChange={(event) => handleApiKeyChange(event.target.value)}
                  />
                </>
              ) : (
                <>
                  <Subtitle>{t('assistantConnectToken')}</Subtitle>
                  <Text>{t('assistantConnectTokenHelp')}</Text>
                  <input
                    className="border-border bg-default mt-2 w-full rounded border px-2 py-1.5 text-sm"
                    type="password"
                    value={subscriptionToken}
                    aria-label={t('assistantConnectToken')}
                    placeholder={t('assistantConnectToken')}
                    onChange={(event) => handleSubscriptionTokenChange(event.target.value)}
                  />

                  <HorizontalSeparator classes="my-4" />

                  <Subtitle>{t('assistantConnectHeaders')}</Subtitle>
                  <Text>{t('assistantConnectHeadersHelp', { example: 'OpenAI-Beta: responses=v1' })}</Text>
                  <input
                    className="border-border bg-default mt-2 w-full rounded border px-2 py-1.5 text-sm"
                    type="text"
                    value={extraHeaders}
                    dir="ltr"
                    aria-label={t('assistantConnectHeaders')}
                    placeholder='{"ChatGPT-Account-Id":"acct_…"}'
                    onChange={(event) => handleExtraHeadersChange(event.target.value)}
                  />
                </>
              )}

              <HorizontalSeparator classes="my-4" />

              <Subtitle>{t('adminProfilesModel')}</Subtitle>
              <Text>{t('assistantEndpointModelHelp')}</Text>
              <div className="mt-2 flex items-center gap-2">
                <input
                  className="border-border bg-default w-full rounded border px-2 py-1.5 text-sm"
                  type="text"
                  value={model}
                  placeholder={t('adminProfilesModelId')}
                  aria-label={t('adminProfilesModelId')}
                  dir="auto"
                  onChange={(event) => handleModelChange(event.target.value)}
                />
                <Button
                  loading={fetchingModels}
                  label={fetchingModels ? t('common:loading') : t('adminProfilesFetchModels')}
                  onClick={() => void handleFetchModels()}
                  disabled={!baseURL || fetchingModels}
                />
              </div>
              <label className="mt-2 flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={imageCapability === imageCapabilityValue && !!model.trim() && !!baseURL.trim()}
                  disabled={!model.trim() || !baseURL.trim() || authMode === 'subscription'}
                  onChange={(event) => {
                    const value = event.target.checked ? imageCapabilityValue : ''
                    setImageCapability(value)
                    void application.setPreference(PrefKey.AssistantImageInputCapability, value)
                  }}
                />
                {t('adminProfilesImageInput')}
              </label>
              <Text className="text-passive-1 mt-1 text-xs">{t('assistantEndpointImageHelp')}</Text>
              {modelsError && (
                <Text className="text-danger mt-2">
                  <span role="status">{describeDirectModelIssue(modelsError, (key, values) => t(key, values))}</span>
                </Text>
              )}
              {availableModels.length > 0 && (
                <select
                  className="border-border bg-default mt-2 w-full rounded border px-2 py-1.5 text-sm"
                  value={availableModels.includes(model) ? model : ''}
                  aria-label={t('assistantEndpointSelectModel')}
                  onChange={(event) => handleModelChange(event.target.value)}
                >
                  <option value="" disabled>
                    {t('assistantEndpointSelectModel')}
                  </option>
                  {availableModels.map((id) => (
                    <option key={id} value={id}>
                      {id}
                    </option>
                  ))}
                </select>
              )}

              <HorizontalSeparator classes="my-4" />

              {/*
                Remaining provider credit. Direct mode already sends this key to
                this endpoint on every turn, so asking the same host for a balance
                exposes nothing new and never involves the server. Shown for every
                endpoint, so the majority that publish nothing read as deliberate.
              */}
              <Subtitle>{creditCopy('adminProfilesCredit')}</Subtitle>
              <Text>{creditCopy('adminProfilesDirectCreditsHelp')}</Text>
              <div className="mt-2 flex items-center gap-2">
                {directCreditsSupported && (
                  <Button
                    label={
                      checkingCredits
                        ? creditCopy('adminProfilesCheckingCredits', { provider: directCreditsProvider })
                        : creditCopy('adminProfilesCheckCredits')
                    }
                    onClick={() => void handleCheckCredits()}
                    disabled={checkingCredits}
                  />
                )}
                {/* Text forwards only children/className, so the test hook lives on a wrapper. */}
                <div data-test-id="direct-credits-status">
                  <Text className="text-passive-1 text-xs">
                    {!directCreditsSupported
                      ? describeCreditsResult(
                          { status: 'unsupported', provider: directCreditsProvider },
                          undefined,
                          creditPresentation,
                        )
                      : checkingCredits
                        ? creditCopy('adminProfilesCheckingCredits', { provider: directCreditsProvider })
                        : directCredits
                          ? describeCreditsResult(directCredits, undefined, creditPresentation)
                          : creditCopy('adminProfilesCreditNotChecked')}
                  </Text>
                </div>
              </div>
            </PreferencesSegment>
          </PreferencesGroup>
        )}

        {application.hasAccount?.() && (
          <PersonalSubscription
            key={assistantAccountScope}
            application={application}
            active={personalActive}
            onUse={async (enabled) => {
              setPersonalEnabled(enabled)
              if (enabled) await useAutomaticServerProxy()
            }}
          />
        )}
        {connectionMode === 'proxy' && !personalActive && (
          <ServerManagedAssistantConfiguration config={config} loadError={loadError} />
        )}

        {application.featuresController.isAdminUser() && (
          <SubscriptionPairing
            application={application}
            onUseServerProxy={() => {
              if (personalEnabled) {
                setPersonalEnabled(false)
                void application.setPreference(PrefKey.AssistantPersonalChatGPT, {
                  ...personalPreferences(application),
                  enabled: false,
                })
              }
              useAutomaticServerProxy()
            }}
          />
        )}
      </TabPanel>

      <TabPanel state={tabState} id="behavior">
        <AssistantBehaviorSettings
          application={application}
          permissionMode={toolPermissionMode}
          changePermission={handleToolPermissionModeChange}
          aiSearch={aiSearch}
          changeAiSearch={handleAiSearchToggle}
          contextualSearch={contextualSearch}
          changeContextualSearch={handleContextualSearchToggle}
        />
        <AgentRuntimeSettings
          key={assistantAccountScope ?? 'unavailable'}
          accountScope={assistantAccountScope}
          serverProxy={connectionMode === 'proxy'}
        />
      </TabPanel>

      <TabPanel state={tabState} id="search">
        <PreferencesGroup>
          <PreferencesSegment>
            <Title>{t('assistantInternetTitle')}</Title>
            <div className="flex items-center justify-between gap-4">
              <Text>{t('assistantInternetHelp')}</Text>
              <Switch
                aria-label={t('assistantInternetTitle')}
                checked={internetAccess}
                onChange={(enabled) => {
                  setInternetAccess(enabled)
                  void application.setPreference(PrefKey.AssistantInternetAccessEnabled, enabled)
                }}
              />
            </div>
            <AssistantWebAccessSetting
              value={webAccessMode}
              disabled={!internetAccess || webAccessSaving}
              onChange={(mode) => {
                setWebAccessSaving(true)
                setWebAccessError(false)
                void application
                  .setPreference(ASSISTANT_WEB_ACCESS_MODE_PREF_KEY, mode)
                  .then(() => {
                    setWebAccessMode(getAssistantWebAccessMode(application))
                  })
                  .catch(() => setWebAccessError(true))
                  .finally(() => setWebAccessSaving(false))
              }}
            />
            {webAccessError && (
              <p role="alert" className="text-danger mt-1 text-xs">
                {t('assistantWebSaveError')}
              </p>
            )}
            <DeepResearchLimitsSetting />
            <TelegramBridgeSetting application={application} />
            <Text className="text-passive-1 mt-2">{t('assistantInternetOffHelp')}</Text>
          </PreferencesSegment>
          <PreferencesSegment>
            <Title>{t('common:search')}</Title>
            <Text>{t('assistantIndexHelp')}</Text>
            {serverSearchIndexDefault !== undefined && (
              <Text className="text-passive-1 mt-2">
                {t('assistantIndexDefault', {
                  status: t(serverSearchIndexDefault ? 'common:enabled' : 'common:disabled'),
                })}
              </Text>
            )}

            <HorizontalSeparator classes="my-4" />

            <div className="flex items-center justify-between">
              <div className="me-4 flex flex-col">
                <Subtitle>{t('assistantIndexToggle')}</Subtitle>
                <Text>{t('assistantIndexToggleHelp')}</Text>
              </div>
              <Switch
                aria-label={t('assistantIndexToggle')}
                checked={searchIndexEnabled}
                onChange={handleSearchIndexToggle}
              />
            </div>

            {searchIndexEnabled && (
              <>
                <HorizontalSeparator classes="my-4" />

                <Subtitle>{t('assistantIndexMin')}</Subtitle>
                <Text>{t('assistantIndexMinHelp')}</Text>
                <input
                  className="border-border bg-default mt-2 w-24 rounded border px-2 py-1.5 text-sm"
                  type="number"
                  min={1}
                  aria-label={t('assistantIndexMin')}
                  value={searchMinQueryLength}
                  onChange={(event) => handleSearchMinQueryLengthChange(Number(event.target.value))}
                />

                <HorizontalSeparator classes="my-4" />

                <Subtitle>{t('assistantIndexCache')}</Subtitle>
                <Text>{t('assistantIndexCacheHelp')}</Text>
                <input
                  className="border-border bg-default mt-2 w-24 rounded border px-2 py-1.5 text-sm"
                  type="number"
                  min={1}
                  aria-label={t('assistantIndexCache')}
                  value={searchCacheSize}
                  onChange={(event) => handleSearchCacheSizeChange(Number(event.target.value))}
                />
              </>
            )}
          </PreferencesSegment>
        </PreferencesGroup>
      </TabPanel>

      <TabPanel state={tabState} id="voice">
        <NarrationSettings application={application} />

        <PreferencesGroup>
          <PreferencesSegment>
            <Title>{t('assistantVoiceRecording')}</Title>
            <Text>{t('assistantVoiceRecordingHelp')}</Text>

            <div className="border-warning bg-warning-faded mt-4 rounded border border-solid p-3">
              <Subtitle className="text-warning">{t('assistantVoiceAudioPrivacy')}</Subtitle>
              <Text className="mt-1">{t('assistantVoiceAudioPrivacyHelp')}</Text>
            </div>

            <Text className="text-passive-1 mt-3">
              {sttAvailability.modelAvailable
                ? t('assistantVoiceTranscriptionAvailable')
                : t('assistantVoiceTranscriptionUnavailable')}
            </Text>

            <HorizontalSeparator classes="my-4" />

            <SttModelSettings
              application={application}
              model={dictation.sttModel}
              onChange={(value) => updateDictation({ sttModel: value })}
            />

            <HorizontalSeparator classes="my-4" />

            <Subtitle>{t('assistantVoiceSpokenLanguage')}</Subtitle>
            <Text>{t('assistantVoiceSpokenLanguageHelp')}</Text>
            <input
              aria-label={t('assistantVoiceSpokenLanguage')}
              className="border-border bg-default mt-2 w-full rounded border px-2 py-1.5 text-sm"
              type="text"
              value={dictation.language}
              placeholder={t('assistantVoiceAutoDetect')}
              onChange={(event) => updateDictation({ language: event.target.value })}
            />

            <HorizontalSeparator classes="my-4" />

            <div className="flex items-center justify-between">
              <div className="me-4 flex flex-col">
                <Subtitle>{t('assistantVoiceDictation')}</Subtitle>
                <Text>{t('assistantVoiceDictationHelp')}</Text>
                {!speechRecognitionSupported && (
                  <Text className="text-warning mt-1">{t('assistantVoiceDictationUnsupported')}</Text>
                )}
              </div>
              <Switch
                aria-label={t('assistantVoiceDictation')}
                checked={dictation.dictationEnabled}
                onChange={(value) => updateDictation({ dictationEnabled: value })}
              />
            </div>
          </PreferencesSegment>
        </PreferencesGroup>
      </TabPanel>

      <TabPanel state={tabState} id="model">
        <PreferencesGroup>
          <PreferencesSegment>
            <Title>{t('assistantModelOutput')}</Title>
            <Text>{t('assistantModelOutputHelp')}</Text>

            <HorizontalSeparator classes="my-4" />

            <Subtitle>{t('adminProfilesMaximumTokens')}</Subtitle>
            <Text>
              {connectionMode === 'proxy'
                ? t('assistantModelManaged')
                : t('assistantModelCap', { parameter: 'max_tokens', limit: MAX_TOKENS_MAX })}
            </Text>
            <input
              className="border-border bg-default mt-2 w-32 rounded border px-2 py-1.5 text-sm"
              type="number"
              min={0}
              max={MAX_TOKENS_MAX}
              aria-label={t('adminProfilesMaximumTokens')}
              value={sampling.maxTokens}
              disabled={connectionMode === 'proxy'}
              onChange={(event) => updateSampling({ maxTokens: clampMaxTokens(Number(event.target.value)) })}
            />
          </PreferencesSegment>
        </PreferencesGroup>

        <PreferencesGroup>
          <PreferencesSegment>
            <Title>{t('assistantModelPersona')}</Title>
            <Text>{t('assistantModelPersonaHelp')}</Text>
            <Text className="text-passive-1 mt-2">{t('assistantModelPersonaSafety')}</Text>

            <HorizontalSeparator classes="my-4" />

            <Subtitle>{t('assistantModelPresets')}</Subtitle>
            <div className="mt-2 flex flex-wrap gap-2">
              {PERSONA_PRESETS.map((preset) => (
                <Button
                  key={preset.labelKey}
                  label={t(preset.labelKey)}
                  onClick={() => updatePersona(t(preset.personaKey))}
                />
              ))}
              <Button label={t('common:clear')} onClick={() => updatePersona('')} />
            </div>

            <HorizontalSeparator classes="my-4" />

            <Subtitle>{t('assistantModelPersonaDescription')}</Subtitle>
            <Text>{t('assistantModelCharacters', { limit: PERSONA_MAX_LENGTH })}</Text>
            <textarea
              className="border-border bg-default mt-2 w-full resize-none rounded border px-2 py-1.5 text-sm"
              rows={4}
              maxLength={PERSONA_MAX_LENGTH}
              value={persona}
              aria-label={t('assistantModelPersonaDescription')}
              placeholder={t('assistantModelEngineerText')}
              onChange={(event) => updatePersona(event.target.value)}
            />
            <Text className="text-passive-1 mt-1">
              <bdi>{t('assistantModelCharacterCount', { used: persona.length, limit: PERSONA_MAX_LENGTH })}</bdi>
            </Text>

            <HorizontalSeparator classes="my-4" />

            <Subtitle>{t('assistantModelProfiles')}</Subtitle>
            <Text>{t('assistantModelProfilesHelp')}</Text>

            <div className="mt-2 flex items-center gap-2">
              <select
                className="border-border bg-default rounded border px-2 py-1.5 text-sm"
                value={personaProfiles.activeId}
                aria-label={t('assistantManagedProfile')}
                onChange={(event) => setActiveProfile(event.target.value)}
                disabled={personaProfiles.profiles.length === 0}
              >
                <option value="">{t('assistantModelGlobalPersona')}</option>
                {personaProfiles.profiles.map((profile) => (
                  <option key={profile.id} value={profile.id}>
                    {profile.name}
                  </option>
                ))}
              </select>
              <Button label={t('adminProfilesAddProfile')} onClick={addPersonaProfile} />
            </div>

            {activeProfile && (
              <div className="border-border mt-3 rounded border p-3">
                <div className="flex items-center justify-between gap-2">
                  <input
                    className="border-border bg-default w-full rounded border px-2 py-1 text-sm font-semibold"
                    type="text"
                    value={activeProfile.name}
                    maxLength={PROFILE_NAME_MAX_LENGTH}
                    aria-label={t('assistantModelProfileName')}
                    placeholder={t('assistantModelProfileName')}
                    onChange={(event) => updatePersonaProfile(activeProfile.id, { name: event.target.value })}
                  />
                  <Button label={t('common:remove')} onClick={() => removePersonaProfile(activeProfile.id)} />
                </div>

                <Text className="mt-3">{t('assistantModelCharacters', { limit: PERSONA_MAX_LENGTH })}</Text>
                <textarea
                  className="border-border bg-default mt-1 w-full resize-none rounded border px-2 py-1.5 text-sm"
                  rows={3}
                  maxLength={PERSONA_MAX_LENGTH}
                  value={activeProfile.persona}
                  aria-label={t('assistantModelPersonaDescription')}
                  placeholder={t('assistantModelEngineer')}
                  onChange={(event) => updatePersonaProfile(activeProfile.id, { persona: event.target.value })}
                />

                <div className="mt-3 flex flex-wrap gap-3">
                  <div className="flex flex-col">
                    <Text>{t('adminProfilesModelIdOptional')}</Text>
                    <input
                      className="border-border bg-default mt-1 rounded border px-2 py-1.5 text-sm"
                      type="text"
                      aria-label={t('adminProfilesModelIdOptional')}
                      value={activeProfile.model}
                      placeholder={t('assistantModelInherit')}
                      onChange={(event) => updatePersonaProfile(activeProfile.id, { model: event.target.value })}
                    />
                  </div>
                  <div className="flex flex-col">
                    <Text>{t('adminProfilesBaseUrlOptional')}</Text>
                    <input
                      className="border-border bg-default mt-1 rounded border px-2 py-1.5 text-sm"
                      type="text"
                      aria-label={t('adminProfilesBaseUrlOptional')}
                      dir="ltr"
                      value={activeProfile.baseURL}
                      placeholder={t('assistantModelInherit')}
                      onChange={(event) => updatePersonaProfile(activeProfile.id, { baseURL: event.target.value })}
                    />
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap gap-4">
                  <div className="flex flex-col">
                    <div className="flex items-center justify-between gap-2">
                      <Text>
                        {t('editor:assistantTemperature')}{' '}
                        {activeProfile.useServerTemperature
                          ? t('editor:assistantProviderDefault')
                          : samplingNumber.format(activeProfile.temperature)}
                      </Text>
                      <Switch
                        aria-label={t('editor:assistantUseProviderDefault') + ' — ' + t('adminProfilesTemperature')}
                        checked={activeProfile.useServerTemperature}
                        onChange={(value) => updatePersonaProfile(activeProfile.id, { useServerTemperature: value })}
                      />
                    </div>
                    <input
                      type="range"
                      min={TEMPERATURE_MIN}
                      max={TEMPERATURE_MAX}
                      step={0.05}
                      aria-label={t('adminProfilesTemperature')}
                      aria-valuetext={
                        activeProfile.useServerTemperature
                          ? t('editor:assistantProviderDefault')
                          : samplingNumber.format(activeProfile.temperature)
                      }
                      value={activeProfile.temperature}
                      disabled={activeProfile.useServerTemperature}
                      onChange={(event) =>
                        updatePersonaProfile(activeProfile.id, {
                          temperature: clampTemperature(Number(event.target.value)),
                        })
                      }
                    />
                  </div>
                  <div className="flex flex-col">
                    <div className="flex items-center justify-between gap-2">
                      <Text>
                        {t('editor:assistantTopP')}{' '}
                        {activeProfile.useServerTopP
                          ? t('editor:assistantProviderDefault')
                          : samplingNumber.format(activeProfile.topP)}
                      </Text>
                      <Switch
                        aria-label={t('editor:assistantUseProviderDefault') + ' — ' + t('editor:assistantTopP')}
                        checked={activeProfile.useServerTopP}
                        onChange={(value) => updatePersonaProfile(activeProfile.id, { useServerTopP: value })}
                      />
                    </div>
                    <input
                      type="range"
                      min={TOP_P_MIN}
                      max={TOP_P_MAX}
                      step={0.05}
                      aria-label={t('editor:assistantTopP')}
                      aria-valuetext={
                        activeProfile.useServerTopP
                          ? t('editor:assistantProviderDefault')
                          : samplingNumber.format(activeProfile.topP)
                      }
                      value={activeProfile.topP}
                      disabled={activeProfile.useServerTopP}
                      onChange={(event) =>
                        updatePersonaProfile(activeProfile.id, { topP: clampTopP(Number(event.target.value)) })
                      }
                    />
                  </div>
                  <div className="flex flex-col">
                    <Text>{t('assistantModelMaxUnset')}</Text>
                    <input
                      className="border-border bg-default mt-1 w-32 rounded border px-2 py-1.5 text-sm"
                      type="number"
                      min={0}
                      max={MAX_TOKENS_MAX}
                      aria-label={t('assistantModelMaxUnset')}
                      value={activeProfile.maxTokens}
                      onChange={(event) =>
                        updatePersonaProfile(activeProfile.id, {
                          maxTokens: clampMaxTokens(Number(event.target.value)),
                        })
                      }
                    />
                  </div>
                </div>
              </div>
            )}
          </PreferencesSegment>
        </PreferencesGroup>
      </TabPanel>

      <TabPanel state={tabState} id="actions">
        <PreferencesGroup>
          <PreferencesSegment>
            <Subtitle>{t('assistantActionsTitle')}</Subtitle>
            <Text>{t('assistantActionsHelp')}</Text>
            {selectionActions.map((action) => {
              const { label, prompt } = presentSelectionAction(action, (key, values) => t(key, values))
              return (
                <div key={action.id} className="mt-3">
                  <div className="flex items-center justify-between gap-2">
                    {action.custom ? (
                      <input
                        className="border-border bg-default w-full rounded border px-2 py-1 text-sm font-semibold"
                        type="text"
                        value={action.label}
                        aria-label={t('assistantActionLabel')}
                        placeholder={t('assistantActionLabel')}
                        onChange={(event) => updateSelectionAction(action.id, { label: event.target.value })}
                      />
                    ) : (
                      <span className="text-sm font-semibold">{label}</span>
                    )}
                    <div className="flex shrink-0 items-center gap-2">
                      <Switch
                        aria-label={label}
                        checked={action.enabled}
                        onChange={(value) => updateSelectionAction(action.id, { enabled: value })}
                      />
                      {action.custom && (
                        <Button label={t('common:remove')} onClick={() => removeSelectionAction(action.id)} />
                      )}
                    </div>
                  </div>
                  {!action.freeform && action.enabled && (
                    <>
                      <textarea
                        className="border-border bg-default mt-1 w-full resize-none rounded border px-2 py-1 text-sm"
                        rows={2}
                        aria-label={t('assistantActionInstruction', { action: label })}
                        value={prompt}
                        placeholder={action.custom ? t('assistantActionInstruction', { action: label }) : undefined}
                        onChange={(event) => updateSelectionAction(action.id, { prompt: event.target.value })}
                      />
                      {action.needsLanguage && (
                        <Text className="text-passive-1 mt-1">
                          {t('assistantActionLanguage', { token: LANGUAGE_PLACEHOLDER })}
                        </Text>
                      )}
                    </>
                  )}
                </div>
              )
            })}

            <HorizontalSeparator classes="my-4" />

            <Button label={t('assistantActionAdd')} onClick={addCustomSelectionAction} />
            <Text className="text-passive-1 mt-2">
              {t('assistantActionCustomHelp', { token: LANGUAGE_PLACEHOLDER })}
            </Text>
          </PreferencesSegment>
        </PreferencesGroup>
      </TabPanel>
    </PreferencesPane>
  )
}

export default observer(Assistant)
