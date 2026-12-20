import { ToastType } from '@standardrednotes/toast'
import i18n from 'i18next'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'
import type { CollaborationPresenceActivity } from './EphemeralRoomPresence'

/** Render one memory-only in-app activity notification. No item is persisted. */
export function showCollaborationPresenceActivity(
  activity: Pick<CollaborationPresenceActivity, 'action' | 'label'> &
    Partial<Pick<CollaborationPresenceActivity, 'userUuid'>>,
  localUserUuid?: string,
): void {
  if (localUserUuid && activity.userUuid === localUserUuid) {
    return
  }
  try {
    const key = activity.action === 'joined' ? 'sharing:collabPresenceJoined' : 'sharing:collabPresenceLeft'
    addLocalizedToast({ type: ToastType.Regular }, () => ({
      message: i18n.t(key, { name: activity.label }),
    }))
  } catch {
    // A transient notification failure cannot affect collaboration state.
  }
}
