import type { WebApplication } from '@/Application/WebApplication'
import { PrefKey } from '@standardrednotes/models'
import { ApplicationEvent } from '@standardrednotes/snjs'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'
import { dismissToast } from '@standardrednotes/toast'
import { observeTrashAlerts, trashThreshold } from './TrashAlerts'

jest.mock('@/Utils/addLocalizedToast', () => ({ addLocalizedToast: jest.fn(() => 'warning') }))
jest.mock('@standardrednotes/toast', () => ({ ToastType: { Regular: 'regular' }, dismissToast: jest.fn() }))

function fixture() {
  const values = new Map<PrefKey, number>()
  const rows = new Map<
    string,
    { uuid: string; trashed: boolean; decryptedSize?: number; text?: string; title?: string }
  >()
  let event!: (event: ApplicationEvent) => Promise<void>
  let update!: (data: { changed: unknown[]; inserted: unknown[]; removed: unknown[]; unerrored: unknown[] }) => void
  const getItems = jest.fn(() => [...rows.values()])
  const findItem = jest.fn((uuid: string) => rows.get(uuid))
  const stop = observeTrashAlerts({
    items: {
      getItems,
      findItem,
      addObserver: (_: unknown, fn: typeof update) => {
        update = fn
        return jest.fn()
      },
    },
    addEventObserver: (fn: typeof event) => {
      event = fn
      return jest.fn()
    },
    sessions: { getUser: () => ({ uuid: 'account' }) },
    serverGetJsonRequest: async () => ({ ok: true, data: { trashAlertItems: 2, trashAlertMiB: 1 } }),
    getPreference: (key: PrefKey) => values.get(key) ?? -1,
  } as unknown as WebApplication)
  return {
    rows,
    values,
    stop,
    getItems,
    findItem,
    event,
    update: () => update({ changed: [...rows.values()], inserted: [], removed: [], unerrored: [] }),
    start: async () => {
      await event(ApplicationEvent.LocalDataLoaded)
      await jest.advanceTimersByTimeAsync(800)
    },
  }
}

beforeEach(() => {
  jest.clearAllMocks()
  jest.mocked(addLocalizedToast).mockReturnValue('warning')
  jest.useFakeTimers()
})
afterEach(() => {
  jest.useRealTimers()
})

it('debounces account changes, avoids rescans and rearms below the item threshold', async () => {
  const f = fixture()
  try {
    f.rows.set('a', { uuid: 'a', trashed: true, title: '秘密', text: 'private' })
    f.rows.set('b', { uuid: 'b', trashed: false, decryptedSize: 2 ** 21 })
    await f.start()
    expect(addLocalizedToast).not.toHaveBeenCalled()
    f.rows.get('b')!.trashed = true
    f.update()
    jest.advanceTimersByTime(600)
    f.update()
    jest.advanceTimersByTime(799)
    expect(addLocalizedToast).not.toHaveBeenCalled()
    jest.advanceTimersByTime(1)
    expect(addLocalizedToast).toHaveBeenCalledTimes(1)
    f.update()
    jest.advanceTimersByTime(800)
    expect(addLocalizedToast).toHaveBeenCalledTimes(1)
    f.rows.get('b')!.trashed = false
    f.update()
    jest.advanceTimersByTime(800)
    expect(dismissToast).toHaveBeenCalledWith('warning')
    f.rows.set('c', { uuid: 'c', trashed: true, decryptedSize: 1 })
    f.update()
    jest.advanceTimersByTime(800)
    expect(addLocalizedToast).toHaveBeenCalledTimes(2)
    expect(f.getItems).toHaveBeenCalledTimes(1)
  } finally {
    f.stop()
  }
})

it('honours independent zero overrides, counts UTF-8 bytes and cancels pending alerts on sign-out', async () => {
  const f = fixture()
  try {
    f.values.set(PrefKey.TrashAlertItems, 0)
    f.values.set(PrefKey.TrashAlertMiB, 0)
    f.rows.set('a', { uuid: 'a', trashed: true, text: 'é', title: '' })
    f.rows.set('b', { uuid: 'b', trashed: true, decryptedSize: 2 ** 20 - 2 })
    await f.start()
    expect(addLocalizedToast).not.toHaveBeenCalled()
    f.values.set(PrefKey.TrashAlertMiB, 2)
    await f.event(ApplicationEvent.PreferencesChanged)
    jest.advanceTimersByTime(800)
    expect(addLocalizedToast).not.toHaveBeenCalled()
    f.values.delete(PrefKey.TrashAlertMiB)
    await f.event(ApplicationEvent.PreferencesChanged)
    jest.advanceTimersByTime(800)
    expect(addLocalizedToast).toHaveBeenCalledTimes(1)
    f.update()
    await f.event(ApplicationEvent.SignedOut)
    jest.advanceTimersByTime(800)
    expect(addLocalizedToast).toHaveBeenCalledTimes(1)
    expect(dismissToast).toHaveBeenCalledTimes(1)
    expect(f.findItem).toHaveBeenCalledTimes(2)
  } finally {
    f.stop()
  }
})

it('falls back for unset and malformed thresholds while keeping explicit zero', () => {
  for (const value of [undefined, -1, 1.5, NaN, 1_000_001]) {
    expect(trashThreshold(value, 10)).toBe(10)
  }
  expect(trashThreshold(0, 10)).toBe(0)
})
