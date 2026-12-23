import type { WebApplication } from '@/Application/WebApplication'
import { ApplicationEvent } from '@standardrednotes/snjs'
import type { RelayEdit, RelayGrant } from './McpRelayTypes'

type Job = { id: string; tokenUuid: string; ciphertext: string }
type Token = { relay?: boolean; uuid: string; scope: string; expiresAt: string | null; vaultUuid?: string }
const wake = new WeakMap<WebApplication, () => void>()
const endpoint = '/v1/mcp-tokens/relay'
const lifetime = 45_000

// Keep the delegated grants on the authorizing device, outside synced items.
// A folder token may possess an account items key, so user preferences are not
// a suitable place to store another token's relay secret or permissions.
function storageKey(app: WebApplication) {
  const account = app.sessions.getUser()?.uuid
  if (!account || !app.isLaunched() || !app.sessions.isSignedIn()) {
    return
  }
  return 'mcp-relay-v1:' + JSON.stringify([app.getHost.execute().getValue(), account])
}

function current(expiresAt?: string | null) {
  return expiresAt == null || Date.parse(expiresAt) > Date.now()
}

function grants(app: WebApplication, key: string) {
  return (app.storage.getValue<RelayGrant[]>(key) ?? []).filter((grant) => current(grant.expiresAt))
}

async function changeGrant(app: WebApplication, tokenUuid: string, grant?: RelayGrant) {
  const key = storageKey(app)
  if (!key || !(await app.storage.isStorageContextCurrent()) || storageKey(app) !== key) {
    throw new Error('Account changed')
  }
  const remaining = grants(app, key).filter((entry) => entry.tokenUuid !== tokenUuid)
  if (grant) {
    remaining.push(grant)
  }
  await app.storage.setValuesAtomicallyAndAwaitPersist({ [key]: remaining.length ? remaining : undefined })
  wake.get(app)?.()
}

export const saveRelayGrant = (app: WebApplication, grant: RelayGrant) => changeGrant(app, grant.tokenUuid, grant)
export const forgetRelayGrant = (app: WebApplication, uuid: string) => changeGrant(app, uuid)

function bytes(value: string) {
  return Uint8Array.from(atob(value), (c) => c.charCodeAt(0))
}

async function open(job: Job, grant: RelayGrant) {
  const secret = bytes(grant.key)
  if (secret.length !== 32 || typeof job.ciphertext !== 'string' || job.ciphertext.length > 2_100_000) {
    throw new Error()
  }
  const key = await crypto.subtle.importKey('raw', secret, 'AES-GCM', false, ['decrypt'])
  const payload = bytes(job.ciphertext)
  const plaintext = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: payload.slice(0, 12) },
    key,
    payload.subarray(12),
  )
  const edit = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(plaintext)) as RelayEdit
  if (
    edit.id !== job.id ||
    edit.tokenUuid !== grant.tokenUuid ||
    !Number.isSafeInteger(edit.issuedAt) ||
    edit.issuedAt > Date.now() + 5000 ||
    !grant.tools.includes(edit.tool)
  ) {
    throw new Error()
  }
  return edit
}

async function processJob(app: WebApplication, job: Job, grant: RelayGrant, key: string, signal: AbortSignal) {
  const edit = await open(job, grant)
  const response = await app.legacyApi.listMcpTokens()
  const token = (response.data as { mcpTokens?: Token[] } | undefined)?.mcpTokens?.find(
    (row) => row.uuid === grant.tokenUuid,
  )
  if (
    token?.relay !== true ||
    token.scope !== 'write' ||
    token.vaultUuid !== grant.vaultUuid ||
    !(await app.storage.isStorageContextCurrent())
  ) {
    throw new Error()
  }
  const assertActive = () => {
    if (
      signal.aborted ||
      storageKey(app) !== key ||
      Date.now() >= edit.issuedAt + lifetime ||
      !current(token.expiresAt) ||
      !grants(app, key).some((entry) => entry.tokenUuid === grant.tokenUuid && entry.key === grant.key)
    ) {
      throw new Error()
    }
  }
  // Record before mutation. A lost acknowledgement must never repeat an edit.
  assertActive()
  const seenKey = key + ':seen'
  const seen = (app.storage.getValue<{ id: string; until: number }[]>(seenKey) ?? []).filter(
    ({ until }) => until > Date.now(),
  )
  if (seen.some(({ id }) => id === job.id)) {
    throw new Error()
  }
  await app.storage.setValueAndAwaitPersist(seenKey, [...seen, { id: job.id, until: edit.issuedAt + lifetime }])
  const { applyRelayEdit } = await import('./McpRelayEdits')
  assertActive()
  return applyRelayEdit(app, grant, edit, assertActive)
}

