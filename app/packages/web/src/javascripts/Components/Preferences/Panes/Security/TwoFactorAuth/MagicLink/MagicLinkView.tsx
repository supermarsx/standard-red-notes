import { FunctionComponent, useCallback, useEffect, useState } from 'react'
import { observer } from 'mobx-react-lite'
import { useTranslation } from 'react-i18next'

import PreferencesGroup from '@/Components/Preferences/PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '@/Components/Preferences/PreferencesComponents/PreferencesSegment'
import { Title, Text } from '@/Components/Preferences/PreferencesComponents/Content'
import { WebApplication } from '@/Application/WebApplication'
import Switch from '@/Components/Switch/Switch'

type Props = {
  application: WebApplication
}

type MagicLinkError = 'magicLinkStatusFailed' | 'magicLinkUpdateFailed' | 'magicLinkDeliveryUnavailable'

// Older servers report unavailable email delivery as message text.
const emailDeliveryUnavailable = 'Email delivery is not configured. Magic-link sign-in cannot be enabled.'

const MagicLinkView: FunctionComponent<Props> = ({ application }) => {
  const { t } = useTranslation('settings')
  const [enabled, setEnabled] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<MagicLinkError>()

  const loadStatus = useCallback(async () => {
    setError(undefined)
    setLoading(true)
    try {
      const isEnabled = await application.mfa.isMagicLinkEnabled()
      setEnabled(isEnabled)
    } catch {
      setError('magicLinkStatusFailed')
    } finally {
      setLoading(false)
    }
  }, [application])

  useEffect(() => {
    loadStatus().catch(console.error)
  }, [loadStatus])

  const handleToggle = useCallback(
    async (newValue: boolean) => {
      setError(undefined)
      setLoading(true)
      const previous = enabled
      setEnabled(newValue)
      try {
        await application.mfa.setMagicLinkEnabled(newValue)
      } catch (cause) {
        setEnabled(previous)
        setError(
          newValue && cause instanceof Error && cause.message === emailDeliveryUnavailable
            ? 'magicLinkDeliveryUnavailable'
            : 'magicLinkUpdateFailed',
        )
      } finally {
        setLoading(false)
      }
    },
    [application, enabled],
  )

  if (application.sessions.getUser() === undefined) {
    return null
  }

  return (
    <PreferencesGroup>
      <PreferencesSegment>
        <div className="flex flex-row items-center">
          <div className="flex flex-grow flex-col">
            <Title>{t('magicLinkTitle')}</Title>
            <Text>{t('magicLinkDescription')}</Text>
          </div>
          <Switch
            aria-label={t('magicLinkTitle')}
            checked={enabled}
            disabled={loading}
            onChange={(checked) => {
              handleToggle(checked).catch(console.error)
            }}
          />
        </div>
        {error && (
          <div className="mt-2" role="alert">
            <Text className="text-danger">{t(error)}</Text>
          </div>
        )}
      </PreferencesSegment>
    </PreferencesGroup>
  )
}

export default observer(MagicLinkView)
