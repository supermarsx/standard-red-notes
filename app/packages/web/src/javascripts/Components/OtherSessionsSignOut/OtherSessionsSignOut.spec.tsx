/**
 * @jest-environment jsdom
 */
import { act, createElement } from 'react'
import { createRoot, Root } from 'react-dom/client'
import { API_MESSAGE_GENERIC_SYNC_FAIL } from '@standardnotes/services'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import SignOutView from '../Preferences/Panes/Account/SignOutView'

import OtherSessionsSignOut from './OtherSessionsSignOut'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

type ApplicationMock = ReturnType<typeof makeApplication>

const makeApplication = () => ({
  hasAccount: () => true,
  accountMenuController: {
    otherSessionsSignOut: true,
    setOtherSessionsSignOut: jest.fn(),
    setSigningOut: jest.fn(),
  },
  openSessionsModal: jest.fn(),
  revokeAllOtherSessions: jest.fn(),
  alerts: {
    alert: jest.fn().mockResolvedValue(undefined),
  },
})

let container: HTMLElement
let root: Root
let application: ApplicationMock

beforeEach(async () => {
  initializeI18n()
  await changeLanguage('en-US')
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  application = makeApplication()
})

afterEach(async () => {
  act(() => {
    root.unmount()
  })
  container.remove()
  await changeLanguage('en-US')
})

const renderDialog = async () => {
  await act(async () => {
    root.render(createElement(OtherSessionsSignOut, { application: application as never }))
  })
}

const clickEndSessions = async () => {
  const button = Array.from(document.body.querySelectorAll('button')).find((candidate) =>
    candidate.textContent?.includes('End sessions'),
  )
  expect(button).toBeDefined()

  await act(async () => {
    button?.click()
  })
}

