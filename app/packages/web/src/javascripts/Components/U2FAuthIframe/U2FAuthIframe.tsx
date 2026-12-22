import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import Button from '../Button/Button'
import { startAuthentication } from '@/Application/WebAuthnPrompts'
import { log, LoggingDomain } from '@/Logging'
import { changeLanguage, waitForInitialInterfaceLanguage } from '@/Internationalization/i18n'
import { SUPPORTED_LOCALE_CODES } from '@/Internationalization/Locales'
import { SkeletonLine } from '../Skeleton/Skeleton'

/**
 * An iframe for use in the desktop and mobile application that allows them to load this app's own origin to
 * perform U2F authentication. Web applications do not need this iframe, as they can perform U2F authentication
 * directly.
 */
const U2FAuthIframe = () => {
  const { t } = useTranslation('auth')
  const [username, setUsername] = useState('')
  const [apiHost, setApiHost] = useState<string | null>(null)
  const [source, setSource] = useState<MessageEvent['source'] | null>(null)
  const [languageReady, setLanguageReady] = useState(false)
  const NATIVE_CLIENT_ORIGIN = 'file://'

  useEffect(() => {
    let active = true
    let pendingLanguage: Promise<void> | undefined
    const prepareLanguage = (request: Promise<void>) => {
      pendingLanguage = request
      void request.then(() => {
        if (active && pendingLanguage === request) {
          setLanguageReady(true)
        }
      })
    }

    const messageHandler = (event: MessageEvent) => {
      log(LoggingDomain.U2F, 'U2F iframe received message', event)

      const eventDoesNotComeFromNativeClient = event.source !== window.parent || event.origin !== NATIVE_CLIENT_ORIGIN
      if (eventDoesNotComeFromNativeClient) {
        log(
          LoggingDomain.U2F,
          'Not setting username; source or origin does not match',
          event.origin,
          NATIVE_CLIENT_ORIGIN,
        )
        return
      }

      const data = event.data as Record<string, unknown> | null
      if (!data || typeof data !== 'object') {
        return
      }
      if (typeof data.interfaceLanguage === 'string' && SUPPORTED_LOCALE_CODES.includes(data.interfaceLanguage)) {
        prepareLanguage(changeLanguage(data.interfaceLanguage))
      } else if (!pendingLanguage && ('username' in data || 'apiHost' in data)) {
        prepareLanguage(waitForInitialInterfaceLanguage())
      }
      if (typeof data.username === 'string' && typeof data.apiHost === 'string') {
        setUsername(data.username)
        setApiHost(data.apiHost)
        setSource(window.parent)
      }
    }

    window.addEventListener('message', messageHandler)
    window.parent.postMessage({ mountedAuthView: true }, NATIVE_CLIENT_ORIGIN)

    return () => {
      active = false
      window.removeEventListener('message', messageHandler)
    }
  }, [])

  const [status, setStatus] = useState<'waitingForSecurityKey' | 'authenticationSuccessful' | 'challengeDeviceFailed'>()

  const beginAuthentication = useCallback(async () => {
    setStatus(undefined)

    try {
      if (!username || !source) {
        throw new Error('No username provided')
      }

      const response = await fetch(`${apiHost}/v1/authenticators/generate-authentication-options`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          username,
        }),
      })

      const jsonResponse = await response.json()
      if (!jsonResponse.data || !jsonResponse.data.options) {
        throw new Error('No options returned from server')
      }

      setStatus('waitingForSecurityKey')

      const assertionResponse = await startAuthentication(jsonResponse.data.options)

      ;(source as WindowProxy).postMessage(
        {
          assertionResponse,
        },
        NATIVE_CLIENT_ORIGIN,
      )

      setStatus('authenticationSuccessful')
    } catch (error) {
      setStatus('challengeDeviceFailed')
      console.error(error)
    }
  }, [source, username, apiHost])

  if (!languageReady) {
    return (
      <div className="flex h-full w-full items-center justify-center" aria-busy="true">
        <SkeletonLine className="w-2/3" aria-hidden="true" />
      </div>
    )
  }

  return (
    <div className="flex h-full w-full flex-col items-center justify-center gap-2">
      <div className="mb-2 text-center">{t('insertSecurityKeyPrompt')}</div>
      <Button onClick={beginAuthentication}>{t('authenticate')}</Button>
      {status === 'challengeDeviceFailed' ? (
        <div className="text-danger mt-2" role="alert">
          {t(status)}
        </div>
      ) : (
        <div className="mt-2" role="status">
          {status && t(status)}
        </div>
      )}
    </div>
  )
}

export default U2FAuthIframe
