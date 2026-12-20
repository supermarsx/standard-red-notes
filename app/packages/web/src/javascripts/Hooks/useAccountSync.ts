import { alertDialog } from '@standardrednotes/ui-services'
import type { WebApplication } from '@/Application/WebApplication'
import i18n from '@/Internationalization/i18n'
import { SyncQueueStrategy } from '@standardrednotes/snjs'
import { useState } from 'react'

export function useAccountSync(application: WebApplication) {
  const [syncing, setSyncing] = useState(false)
  const [lastSyncDate, setLastSyncDate] = useState(() => application.sync.getLastSyncDate())

  const syncNow = async () => {
    setSyncing(true)
    try {
      const response = await application.sync.sync({
        queueStrategy: SyncQueueStrategy.ForceSpawnNew,
        checkIntegrity: true,
      })
      if (response && (response as { error?: unknown }).error) {
        void alertDialog({ text: () => i18n.t('settings:syncNowFailed') }).catch(console.error)
      } else {
        setLastSyncDate(application.sync.getLastSyncDate())
      }
    } catch (error) {
      console.error(error)
      void alertDialog({ text: () => i18n.t('settings:syncNowFailed') }).catch(console.error)
    } finally {
      setSyncing(false)
    }
  }

  return { syncing, lastSyncDate, syncNow }
}
