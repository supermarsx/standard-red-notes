import { Username } from '@standardrednotes/snjs'
import { ChallengePrompt } from '@standardrednotes/services'
import { RefObject, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { WebApplication } from '@/Application/WebApplication'

import Button from '../Button/Button'
import Icon from '../Icon/Icon'

import { InputValue } from './InputValue'
import U2FPromptIframeContainer from './U2FPromptIframeContainer'
import { isAndroid } from '@standardrednotes/ui-services'

type Props = {
  application: WebApplication
  onValueChange: (value: InputValue['value'], prompt: ChallengePrompt) => void
  prompt: ChallengePrompt
  buttonRef: RefObject<HTMLButtonElement | null>
  contextData?: Record<string, unknown>
}

const U2FPrompt = ({ application, onValueChange, prompt, buttonRef, contextData }: Props) => {
  const { t } = useTranslation('auth')
  const [authenticatorResponse, setAuthenticatorResponse] = useState<Record<string, unknown> | null>(null)
  const [failed, setFailed] = useState(false)

  if (!application.isFullU2FClient && !isAndroid()) {
    return (
      <U2FPromptIframeContainer
        contextData={contextData}
        apiHost={application.getHost.execute().getValue() || window.defaultSyncServer}
        onResponse={(response) => {
          onValueChange(response, prompt)
        }}
      />
    )
  } else {
    return (
      <div className="min-w-76">
        {failed && (
          <div className="text-danger" role="alert">
            {t('challengeDeviceFailed')}
          </div>
        )}
        <Button
          primary
          fullWidth
          colorStyle={authenticatorResponse ? 'success' : 'info'}
          onClick={async () => {
            setFailed(false)
            const usernameOrError = Username.create((contextData as { username: string }).username)
            if (usernameOrError.isFailed()) {
              setFailed(true)
              return
            }
            const username = usernameOrError.getValue()

            let authenticatorResponse: Record<string, unknown> | null
            if (isAndroid()) {
              const authenticatorOptionsOrError = await application.getAuthenticatorAuthenticationOptions.execute({
                username: username.value,
              })
              if (authenticatorOptionsOrError.isFailed()) {
                setFailed(true)
                return
              }
              const authenticatorOptions = authenticatorOptionsOrError.getValue()

              authenticatorResponse = await application.mobileDevice.authenticateWithU2F(
                JSON.stringify(authenticatorOptions),
              )
            } else {
              const authenticatorResponseOrError = await application.getAuthenticatorAuthenticationResponse.execute({
                username: username.value,
              })

              if (authenticatorResponseOrError.isFailed()) {
                setFailed(true)
                return
              }

              authenticatorResponse = authenticatorResponseOrError.getValue()
            }

            if (authenticatorResponse === null) {
              setFailed(true)
              return
            }

            setAuthenticatorResponse(authenticatorResponse)
            onValueChange(authenticatorResponse, prompt)
          }}
          ref={buttonRef}
        >
          {authenticatorResponse ? (
            <span className="flex items-center justify-center gap-3">
              <Icon type="check-circle" />
              {t('challengeDeviceVerified')}
            </span>
          ) : (
            t('challengeDevice')
          )}
        </Button>
      </div>
    )
  }
}

export default U2FPrompt