export function observeMcpRelay(app: WebApplication) {
  let timer: number | undefined
  let active: AbortController | undefined
  let stopped = false
  let delay = 4000
  let offset = 0

  function schedule(ms = 0) {
    window.clearTimeout(timer)
    if (!active && !stopped) {
      timer = window.setTimeout(poll, ms)
    }
  }

  async function poll() {
    if (active || stopped) {
      return
    }
    const controller = new AbortController()
    active = controller
    const { signal } = controller
    // Token refresh, editor flushes and sync don't necessarily observe AbortSignal.
    // Retire this poll even when one of those promises never settles. All writes
    // and acknowledgements check the original signal before proceeding.
    const timeout = window.setTimeout(() => {
      if (active === controller) {
        controller.abort()
        active = undefined
        schedule()
      }
    }, lifetime)
    let next = false
    try {
      const key = storageKey(app)
      if (!key) {
        return
      }
      const entries = grants(app, key)
      if (!entries.length) {
        return
      }
      next = true
      if (navigator.onLine === false) {
        return
      }
      const tokenUuids = entries.slice(offset, offset + 32).map((g) => g.tokenUuid)
      offset = offset + 32 >= entries.length ? 0 : offset + 32
      if (!tokenUuids.length) {
        return
      }
      let result = await app.serverJsonRequest<{ job: Job | null; requiresHttp?: boolean }>(
        endpoint,
        { action: 'take', tokenUuids, bounded: true },
        signal,
      )
      // Only a definitive unclaimed response can move the poll to HTTP.
      if (result.ok && result.data?.requiresHttp && !signal.aborted && storageKey(app) === key) {
        result = await app.httpOnlyJsonRequest('POST', endpoint, { action: 'take', tokenUuids }, signal)
      }
      if (!result.ok) {
        throw new Error()
      }
      delay = 4000
      const job = result.data.job
      if (!job || signal.aborted || storageKey(app) !== key) {
        return
      }
      const grant = entries.find((entry) => entry.tokenUuid === job.tokenUuid)
      if (!grant || !tokenUuids.includes(job.tokenUuid)) {
        return
      }
      const noteUuid = await processJob(app, job, grant, key, signal).catch(() => undefined)
      if (signal.aborted || storageKey(app) !== key) {
        return
      }
      // Re-send only the acknowledgement after a transport failure. A second
      // take or mutation here could duplicate a chart that was already saved.
      const receipt = {
        action: 'finish',
        id: job.id,
        tokenUuid: job.tokenUuid,
        status: noteUuid ? 'applied' : 'rejected',
        noteUuid,
      }
      for (let attempt = 0; attempt < 3; attempt++) {
        if (signal.aborted || storageKey(app) !== key) {
          return
        }
        const reply = await app.serverJsonRequest(endpoint, receipt, signal).catch(() => undefined)
        if (reply?.ok || (reply?.status && reply.status < 500)) {
          break
        }
        if (attempt < 2 && !signal.aborted) {
          await new Promise<void>((resolve) => window.setTimeout(resolve, 250 * (attempt + 1)))
        }
      }
      delay = 100
    } catch {
      delay = Math.min(20_000, Math.max(4000, delay * 2))
    } finally {
      window.clearTimeout(timeout)
      if (controller === active) {
        active = undefined
        if (next) {
          schedule(delay)
        }
      }
    }
  }

  function cancel() {
    window.clearTimeout(timer)
    active?.abort()
    active = undefined
  }
  const remove = app.addEventObserver(async (event) => {
    if (event === ApplicationEvent.PreparingForSignOut || event === ApplicationEvent.SignedOut) {
      cancel()
    }
    if (
      event === ApplicationEvent.Launched ||
      event === ApplicationEvent.SignedIn ||
      event === ApplicationEvent.CompletedInitialSync
    ) {
      schedule()
    }
  })
  const resume = () => schedule()
  const onVisibility = () => {
    if (document.visibilityState === 'visible') {
      resume()
    }
  }
  window.addEventListener('online', resume)
  window.addEventListener('pageshow', resume)
  document.addEventListener('visibilitychange', onVisibility)
  wake.set(app, resume)
  schedule()
  return () => {
    stopped = true
    cancel()
    window.removeEventListener('online', resume)
    window.removeEventListener('pageshow', resume)
    document.removeEventListener('visibilitychange', onVisibility)
    wake.delete(app)
    remove()
  }
}
