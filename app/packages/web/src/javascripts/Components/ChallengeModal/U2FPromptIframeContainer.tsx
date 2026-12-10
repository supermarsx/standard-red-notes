import { log, LoggingDomain } from '@/Logging'
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { getLocaleDescriptor } from '@/Internationalization/Locales'

type Props = {
  contextData?: Record<string, unknown>
  onResponse: (response: Record<string, unknown>) => void
  apiHost: string
}

// Self-hosted: the `?route=u2f` view is served by this same app (see App.tsx),
// so the WebAuthn iframe loads from our own origin rather than a hosted domain.
const U2F_IFRAME_URL = `${window.location.origin}/?route=u2f`
const U2F_IFRAME_ORIGIN = window.location.origin

const U2FPromptIframeContainer = ({ contextData, onResponse, apiHost }: Props) => {
  const { t, i18n } = useTranslation('auth')
  const interfaceLanguage = getLocaleDescriptor(i18n.language).code
  const iframeRef = useRef<HTMLIFrameElement>(null)
  const iframeReady = useRef(false)

  useEffect(() => {
    if (iframeReady.current) {
      iframeRef.current?.contentWindow?.postMessage({ interfaceLanguage }, U2F_IFRAME_ORIGIN)
    }
  }, [interfaceLanguage])

  useEffect(() => {
    const messageHandler = (event: MessageEvent) => {
      log(LoggingDomain.U2F, 'Native client received message', event)
      const eventDoesNotComeFromU2FIFrame =
        event.source !== iframeRef.current?.contentWindow || event.origin !== U2F_IFRAME_ORIGIN
      if (eventDoesNotComeFromU2FIFrame) {
        log(LoggingDomain.U2F, 'Ignoring U2F message; source or origin does not match', event.origin, U2F_IFRAME_ORIGIN)
        return
      }

      const data = event.data as Record<string, unknown> | null
      if (!data || typeof data !== 'object') {
        return
      }

      if (data.mountedAuthView === true) {
        if (iframeRef.current?.contentWindow) {
          iframeReady.current = true
          log(LoggingDomain.U2F, 'Sending contextData to U2F iframe', contextData)
          iframeRef.current.contentWindow.postMessage(
            { username: contextData?.username, apiHost, interfaceLanguage },
            U2F_IFRAME_ORIGIN,
          )
        }
        return
      }

      const assertionResponse = data.assertionResponse
      if (assertionResponse && typeof assertionResponse === 'object' && !Array.isArray(assertionResponse)) {
        log(LoggingDomain.U2F, 'Received assertion response from U2F iframe', assertionResponse)
        onResponse(assertionResponse as Record<string, unknown>)
      }
    }

    window.addEventListener('message', messageHandler)

    return () => {
      window.removeEventListener('message', messageHandler)
    }
  }, [contextData, onResponse, apiHost, interfaceLanguage])

  return (
    <iframe
      ref={iframeRef}
      src={U2F_IFRAME_URL}
      className="h-40 w-full"
      title={t('challengeDevice')}
      allow="publickey-credentials-get"
      id="u2f"
    />
  )
}

export default U2FPromptIframeContainer
