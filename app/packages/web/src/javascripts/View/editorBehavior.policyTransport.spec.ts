/** @jest-environment jsdom */
import type { WebApplication } from '@/Application/WebApplication'
import { refreshInterfaceLanguagePolicy } from '@/Internationalization/useInterfaceLanguage'
import { isNotesPanelEnabled, NOTES_PANEL, recurringSubtasksEnabled, refreshEditorBehavior } from './editorBehavior'

function applicationFixture(signedIn = true) {
  const getUser = jest.fn((): { uuid: string } | undefined => (signedIn ? { uuid: 'account' } : undefined))
  const serverGetJsonRequest = jest.fn()
  const httpOnlyJsonRequest = jest.fn()
  const application = {
    sessions: { getUser },
    serverGetJsonRequest,
    httpOnlyJsonRequest,
  } as unknown as WebApplication
  return { application, getUser, serverGetJsonRequest, httpOnlyJsonRequest }
}

it('reads editor and language policy with the socket-first helper for an authenticated account', async () => {
  const { application, serverGetJsonRequest, httpOnlyJsonRequest } = applicationFixture()
  serverGetJsonRequest
    .mockResolvedValueOnce({ ok: true, data: { allowRecurringSubtasks: false } })
    .mockResolvedValueOnce({ ok: true, data: { interfaceLanguage: 'pt-PT' } })

  await Promise.all([refreshEditorBehavior(application), refreshInterfaceLanguagePolicy(application)])

  expect(serverGetJsonRequest.mock.calls).toEqual([
    ['/v1/admin/editor-policy', expect.any(AbortSignal)],
    ['/v1/admin/language-policy', expect.any(AbortSignal)],
  ])
  expect(httpOnlyJsonRequest).not.toHaveBeenCalled()
  expect(recurringSubtasksEnabled(application)).toBe(false)
})

it('keeps the public language endpoint available before a session exists', async () => {
  const { application, serverGetJsonRequest, httpOnlyJsonRequest } = applicationFixture(false)
  httpOnlyJsonRequest.mockResolvedValue({ ok: true, data: { interfaceLanguage: 'pt-PT' } })

  await Promise.all([refreshEditorBehavior(application), refreshInterfaceLanguagePolicy(application)])

  expect(serverGetJsonRequest).not.toHaveBeenCalled()
  expect(httpOnlyJsonRequest.mock.calls).toEqual([
    ['GET', '/v1/admin/language-policy', undefined, expect.any(AbortSignal)],
  ])
})

it('coalesces editor policy reads and disregards the result after the account changes', async () => {
  const { application, getUser, serverGetJsonRequest } = applicationFixture()
  let complete!: (result: { ok: boolean; data: { allowRecurringSubtasks: boolean } }) => void
  serverGetJsonRequest.mockReturnValueOnce(
    new Promise((resolve) => {
      complete = resolve
    }),
  )
  const first = refreshEditorBehavior(application)
  const second = refreshEditorBehavior(application)
  expect(serverGetJsonRequest).toHaveBeenCalledTimes(1)
  getUser.mockReturnValue({ uuid: 'another-account' })
  complete({ ok: true, data: { allowRecurringSubtasks: false } })
  await Promise.all([first, second])
  expect(recurringSubtasksEnabled(application)).toBe(true)
})

it('reads language policy again after a settings save while an earlier read is pending', async () => {
  const { application, serverGetJsonRequest } = applicationFixture()
  let complete!: (result: { ok: boolean; data: { interfaceLanguage: string } }) => void
  serverGetJsonRequest
    .mockReturnValueOnce(
      new Promise((resolve) => {
        complete = resolve
      }),
    )
    .mockResolvedValueOnce({ ok: true, data: { interfaceLanguage: 'pt-PT' } })

  const boot = refreshInterfaceLanguagePolicy(application)
  const afterSave = refreshInterfaceLanguagePolicy(application, true)
  expect(serverGetJsonRequest).toHaveBeenCalledTimes(1)
  complete({ ok: true, data: { interfaceLanguage: 'auto' } })
  await Promise.all([boot, afterSave])
  expect(serverGetJsonRequest).toHaveBeenCalledTimes(2)
})

it('shares a fresh editor policy across sequential editor mounts and refreshes immediately after a write', async () => {
  const { application, serverGetJsonRequest } = applicationFixture()
  const now = jest.spyOn(Date, 'now').mockReturnValue(100_000)
  serverGetJsonRequest
    .mockResolvedValueOnce({ ok: true, data: { allowRecurringSubtasks: false } })
    .mockResolvedValueOnce({ ok: true, data: { allowRecurringSubtasks: true } })
    .mockResolvedValueOnce({ ok: true, data: { allowRecurringSubtasks: false } })

  try {
    await refreshEditorBehavior(application)
    await refreshEditorBehavior(application)
    expect(serverGetJsonRequest).toHaveBeenCalledTimes(1)
    expect(recurringSubtasksEnabled(application)).toBe(false)

    // The administrator's save can overlap a fetch triggered by an editor.
    now.mockReturnValue(131_000)
    const active = refreshEditorBehavior(application)
    const afterSave = refreshEditorBehavior(application, true)
    await Promise.all([active, afterSave])
    expect(serverGetJsonRequest).toHaveBeenCalledTimes(3)
    expect(recurringSubtasksEnabled(application)).toBe(false)
  } finally {
    now.mockRestore()
  }
})

it('defaults to Explorer and applies only boolean Notes panel policies for the current account', async () => {
  const { application, serverGetJsonRequest, getUser } = applicationFixture()
  expect(isNotesPanelEnabled(application)).toBe(false)
  const getPreference = jest.fn().mockReturnValue(true)
  Object.assign(application, { getPreference })
  expect(isNotesPanelEnabled(application)).toBe(true)
  expect(getPreference).toHaveBeenCalledWith(NOTES_PANEL)
  serverGetJsonRequest.mockResolvedValueOnce({ ok: true, data: { notesPanelEnabled: false } })
  await refreshEditorBehavior(application)
  expect(isNotesPanelEnabled(application)).toBe(false)
  getUser.mockReturnValue({ uuid: 'other' })
  expect(isNotesPanelEnabled(application)).toBe(true)
  getPreference.mockReturnValue(false)
  serverGetJsonRequest.mockResolvedValueOnce({ ok: true, data: { notesPanelEnabled: true } })
  await refreshEditorBehavior(application)
  expect(isNotesPanelEnabled(application)).toBe(true)
  serverGetJsonRequest.mockResolvedValueOnce({ ok: true, data: { notesPanelEnabled: 'true' } })
  await refreshEditorBehavior(application, true)
  expect(isNotesPanelEnabled(application)).toBe(false)
})
