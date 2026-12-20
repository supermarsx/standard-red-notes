import type { WebApplication } from '@/Application/WebApplication'
import SubscriptionModelPicker from './SubscriptionModelPicker'
import ProfileTable from './ProfileTable'
import { useAdminProfileCopy } from '@/Internationalization/useAdminProfileCopy'
import { defaultAdminProfileCopy } from '@/Internationalization/adminProfileCopy'
import i18n from '@/Internationalization/i18n'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'
import { FunctionComponent, useCallback, useEffect, useMemo, useState } from 'react'

import { Subtitle, Text } from '@/Components/Preferences/PreferencesComponents/Content'
import Button from '@/Components/Button/Button'
import DecoratedInput from '@/Components/Input/DecoratedInput'
import { ToastType } from '@standardrednotes/toast'
import { AdminBackendProfileView } from './adminHelpers'
import { providerLabel } from './aiProfiles'
import {
  BACKEND_PROVIDER_OPTIONS,
  BackendProfilePayload,
  BackendProfileRow,
  backendProviderSupportsBaseUrl,
  backendUsesOpenAiWireProtocol,
  buildBackendProfilesUpdate,
  emptyBackendRow,
  maskedBackendToRow,
  validateBackendRows,
} from './aiBackendProfiles'

type Props = {
  application: WebApplication
  backendProfiles: AdminBackendProfileView[]
  busy: boolean
  onSave: (update: { backendProfiles: BackendProfilePayload[] }) => Promise<boolean>
}

const signatureOf = (backends: AdminBackendProfileView[]): string => JSON.stringify(backends)

/**
 * Standard Red Notes: DECOUPLED backend (provider/connection) profiles — add /
 * edit / delete reusable connections that assistant profiles reference by id.
 * An api-key backend carries a provider + base URL + model + write-only key; a
 * subscription backend names a paired ChatGPT/Codex subscription id. Secrets are
 * never prefilled (the server reports only a "configured" boolean).
 */
