import { useEffect, useState } from 'react'
import { ApplicationEvent, type PrefKey } from '@standardnotes/snjs'
import type { WebApplication } from '@/Application/WebApplication'

export const HIDE_SINGLE_TAB = 'hideSingleWorkspaceTab' as unknown as PrefKey
export const RECURRING_SUBTASKS = 'propagateRecurringChecklistSubtasks' as unknown as PrefKey

export type ContactDiscoveryMode = 'off' | 'mutual' | 'approval'
type EditorPolicy = {
  hideSingleTab?: boolean
  allowRecurringSubtasks?: boolean
  contactDiscovery?: ContactDiscoveryMode
}
const policies = new WeakMap<WebApplication, EditorPolicy>()
const requests = new WeakMap<WebApplication, Promise<void>>()
const POLICY_CHANGED = 'srn-editor-behavior-policy-changed'

export function refreshEditorBehavior(application: WebApplication, force = false): Promise<void> {
  const pending = requests.get(application)
  if (pending) {
    return force ? pending.then(() => refreshEditorBehavior(application)) : pending
  }
  const userId = application.sessions?.getUser?.()?.uuid
  if (!application.serverGetJsonRequest || !userId) {
    return Promise.resolve()
  }
  const request = application
    .serverGetJsonRequest<EditorPolicy>('/v1/admin/editor-policy', AbortSignal.timeout(3000))
    .then(({ ok, data }) => {
      if (ok && data && typeof data === 'object' && application.sessions.getUser()?.uuid === userId) {
        policies.set(application, data)
        window.dispatchEvent(new Event(POLICY_CHANGED))
      }
    })
    .catch(() => undefined)
    .finally(() => requests.delete(application))
  requests.set(application, request)
  return request
}

export function recurringSubtasksEnabled(application?: WebApplication | null): boolean {
  return (
    !application ||
    (policies.get(application)?.allowRecurringSubtasks !== false &&
      application.getPreference?.(RECURRING_SUBTASKS) !== false)
  )
}

export function useEditorBehavior(application?: WebApplication | null) {
  const [, render] = useState(0)
  useEffect(() => {
    if (!application) {
      return
    }
    const changed = () => render((value) => value + 1)
    const refresh = () => void refreshEditorBehavior(application)
    const unobserve = application.addEventObserver?.(async (event) => {
      if (event === ApplicationEvent.PreferencesChanged) {
        changed()
      } else if (event === ApplicationEvent.SignedIn) {
        void refreshEditorBehavior(application, true)
      } else if (event === ApplicationEvent.SignedOut && policies.delete(application)) {
        window.dispatchEvent(new Event(POLICY_CHANGED))
      }
    })
    window.addEventListener(POLICY_CHANGED, changed)
    window.addEventListener('focus', refresh)
    refresh()
    const timer = window.setInterval(refresh, 60_000)
    return () => {
      unobserve?.()
      window.removeEventListener(POLICY_CHANGED, changed)
      window.removeEventListener('focus', refresh)
      window.clearInterval(timer)
    }
  }, [application])

  const policy = application ? (policies.get(application) ?? {}) : {}
  return {
    policy,
    hideSingleTab: policy.hideSingleTab ?? application?.getPreference?.(HIDE_SINGLE_TAB) !== false,
    propagateSubtasks: recurringSubtasksEnabled(application),
  }
}
