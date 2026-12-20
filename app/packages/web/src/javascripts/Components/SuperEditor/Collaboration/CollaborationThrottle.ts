import { ToastType } from '@standardrednotes/toast'
import i18n from 'i18next'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'

const throttleMessages = {
  request: 'errors:requestRateLimited',
  realtime: 'errors:realtimeRateLimited',
  collaboration: 'errors:collaborationRateLimited',
} as const

let lastNoticeAt = -Infinity

/** Multiple room/control failures in a burst produce one transient notice. */
export function showCollaborationThrottle(scope: 'collaboration' | 'realtime' | 'request' = 'collaboration'): void {
  if (Date.now() - lastNoticeAt < 30_000) {
    return
  }
  lastNoticeAt = Date.now()
  try {
    addLocalizedToast({ type: ToastType.Regular }, () => ({
      message: i18n.t(throttleMessages[scope]),
    }))
  } catch {
    // A notification must never interrupt room recovery.
  }
}