const BackendProfilesSection: FunctionComponent<Props> = ({ application, backendProfiles, busy, onSave }) => {
  const copy = useAdminProfileCopy()
  const signature = useMemo(() => signatureOf(backendProfiles), [backendProfiles])
  const [rows, setRows] = useState<BackendProfileRow[]>(() => backendProfiles.map(maskedBackendToRow))
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [dirty, setDirty] = useState(false)

  useEffect(() => {
    setRows(backendProfiles.map(maskedBackendToRow))
    setDirty(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature])

  const mutateRow = useCallback((id: string, patch: Partial<BackendProfileRow>) => {
    setRows((current) => current.map((row) => (row.id === id ? { ...row, ...patch } : row)))
    setDirty(true)
  }, [])

  const addBackend = useCallback((type: 'api-key' | 'subscription') => {
    const row = emptyBackendRow(type)
    setRows((current) => [...current, row])
    setSelectedId(row.id)
    setDirty(true)
  }, [])

  const deleteBackend = useCallback((id: string) => {
    setSelectedId(null)
    setRows((current) => current.filter((row) => row.id !== id))
    setDirty(true)
  }, [])

  const handleSave = useCallback(async () => {
    const validation = validateBackendRows(rows)
    if (!validation.ok) {
      const { key, values } = validation
      addLocalizedToast({ type: ToastType.Error }, () => ({
        message: i18n.t(key, { ...values, ns: 'settings', defaultValue: defaultAdminProfileCopy(key, values) }),
      }))
      return
    }
    await onSave(buildBackendProfilesUpdate(rows))
  }, [rows, onSave])

  return (
    <ProfileTable
      title={copy('adminProfilesBackends')}
      description={copy('adminProfilesBackendsDescription')}
      empty={copy('adminProfilesBackendsEmpty')}
      rows={rows}
      selectedId={selectedId}
      onSelect={setSelectedId}
      addActions={
        <>
          <Button label={copy('adminProfilesAddKeyBackend')} onClick={() => addBackend('api-key')} disabled={busy} />
          <Button
            label={copy('adminProfilesAddSubscriptionBackend')}
            onClick={() => addBackend('subscription')}
            disabled={busy}
          />
        </>
      }
      saveAction={
        <Button
          label={busy ? copy('adminProfilesSaving') : copy('adminProfilesSaveBackends')}
          primary
          onClick={() => void handleSave()}
          disabled={busy || !dirty}
        />
      }
      summarize={(row) => {
        return {
          name: row.name.trim() || copy('adminProfilesUntitledBackend'),
          provider: providerLabel(row.type === 'subscription' ? 'codex-subscription' : row.provider, copy),
          model: row.model,
          details: [
            row.type === 'subscription' ? copy('adminProfilesSubscription') : copy('adminProfilesApiKey'),
            ...(row.keyConfigured ? [copy('adminProfilesKeySet')] : []),
          ],
        }
      }}
    >
      {(row) => (
        <div key={row.id} className="border-border mt-3 rounded border p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Subtitle>{row.name.trim() === '' ? copy('adminProfilesUntitledBackend') : row.name}</Subtitle>
              <span className="bg-passive-3 text-foreground rounded px-2 py-0.5 text-xs font-bold">
                {row.type === 'subscription' ? copy('adminProfilesSubscription') : copy('adminProfilesApiKey')}
              </span>
              {row.keyConfigured && (
                <span className="bg-success text-success-contrast rounded px-2 py-0.5 text-xs font-bold">
                  {copy('adminProfilesKeySet')}
                </span>
              )}
            </div>
            <Button
              label={copy('common:delete')}
              colorStyle="danger"
              onClick={() => deleteBackend(row.id)}
              disabled={busy}
            />
          </div>

          <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
            <div>
              <label className="text-sm font-semibold">{copy('adminProfilesName')}</label>
              <DecoratedInput
                className={{ container: 'mt-1' }}
                placeholder={copy('adminProfilesBackendNameExample')}
                value={row.name}
                onChange={(value) => mutateRow(row.id, { name: value })}
                disabled={busy}
              />
            </div>

            {row.type === 'api-key' ? (
              <>
                <div>
                  <label className="text-sm font-semibold">{copy('adminProfilesProvider')}</label>
                  <select
                    className="border-border bg-default text-foreground mt-1 w-full rounded border px-2 py-1.5"
                    value={row.provider}
                    onChange={(event) =>
                      mutateRow(row.id, { provider: event.target.value as BackendProfileRow['provider'] })
                    }
                    disabled={busy}
                  >
                    {BACKEND_PROVIDER_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {providerLabel(option.value, copy)}
                      </option>
                    ))}
                  </select>
                </div>
                {backendProviderSupportsBaseUrl(row.provider) && (
                  <div>
                    <label className="text-sm font-semibold">{copy('adminProfilesBaseUrl')}</label>
                    <DecoratedInput
                      className={{ container: 'mt-1' }}
                      placeholder="https://…"
                      value={row.baseUrl}
                      onChange={(value) => mutateRow(row.id, { baseUrl: value })}
                      disabled={busy}
                    />
                  </div>
                )}
                <div>
                  <label className="text-sm font-semibold">{copy('adminProfilesDefaultModel')}</label>
                  <DecoratedInput
                    className={{ container: 'mt-1' }}
                    placeholder={copy('adminProfilesModelIdOptional')}
                    value={row.model}
                    onChange={(value) => mutateRow(row.id, { model: value })}
                    disabled={busy}
                  />
                </div>
                <div>
                  <label className="text-sm font-semibold">{copy('adminProfilesApiKey')}</label>
                  <div className="mt-1 flex items-center gap-2">
                    <DecoratedInput
                      className={{ container: 'flex-1' }}
                      type="password"
                      placeholder={
                        row.keyConfigured ? copy('adminProfilesKeyReplace') : copy('adminProfilesKeyWriteOnly')
                      }
                      value={row.newKey}
                      onChange={(value) => mutateRow(row.id, { newKey: value, clearKey: false })}
                      disabled={busy}
                    />
                    {row.keyConfigured && (
                      <Button
                        label={row.clearKey ? copy('adminProfilesKeyWillClear') : copy('adminProfilesKeyClear')}
                        colorStyle={row.clearKey ? 'danger' : 'default'}
                        onClick={() => mutateRow(row.id, { clearKey: !row.clearKey, newKey: '' })}
                        disabled={busy}
                      />
                    )}
                  </div>
                </div>
              </>
            ) : (
              <>
                <div>
                  <label className="text-sm font-semibold">{copy('adminProfilesSubscriptionId')}</label>
                  <DecoratedInput
                    className={{ container: 'mt-1' }}
                    placeholder={copy('adminProfilesSubscriptionIdExample')}
                    value={row.subscriptionId}
                    onChange={(value) => mutateRow(row.id, { subscriptionId: value })}
                    disabled={busy}
                  />
                </div>
                <div>
                  <label className="text-sm font-semibold">{copy('adminProfilesBaseUrlOptional')}</label>
                  <DecoratedInput
                    className={{ container: 'mt-1' }}
                    placeholder="https://chatgpt.com/backend-api/codex"
                    value={row.baseUrl}
                    onChange={(value) => mutateRow(row.id, { baseUrl: value })}
                    disabled={busy}
                  />
                </div>
                <div>
                  <label className="text-sm font-semibold">{copy('adminProfilesDefaultModel')}</label>
                  <SubscriptionModelPicker
                    application={application}
                    subscriptionId={row.subscriptionId}
                    label={copy('adminProfilesDefaultModel')}
                    placeholder={copy('adminProfilesModelIdRequired')}
                    value={row.model}
                    onChange={(value) => mutateRow(row.id, { model: value })}
                    disabled={busy}
                  />
                </div>
                <div className="md:col-span-2">
                  <Text className="text-passive-1 text-xs">{copy('adminProfilesSubscriptionHelp')}</Text>
                </div>
              </>
            )}
          </div>

          <details className="border-border bg-contrast mt-3 rounded border px-3 py-2">
            <summary className="cursor-pointer text-sm font-semibold select-none">
              {copy('adminProfilesTransportAdvanced')}
            </summary>
            <Text className="text-passive-1 mt-2 text-xs">{copy('adminProfilesTransportHelp')}</Text>
            <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-3">
              {backendUsesOpenAiWireProtocol(row) && (
                <div>
                  <label className="text-sm font-semibold">{copy('adminProfilesWireProtocol')}</label>
                  <select
                    className="border-border bg-default text-foreground mt-1 w-full rounded border px-2 py-1.5 text-sm"
                    aria-label={copy('adminProfilesWireProtocol')}
                    value={row.wireProtocol}
                    onChange={(event) =>
                      mutateRow(row.id, { wireProtocol: event.target.value as BackendProfileRow['wireProtocol'] })
                    }
                    disabled={busy}
                  >
                    <option value="chat-completions">{copy('adminProfilesWireChatCompletions')}</option>
                    <option value="responses">{copy('adminProfilesWireResponses')}</option>
                  </select>
                  <Text className="text-passive-1 mt-1 text-xs">
                    {copy('adminProfilesWireProtocolHelp', {
                      responses: copy('adminProfilesWireResponses'),
                      chatCompletions: copy('adminProfilesWireChatCompletions'),
                    })}
                  </Text>
                </div>
              )}
              <div>
                <label className="text-sm font-semibold">{copy('adminProfilesTimeout')}</label>
                <input
                  className="border-border bg-default text-foreground mt-1 w-full rounded border px-2 py-1.5 text-sm"
                  type="number"
                  min="1000"
                  max="600000"
                  step="1000"
                  placeholder={copy('adminProfilesServerDefaultValue', { value: '60000' })}
                  value={row.timeoutMs}
                  onChange={(event) => mutateRow(row.id, { timeoutMs: event.target.value })}
                  disabled={busy}
                />
                <Text className="text-passive-1 mt-1 text-xs">{copy('adminProfilesTimeoutHelp')}</Text>
              </div>
              <div>
                <label className="text-sm font-semibold">{copy('adminProfilesRetries')}</label>
                <input
                  className="border-border bg-default text-foreground mt-1 w-full rounded border px-2 py-1.5 text-sm"
                  type="number"
                  min="0"
                  max="10"
                  step="1"
                  placeholder={copy('adminProfilesServerDefaultValue', { value: '2' })}
                  value={row.maxRetries}
                  onChange={(event) => mutateRow(row.id, { maxRetries: event.target.value })}
                  disabled={busy}
                />
                <Text className="text-passive-1 mt-1 text-xs">{copy('adminProfilesRetriesHelp')}</Text>
              </div>
            </div>
          </details>
        </div>
      )}
    </ProfileTable>
  )
}

export default BackendProfilesSection
