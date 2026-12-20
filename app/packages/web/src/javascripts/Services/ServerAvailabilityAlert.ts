import { ToastType } from '@standardrednotes/toast'
import i18n from 'i18next'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'
import { showCollaborationThrottle } from '@/Components/SuperEditor/Collaboration/CollaborationThrottle'

/** Coalesce one outage across SDK calls, socket RPC and raw app-server fetches. */
export class ServerAvailabilityAlert {
  private lastToastAt = -Infinity
  constructor(private readonly now: () => number = Date.now) {}
  observeStatus(status: number): void {
    if (status === 429) {
      showCollaborationThrottle('request')
      return
    }
    if (status !== 502 || this.now() - this.lastToastAt < 30_000) {
      return
    }
    this.lastToastAt = this.now()
    addLocalizedToast({ type: ToastType.Error }, () => ({
      message: i18n.t('errors:serverTemporarilyUnavailable'),
    }))
  }
}

export async function fetchWithServerAvailability(
  alert: ServerAvailabilityAlert | undefined,
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  const response = await fetch(input, init)
  alert?.observeStatus(response.status)
  return response
}
