import { useEffect, useState } from 'react'
import { ApplicationEvent } from '@standardrednotes/snjs'
import { PrefKey } from '@standardrednotes/models'
import type { WebApplication } from '@/Application/WebApplication'

export const NOTES_PANEL = PrefKey.NotesPanelEnabled
export const HIDE_SINGLE_TAB = PrefKey.HideSingleWorkspaceTab
export const RECURRING_SUBTASKS = PrefKey.PropagateRecurringChecklistSubtasks
export const LOCAL_MULTI_CURSOR = PrefKey.LocalMultiCursorEnabled
export const SKELETON_LOADERS = PrefKey.UseSkeletonLoaders
export const MISSING_SURVIVOR_ALERT = PrefKey.ShowMissingSurvivorAlert
export const LEGACY_NOTE_TYPES = PrefKey.ShowLegacyNoteTypes
export const FORM_BUILDER = PrefKey.FormBuilderEnabled

export type ContactDiscoveryMode = 'off' | 'mutual' | 'approval' | 'open'
export type UserEditorPolicy = {
  notesPanelEnabled?: boolean
  hideSingleTab?: boolean
  useSkeletonLoaders?: boolean
  showLegacyNoteTypes?: boolean
  formBuilderEnabled?: boolean
  showMissingSurvivorAlert?: boolean
}
type EditorPolicy = UserEditorPolicy & {
  instanceAppearance?: UserEditorPolicy
  trashAlertItems?: number
  trashAlertMiB?: number
  allowRecurringSubtasks?: boolean
  localMultiCursorEnabled?: boolean
  contactDiscovery?: ContactDiscoveryMode
  allowContactDiscoveryAvatars?: boolean
}
const POLICY_FRESH_MS = 30_000
const policies = new WeakMap<WebApplication, { value: EditorPolicy; userId: string; checkedAt: number }>()
const requests = new WeakMap<WebApplication, { userId: string; promise: Promise<void> }>()
export const POLICY_CHANGED = 'srn-editor-behavior-policy-changed'

export function refreshEditorBehavior(application: WebApplication, force = false): Promise<void> {
  const userId = application.sessions?.getUser?.()?.uuid
  if (!application.serverGetJsonRequest || !userId) {
    return Promise.resolve()
  }
  const pending = requests.get(application)
  if (pending?.userId === userId) {
    return force ? pending.promise.then(() => refreshEditorBehavior(application, true)) : pending.promise
  }
  const cached = policies.get(application)
  if (!force && cached?.userId === userId && Date.now() - cached.checkedAt < POLICY_FRESH_MS) {
    return Promise.resolve()
  }
  const request = application
    .serverGetJsonRequest<EditorPolicy>('/v1/admin/editor-policy', AbortSignal.timeout(3000))
    .then(({ ok, data }) => {
      if (ok && data && typeof data === 'object' && application.sessions.getUser()?.uuid === userId) {
        const value = {
          ...data,
          localMultiCursorEnabled:
            typeof data.localMultiCursorEnabled === 'boolean' ? data.localMultiCursorEnabled : undefined,
          notesPanelEnabled: typeof data.notesPanelEnabled === 'boolean' ? data.notesPanelEnabled : undefined,
          useSkeletonLoaders: typeof data.useSkeletonLoaders === 'boolean' ? data.useSkeletonLoaders : undefined,
          showLegacyNoteTypes: typeof data.showLegacyNoteTypes === 'boolean' ? data.showLegacyNoteTypes : undefined,
          formBuilderEnabled: typeof data.formBuilderEnabled === 'boolean' ? data.formBuilderEnabled : undefined,
          showMissingSurvivorAlert:
            typeof data.showMissingSurvivorAlert === 'boolean' ? data.showMissingSurvivorAlert : undefined,
        }
        policies.set(application, { value, userId, checkedAt: Date.now() })
        window.dispatchEvent(new Event(POLICY_CHANGED))
      }
    })
    .catch(() => undefined)
    .finally(() => {
      if (requests.get(application)?.promise === request) {
        requests.delete(application)
      }
    })
  requests.set(application, { userId, promise: request })
  return request
}

export function policyFor(application?: WebApplication | null): EditorPolicy | undefined {
  if (!application) {
    return undefined
  }
  const cached = policies.get(application)
  return cached && cached.userId === application.sessions?.getUser?.()?.uuid ? cached.value : undefined
}

export function recurringSubtasksEnabled(application?: WebApplication | null): boolean {
  return (
    !application ||
    (policyFor(application)?.allowRecurringSubtasks !== false &&
      application.getPreference?.(RECURRING_SUBTASKS) !== false)
  )
}

export function isNotesPanelEnabled(application?: WebApplication | null): boolean {
  return policyFor(application)?.notesPanelEnabled ?? application?.getPreference?.(NOTES_PANEL) === true
}

export function legacyNoteTypesVisible(application?: WebApplication | null): boolean {
  return policyFor(application)?.showLegacyNoteTypes ?? application?.getPreference?.(LEGACY_NOTE_TYPES) === true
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
        refresh()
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

  const policy = policyFor(application) ?? {}
  return {
    policy,
    notesPanelEnabled: isNotesPanelEnabled(application),
    hideSingleTab: policy.hideSingleTab ?? application?.getPreference?.(HIDE_SINGLE_TAB) !== false,
    propagateSubtasks: recurringSubtasksEnabled(application),
    localMultiCursorEnabled:
      policy.localMultiCursorEnabled !== false && application?.getPreference?.(LOCAL_MULTI_CURSOR) !== false,
    useSkeletonLoaders: policy.useSkeletonLoaders ?? application?.getPreference?.(SKELETON_LOADERS) !== false,
    showLegacyNoteTypes: legacyNoteTypesVisible(application),
    formBuilderEnabled: policy.formBuilderEnabled ?? application?.getPreference?.(FORM_BUILDER) === true,
    showMissingSurvivorAlert:
      policy.showMissingSurvivorAlert ?? application?.getPreference?.(MISSING_SURVIVOR_ALERT) === true,
  }
}
