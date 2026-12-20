import { useState, useEffect } from 'react'
import { getAssistantAccountScope } from '@/Assistant/personaSettings'
import { useTranslation } from 'react-i18next'
import { PrefKey } from '@standardrednotes/snjs'
import type { WebApplication } from '@/Application/WebApplication'
import { personalPreferences, validPersonalModel, type PersonalModel } from '@/Assistant/personalChatGPT'
import PersonalModelControls from '@/Components/Assistant/PersonalModelControls'
import PreferencesGroup from '../../PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '../../PreferencesComponents/PreferencesSegment'
import { Title, Text } from '../../PreferencesComponents/Content'
import Button from '@/Components/Button/Button'
import DevicePairing from './DevicePairing'

type Props = { application: WebApplication; onUse: (enabled: boolean) => Promise<void>; active: boolean }

export default function PersonalSubscription({ application, onUse, active }: Props) {
  const { t } = useTranslation('settings')
  const [selection, setSelection] = useState<PersonalModel>(() => personalPreferences(application))
  const [paired, setPaired] = useState<boolean>()
  const [error, setError] = useState(false)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const [account] = useState(() => getAssistantAccountScope(application))
  const endpoint = '/v1/assistant/personal'
  useEffect(() => {
    const controller = new AbortController()
    const timeout = window.setTimeout(() => {
      controller.abort()
      setError(true)
    }, 30_000)
    void application
      .httpOnlyJsonRequest<{ paired: boolean; needsRepair?: boolean }>(
        'POST',
        endpoint,
        { action: 'status' },
        controller.signal,
      )
      .then(({ ok, data }) => {
        if (controller.signal.aborted) return
        if (!ok || typeof data?.paired !== 'boolean') throw new Error()
        setPaired(data.paired && !data.needsRepair)
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true)
      })
      .finally(() => window.clearTimeout(timeout))
    return () => {
      window.clearTimeout(timeout)
      controller.abort()
    }
  }, [application])

  async function save(enabled: boolean, remove = false) {
    if (getAssistantAccountScope(application) !== account) return
    setError(false)
    setBusy(true)
    setSaved(false)
    try {
      if (remove) {
        const response = await application.httpOnlyJsonRequest('POST', endpoint, { action: 'unpair' })
        if (getAssistantAccountScope(application) !== account) return
        if (!response.ok) throw new Error()
        setPaired(false)
      }
      const defaults = validPersonalModel(selection) ? selection : personalPreferences(application)
      await application.setPreference(PrefKey.AssistantPersonalChatGPT, {
        model: defaults.model,
        effort: defaults.effort,
        enabled,
      })
      if (getAssistantAccountScope(application) !== account) return
      await onUse(enabled)
      setSaved(true)
    } catch {
      setError(true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <PreferencesGroup>
      <PreferencesSegment>
        <Title>{t('personalSubscription')}</Title>
        <Text>{t('personalSubscriptionHelp')}</Text>
        {paired ? (
          <div className="mt-3 space-y-3">
            <PersonalModelControls
              value={selection}
              disabled={busy}
              onChange={(next) => {
                setSelection(next)
                setSaved(false)
              }}
            />
            <div className="flex flex-wrap gap-2">
              <Button
                primary
                label={t('personalUse')}
                disabled={busy || !validPersonalModel(selection)}
                onClick={() => void save(true)}
              />
              <Button label={t('assistantPairRemove')} disabled={busy} onClick={() => void save(false, true)} />
            </div>
          </div>
        ) : (
          <DevicePairing
            personal
            subscriptionId="personal"
            application={application}
            disabled={busy || (paired === undefined && !error)}
            onPaired={() => {
              setPaired(true)
              void save(true)
            }}
          />
        )}
        {active && <Button label={t('personalManaged')} disabled={busy} onClick={() => void save(false)} />}
        {saved && <p role="status">{t('personalSaved')}</p>}
        {error && (
          <p className="text-danger" role="alert">
            {t('assistantPairRequestFailed')}
          </p>
        )}
      </PreferencesSegment>
    </PreferencesGroup>
  )
}
