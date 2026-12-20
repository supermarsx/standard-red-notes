import { WebApplication } from '@/Application/WebApplication'
import { FunctionComponent, useCallback, useState, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { ApplicationEvent } from '@standardrednotes/snjs'
import { isSameDay } from '@/Utils'
import Button from '@/Components/Button/Button'
import PreferencesGroup from '../../PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '../../PreferencesComponents/PreferencesSegment'
import { Title, Text } from '../../PreferencesComponents/Content'

type Props = {
  application: WebApplication
}

const Protections: FunctionComponent<Props> = ({ application }) => {
  const { t, i18n } = useTranslation('settings')
  const enableProtections = () => {
    application.clearProtectionSession().catch(console.error)
  }

  const [hasProtections, setHasProtections] = useState(() => application.hasProtectionSources())

  const getProtectionExpiry = useCallback((): Date | null => {
    const protectionExpiry = application.getProtectionSessionExpiryDate()
    return protectionExpiry > new Date() ? protectionExpiry : null
  }, [application])

  const [expiry, setExpiry] = useState(getProtectionExpiry)

  useEffect(() => {
    const removeUnprotectedSessionBeginObserver = application.addEventObserver(async () => {
      setExpiry(getProtectionExpiry())
    }, ApplicationEvent.UnprotectedSessionBegan)

    const removeUnprotectedSessionEndObserver = application.addEventObserver(async () => {
      setExpiry(getProtectionExpiry())
    }, ApplicationEvent.UnprotectedSessionExpired)

    const removeKeyStatusChangedObserver = application.addEventObserver(async () => {
      setHasProtections(application.hasProtectionSources())
    }, ApplicationEvent.KeyStatusChanged)

    return () => {
      removeUnprotectedSessionBeginObserver()
      removeUnprotectedSessionEndObserver()
      removeKeyStatusChangedObserver()
    }
  }, [application, getProtectionExpiry])

  if (!hasProtections) {
    return null
  }

  const expiresAt = expiry?.toLocaleString(i18n.resolvedLanguage ?? i18n.language, {
    ...(expiry && !isSameDay(expiry, new Date()) ? { weekday: 'long', day: 'numeric', month: 'short' } : {}),
    hour: 'numeric',
    minute: 'numeric',
  })

  return (
    <PreferencesGroup>
      <PreferencesSegment>
        <Title>{t('noteProtectionsTitle')}</Title>
        {expiresAt ? (
          <Text className="text-info">{t('noteProtectionsExpiry', { time: expiresAt })}</Text>
        ) : (
          <Text className="text-info">{t('noteProtectionsEnabled')}</Text>
        )}
        <Text className="mt-2">{t('noteProtectionsHelp')}</Text>
        {expiresAt && <Button className="mt-3" primary label={t('noteProtectionsEnd')} onClick={enableProtections} />}
      </PreferencesSegment>
    </PreferencesGroup>
  )
}

export default Protections
