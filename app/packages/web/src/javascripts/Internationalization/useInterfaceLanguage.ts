import { isStaticDemo } from '@/Application/StaticDemo'
import { useEffect, useState } from 'react'
import { ApplicationEvent, PrefKey } from '@standardnotes/snjs'
import type { WebApplication } from '@/Application/WebApplication'
import {
  browserLanguages,
  changeLanguage,
  LANGUAGE_STORAGE_KEY,
  readDeviceLanguageChoice,
  resolveInterfaceLanguage,
  setDeviceLanguageChoice,
} from './i18n'
import { SUPPORTED_LOCALE_CODES } from './Locales'

const policyByApplication = new WeakMap<WebApplication, string>()
const pendingPolicy = new WeakMap<WebApplication, Promise<void>>()
const languageSettingsChanged = 'srn-interface-language-settings-changed'

export async function refreshInterfaceLanguagePolicy(application: WebApplication, force = false): Promise<void> {
  if (isStaticDemo) {
    return
  }
  const pending = pendingPolicy.get(application)
  if (pending) {
    return force ? pending.then(() => refreshInterfaceLanguagePolicy(application)) : pending
  }
  const signedIn = Boolean(application.sessions?.getUser())
  const path = '/v1/admin/language-policy'
  const signal = AbortSignal.timeout(3000)
  const readPolicy = signedIn
    ? application.serverGetJsonRequest?.<{ interfaceLanguage?: string }>(path, signal)
    : application.httpOnlyJsonRequest?.<{ interfaceLanguage?: string }>('GET', path, undefined, signal)
  if (!readPolicy) {
    return
  }
  const request = readPolicy
    .then(({ ok, data }) => {
      if (!ok || Boolean(application.sessions?.getUser()) !== signedIn) {
        return
      }
      const value = data?.interfaceLanguage
      const policy = value && (value === 'auto' || SUPPORTED_LOCALE_CODES.includes(value)) ? value : undefined
      if (policyByApplication.get(application) === policy) {
        return
      }
      if (policy) {
        policyByApplication.set(application, policy)
      } else {
        policyByApplication.delete(application)
      }
      window.dispatchEvent(new Event(languageSettingsChanged))
    })
    .catch(() => undefined)
    .finally(() => pendingPolicy.delete(application))
  pendingPolicy.set(application, request)
  return request
}

export function useInterfaceLanguageChoice(application: WebApplication, launched = true) {
  const [, setRevision] = useState(0)
  useEffect(() => {
    if (!launched) {
      return
    }
    const update = () => setRevision((revision) => revision + 1)
    const dispose = application.addEventObserver?.(async (event) => {
      if (
        event === ApplicationEvent.PreferencesChanged ||
        event === ApplicationEvent.SignedIn ||
        event === ApplicationEvent.SignedOut
      ) {
        update()
      }
    })
    const updateDevicePreference = (event: StorageEvent) => {
      if (event.key === LANGUAGE_STORAGE_KEY || event.key === null) {
        update()
      }
    }
    window.addEventListener(languageSettingsChanged, update)
    window.addEventListener('storage', updateDevicePreference)
    return () => {
      dispose?.()
      window.removeEventListener(languageSettingsChanged, update)
      window.removeEventListener('storage', updateDevicePreference)
    }
  }, [application, launched])

  const hasAccount = launched && !!application.sessions?.getUser()
  const choice = hasAccount
    ? (application.getPreference(PrefKey.InterfaceLanguage) ?? readDeviceLanguageChoice())
    : readDeviceLanguageChoice()

  return { choice, policy: policyByApplication.get(application), hasAccount }
}

export async function saveInterfaceLanguageChoice(application: WebApplication, value: string): Promise<void> {
  if (value !== 'auto' && !SUPPORTED_LOCALE_CODES.includes(value)) {
    return
  }
  if (policyByApplication.has(application)) {
    return
  }
  if (application.sessions.getUser()) {
    await application.setPreference(PrefKey.InterfaceLanguage, value)
  } else {
    setDeviceLanguageChoice(value)
  }
  const language = policyByApplication.get(application) ?? value
  await changeLanguage(resolveInterfaceLanguage(language, browserLanguages()))
  window.dispatchEvent(new Event(languageSettingsChanged))
}

export function useActiveInterfaceLanguage(application: WebApplication, launched: boolean): void {
  const { choice, policy } = useInterfaceLanguageChoice(application, launched)
  useEffect(() => {
    if (!launched) {
      return
    }
    const refresh = () => void refreshInterfaceLanguagePolicy(application)
    refresh()
    const dispose = application.addEventObserver?.(async (event) => {
      if (event === ApplicationEvent.SignedIn || event === ApplicationEvent.SignedOut) {
        void refreshInterfaceLanguagePolicy(application, true)
      }
    })
    window.addEventListener('focus', refresh)
    return () => {
      dispose?.()
      window.removeEventListener('focus', refresh)
    }
  }, [application, launched])

  useEffect(() => {
    const apply = () => void changeLanguage(resolveInterfaceLanguage(policy ?? choice, browserLanguages()))
    apply()
    window.addEventListener('languagechange', apply)
    return () => window.removeEventListener('languagechange', apply)
  }, [choice, policy])
}
