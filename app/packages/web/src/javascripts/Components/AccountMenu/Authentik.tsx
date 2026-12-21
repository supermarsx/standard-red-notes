import { useApplication } from '@/Components/ApplicationProvider'
import Button from '@/Components/Button/Button'
import { isDesktopApplication } from '@/Utils'
import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

type Status = {
  mode: 'off' | 'optional' | 'required'
  available: boolean
  email?: string
  error?: string
  registration?: boolean
  recovery?: boolean
  attempt?: string
}

function endpoint(server: string | undefined) {
  if (!server) {
    return
  }
  try {
    const url = new URL(server)
    if (
      url.protocol === 'https:' &&
      url.origin === window.location.origin &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash
    ) {
      return url.href.replace(/\/$/, '') + '/v1/authentik'
    }
  } catch {
    // The custom server field can contain a partial URL while typing.
  }
}

async function readStatus(base: string, signal: AbortSignal): Promise<Status | undefined> {
  const response = await fetch(base + '/status', {
    method: 'GET',
    credentials: 'same-origin',
    mode: 'same-origin',
    cache: 'no-store',
    redirect: 'error',
    signal,
  })
  if (response.status === 404) {
    return undefined
  }
  if (!response.ok) {
    throw new Error()
  }
  const data = await response.json()
  if (
    !data ||
    !['off', 'optional', 'required'].includes(data.mode) ||
    typeof data.available !== 'boolean' ||
    (data.registration !== undefined && typeof data.registration !== 'boolean') ||
    (data.recovery !== undefined && typeof data.recovery !== 'boolean') ||
    (data.attempt !== undefined && (typeof data.attempt !== 'string' || !data.attempt)) ||
    (data.email !== undefined && (typeof data.email !== 'string' || !/^[^\s@]+@[^\s@]+$/.test(data.email))) ||
    (data.error !== undefined && typeof data.error !== 'string')
  ) {
    throw new Error()
  }
  return data
}

// Registration remounts the check at password confirmation. Remember only
// the server's policy across panes, never a proof or account identity.
const requiredServer = new WeakMap<object, string>()
const unavailable: Status = { mode: 'required', available: false }

type Check = {
  base: string
  phase: 'checking' | 'ready' | 'waiting' | 'failed' | 'timeout'
  status?: Status
}

