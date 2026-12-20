import { useEffect } from 'react'
import { useApplication } from '@/Components/ApplicationProvider'
import { startMcpLease } from './assistantPresence'

/** One account-scoped MCP participant per note, shared over the existing collaboration awareness channel. */
export function useMcpPresence(noteUuid: string, userUuid?: string) {
  const app = useApplication()
  useEffect(() => {
    if (!userUuid || !noteUuid || !app.serverJsonRequest) {
      return
    }
    let disposed = false
    let activity: ReturnType<typeof startMcpLease> | undefined
    let controller: AbortController | undefined
    let timer: ReturnType<typeof setTimeout> | undefined
    const clear = () => {
      activity?.dispose()
      activity = undefined
    }
    const check = async () => {
      clearTimeout(timer)
      if (disposed || document.hidden || !navigator.onLine || app.sessions.getUser()?.uuid !== userUuid) {
        controller?.abort()
        clear()
        return
      }
      if (controller) {
        return
      }
      controller = new AbortController()
      const timeout = setTimeout(() => controller?.abort(), 4000)
      let retry = 5000
      try {
        const result = await app.serverJsonRequest<{ active: boolean }>(
          '/v1/mcp-tokens/presence',
          { noteUuid, editing: false },
          controller.signal,
        )
        if (disposed || controller.signal.aborted || app.sessions.getUser()?.uuid !== userUuid) {
          return
        }
        if (result.ok && result.data?.active === true) {
          const previous = activity
          activity = startMcpLease(noteUuid, userUuid)
          previous?.dispose()
        } else {
          clear()
          if (!result.ok) {
            retry = 60000
          }
        }
      } catch {
        clear()
        retry = 30000
      } finally {
        clearTimeout(timeout)
        controller = undefined
        if (!disposed) {
          timer = setTimeout(check, retry)
        }
      }
    }
    const wake = () => void check()
    window.addEventListener('online', wake)
    window.addEventListener('offline', wake)
    document.addEventListener('visibilitychange', wake)
    wake()
    return () => {
      disposed = true
      clearTimeout(timer)
      controller?.abort()
      clear()
      window.removeEventListener('online', wake)
      window.removeEventListener('offline', wake)
      document.removeEventListener('visibilitychange', wake)
    }
  }, [app, noteUuid, userUuid])
}
