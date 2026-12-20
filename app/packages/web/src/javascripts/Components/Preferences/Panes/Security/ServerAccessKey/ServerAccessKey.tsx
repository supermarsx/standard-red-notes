import { FunctionComponent, useCallback, useState } from 'react'
import { observer } from 'mobx-react-lite'
import { Trans, useTranslation } from 'react-i18next'
import {
  readSharedServerAccessKey,
  persistSharedServerAccessKey,
  clearSharedServerAccessKey,
} from '@standardrednotes/snjs'
import { ToastType } from '@standardrednotes/toast'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'
import i18n from '@/Internationalization/i18n'

import { Subtitle, Text, Title } from '@/Components/Preferences/PreferencesComponents/Content'
import PreferencesGroup from '@/Components/Preferences/PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '@/Components/Preferences/PreferencesComponents/PreferencesSegment'
import HorizontalSeparator from '@/Components/Shared/HorizontalSeparator'
import Button from '@/Components/Button/Button'
import DecoratedInput from '@/Components/Input/DecoratedInput'

/**
 * Standard Red Notes: lets the user enter a server-wide shared access key.
 *
 * This is an instance-level OBFUSCATION key provided by the self-hosted server
 * operator — NOT your account password and NOT end-to-end security. It only lets
 * this device pass an optional gateway gate that makes the server refuse clients
 * that do not present it. The key is stored locally on this device (localStorage,
 * never synced) and attached as a header on outgoing requests.
 */
const ServerAccessKey: FunctionComponent = () => {
  const { t } = useTranslation(['settings', 'common'])
  const [value, setValue] = useState<string>(() => readSharedServerAccessKey() ?? '')
  const [savedKeyPresent, setSavedKeyPresent] = useState<boolean>(() => (readSharedServerAccessKey() ?? '') !== '')

  const handleSave = useCallback(() => {
    const trimmed = value.trim()
    if (trimmed.length === 0) {
      clearSharedServerAccessKey()
      setSavedKeyPresent(false)
      addLocalizedToast({ type: ToastType.Success }, () => ({ message: i18n.t('settings:serverAccessKeyCleared') }))
      return
    }

    persistSharedServerAccessKey(trimmed)
    setValue(trimmed)
    setSavedKeyPresent(true)
    addLocalizedToast({ type: ToastType.Success }, () => ({
      message: i18n.t('settings:serverAccessKeySaved'),
    }))
  }, [value])

  const handleClear = useCallback(() => {
    clearSharedServerAccessKey()
    setValue('')
    setSavedKeyPresent(false)
    addLocalizedToast({ type: ToastType.Success }, () => ({ message: i18n.t('settings:serverAccessKeyCleared') }))
  }, [])

  return (
    <PreferencesGroup>
      <PreferencesSegment>
        <Title>{t('serverAccessKeyTitle')}</Title>
        <Text>
          <Trans t={t} i18nKey="serverAccessKeyHelp" />
        </Text>
        <Text className="mt-2">
          <Trans t={t} i18nKey="serverAccessKeyPrivacy" />
        </Text>
      </PreferencesSegment>

      <HorizontalSeparator classes="my-4" />

      <PreferencesSegment>
        <Subtitle>{t('serverAccessKeyForDevice')}</Subtitle>
        <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center">
          <DecoratedInput
            className={{ container: 'min-w-0 flex-grow' }}
            type="password"
            aria-label={t('serverAccessKeyForDevice')}
            placeholder={t('serverAccessKeyPlaceholder')}
            dir="ltr"
            value={value}
            onChange={(newValue) => setValue(newValue)}
          />
          <Button className="flex-shrink-0" label={t('common:save')} primary onClick={handleSave} />
          {savedKeyPresent && <Button className="flex-shrink-0" label={t('common:clear')} onClick={handleClear} />}
        </div>
        <Text className="mt-2">{t(savedKeyPresent ? 'serverAccessKeyConfigured' : 'serverAccessKeyUnconfigured')}</Text>
      </PreferencesSegment>
    </PreferencesGroup>
  )
}

export default observer(ServerAccessKey)