export function useAuthentik(expectedEmail?: string, action?: 'registration' | 'recovery') {
  const app = useApplication()
  const menu = app.accountMenuController
  const selected = menu.server
  const host = app.getHost?.execute().getValue()
  const switching = selected !== undefined && selected !== host
  const base = switching ? undefined : endpoint(host)
  const [check, setCheck] = useState<Check>()
  const current = check?.base === base ? check : undefined
  const phase = current?.phase ?? 'checking'
  const status = current?.status ?? (base && requiredServer.get(menu) === base ? unavailable : undefined)
  const waiting = phase === 'waiting'
  const matchesHost = useCallback(
    () => app.getHost?.execute().getValue() === host && app.accountMenuController.server === selected,
    [app, host, selected],
  )

  useEffect(() => {
    if (!base) {
      setCheck(undefined)
      return
    }
    if (phase !== 'checking' && !waiting) {
      return
    }
    const controller = new AbortController()
    // On retry the old failure cookie may still be visible until /start
    // responds in the new tab. Stop ignoring it once we see fresh state.
    let ignoreErrorUntil = waiting && status?.error ? Date.now() + 10000 : 0
    let previousEmail = waiting ? status?.email : undefined
    let timer: ReturnType<typeof setTimeout>
    const deadline = setTimeout(
      () => {
        controller.abort()
        clearTimeout(timer)
        setCheck({ base, phase: waiting ? 'timeout' : 'failed', status })
      },
      waiting ? 300000 : 10000,
    )
    const poll = async () => {
      if (controller.signal.aborted || !matchesHost()) {
        return
      }
      try {
        const result = await readStatus(base, controller.signal)
        if (controller.signal.aborted || !matchesHost()) {
          return
        }
        if (!result) {
          // Older deployments have no status endpoint. A missing endpoint
          // cannot revoke a previously advertised requirement.
          if (status?.mode === 'required') {
            setCheck({ base, phase: 'failed', status })
          } else {
            setCheck({ base, phase: 'ready', status: { mode: 'off', available: false } })
          }
          return
        }
        if (!result.email) {
          previousEmail = undefined
        }
        if (result.mode === 'required') {
          requiredServer.set(menu, base)
        } else if (requiredServer.get(menu) === base) {
          requiredServer.delete(menu)
        }
        if (!result.error) {
          ignoreErrorUntil = 0
        }
        // A fast redirect can complete between polls. A distinct attempt
        // identifies a fresh result even if the email or error is unchanged.
        const pending =
          status?.attempt && result.attempt
            ? status.attempt === result.attempt || (!result.email && !result.error)
            : (!result.email || result.email === previousEmail) && (!result.error || Date.now() < ignoreErrorUntil)
        if (waiting && result.mode !== 'off' && result.available && pending) {
          timer = setTimeout(poll, 2000)
          return
        }
        setCheck({ base, phase: result.error ? 'failed' : 'ready', status: result })
      } catch {
        if (!controller.signal.aborted) {
          setCheck({ base, phase: 'failed', status })
        }
      }
    }
    if (waiting) {
      timer = setTimeout(poll, 2000)
    } else {
      void poll()
    }
    return () => {
      controller.abort()
      clearTimeout(timer)
      clearTimeout(deadline)
    }
  }, [base, matchesHost, menu, phase, status, waiting])

  const email = phase === 'ready' && status?.available && status.mode !== 'off' ? status.email : undefined
  const mismatch = !!email && expectedEmail !== undefined && email.toLowerCase() !== expectedEmail.toLowerCase()
  const denied = !!email && !!action && status?.[action] === false
  const blocked =
    denied ||
    switching ||
    (!!base && (phase === 'checking' || waiting || mismatch || (status?.mode === 'required' && !email)))
  const canSubmit = useCallback(() => !blocked && matchesHost(), [blocked, matchesHost])
  const recheck = useCallback(() => {
    if (base && matchesHost()) {
      setCheck((prior) => ({
        base,
        phase: 'checking',
        status:
          prior?.base === base && prior.status
            ? { mode: prior.status.mode, available: prior.status.available }
            : undefined,
      }))
    }
  }, [base, matchesHost])
  const start = () => {
    if (!base || !matchesHost()) {
      return
    }
    if (!status?.available) {
      recheck()
      return
    }
    try {
      // noopener can return null even when the browser opened the tab.
      window.open(base + '/start', '_blank', 'noopener,noreferrer')
      setCheck({ base, phase: 'waiting', status })
    } catch {
      setCheck({ base, phase: 'failed', status })
    }
  }
  const cancel = () => {
    if (base && status) {
      setCheck({
        base,
        phase: 'ready',
        status: { mode: status.mode, available: status.available, attempt: status.attempt },
      })
    }
  }
  return {
    visible: !!base && status?.mode !== 'off',
    logoutUrl:
      base && phase === 'ready' && status?.available && status.mode !== 'off' && !isDesktopApplication()
        ? base + '/end-session'
        : undefined,
    matchesHost,
    phase,
    status,
    email,
    denied,
    mismatch,
    blocked,
    canSubmit,
    recheck,
    start,
    cancel,
  }
}

export function Authentik({ auth, disabled }: { auth: ReturnType<typeof useAuthentik>; disabled?: boolean }) {
  const { t } = useTranslation('auth')
  if (!auth.visible) {
    return null
  }
  const { phase, email, status, mismatch, denied } = auth
  const failed = phase === 'failed' || phase === 'timeout' || status?.available === false
  return (
    <div className="mb-3 px-3 text-sm">
      <div role="status" className="mb-2 break-words">
        {phase === 'checking'
          ? t('authentikChecking')
          : phase === 'waiting'
            ? t('authentikWaiting')
            : denied
              ? t('authentikActionDenied')
              : mismatch
                ? t('authentikMismatch')
                : email
                  ? t('authentikVerified', { email })
                  : phase === 'timeout'
                    ? t('authentikTimeout')
                    : failed
                      ? t('authentikFailed')
                      : status?.mode === 'required'
                        ? t('authentikRequired')
                        : t('authentikOptional')}
      </div>
      {phase !== 'checking' && (
        <Button
          fullWidth
          disabled={disabled}
          label={
            phase === 'waiting'
              ? t('common:cancel')
              : email
                ? t('authentikSwitch')
                : failed
                  ? t('authentikRetry')
                  : t('authentikStart')
          }
          onClick={phase === 'waiting' ? auth.cancel : auth.start}
        />
      )}
    </div>
  )
}
