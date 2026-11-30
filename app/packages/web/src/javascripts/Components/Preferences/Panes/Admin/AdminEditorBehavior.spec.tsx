/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { WebApplication } from '@/Application/WebApplication'
import AdminEditorBehavior from './AdminEditorBehavior'

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }))
jest.mock('@/Internationalization/useInterfaceLanguage', () => ({
  useInterfaceLanguageChoice: () => ({ policy: undefined }),
}))

it('saves the multi-cursor switch and reflects the current server policy without reloading', async () => {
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
    const label = Array.from(host.querySelectorAll('label')).find(
      (entry) => entry.textContent === 'allowLocalMultiCursor',
    )
    const checkbox = label?.querySelector('input')
    expect(checkbox?.checked).toBe(true)
    await act(async () => checkbox!.click())
    expect(save).toHaveBeenNthCalledWith(1, { editor: { localMultiCursorEnabled: false } })
    expect(read).toHaveBeenLastCalledWith('/v1/admin/editor-policy', expect.anything())
    expect(checkbox?.checked).toBe(false)
    await act(async () => checkbox!.click())
    expect(save).toHaveBeenNthCalledWith(2, { editor: { localMultiCursorEnabled: true } })
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('could not be saved')
    expect(checkbox?.checked).toBe(false)
    expect(read).toHaveBeenCalledTimes(2)
  } finally {
    await act(async () => root.unmount())
    host.remove()
  }
})
