import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { PrefKey } from '@standardrednotes/models'
import type { WebApplication } from '@/Application/WebApplication'
import { initializeI18n } from '@/Internationalization/i18n'
import TrashAlerts from './TrashAlerts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('saves personal thresholds separately from admin defaults and restores inheritance', async () => {
  initializeI18n()
  const preferences = new Map<PrefKey, number>()
  const setPreference = jest.fn(async (key: PrefKey, value: number) => {
    preferences.set(key, value)
  })
  const application = {
    sessions: { getUser: () => undefined },
    getPreference: (key: PrefKey) => preferences.get(key) ?? -1,
    setPreference,
  } as unknown as WebApplication
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  const edit = async (index: number, value: string) => {
    const input = container.querySelectorAll('input')[index]
    await act(async () => {
      input.focus()
      input.value = value
      input.blur()
    })
  }
  try {
    await act(async () => root.render(<TrashAlerts application={application} />))
    await edit(0, '0')
    expect(setPreference).toHaveBeenLastCalledWith(PrefKey.TrashAlertItems, 0)
    await edit(1, '-2')
    expect(setPreference).toHaveBeenCalledTimes(1)
    await act(async () => container.querySelector('button')!.click())
    expect(setPreference).toHaveBeenLastCalledWith(PrefKey.TrashAlertItems, -1)
    const save = jest.fn().mockResolvedValue(undefined)
    await act(async () => root.render(<TrashAlerts application={application} save={save} />))
    await edit(1, '200')
    expect(save).toHaveBeenCalledWith({ trashAlertMiB: 200 })
    expect(setPreference).toHaveBeenCalledTimes(2)
  } finally {
    act(() => root.unmount())
    container.remove()
  }
})
