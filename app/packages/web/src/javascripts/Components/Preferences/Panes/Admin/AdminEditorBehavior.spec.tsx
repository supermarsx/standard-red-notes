/** @jest-environment jsdom */
import { toastStore } from '@standardrednotes/toast'
jest.mock('@standardrednotes/toast', () => jest.requireActual('@standardrednotes/toast/src/index'))
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { WebApplication } from '@/Application/WebApplication'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import AdminEditorBehavior from './AdminEditorBehavior'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

jest.mock('@/Internationalization/useInterfaceLanguage', () => ({
  useInterfaceLanguageChoice: () => ({ policy: undefined }),
}))

it('saves the multi-cursor switch and reflects the current server policy without reloading', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const read = jest
    .fn()
    .mockResolvedValueOnce({ ok: true, data: {} })
    .mockResolvedValueOnce({ ok: true, data: { localMultiCursorEnabled: false } })
  const save = jest.fn().mockResolvedValueOnce({ status: 200 }).mockResolvedValueOnce({ status: 403 })
  const application = {
    sessions: { getUser: () => ({ uuid: 'admin' }) },
    legacyApi: { adminSetServerSettings: save },
    serverGetJsonRequest: read,
    getPreference: jest.fn(),
  } as unknown as WebApplication
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  try {
    await act(async () => root.render(<AdminEditorBehavior application={application} />))
    const notes = host.querySelector<HTMLSelectElement>('select:has(option[value="explorer"])')!
    expect(notes.value).toBe('account')
    expect(Array.from(notes.options, (option) => option.text).slice(1)).toEqual([
      'Notes explorer tab',
      'Notes side panel',
    ])
    const label = Array.from(host.querySelectorAll('label')).find(
      (entry) => entry.textContent === 'Allow multi-cursor editing',
    )
    const checkbox = label?.querySelector('input')
    expect(checkbox?.checked).toBe(true)
    await act(async () => checkbox!.click())
    expect(save).toHaveBeenNthCalledWith(1, { editor: { localMultiCursorEnabled: false } })
    expect(read).toHaveBeenLastCalledWith('/v1/admin/editor-policy', expect.anything())
    expect(checkbox?.checked).toBe(false)
    await act(() => changeLanguage('pt-PT'))
    await act(async () => checkbox!.click())
    expect(save).toHaveBeenNthCalledWith(2, { editor: { localMultiCursorEnabled: true } })
    expect(toastStore.get().at(-1)?.message).toBe('Não foi possível guardar a política do editor.')
    expect(checkbox?.checked).toBe(false)
    expect(read).toHaveBeenCalledTimes(2)
  } finally {
    await act(async () => root.unmount())
    host.remove()
  }
})