describe('OtherSessionsSignOut', () => {
  it('closes and announces success only after every requested session is confirmed revoked', async () => {
    application.revokeAllOtherSessions.mockResolvedValue({
      requestedSessionIds: ['other-a', 'other-b'],
      revokedSessionIds: ['other-a', 'other-b'],
      failures: [],
      sessions: [],
    })

    await renderDialog()
    await clickEndSessions()

    expect(application.accountMenuController.setOtherSessionsSignOut).toHaveBeenCalledWith(false)
    expect(application.alerts.alert).toHaveBeenCalledWith(
      'You have successfully ended your other sessions.',
      undefined,
      'Finish',
    )
  })

  it('keeps the dialog open and reports a partial failure without announcing success', async () => {
    application.revokeAllOtherSessions.mockResolvedValue({
      requestedSessionIds: ['other-a', 'other-b'],
      revokedSessionIds: ['other-a'],
      failures: [{ sessionId: 'other-b', message: 'Server refused the request.' }],
      sessions: [],
    })

    await renderDialog()
    await clickEndSessions()

    expect(application.accountMenuController.setOtherSessionsSignOut).not.toHaveBeenCalled()
    expect(application.alerts.alert).not.toHaveBeenCalled()
    expect(document.body.querySelector('[role="alert"]')?.textContent).toBe(
      'Other sessions ended: 1 of 2. Sessions that could not be ended: 1. Please try again.',
    )
  })

  it('reports a total failure without closing or announcing success', async () => {
    application.revokeAllOtherSessions.mockResolvedValue({
      requestedSessionIds: ['other-a', 'other-b'],
      revokedSessionIds: [],
      failures: [
        { sessionId: 'other-a', message: 'Server refused the request.' },
        { sessionId: 'other-b', message: 'Server refused the request.' },
      ],
      sessions: [],
    })

    await renderDialog()
    await clickEndSessions()

    expect(application.accountMenuController.setOtherSessionsSignOut).not.toHaveBeenCalled()
    expect(application.alerts.alert).not.toHaveBeenCalled()
    expect(document.body.querySelector('[role="alert"]')?.textContent).toBe(
      'No other sessions were ended. Sessions that could not be ended: 2 of 2. Please try again.',
    )
  })

  it('surfaces a rejected list request without closing or announcing success', async () => {
    application.revokeAllOtherSessions.mockRejectedValue(new Error('Network unavailable'))

    await renderDialog()
    await clickEndSessions()

    expect(application.accountMenuController.setOtherSessionsSignOut).not.toHaveBeenCalled()
    expect(application.alerts.alert).not.toHaveBeenCalled()
    expect(document.body.querySelector('[role="alert"]')?.textContent).toBe(
      'Other sessions could not be ended: Network unavailable',
    )
    await act(async () => changeLanguage('pt-PT'))
    expect(document.body.querySelector('[role="alert"]')?.textContent).toBe(
      'Não foi possível terminar as outras sessões: Network unavailable',
    )
    expect(application.revokeAllOtherSessions).toHaveBeenCalledTimes(1)
  })

  it('updates pending controls and partial results during a language change without repeating the request', async () => {
    let settle!: (result: {
      requestedSessionIds: string[]
      revokedSessionIds: string[]
      failures: { sessionId: string; message: string }[]
    }) => void
    application.revokeAllOtherSessions.mockReturnValueOnce(new Promise((resolve) => (settle = resolve)))
    await renderDialog()
    await clickEndSessions()
    const dialog = document.body.querySelector('[role="alertdialog"]')!
    const pending = [...dialog.querySelectorAll('button')].find((item) => item.textContent === 'Ending sessions…')!
    expect(pending.disabled).toBe(true)

    await act(async () => changeLanguage('ar'))
    expect(document.body.querySelector('[role="alertdialog"]')).toBe(dialog)
    expect(document.getElementById(dialog.getAttribute('aria-labelledby')!)?.textContent).toBe(
      'هل تريد إنهاء جميع الجلسات الأخرى؟',
    )
    expect(pending.textContent).toBe('جارٍ إنهاء الجلسات…')
    expect(pending.disabled).toBe(true)
    expect(dialog.querySelector<HTMLButtonElement>('button[aria-label="إغلاق"]')?.disabled).toBe(true)
    expect(application.revokeAllOtherSessions).toHaveBeenCalledTimes(1)

    await act(async () =>
      settle({
        requestedSessionIds: ['a', 'b'],
        revokedSessionIds: ['a'],
        failures: [{ sessionId: 'b', message: 'Server refused' }],
      }),
    )
    const error = dialog.querySelector('[role="alert"]')!
    const numeral = new Intl.NumberFormat('ar')
    expect(error.textContent).toContain(`${numeral.format(1)} من أصل ${numeral.format(2)}`)
    await act(async () => changeLanguage('pt-PT'))
    expect(dialog.querySelector('[role="alert"]')).toBe(error)
    expect(error.textContent).toBe(
      'Outras sessões terminadas: 1 de 2. Sessões que não foi possível terminar: 1. Tente novamente.',
    )
    expect(pending.disabled).toBe(false)
    expect(application.accountMenuController.setOtherSessionsSignOut).not.toHaveBeenCalled()
    expect(application.revokeAllOtherSessions).toHaveBeenCalledTimes(1)
  })

  it('uses the active language when a pending request completes successfully', async () => {
    let settle!: (result: { requestedSessionIds: string[]; revokedSessionIds: string[]; failures: never[] }) => void
    application.revokeAllOtherSessions.mockReturnValueOnce(new Promise((resolve) => (settle = resolve)))
    await renderDialog()
    await clickEndSessions()
    await act(async () => changeLanguage('pt-PT'))
    await act(async () => settle({ requestedSessionIds: ['a'], revokedSessionIds: ['a'], failures: [] }))
    expect(application.accountMenuController.setOtherSessionsSignOut).toHaveBeenCalledWith(false)
    expect(application.alerts.alert).toHaveBeenCalledWith(
      'As suas outras sessões foram terminadas com sucesso.',
      undefined,
      'Concluir',
    )
    expect(application.revokeAllOtherSessions).toHaveBeenCalledTimes(1)
  })

  it('localizes a known connection failure without dismissing the dialog', async () => {
    application.revokeAllOtherSessions.mockRejectedValueOnce(new Error(API_MESSAGE_GENERIC_SYNC_FAIL))
    await renderDialog()
    await clickEndSessions()
    await act(async () => changeLanguage('pt-PT'))
    expect(document.body.querySelector('[role="alert"]')?.textContent).toBe(
      'Não foi possível contactar o servidor. Tente novamente.',
    )
    expect(application.accountMenuController.setOtherSessionsSignOut).not.toHaveBeenCalled()
  })

  it('relabels the account launcher and keeps sign-out a distinct user action', async () => {
    application.accountMenuController.otherSessionsSignOut = false
    await act(async () => root.render(createElement(SignOutView, { application: application as never })))
    const launcher = [...container.querySelectorAll('button')].find(
      (item) => item.textContent === 'Sign out other sessions',
    )!
    await act(async () => changeLanguage('pt-PT'))
    expect(
      [...container.querySelectorAll('button')].find((item) => item.textContent === 'Terminar as outras sessões'),
    ).toBe(launcher)
    expect(application.accountMenuController.setOtherSessionsSignOut).not.toHaveBeenCalled()
    act(() => launcher.click())
    expect(application.accountMenuController.setOtherSessionsSignOut).toHaveBeenCalledWith(true)
    expect(application.accountMenuController.setSigningOut).not.toHaveBeenCalled()
    expect(application.revokeAllOtherSessions).not.toHaveBeenCalled()
  })
})
