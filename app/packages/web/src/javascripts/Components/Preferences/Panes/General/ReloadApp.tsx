import { FunctionComponent, useCallback, useEffect, useState } from 'react'
import { observer } from 'mobx-react-lite'
import { Trans, useTranslation } from 'react-i18next'
import { alertDialog, confirmDialog } from '@standardrednotes/ui-services'
import { Subtitle, Text, Title } from '@/Components/Preferences/PreferencesComponents/Content'
import Button from '@/Components/Button/Button'
import PreferencesGroup from '../../PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '../../PreferencesComponents/PreferencesSegment'
import { reloadApplicationClearingCaches } from '@/Utils/AppCacheReset'

/**
 * Standard Red Notes: "Reload app and clear cached files".
 *
 * Recovers a browser that is stuck on program files from a previous release —
 * a service worker shell cache that outlived its deploy, or (as happened in
 * production) one poisoned with a reverse-proxy error page during an outage.
 * The service worker evicts old caches on activate by itself; this is the
 * manual escape hatch for when it cannot, e.g. the poisoned entry belongs to
 * the CURRENT cache name.
 *
 * It clears CACHED PROGRAM FILES ONLY. See Utils/AppCacheReset for the storage
 * boundary — notes, files, keys, the session and unsynced writes live in
 * IndexedDB/localStorage and are never touched, which is why the copy below can
 * promise that plainly. Users must not be scared away from a safe action, and
 * must not be misled into a destructive one.
 */
const ReloadApp: FunctionComponent = () => {
  const { t, i18n } = useTranslation('settings')

  const [isOffline, setIsOffline] = useState(() => typeof navigator !== 'undefined' && navigator.onLine === false)
  const [isReloading, setIsReloading] = useState(false)

  useEffect(() => {
    const update = () => setIsOffline(navigator.onLine === false)
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [])

  const reload = useCallback(async () => {
    // Offline is a warn-and-let-them-choose, not a block. Clearing the shell
    // while offline can leave the app unable to boot until connectivity
    // returns (there is no cached copy left to fall back to), but a user whose
    // app is broken by a bad cache may have no other route back — and refusing
    // outright would make the control useless in exactly the case it exists
    // for. So the offline consequence is stated in the confirmation itself.
    const descriptionKey = isOffline ? 'settingsReloadConfirmOfflineDescription' : 'settingsReloadConfirmDescription'
    const confirmed = await confirmDialog({
      text: () => i18n.t(descriptionKey, { ns: 'settings' }),
      title: () => i18n.t('settings:settingsReloadConfirm'),
      confirmButtonText: () => i18n.t('settings:settingsReloadTitle'),
      confirmButtonStyle: isOffline ? 'danger' : 'info',
    })

    if (!confirmed) {
      return
    }

    setIsReloading(true)

    try {
      await reloadApplicationClearingCaches()
    } catch {
      setIsReloading(false)
      void alertDialog({
        text: () => i18n.t('settings:settingsReloadError'),
        title: () => i18n.t('settings:settingsReloadErrorTitle'),
      })
    }
  }, [i18n, isOffline])

  return (
    <PreferencesGroup>
      <PreferencesSegment>
        <Title>{t('settingsReloadTitle')}</Title>
        <Subtitle>{t('settingsReloadSubtitle')}</Subtitle>

        <Text className="mt-2">{t('settingsReloadExplanation')}</Text>
        <Text className="mt-2">
          <Trans t={t} i18nKey="settingsReloadDataSafety" />
        </Text>

        {isOffline && (
          // The wrapper carries the hook: <Text> renders only children+className
          // and drops any other prop, so the attribute must live outside it.
          <div data-test="reload-app-offline-warning">
            <Text className="text-warning mt-2">{t('settingsReloadOffline')}</Text>
          </div>
        )}

        <div className="mt-3">
          <Button
            loading={isReloading}
            label={t(isReloading ? 'settingsReloadProgress' : 'settingsReloadAction')}
            disabled={isReloading}
            onClick={reload}
          />
        </div>
      </PreferencesSegment>
    </PreferencesGroup>
  )
}

export default observer(ReloadApp)
