import { useTranslation } from 'react-i18next'
import { useEffect, useRef, useState } from 'react'
import type { WebApplication } from '@/Application/WebApplication'
import { getAssistantAccountScope } from '@/Assistant/personaSettings'
import { telegramBridgeRequest } from '@/Assistant/telegramBridge'
import { confirmDialog } from '@standardnotes/ui-services'

export default function TelegramBridgeSetting({ application }: { application: WebApplication }) {
  const { t, i18n } = useTranslation('settings')
  const [status, setStatus] = useState<Record<string, unknown>>()
  const [pairing, setPairing] = useState<string>()
  const [busy, setBusy] = useState(false)
  const generation = useRef(0)
  const scope = getAssistantAccountScope(application)
  useEffect(() => {
    const version = ++generation.current
    setBusy(false)
    setStatus(undefined)
    setPairing(undefined)
    void telegramBridgeRequest(application, 'inbox').then((result) => {
      if (version === generation.current) {
        setStatus(result)
      }
    })
    return () => {
      generation.current = version + 1
    }
  }, [application, scope])
  const run = async (action: 'inbox' | 'pair' | 'revoke' | 'ack') => {
    if (busy) {
      return
    }
    const version = generation.current
    setBusy(true)
    if (
      action === 'ack' &&
      !(await confirmDialog({
        title: () => i18n.t('settings:assistantTelegramClearTitle'),
        text: () => i18n.t('settings:assistantTelegramClearHelp'),
        confirmButtonText: () => i18n.t('settings:assistantTelegramClear'),
      }))
    ) {
      setBusy(false)
      return
    }
    if (scope !== getAssistantAccountScope(application)) {
      return
    }
    const body =
      action === 'ack'
        ? {
            updateIds: Array.isArray(status?.messages)
              ? status.messages.map((message: { updateId: number }) => message.updateId)
              : [],
          }
        : {}
    const result = await telegramBridgeRequest(application, action, body)
    if (version !== generation.current || scope !== getAssistantAccountScope(application)) {
      return
    }
    setBusy(false)
    if (action === 'pair' && typeof result.code === 'string') {
      setPairing(`/start ${result.code}`)
    } else {
      setStatus(
        !result.error && (action === 'ack' || action === 'revoke')
          ? { ...status, messages: [], ...(action === 'revoke' ? { linked: false } : {}) }
          : result,
      )
      if (action === 'revoke' && !result.error) {
        setPairing(undefined)
      }
    }
  }
  return (
    <div className="mt-3 text-sm">
      <p className="font-medium">{t('assistantTelegramTitle')}</p>
      <p className="text-passive-1 mt-1 text-xs">{t('assistantTelegramHelp')}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <button className="border-border rounded border px-2 py-1" disabled={busy} onClick={() => void run('pair')}>
          {t('assistantTelegramPair')}
        </button>
        <button className="border-border rounded border px-2 py-1" disabled={busy} onClick={() => void run('inbox')}>
          {t('assistantPairRefresh')}
        </button>
        <button className="border-border rounded border px-2 py-1" disabled={busy} onClick={() => void run('revoke')}>
          {t('assistantTelegramDisconnect')}
        </button>
        <button
          className="border-border rounded border px-2 py-1"
          disabled={busy || !Array.isArray(status?.messages) || !status.messages.length}
          onClick={() => void run('ack')}
        >
          {t('assistantTelegramClear')}
        </button>
      </div>
      {pairing && (
        <div className="mt-2">
          <p className="text-passive-1 text-xs">{t('assistantTelegramCommandHelp')}</p>
          <input
            aria-label={t('assistantTelegramCommand')}
            dir="ltr"
            readOnly
            value={pairing}
            onFocus={(event) => event.target.select()}
            className="border-border bg-default text-default mt-1 w-full rounded border px-2 py-1 text-xs"
          />
        </div>
      )}
      {typeof status?.error === 'string' ? (
        <p role="alert" className="text-danger mt-1 text-xs">
          {typeof status.issueKey === 'string' ? t(status.issueKey, { defaultValue: status.error }) : status.error}
        </p>
      ) : (
        status && (
          <p className="text-passive-1 mt-1 text-xs">
            {t(
              status.linked
                ? 'connected'
                : status.configured
                  ? 'assistantTelegramUnpaired'
                  : 'assistantTelegramConfigure',
            )}
          </p>
        )
      )}
    </div>
  )
}
