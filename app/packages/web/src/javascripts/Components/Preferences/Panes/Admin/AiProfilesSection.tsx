import SubscriptionModelPicker from './SubscriptionModelPicker'
import ProfileTable from './ProfileTable'
import { currentAdminProfileCopy, useAdminProfileCopy } from '@/Internationalization/useAdminProfileCopy'
import { FunctionComponent, useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { WebApplication } from '@/Application/WebApplication'
import { Subtitle, Text } from '@/Components/Preferences/PreferencesComponents/Content'
import Button from '@/Components/Button/Button'
import DecoratedInput from '@/Components/Input/DecoratedInput'
import { ToastType } from '@standardrednotes/toast'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'
import {
  AiProfilePayload,
  buildProfilesUpdate,
  emptyProfileRow,
  MaskedAiProfile,
  maskedProfileToRow,
  PROFILE_PROVIDER_OPTIONS,
  ProfileRow,
  profileSummary,
  providerLabel,
  providerOption,
  validateProfileRows,
} from './aiProfiles'
import { AdminBackendProfileView } from './adminHelpers'
import { backendOptionLabel } from './aiBackendProfiles'
import {
  asCreditsResult,
  CreditsProviderKind,
  CreditsResult,
  creditsProviderLabel,
  describeCreditsResult,
  supportsCreditsLookup,
} from '@/Assistant/providerCredits'

type Props = {
  application: WebApplication
  profiles: MaskedAiProfile[]
  defaultProfileId: string | null
  /** Standard Red Notes: backend profiles a profile may reference by id. */
  backendProfiles: AdminBackendProfileView[]
  busy: boolean
  /** Persist the whole profiles list + default via the server-settings PUT. */
  onSave: (update: { profiles: AiProfilePayload[]; defaultProfileId: string | null }) => Promise<boolean>
}

/** Stable signature of the server view so local rows reset only on real changes. */
const viewSignature = (profiles: MaskedAiProfile[], defaultProfileId: string | null): string =>
  JSON.stringify({ profiles, defaultProfileId })

/**
 * Standard Red Notes: MULTIPLE named assistant profiles — add / edit / delete,
 * a default selector, per-profile enable toggle, provider dropdown, base URL,
 * model (with server-side "fetch models" discovery for saved profiles), and a
 * write-only API key for API-key providers. Subscription profiles use only the
 * encrypted pairing store; legacy plaintext tokens are visibly ignored and
 * cleared on save.
 */
const AiProfilesSection: FunctionComponent<Props> = ({
  application,
  profiles,
  defaultProfileId,
  backendProfiles,
  busy,
  onSave,
}) => {
  const copy = useAdminProfileCopy()
  const { i18n, t } = useTranslation()
  const creditPresentation = { copy, locale: i18n.resolvedLanguage ?? i18n.language }
  const signature = useMemo(() => viewSignature(profiles, defaultProfileId), [profiles, defaultProfileId])
  const [rows, setRows] = useState<ProfileRow[]>(() => profiles.map(maskedProfileToRow))
  const [defaultId, setDefaultId] = useState<string | null>(defaultProfileId)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [dirty, setDirty] = useState(false)
  const [savingModelsFor, setSavingModelsFor] = useState<string | null>(null)
  // Remaining-credit lookups, keyed by profile id. On demand only: never on a
  // timer, never at startup, and not even when the pane opens — a provider being
  // slow or unreachable must not delay this pane.
  const [creditsByProfile, setCreditsByProfile] = useState<Record<string, CreditsResult>>({})
  const [checkingCreditsFor, setCheckingCreditsFor] = useState<string | null>(null)
  const migrationNeeded = rows.some((row) => row.legacyInlineCredentialIgnored)

  // Re-sync from the server view whenever it actually changes (after a save /
  // reload). Local unsaved edits are intentionally reset at that point.
  useEffect(() => {
    setRows(profiles.map(maskedProfileToRow))
    setDefaultId(defaultProfileId)
    setDirty(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature])

  const savedIds = useMemo(() => new Set(profiles.map((profile) => profile.id)), [profiles])

  const mutateRow = useCallback((id: string, patch: Partial<ProfileRow>) => {
    setRows((current) =>
      current.map((row) => {
        return row.id === id
          ? {
              ...row,
              ...patch,
              ...(['model', 'provider', 'baseUrl', 'backendProfileId'].some(
                (key) => key in patch && patch[key as keyof ProfileRow] !== row[key as keyof ProfileRow],
              )
                ? { supportsImageInputs: false, contextWindowTokens: '' }
                : {}),
            }
          : row
      }),
    )
    setDirty(true)
  }, [])

  const addProfile = useCallback(() => {
    const row = emptyProfileRow()
    setRows((current) => [...current, row])
    setSelectedId(row.id)
    setDefaultId((current) => current ?? row.id)
    setDirty(true)
  }, [])

  const deleteProfile = useCallback((id: string) => {
    setSelectedId(null)
    setRows((current) => current.filter((row) => row.id !== id))
    setDefaultId((current) => (current === id ? null : current))
    setDirty(true)
  }, [])

  const fetchModels = useCallback(
    async (row: ProfileRow) => {
      if (!savedIds.has(row.id)) {
        addLocalizedToast({ type: ToastType.Regular }, () => ({
          message: currentAdminProfileCopy('adminProfilesSaveBeforeFetch'),
        }))
        return
      }
      setSavingModelsFor(row.id)
      try {
        const { ok, data } = await application.serverGetJsonRequest<{
          models?: string[]
          error?: { message?: string }
        }>(`/v1/assistant/models?profileId=${encodeURIComponent(row.id)}`)
        if (!ok || !data?.models || data.models.length === 0) {
          addLocalizedToast({ type: ToastType.Regular }, () => ({
            message: currentAdminProfileCopy('adminProfilesFetchNoModels'),
          }))
          return
        }
        mutateRow(row.id, { models: data.models, model: row.model || data.models[0] })
        const count = data.models.length
        addLocalizedToast({ type: ToastType.Success }, () => ({
          message: currentAdminProfileCopy('adminProfilesModelsFound', { count }),
        }))
      } catch {
        addLocalizedToast({ type: ToastType.Error }, () => ({
          message: currentAdminProfileCopy('adminProfilesFetchFailed'),
        }))
      } finally {
        setSavingModelsFor(null)
      }
    },
    [application, savedIds, mutateRow],
  )

  /**
   * Reads the remaining credit for one saved profile from the admin-gated
   * server endpoint. The key stays server-held; only the normalized result
   * comes back. Never throws — every outcome becomes a rendered state.
   */
  const checkCredits = useCallback(
    async (row: ProfileRow, provider: string) => {
      setCheckingCreditsFor(row.id)
      try {
        const { ok, status, data } = await application.serverGetJsonRequest<unknown>(
          `/v1/assistant/credits?profileId=${encodeURIComponent(row.id)}`,
        )
        const result = ok ? asCreditsResult(data) : null
        setCreditsByProfile((current) => ({
          ...current,
          [row.id]: result ?? {
            status: 'unavailable',
            provider,
            reason: status === 403 ? 'unauthorized' : 'unreadable',
          },
        }))
      } catch {
        setCreditsByProfile((current) => ({
          ...current,
          [row.id]: { status: 'unavailable', provider, reason: 'network' },
        }))
      } finally {
        setCheckingCreditsFor(null)
      }
    },
    [application],
  )

  const handleSave = useCallback(async () => {
    const validate = () => validateProfileRows(rows, defaultId, backendProfiles, currentAdminProfileCopy)
    const validation = validate()
    if (!validation.ok) {
      addLocalizedToast({ type: ToastType.Error }, () => {
        const result = validate()
        return { message: result.ok ? validation.error : result.error }
      })
      return
    }
    const update = buildProfilesUpdate(rows, defaultId)
    // The parent's save() reports success/failure toasts; we only surface local
    // validation errors here to avoid double toasts.
    await onSave(update)
  }, [rows, defaultId, backendProfiles, onSave])

  const datalistId = 'ai-profile-models'

  return (
    <ProfileTable
      title={copy('adminProfilesProfiles')}
      description={copy('adminProfilesProfilesDescription')}
      empty={copy('adminProfilesProfilesEmpty')}
      rows={rows}
      selectedId={selectedId}
      onSelect={setSelectedId}
      addActions={<Button label={copy('adminProfilesAddProfile')} onClick={addProfile} disabled={busy} />}
      saveAction={
        <Button
          label={busy ? copy('adminProfilesSaving') : copy('adminProfilesSaveProfiles')}
          primary
          onClick={() => void handleSave()}
          disabled={busy || (!dirty && !migrationNeeded)}
        />
      }
      summarize={(row) => {
        const backend = backendProfiles.find((item) => item.id === row.backendProfileId)
        return {
          name: row.name.trim() || copy('adminProfilesUntitledProfile'),
          provider: providerLabel(
            backend?.type === 'subscription' ? 'codex-subscription' : (backend?.provider ?? row.provider),
            copy,
          ),
          model: row.model.trim() || backend?.model || '',
          details: [
            ...(row.id === defaultId ? [copy('adminProfilesDefault')] : []),
            row.enabled ? copy('common:enabled') : t('common:disabled', { defaultValue: 'Disabled' }),
            ...(backend ? [backend.name] : []),
            ...(row.legacyInlineCredentialIgnored ? [copy('adminProfilesLegacyCredential')] : []),
          ],
        }
      }}
    >
      {(row) => {
        const option = providerOption(row.provider)
        const isSaved = savedIds.has(row.id)
        const selectedBackend = backendProfiles.find((backend) => backend.id === row.backendProfileId)
        const subscriptionId =
          selectedBackend?.type === 'subscription'
            ? (selectedBackend.subscriptionId ?? 'default')
            : !row.backendProfileId && row.provider === 'codex-subscription'
              ? 'default'
              : undefined
        const hasEffectiveModel = row.model.trim() !== '' || Boolean(selectedBackend?.model?.trim())
        const usesBackend = row.backendProfileId !== ''
        // A referenced backend owns the provider and base URL, so the credit
        // capability follows the backend rather than the profile's own fields.
        const creditsKind: CreditsProviderKind = usesBackend
          ? ((selectedBackend?.provider ?? row.provider) as CreditsProviderKind)
          : row.provider
        const creditsBaseUrl = usesBackend ? (selectedBackend?.baseUrl ?? '') : row.baseUrl
        const creditsProvider = creditsProviderLabel(creditsKind, creditsBaseUrl)
        const creditsSupported = supportsCreditsLookup(creditsKind, creditsBaseUrl)
        const creditsResult = creditsByProfile[row.id]
        return (
          <div key={row.id} className="border-border mt-3 rounded border p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <input
                  type="radio"
                  name="default-profile"
                  checked={defaultId === row.id}
                  onChange={() => {
                    setDefaultId(row.id)
                    setDirty(true)
                  }}
                  title={copy('adminProfilesMakeDefault')}
                  data-localize-tooltip=""
                />
                <Subtitle>{row.name.trim() === '' ? copy('adminProfilesUntitledProfile') : row.name}</Subtitle>
                {defaultId === row.id && (
                  <span className="bg-info text-info-contrast rounded px-2 py-0.5 text-xs font-bold">
                    {copy('adminProfilesDefault')}
                  </span>
                )}
                {row.keyConfigured && (
                  <span className="bg-success text-success-contrast rounded px-2 py-0.5 text-xs font-bold">
                    {copy('adminProfilesKeySet')}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <label className="flex items-center gap-1 text-sm">
                  <input
                    type="checkbox"
                    checked={row.enabled}
                    onChange={(event) => mutateRow(row.id, { enabled: event.target.checked })}
                  />
                  {copy('common:enabled')}
                </label>
                <Button
                  label={copy('common:delete')}
                  colorStyle="danger"
                  onClick={() => deleteProfile(row.id)}
                  disabled={busy}
                />
              </div>
            </div>

            <Text className="text-passive-1 mt-1 text-xs">{profileSummary(row, copy)}</Text>

            <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
              <div>
                <label className="text-sm font-semibold">{copy('adminProfilesName')}</label>
                <DecoratedInput
                  className={{ container: 'mt-1' }}
                  placeholder={copy('adminProfilesProfileNameExample')}
                  value={row.name}
                  onChange={(value) => mutateRow(row.id, { name: value })}
                  disabled={busy}
                />
              </div>
              <div>
                <label className="text-sm font-semibold">{copy('adminProfilesProvider')}</label>
                <select
                  className="border-border bg-default text-foreground mt-1 w-full rounded border px-2 py-1.5"
                  value={row.provider}
                  onChange={(event) => {
                    const provider = event.target.value as ProfileRow['provider']
                    mutateRow(row.id, {
                      provider,
                      models: [],
                      ...(provider === 'codex-subscription' ? { newKey: '', clearKey: false } : {}),
                    })
                  }}
                  disabled={busy || usesBackend}
                >
                  {PROFILE_PROVIDER_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {providerLabel(opt.value, copy)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-sm font-semibold">{copy('adminProfilesBackend')}</label>
                <select
                  className="border-border bg-default text-foreground mt-1 w-full rounded border px-2 py-1.5"
                  value={row.backendProfileId}
                  onChange={(event) => mutateRow(row.id, { backendProfileId: event.target.value })}
                  disabled={busy}
                >
                  <option value="">{copy('adminProfilesEmbedded')}</option>
                  {backendProfiles.map((backend) => (
                    <option key={backend.id} value={backend.id}>
                      {backendOptionLabel(backend, copy)}
                    </option>
                  ))}
                </select>
                {row.backendProfileId !== '' && (
                  <Text className="text-passive-1 mt-1 text-xs">{copy('adminProfilesBackendHelp')}</Text>
                )}
              </div>

              {option.supportsBaseUrl && (
                <div>
                  <label className="text-sm font-semibold">{copy('adminProfilesBaseUrl')}</label>
                  <DecoratedInput
                    className={{ container: 'mt-1' }}
                    placeholder={option.baseUrlPlaceholder ?? 'https://…'}
                    value={row.baseUrl}
                    onChange={(value) => mutateRow(row.id, { baseUrl: value })}
                    disabled={busy || usesBackend}
                  />
                </div>
              )}

              <div>
                <label className="text-sm font-semibold">{copy('adminProfilesModel')}</label>
                {subscriptionId !== undefined ? (
                  <SubscriptionModelPicker
                    application={application}
                    subscriptionId={subscriptionId}
                    label={copy('adminProfilesModel')}
                    placeholder={
                      selectedBackend?.model
                        ? copy('adminProfilesBackendDefault', { model: selectedBackend.model })
                        : copy('adminProfilesModelId')
                    }
                    value={row.model}
                    onChange={(model) => mutateRow(row.id, { model })}
                    disabled={busy}
                  />
                ) : (
                  <>
                    <div className="mt-1 flex items-center gap-2">
                      <input
                        className="border-border bg-default text-text focus-visible:ring-info flex-1 rounded border px-2 py-1.5 text-sm focus:outline-none focus-visible:ring-2"
                        placeholder={
                          selectedBackend?.model
                            ? copy('adminProfilesBackendDefault', { model: selectedBackend.model })
                            : copy('adminProfilesModelId')
                        }
                        value={row.model}
                        onChange={(event) => mutateRow(row.id, { model: event.target.value })}
                        list={datalistId + '-' + row.id}
                        disabled={busy}
                      />
                      {option.supportsModelDiscovery && (
                        <Button
                          label={savingModelsFor === row.id ? '…' : copy('adminProfilesFetchModels')}
                          onClick={() => void fetchModels(row)}
                          disabled={busy || !isSaved}
                        />
                      )}
                    </div>
                    {row.models.length > 0 && (
                      <datalist id={datalistId + '-' + row.id}>
                        {row.models.map((model) => (
                          <option key={model} value={model} />
                        ))}
                      </datalist>
                    )}
                    {option.supportsModelDiscovery && !isSaved && (
                      <Text className="text-passive-1 mt-1 text-xs">{copy('adminProfilesModelSaveFirst')}</Text>
                    )}
                  </>
                )}
                {!hasEffectiveModel && row.enabled && (
                  <Text className="text-danger mt-1 text-xs">
                    {usesBackend ? copy('adminProfilesModelOrBackendRequired') : copy('adminProfilesModelRequired')}
                  </Text>
                )}
              </div>

              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={row.supportsImageInputs === true}
                  disabled={
                    busy ||
                    !hasEffectiveModel ||
                    !['openai-compatible', 'codex-subscription'].includes(selectedBackend?.provider ?? row.provider)
                  }
                  onChange={(event) => mutateRow(row.id, { supportsImageInputs: event.target.checked })}
                />
                {copy('adminProfilesImageInput')}
              </label>
              <Text className="text-passive-1 text-xs">{copy('adminProfilesImageInputHelp')}</Text>

              {row.provider === 'codex-subscription' ? (
                <div>
                  <label className="text-sm font-semibold">{copy(option.keyLabel)}</label>
                  <Text className="text-passive-1 mt-1 text-xs">{copy('adminProfilesPairSubscriptionHelp')}</Text>
                </div>
              ) : (
                <div>
                  <label className="text-sm font-semibold">{copy(option.keyLabel)}</label>
                  <div className="mt-1 flex items-center gap-2">
                    <DecoratedInput
                      className={{ container: 'flex-1' }}
                      type="password"
                      placeholder={
                        row.keyConfigured ? copy('adminProfilesKeyReplace') : copy('adminProfilesKeyWriteOnly')
                      }
                      value={row.newKey}
                      onChange={(value) => mutateRow(row.id, { newKey: value, clearKey: false })}
                      disabled={busy || usesBackend}
                    />
                    {row.keyConfigured && (
                      <Button
                        label={row.clearKey ? copy('adminProfilesKeyWillClear') : copy('adminProfilesKeyClear')}
                        colorStyle={row.clearKey ? 'danger' : 'default'}
                        onClick={() => mutateRow(row.id, { clearKey: !row.clearKey, newKey: '' })}
                        disabled={busy || usesBackend}
                      />
                    )}
                  </div>
                </div>
              )}

              {/*
                Remaining provider credit. Rendered for every profile — including
                the majority whose provider publishes nothing — so that the
                absence of a button reads as deliberate and names the provider,
                rather than looking like something silently broke.
              */}
              <div>
                <label className="text-sm font-semibold">{copy('adminProfilesCredit')}</label>
                <div className="mt-1 flex items-center gap-2">
                  {creditsSupported && (
                    <Button
                      label={checkingCreditsFor === row.id ? '…' : copy('adminProfilesCheckCredits')}
                      onClick={() => void checkCredits(row, creditsProvider)}
                      disabled={busy || !isSaved || checkingCreditsFor === row.id}
                    />
                  )}
                  {/* Text forwards only children/className, so the test hook lives on a wrapper. */}
                  <div data-test-id={`credits-status-${row.id}`}>
                    <Text className="text-passive-1 text-xs">
                      {!creditsSupported
                        ? describeCreditsResult(
                            { status: 'unsupported', provider: creditsProvider },
                            undefined,
                            creditPresentation,
                          )
                        : !isSaved
                          ? copy('adminProfilesCreditSaveFirst')
                          : checkingCreditsFor === row.id
                            ? copy('adminProfilesCheckingCredits', { provider: creditsProvider })
                            : creditsResult
                              ? describeCreditsResult(creditsResult, undefined, creditPresentation)
                              : copy('adminProfilesCreditNotChecked')}
                    </Text>
                  </div>
                </div>
              </div>
            </div>

            <details className="border-border bg-contrast mt-3 rounded border px-3 py-2">
              <summary className="cursor-pointer text-sm font-semibold select-none">
                {copy('adminProfilesGenerationAdvanced')}
              </summary>
              <Text className="text-passive-1 mt-2 text-xs">{copy('adminProfilesGenerationHelp')}</Text>
              <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-3">
                <div>
                  <label className="text-sm font-semibold">{copy('adminProfilesTemperature')}</label>
                  <input
                    className="border-border bg-default text-foreground mt-1 w-full rounded border px-2 py-1.5 text-sm"
                    type="number"
                    min="0"
                    max="2"
                    step="0.05"
                    placeholder={copy('adminProfilesServerDefaultValue', { value: '0.7' })}
                    value={row.temperature}
                    onChange={(event) => mutateRow(row.id, { temperature: event.target.value })}
                    disabled={busy}
                  />
                  <Text className="text-passive-1 mt-1 text-xs">{copy('adminProfilesTemperatureHelp')}</Text>
                </div>
                <div>
                  <label className="text-sm font-semibold">Top-p</label>
                  <input
                    className="border-border bg-default text-foreground mt-1 w-full rounded border px-2 py-1.5 text-sm"
                    type="number"
                    min="0"
                    max="1"
                    step="0.05"
                    placeholder={copy('adminProfilesServerDefaultValue', { value: '1' })}
                    value={row.topP}
                    onChange={(event) => mutateRow(row.id, { topP: event.target.value })}
                    disabled={busy}
                  />
                  <Text className="text-passive-1 mt-1 text-xs">{copy('adminProfilesTopPHelp')}</Text>
                </div>
                <div>
                  <label className="text-sm font-semibold">{copy('adminProfilesMaximumTokens')}</label>
                  <input
                    className="border-border bg-default text-foreground mt-1 w-full rounded border px-2 py-1.5 text-sm"
                    type="number"
                    min="1"
                    max="200000"
                    step="1"
                    placeholder={copy('adminProfilesServerDefaultValue', { value: '4096' })}
                    value={row.maxOutputTokens}
                    onChange={(event) => mutateRow(row.id, { maxOutputTokens: event.target.value })}
                    disabled={busy}
                  />
                  <Text className="text-passive-1 mt-1 text-xs">{copy('adminProfilesOutputTokensHelp')}</Text>
                </div>
                <div>
                  <label className="text-sm font-semibold">{copy('adminProfilesContextTokens')}</label>
                  <input
                    aria-label={copy('adminProfilesContextTokens')}
                    className="border-border bg-default text-foreground mt-1 w-full rounded border px-2 py-1.5 text-sm"
                    type="number"
                    min="1"
                    max="1000000000"
                    step="1"
                    placeholder={copy('adminProfilesUnknown')}
                    value={row.contextWindowTokens ?? ''}
                    onChange={(event) => mutateRow(row.id, { contextWindowTokens: event.target.value })}
                    disabled={busy}
                  />
                  <Text className="text-passive-1 mt-1 text-xs">{copy('adminProfilesContextTokensHelp')}</Text>
                </div>
              </div>
            </details>

            {row.legacyInlineCredentialIgnored && (
              <div className="border-danger bg-danger-faded mt-3 rounded border border-solid p-3">
                <Subtitle className="text-danger">{copy('adminProfilesLegacyCredential')}</Subtitle>
                <Text className="mt-1 text-xs">{copy('adminProfilesLegacyCredentialHelp')}</Text>
              </div>
            )}

            {option.notes && <Text className="text-passive-1 mt-2 text-xs">{copy(option.notes)}</Text>}
          </div>
        )
      }}
    </ProfileTable>
  )
}

export default AiProfilesSection
