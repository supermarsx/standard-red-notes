import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { WebApplication } from '@/Application/WebApplication'
import { isValidAssistantPairingState, isValidAssistantSubscriptionId } from '@/Assistant/subscriptionPairing'
import Button from '@/Components/Button/Button'

type Props = {
  application: WebApplication
  personal?: boolean
  subscriptionId: string
  disabled: boolean
  onPaired: (id: string) => void
}

type DeviceResult = { state?: string; userCode?: string; subscriptionId?: string; paired?: boolean }

export default function DevicePairing({ application, subscriptionId, disabled, onPaired, personal }: Props) {
  const { t } = useTranslation('settings')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const active = useRef<AbortController | null>(null)

  useEffect(() => () => active.current?.abort(), [])

  function stop() {
    active.current?.abort()
    active.current = null
    setCode('')
    setBusy(false)
  }

  async function begin() {
    if (!isValidAssistantSubscriptionId(subscriptionId)) {
      setError('codexPairInvalidId')
      return
    }
    if (active.current) return
    const controller = new AbortController()
    active.current = controller
    const { signal } = controller
    setBusy(true)
    setError('')
    const expires = Date.now() + 15 * 60_000
    let deadline: number | undefined
    const clearDeadline = () => window.clearTimeout(deadline)
    signal.addEventListener('abort', clearDeadline, { once: true })
    async function request(state?: string) {
      // Reset the controls even when a transport never settles after abort.
      deadline = window.setTimeout(
        () => {
          if (active.current === controller) {
            stop()
            setError('assistantPairTimeout')
          }
        },
        Math.min(45_000, Math.max(0, expires - Date.now())),
      )
      const { ok, data } = await application.httpOnlyJsonRequest<DeviceResult>(
        'POST',
        personal ? '/v1/assistant/personal' : '/v1/assistant/subscription/start',
        personal ? { action: 'device', state } : { flow: 'device', subscriptionId, state },
        signal,
      )
      clearDeadline()
      if (
        !ok ||
        data?.subscriptionId !== subscriptionId ||
        !isValidAssistantPairingState(data.state) ||
        (state && data.state !== state) ||
        typeof data.paired !== 'boolean'
      ) {
        throw new Error('Invalid device pairing response')
      }
      return data
    }
    try {
      const issued = await request()
      if (signal.aborted) return
      if (!issued.userCode || !/^[A-Z0-9-]{4,32}$/i.test(issued.userCode)) {
        throw new Error('Missing device code')
      }
      setCode(issued.userCode)
      while (!signal.aborted) {
        await new Promise<void>((resolve) => window.setTimeout(resolve, 5000))
        if (signal.aborted) return
        if (Date.now() >= expires) {
          setError('assistantPairTimeout')
          return
        }
        const result = await request(issued.state)
        if (result.paired && !signal.aborted) {
          onPaired(subscriptionId)
          return
        }
      }
    } catch {
      if (!signal.aborted) setError('assistantPairRequestFailed')
    } finally {
      if (!signal.aborted) stop()
    }
  }

  return (
    <div className="my-3 space-y-2">
      {busy ? (
        <>
          {code && (
            <div className="border-border space-y-2 rounded border p-3" role="status">
              <p>{t('assistantDeviceInstructions', { id: subscriptionId })}</p>
              <code className="block text-lg tracking-widest select-all" dir="ltr">
                {code}
              </code>
              <a
                href="https://auth.openai.com/codex/device"
                target="_blank"
                rel="noopener noreferrer"
                className="text-info underline"
              >
                auth.openai.com/codex/device
              </a>
            </div>
          )}
          <Button label={t('common:cancel')} onClick={stop} />
        </>
      ) : (
        <Button primary label={t('assistantDevicePair')} onClick={() => void begin()} disabled={disabled} />
      )}
      {error && (
        <p role="alert" className="text-danger">
          {t(error)}
        </p>
      )}
    </div>
  )
}
