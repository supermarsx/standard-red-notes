/**
 * @jest-environment jsdom
 *
 * AdminUsersTab render guard (MEMORY: verify UI render paths). tsc/jest passing is
 * not proof a section actually mounts — a whole toolbar group vanished twice in
 * this repo behind a filter. So these tests drive the REAL component in jsdom and
 * assert the two new dangerous sections render inside the `user && (...)` block:
 *   - the Suspend section (with a Suspend button),
 *   - the Delete section, whose Delete button stays DISABLED until the admin
 *     types the target's exact email (the type-the-email confirmation gate).
 *
 * The repo has no @testing-library, so we drive React directly with
 * react-dom/client's createRoot + act (mirroring TrustedDevices.spec).
 */
import { act, createElement, useState } from 'react'
import { createRoot, Root } from 'react-dom/client'
import { toastStore, ToastType } from '@standardrednotes/toast'
import { changeLanguage, initializeI18n, localizeAlertActions } from '@/Internationalization/i18n'
import { storageBytes } from '@/Components/StorageUsage/storageUsage'
import SettingsSections from '../../PreferencesComponents/SettingsSections'

jest.mock('@standardrednotes/toast', () => ({
  ...jest.requireActual('@standardrednotes/toast/src/index'),
  ...jest.requireActual('@standardrednotes/styles/src/Alert/Alert'),
}))

// Treat a response as an error only when it carries an explicit error field.
// `classNames` is re-exported from snjs and used by child components (Dropdown),
// so keep a real implementation — mocking it away breaks the render tree.
jest.mock('@standardrednotes/snjs', () => ({
  isErrorResponse: (response: unknown) => Boolean((response as { error?: unknown })?.error),
  classNames: (...values: unknown[]) => values.filter(Boolean).join(' '),
}))

jest.mock('@standardrednotes/filepicker', () => ({
  formatSizeToReadableString: (bytes: number) => `${bytes} B`,
}))

import AdminUsersTab, { ADMIN_USER_STORAGE_SCOPE, type LookedUpUser } from './AdminUsersTab'
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const TARGET_UUID = 'target-user-uuid'
const TARGET_EMAIL = 'target@example.com'

// A DIFFERENT current session user so the self-guard does NOT hide the sections.
const makeApplication = () => ({
  serverGetJsonRequest: jest.fn().mockResolvedValue({ ok: true, data: {} }),
  legacyApi: {
    adminGetUserStorageUsage: jest.fn().mockResolvedValue({
      data: {
        itemBytesUsed: 0,
        itemsMeasured: 0,
        itemsUnmeasured: 0,
        totalBytesUsed: 0,
        complete: true,
        components: {
          items: { bytes: 0, count: 0, complete: true },
          files: { bytes: 0, count: 0, complete: true },
          revisions: { bytes: 0, count: 0, complete: true },
        },
      },
    }),
    adminGetUserMfaStatus: jest.fn().mockResolvedValue({
      data: {
        totpConfigured: false,
        securityKeyCount: 0,
        magicLinkEnabled: false,
        recoveryCodesAvailable: false,
        trustedDeviceCount: 0,
        appPasswordCount: 0,
        openSessionCount: 0,
      },
    }),
    getAdminUserSessions: jest.fn().mockResolvedValue({ data: [] }),
    adminListUsers: jest.fn().mockResolvedValue({ data: { users: [], total: 0 } }),
    adminLookupUser: jest.fn().mockResolvedValue({ data: {} }),
    adminSetUserBanStatus: jest.fn().mockResolvedValue({ data: {} }),
    adminGetAvailableRoles: jest.fn().mockResolvedValue({ data: { roleNames: [] } }),
    adminGetUserFeatureFlags: jest.fn().mockResolvedValue({ data: { flags: {}, storage: null } }),
    // Standard Red Notes: the note half of the space report. The default answers
    // a COMPLETE ZERO for every account it is asked about -- what a server holding
    // no items for them really sends -- so the file-half tests below keep testing
    // the file half.
    adminGetUsersItemStorageUsage: jest.fn((userUuids: string[]): Promise<unknown> =>
      Promise.resolve({
        data: {
          usages: userUuids.map((userUuid) => ({
            userUuid,
            itemBytesUsed: 0,
            itemsMeasured: 0,
            itemsUnmeasured: 0,
          })),
        },
      }),
    ),
    adminGetUserUsage: jest.fn().mockResolvedValue({
      data: {
        userUuid: TARGET_UUID,
        source: 'srn-local-metering',
        capturedAt: '2026-08-13T12:00:00.000Z',
        meteringAvailable: true,
        tokenMeasurement: 'provider-reported-or-estimated',
        tokens: {
          fiveHour: { usedTokens: 0, limitTokens: 0, resetsAt: '2026-08-13T12:00:00.000Z' },
          weekly: { usedTokens: 0, limitTokens: 0, resetsAt: '2026-08-13T12:00:00.000Z' },
        },
        history: {
          retentionDays: 7,
          completeLifetimeHistory: false,
          totalEvents: 0,
          truncated: false,
          events: [],
        },
      },
    }),
    adminSetUserFeatureFlag: jest.fn().mockResolvedValue({ data: { success: true } }),
    adminGetUserBanStatus: jest.fn().mockResolvedValue({ data: { banned: false } }),
    adminGetUserSuspensionStatus: jest.fn().mockResolvedValue({ data: { suspended: false } }),
    adminSetUserSuspension: jest.fn().mockResolvedValue({ data: {} }),
    adminGetUserEffectivePermissions: jest.fn().mockResolvedValue({
      data: { directRoleNames: [], groupRoleNames: [], effectiveRoleNames: [], effectivePermissionNames: [] },
    }),
    adminSetUserAdminRole: jest.fn().mockResolvedValue({ data: {} }),
    adminDeleteUser: jest.fn().mockResolvedValue({ data: {} }),
  },
  sessions: { getUser: () => ({ uuid: 'current-admin-uuid' }) },
})

let container: HTMLDivElement
let root: Root

beforeAll(() => {
  initializeI18n()
  localizeAlertActions()
  return changeLanguage('en-US')
})

beforeEach(() => {
  // jsdom has no matchMedia, and a rendered list row pulls in StyledTooltip ->
  // useMediaQuery. Without this the table render throws rather than failing an
  // assertion, which is how a column defect hides from a render test.
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
    }),
  })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => {
    document.querySelector<HTMLButtonElement>('.sk-modal #button-0')?.click()
    root.unmount()
  })
  container.remove()
  toastStore.set([])
})

const renderTab = async (application: ReturnType<typeof makeApplication>, manageUser = true) => {
  await act(async () => {
    root.render(
      createElement(AdminUsersTab, {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        application: application as any,
        noteIfForbidden: jest.fn(),
        email: TARGET_EMAIL,
        setEmail: jest.fn(),
        user: manageUser ? { uuid: TARGET_UUID, email: TARGET_EMAIL } : undefined,
        setUser: jest.fn(),
      }),
    )
  })
  // Flush the load effect's Promise.all (flags/usage/ban/suspension/permissions) so
  // flagsLoading clears and the detail sections render.
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
  })
}

const buttonWithText = (text: string): HTMLButtonElement | undefined =>
  Array.from(container.querySelectorAll('button')).find((b) => (b.textContent ?? '').includes(text)) as
    HTMLButtonElement | undefined

const activeConfirmation = () => {
  const dialog = document.querySelector('.sk-modal')!
  return {
    dialog,
    cancel: dialog.querySelector<HTMLButtonElement>('#button-0')!,
    approve: dialog.querySelector<HTMLButtonElement>('#button-1')!,
  }
}

it('updates a directory error toast, lookup controls and accessible filter labels when language changes', async () => {
  const application = makeApplication()
  application.legacyApi.adminListUsers.mockResolvedValue({ error: true })
  await renderTab(application, false)
  expect(toastStore.get().at(-1)?.message).toBe('The user list is not available on this server.')
  expect(buttonWithText('Look up')).toBeDefined()

  try {
    await act(() => changeLanguage('pt-PT'))
    expect(toastStore.get().at(-1)?.message).toBe('A lista de utilizadores não está disponível neste servidor.')
    expect(application.legacyApi.adminListUsers).toHaveBeenCalledTimes(1)
    const filter = container.querySelector<HTMLInputElement>('input[placeholder="Pesquisar por e-mail"]')
    expect(filter?.labels?.[0]?.textContent).toBe('Pesquisar por e-mail')
    expect(container.querySelector<HTMLInputElement>('input[type="date"]')?.labels?.[0]?.textContent).toBe(
      'Criado depois de',
    )
    const lookup = buttonWithText('Procurar')
    expect(lookup).toBeDefined()
    await act(async () => lookup?.click())
    expect(application.legacyApi.adminLookupUser).toHaveBeenCalledWith(TARGET_EMAIL)
    expect(toastStore.get().at(-1)).toMatchObject({
      type: ToastType.Error,
      message: 'Não foi encontrado nenhum utilizador com esse e-mail.',
    })
  } finally {
    await act(() => changeLanguage('en-US'))
  }
})

it('preserves selected rows while localizing bulk confirmation and a partial failure', async () => {
  const application = makeApplication()
  const date = '2026-01-02T12:34:56.000Z'
  application.legacyApi.adminListUsers.mockResolvedValue({
    data: {
      users: [
        {
          uuid: 'first',
          email: 'first@example.com',
          createdAt: date,
          roles: ['PRO_USER', 'ROLE_B'],
          subscription: { plan: 'PRO_PLAN', active: true },
          banned: true,
          banType: 'shadow',
          mfaEnabled: true,
        },
        { uuid: 'second', email: 'second@example.com', banned: false, mfaEnabled: false },
      ],
      total: 102,
    },
  })
  application.legacyApi.adminSetUserBanStatus.mockResolvedValueOnce({ data: {} }).mockResolvedValueOnce({
    error: true,
    data: { error: { message: "No user with uuid 'second'." } },
  })
  await renderTab(application, false)
  await act(async () =>
    container.querySelector<HTMLInputElement>('[aria-label="Select all users on this page"]')?.click(),
  )
  expect(container.textContent).toContain('Selected: 2')
  expect(container.textContent).toContain('Page 1 of 2')
  expect(container.querySelector('table')?.textContent).toContain('Full user')

  try {
    await act(() => buttonWithText('Ban selected users')!.click())
    const { dialog, cancel, approve } = activeConfirmation()
    await act(() => changeLanguage('pt-PT'))
    expect(container.textContent).toContain('Selecionadas: 2')
    expect(container.querySelector('table')?.textContent).toContain('Bloqueio silencioso')
    expect(container.querySelector('table')?.textContent).toContain('PRO_PLAN (ativo)')
    expect(container.querySelector('table')?.textContent).toContain('Utilizador completo')
    expect(container.querySelector('table')?.textContent).toContain('ROLE_B')
    expect(container.textContent).toContain('Página 1 de 2')
    expect(container.querySelector('button[aria-label="Página seguinte"]')).not.toBeNull()
    expect(container.querySelector('[aria-label="Selecionar first@example.com"]')).not.toBeNull()

    expect(document.querySelector('.sk-modal')).toBe(dialog)
    expect(dialog.textContent).toContain('Contas selecionadas: 2.')
    expect(approve.textContent?.trim()).toBe('Bloquear utilizadores selecionados')
    expect(cancel.textContent?.trim()).toBe('Cancelar')
    expect(approve.classList.contains('bg-danger')).toBe(true)
    expect(application.legacyApi.adminSetUserBanStatus).not.toHaveBeenCalled()
    await act(async () => approve.click())
    expect(application.legacyApi.adminSetUserBanStatus.mock.calls).toEqual([
      ['first', true],
      ['second', true],
    ])
    const outcome = toastStore.get().at(-1)
    expect(outcome).toMatchObject({
      type: ToastType.Error,
      message: 'Bloquear utilizadores selecionados — concluídas: 1, com falha: 1.',
    })
    expect(container.textContent).toContain('second@example.com — Não foi possível encontrar a conta do utilizador.')
    await act(() => changeLanguage('en-US'))
    expect(toastStore.get().at(-1)).toMatchObject({
      id: outcome?.id,
      message: 'Ban selected users — completed: 1, failed: 1.',
    })
    expect(container.textContent).toContain('second@example.com — The user account could not be found.')
    expect(application.legacyApi.adminSetUserBanStatus).toHaveBeenCalledTimes(2)
  } finally {
    await act(() => changeLanguage('en-US'))
  }
})

// The storage readout and its evidence line, scoped so "contains 0 B" cannot be
// satisfied by some other figure elsewhere on the pane.
const storageReadoutElement = (): Element | null => container.querySelector('[data-test-id="admin-storage-readout"]')
const storageReadout = (): string => storageReadoutElement()?.textContent ?? ''
const storageEvidence = (): string =>
  container.querySelector('[data-test-id="admin-storage-evidence"]')?.textContent ?? ''

/** The storage-limit amount box of the per-user editor. */
const storageLimitInput = (): HTMLInputElement | null => container.querySelector('input[placeholder="e.g. 5"]')

const setInputValue = async (input: HTMLInputElement, value: string) => {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set
  setter?.call(input, value)
  await act(async () => {
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

it('returns from the editor to the same filtered page, selection and focused user', async () => {
  const application = makeApplication()
  const target = { uuid: TARGET_UUID, email: TARGET_EMAIL }
  application.legacyApi.adminListUsers.mockResolvedValue({
    data: { users: [{ ...target, roles: [], subscription: null }], total: 102 },
  })
  const noteIfForbidden = jest.fn()
  const Shell = () => {
    const [user, setUser] = useState<LookedUpUser>()
    const [email, setEmail] = useState('')
    return createElement(AdminUsersTab, {
      application: application as unknown as React.ComponentProps<typeof AdminUsersTab>['application'],
      noteIfForbidden,
      user,
      setUser,
      email,
      setEmail,
    })
  }
  await act(async () => root.render(createElement(Shell)))
  const after = () => container.querySelector<HTMLInputElement>('input[type="date"]')!
  const select = () => container.querySelector<HTMLInputElement>(`[aria-label="Select ${TARGET_EMAIL}"]`)!
  const edit = () => container.querySelector<HTMLButtonElement>(`button[aria-label="Edit ${TARGET_EMAIL}"]`)!
  await setInputValue(after(), '2026-01-01')
  await act(async () => container.querySelector<HTMLButtonElement>('button[aria-label="Next page"]')!.click())
  await act(async () => select().click())
  expect(select().checked).toBe(true)
  await act(async () => edit().click())
  expect(container.querySelector('table[aria-label="Users"]')).toBeNull()
  expect(after()).toBeNull()
  expect(buttonWithText('Look up')).toBeUndefined()
  expect(buttonWithText('Delete account')).toBeDefined()
  const back = buttonWithText('Back')!
  expect(document.activeElement).toBe(back)
  await act(async () => back.click())
  expect(buttonWithText('Delete account')).toBeUndefined()
  expect(after().value).toBe('2026-01-01')
  expect(container.textContent).toContain('Page 2 of 2')
  expect(select().checked).toBe(true)
  expect(document.activeElement).toBe(edit())
})

it('indexes the selected user’s visible subsections, follows translations and clears them on return', async () => {
  const application = makeApplication()
  await renderTab(application, false)
  // Keep the real observer, navigation and user page. Supply only the layout missing from jsdom.
  const pane = document.createElement('div')
  const host = document.createElement('div')
  document.body.append(pane)
  pane.append(host, container)
  const navigation = createRoot(host)
  const originalResizeObserver = globalThis.ResizeObserver
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver
  Object.defineProperties(pane, {
    clientWidth: { value: 1300 },
    clientHeight: { value: 500 },
    scrollHeight: { value: 5000 },
  })
  Object.defineProperty(container, 'scrollHeight', { value: 5000 })
  pane.scrollTo = jest.fn()
  const bounds = new DOMRect()
  const rects = jest.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue({
    0: bounds,
    length: 1,
    item: (index) => (index === 0 ? bounds : null),
    [Symbol.iterator]: () => [bounds].values(),
  })
  const buttons = () => [...host.querySelectorAll<HTMLButtonElement>('nav button')]
  const labels = () => buttons().map((button) => button.textContent)
  const measure = () => act(async () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())))
  try {
    await act(async () =>
      navigation.render(<SettingsSections pane={{ current: pane }} content={{ current: container }} wide />),
    )
    expect(labels()).toEqual([])
    await renderTab(application)
    await measure()
    expect(labels()).toEqual([
      TARGET_EMAIL,
      'Account editor and display policies',
      'Open sessions and devices',
      'Two-factor authentication and sign-in factors',
      'AI access',
      'Daily AI request limit',
      'Per-user AI token limits',
      'AI token usage',
      'Collaboration',
      'Live sync (LIVE_SYNC_ENABLED)',
      'Server-side OCR',
      'Workflows',
      'Nextcloud backups',
      'Storage',
      'Revision history limits',
      'File upload allowance',
      'Account ban',
      'Account suspension',
      'Roles & permissions',
      'Administrator access',
      'Recalculate storage quota',
      'Delete account',
    ])
    const heading = [...container.querySelectorAll<HTMLElement>('h2,h3,h4')].find(
      (node) => node.textContent === 'Delete account',
    )!
    jest.spyOn(heading, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 3200, 200, 30))
    const deleteLink = buttons().find((button) => button.textContent === 'Delete account')!
    await act(async () => deleteLink.click())
    expect(pane.scrollTo).toHaveBeenCalledWith(expect.objectContaining({ top: 3140 }))
    expect(document.activeElement).toBe(heading)
    expect(application.legacyApi.adminDeleteUser).not.toHaveBeenCalled()

    await act(() => changeLanguage('pt-PT'))
    await measure()
    expect(labels()).toContain('Funções e permissões')
    expect(labels()).toContain('Eliminar conta')
    expect(labels()).not.toContain('Delete account')
    await renderTab(application, false)
    await measure()
    expect(labels()).toEqual([])
  } finally {
    await act(async () => navigation.unmount())
    rects.mockRestore()
    globalThis.ResizeObserver = originalResizeObserver
    document.body.append(container)
    pane.remove()
    await act(() => changeLanguage('en-US'))
  }
})

it('omits self-protected actions from the administrator’s own subsection targets', async () => {
  const application = makeApplication()
  application.sessions.getUser = () => ({ uuid: TARGET_UUID })
  await renderTab(application)
  const labels = [...container.querySelectorAll('[data-settings-section]')].map((node) => node.textContent)
  expect(labels).toContain('Roles & permissions')
  expect(labels).not.toContain('Account suspension')
  expect(labels).not.toContain('Delete account')
})

const aiAccessCheckbox = (): HTMLInputElement => {
  const heading = Array.from(container.querySelectorAll('*')).find(
    (element) => element.children.length === 0 && element.textContent === 'AI access',
  )
  const checkbox = heading?.parentElement?.parentElement?.querySelector<HTMLInputElement>('input[type="checkbox"]')
  if (!checkbox) {
    throw new Error('AI access switch was not rendered')
  }
  return checkbox
}

describe('AdminUsersTab — Suspend + Delete sections mount and the Delete gate works', () => {
  it('reformats the temporary ban expiry in the open confirmation and submits the same timestamp', async () => {
    const application = makeApplication()
    await renderTab(application)
    await act(async () => buttonWithText('Permanent ban')!.click())
    const temporary = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(
      (option) => option.textContent?.trim() === 'Temporary ban',
    )!
    await act(async () => temporary.click())
    const localExpiry = '2035-09-10T12:15'
    const expiry = new Date(localExpiry)
    const expiryInput = container.querySelector<HTMLInputElement>('input[type="datetime-local"]')!
    await setInputValue(expiryInput, localExpiry)

    try {
      await act(() => buttonWithText('Ban user')!.click())
      const { dialog, approve } = activeConfirmation()
      expect(dialog.textContent).toContain(expiry.toLocaleString('en-US'))
      await act(() => changeLanguage('pt-PT'))
      expect(document.querySelector('.sk-modal')).toBe(dialog)
      expect(dialog.textContent).toContain(expiry.toLocaleString('pt-PT'))
      expect(dialog.textContent).toContain(TARGET_EMAIL)
      expect(expiryInput.value).toBe(localExpiry)
      expect(application.legacyApi.adminSetUserBanStatus).not.toHaveBeenCalled()
      await act(async () => approve.click())
      expect(application.legacyApi.adminSetUserBanStatus).toHaveBeenCalledTimes(1)
      expect(application.legacyApi.adminSetUserBanStatus).toHaveBeenCalledWith(TARGET_UUID, true, null, {
        banType: 'temporary',
        bannedUntil: expiry.toISOString(),
      })
    } finally {
      await act(() => changeLanguage('en-US'))
    }
  })

  it('localizes a temporary ban and suspension confirmation without altering the account or reason', async () => {
    const application = makeApplication()
    const expiry = '2035-09-10T12:15:00.000Z'
    application.legacyApi.adminGetUserBanStatus.mockResolvedValue({
      data: { banned: true, banType: 'temporary', bannedUntil: expiry, banReason: 'CASE-123' },
    })
    await renderTab(application)
    expect(container.textContent).toContain('Ban expires:')
    expect(container.textContent).toContain('CASE-123')

    try {
      await act(() => changeLanguage('pt-PT'))
      expect(container.textContent).toContain(`Fim do bloqueio: ${new Date(expiry).toLocaleString('pt-PT')}`)
      expect(container.textContent).toContain('Motivo: CASE-123')
      const unban = buttonWithText('Desbloquear utilizador')
      expect(unban).toBeDefined()
      await act(() => unban?.click())
      const release = activeConfirmation()
      expect(release.dialog.textContent).toContain(TARGET_EMAIL)
      expect(release.approve.textContent?.trim()).toBe('Desbloquear utilizador')
      await act(() => release.cancel.click())
      expect(application.legacyApi.adminSetUserBanStatus).not.toHaveBeenCalled()

      const suspend = buttonWithText('Suspender utilizador')
      expect(suspend).toBeDefined()
      await act(() => suspend?.click())
      const suspension = activeConfirmation()
      await act(() => changeLanguage('en-US'))
      expect(document.querySelector('.sk-modal')).toBe(suspension.dialog)
      expect(suspension.dialog.textContent).toContain(TARGET_EMAIL)
      expect(suspension.approve.textContent?.trim()).toBe('Suspend user')
      expect(application.legacyApi.adminSetUserSuspension).not.toHaveBeenCalled()
      await act(() => changeLanguage('pt-PT'))
      await act(async () => suspension.approve.click())
      expect(application.legacyApi.adminSetUserSuspension).toHaveBeenCalledWith(TARGET_UUID, true, null)
      expect(toastStore.get().at(-1)).toMatchObject({ message: 'Utilizador suspenso e sessão terminada.' })
      expect(container.textContent).toContain('A conta está suspensa.')
    } finally {
      await act(() => changeLanguage('en-US'))
    }
  })

  it('updates the visible permissions and account action dialogs when the language changes', async () => {
    const application = makeApplication()
    application.legacyApi.adminGetUserEffectivePermissions.mockResolvedValue({
      data: {
        directRoleNames: [],
        groupRoleNames: [],
        effectiveRoleNames: [],
        effectivePermissionNames: ['TEST_PERMISSION'],
      },
    })
    await renderTab(application)
    const show = buttonWithText('Show permissions')
    expect(show).toBeDefined()
    await act(() => show?.click())
    expect(container.textContent).toContain('TEST_PERMISSION')

    try {
      await act(() => changeLanguage('pt-PT'))
      expect(container.textContent).toContain('Funções e permissões')
      expect(container.textContent).toContain('Permissões efetivas: 1')
      expect(container.textContent).toContain('TEST_PERMISSION')
      expect(buttonWithText('Ocultar permissões')?.getAttribute('aria-expanded')).toBe('true')

      const grant = buttonWithText('Conceder acesso de administrador')
      expect(grant).toBeDefined()
      await act(() => grant?.click())
      const grantPrompt = activeConfirmation()
      expect(grantPrompt.dialog.textContent).toContain(TARGET_EMAIL)
      expect(grantPrompt.approve.textContent?.trim()).toBe('Conceder acesso de administrador')
      await act(async () => grantPrompt.approve.click())
      expect(application.legacyApi.adminSetUserAdminRole).toHaveBeenCalledWith(TARGET_UUID, true)
      expect(toastStore.get().at(-1)).toMatchObject({
        message: 'Função de administrador atribuída. A alteração entra em vigor quando a sessão for atualizada.',
      })

      const input = container.querySelector<HTMLInputElement>(
        'input[aria-label="Endereço de e-mail da conta para confirmar a eliminação"]',
      )
      expect(input).not.toBeNull()
      expect(buttonWithText('Eliminar conta')?.disabled).toBe(true)
      await setInputValue(input as HTMLInputElement, TARGET_EMAIL)
      expect(buttonWithText('Eliminar conta')?.disabled).toBe(false)
      await act(() => buttonWithText('Eliminar conta')?.click())
      const deletion = activeConfirmation()
      expect(deletion.dialog.textContent).toContain(`Eliminar permanentemente ${TARGET_EMAIL}?`)
      await act(() => changeLanguage('en-US'))
      expect(document.querySelector('.sk-modal')).toBe(deletion.dialog)
      expect(deletion.dialog.textContent).toContain(TARGET_EMAIL)
      expect(deletion.approve.textContent?.trim()).toBe('Delete account')
      expect(input?.value).toBe(TARGET_EMAIL)
      await act(() => deletion.cancel.click())
      expect(application.legacyApi.adminDeleteUser).not.toHaveBeenCalled()
    } finally {
      await act(() => changeLanguage('en-US'))
    }
  })

  it('renders the Suspend section with a Suspend button', async () => {
    const application = makeApplication()
    await renderTab(application)

    expect(application.legacyApi.adminGetUserSuspensionStatus).toHaveBeenCalledWith(TARGET_EMAIL)
    expect(container.textContent).toContain('Account suspension')
    expect(buttonWithText('Suspend user')).toBeDefined()
  })

  it('renders the Delete section with the Delete button disabled until the exact email is typed', async () => {
    const application = makeApplication()
    await renderTab(application)

    expect(container.textContent).toContain('Delete account')

    const deleteButton = buttonWithText('Delete account')
    expect(deleteButton).toBeDefined()
    // Gated: disabled until the confirmation email matches.
    expect(deleteButton?.disabled).toBe(true)

    // Typing a WRONG email keeps it disabled.
    const confirmInput = container.querySelector<HTMLInputElement>(`input[placeholder="${TARGET_EMAIL}"]`)
    expect(confirmInput).not.toBeNull()
    await setInputValue(confirmInput as HTMLInputElement, 'wrong@example.com')
    expect(buttonWithText('Delete account')?.disabled).toBe(true)

    // Typing the EXACT email enables it.
    await setInputValue(confirmInput as HTMLInputElement, TARGET_EMAIL)
    expect(buttonWithText('Delete account')?.disabled).toBe(false)
  })
})

/**
 * N38. One control had four names — "realtime feature flag" in the docs, "Live
 * sync" on this screen, LIVE_SYNC_ENABLED in the settings store and
 * live_sync_enabled in the token — so an admin who read one could not search
 * for any of the others, and a user refused over the socket saw a code that
 * matched nothing they had ever seen.
 */
describe('AdminUsersTab — the live-sync switch is named after the flag it sets', () => {
  it('labels the switch with LIVE_SYNC_ENABLED and names the refusal code it produces', async () => {
    await renderTab(makeApplication())

    expect(container.textContent).toContain('Live sync (LIVE_SYNC_ENABLED)')
    expect(container.textContent).toContain('LIVE_SYNC_DISABLED')
  })
})

describe('AdminUsersTab — durable AI access control', () => {
  it('renders an unset AI gate as effectively enabled', async () => {
    const application = makeApplication()
    await renderTab(application)

    expect(aiAccessCheckbox().checked).toBe(true)
  })

  it('locks the switch during persistence and confirms the canonical server readback', async () => {
    let finishWrite: ((value: { data: { success: boolean } }) => void) | undefined
    const pendingWrite = new Promise<{ data: { success: boolean } }>((resolve) => {
      finishWrite = resolve
    })
    const application = makeApplication()
    application.legacyApi.adminSetUserFeatureFlag.mockReturnValueOnce(pendingWrite)
    application.legacyApi.adminGetUserFeatureFlags
      .mockResolvedValueOnce({ data: { flags: {}, storage: null } })
      .mockResolvedValueOnce({ data: { flags: { AI_ENABLED: 'false' }, storage: null } })
    await renderTab(application)

    await act(async () => {
      aiAccessCheckbox().click()
      await Promise.resolve()
    })

    expect(application.legacyApi.adminSetUserFeatureFlag).toHaveBeenCalledWith(TARGET_UUID, 'AI_ENABLED', 'false')
    expect(aiAccessCheckbox().disabled).toBe(true)
    aiAccessCheckbox().click()
    expect(application.legacyApi.adminSetUserFeatureFlag).toHaveBeenCalledTimes(1)

    await act(async () => {
      finishWrite?.({ data: { success: true } })
      await pendingWrite
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(application.legacyApi.adminGetUserFeatureFlags).toHaveBeenCalledTimes(2)
    expect(aiAccessCheckbox().checked).toBe(false)
    expect(aiAccessCheckbox().disabled).toBe(false)
  })

  it('loads and saves independent per-user token window overrides, with zero clearing to inherit', async () => {
    const application = makeApplication()
    application.legacyApi.adminGetUserFeatureFlags.mockResolvedValueOnce({
      data: {
        flags: { AI_FIVE_HOUR_TOKEN_LIMIT: '2500', AI_WEEKLY_TOKEN_LIMIT: '12500' },
        storage: null,
      },
    })
    await renderTab(application)

    expect(container.textContent).toContain('Per-user AI token limits')
    expect(container.textContent).toContain('Each request must fit all applicable request and token limits.')
    const inputs = Array.from(container.querySelectorAll<HTMLInputElement>('input[placeholder="Inherit"]'))
    expect(inputs).toHaveLength(2)
    expect(inputs[0].value).toBe('2500')
    expect(inputs[1].value).toBe('12500')
    expect(container.textContent).toContain('0 tokens of 2,500 tokens')

    await setInputValue(inputs[0], '0')
    // Editing a draft must not misrepresent it as the effective enforced limit.
    expect(container.textContent).toContain('0 tokens of 2,500 tokens')
    const saveButtons = Array.from(container.querySelectorAll('button')).filter(
      (button) => button.textContent === 'Save',
    )
    expect(saveButtons).toHaveLength(2)
    await act(async () => {
      saveButtons[0].click()
      await Promise.resolve()
    })

    expect(application.legacyApi.adminSetUserFeatureFlag).toHaveBeenCalledWith(
      TARGET_UUID,
      'AI_FIVE_HOUR_TOKEN_LIMIT',
      null,
    )
    expect(container.textContent).toContain('0 tokens · unlimited')
  })

  it('ignores a stale quota response after the admin switches users', async () => {
    const application = makeApplication()
    let resolveFirst!: (value: { data: { flags: Record<string, string>; storage: null } }) => void
    let resolveSecond!: (value: { data: { flags: Record<string, string>; storage: null } }) => void
    const first = new Promise<{ data: { flags: Record<string, string>; storage: null } }>((resolve) => {
      resolveFirst = resolve
    })
    const second = new Promise<{ data: { flags: Record<string, string>; storage: null } }>((resolve) => {
      resolveSecond = resolve
    })
    application.legacyApi.adminGetUserFeatureFlags.mockReturnValueOnce(first).mockReturnValueOnce(second)

    const renderUser = async (uuid: string, userEmail: string) => {
      await act(async () => {
        root.render(
          createElement(AdminUsersTab, {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            application: application as any,
            noteIfForbidden: jest.fn(),
            email: userEmail,
            setEmail: jest.fn(),
            user: { uuid, email: userEmail },
            setUser: jest.fn(),
          }),
        )
        await Promise.resolve()
      })
    }

    await renderUser('first-user-uuid', 'first@example.com')
    await renderUser('second-user-uuid', 'second@example.com')
    await act(async () => {
      resolveSecond({
        data: {
          flags: { AI_FIVE_HOUR_TOKEN_LIMIT: '300', AI_WEEKLY_TOKEN_LIMIT: '900' },
          storage: null,
        },
      })
      await Promise.resolve()
    })
    await act(async () => {
      resolveFirst({
        data: {
          flags: { AI_FIVE_HOUR_TOKEN_LIMIT: '2500', AI_WEEKLY_TOKEN_LIMIT: '12500' },
          storage: null,
        },
      })
      await Promise.resolve()
    })

    const inputs = Array.from(container.querySelectorAll<HTMLInputElement>('input[placeholder="Inherit"]'))
    expect(inputs.map((input) => input.value)).toEqual(['300', '900'])
  })
})

describe('AdminUsersTab — authoritative per-user usage', () => {
  it('switches storage evidence and feature labels without overwriting a draft storage limit', async () => {
    const application = makeApplication()
    application.legacyApi.adminGetUserFeatureFlags.mockResolvedValue({
      data: {
        flags: { NEXTCLOUD_BACKUP_FREQUENCY: 'weekly' },
        nextcloudAppPasswordConfigured: true,
        storage: { hasSubscription: false, uploadBytesUsed: 1.5 * 1024 * 1024, uploadBytesLimit: 5 * 1024 * 1024 },
      },
    })
    await renderTab(application)
    const draft = storageLimitInput()
    expect(draft?.value).toBe('5')
    await setInputValue(draft as HTMLInputElement, '12')
    expect(storageReadout()).toContain('1.5 MB')
    expect(storageReadout()).toContain('5 MB')
    const calls = application.legacyApi.adminGetUserFeatureFlags.mock.calls.length
    try {
      await act(() => changeLanguage('pt-PT'))
      expect(container.querySelector('input[aria-label="Valor do limite de armazenamento"]')).toBe(draft)
      expect(draft?.value).toBe('12')
      expect(storageReadout()).toContain('Contador da quota de carregamento: 1,5 MB, limite: 5 MB.')
      expect(buttonWithText('Guardar limite de armazenamento')?.disabled).toBe(false)
      expect(container.textContent).toContain('Frequência atual: Semanal.')
      expect(container.textContent).toContain('LIVE_SYNC_DISABLED')
      expect(container.textContent).toContain('OCR_SERVER_ENABLED')
      expect(application.legacyApi.adminGetUserFeatureFlags).toHaveBeenCalledTimes(calls)
    } finally {
      await act(() => changeLanguage('en-US'))
    }
  })

  it('renders rolling token limits, retained events, and persisted storage usage/quota', async () => {
    const application = makeApplication()
    application.legacyApi.adminGetUserUsage.mockResolvedValueOnce({
      data: {
        userUuid: TARGET_UUID,
        source: 'srn-local-metering',
        capturedAt: '2026-08-13T12:00:00.000Z',
        meteringAvailable: true,
        tokenMeasurement: 'provider-reported-or-estimated',
        tokens: {
          fiveHour: { usedTokens: 120, limitTokens: 500, resetsAt: '2026-08-13T16:00:00.000Z' },
          weekly: { usedTokens: 420, limitTokens: 5_000, resetsAt: '2026-08-20T06:00:00.000Z' },
        },
        history: {
          retentionDays: 7,
          completeLifetimeHistory: false,
          totalEvents: 1,
          truncated: false,
          events: [{ occurredAt: '2026-08-13T11:00:00.000Z', tokens: 42 }],
        },
      },
    })
    application.legacyApi.adminGetUserFeatureFlags.mockResolvedValueOnce({
      data: {
        flags: { AI_FIVE_HOUR_TOKEN_LIMIT: '300', AI_WEEKLY_TOKEN_LIMIT: '900' },
        storage: { hasSubscription: true, uploadBytesUsed: 2_048, uploadBytesLimit: 4_096 },
      },
    })

    await renderTab(application)

    expect(application.legacyApi.adminGetUserUsage).toHaveBeenCalledWith(TARGET_UUID)
    expect(container.textContent).toContain('AI token usage')
    expect(container.textContent).toContain('120 tokens of 300 tokens')
    expect(container.textContent).toContain('420 tokens of 900 tokens')
    expect(container.textContent).toContain('42 tokens')
    expect(container.textContent).toContain('Only usage events from the past 7 days are retained')
    // Both storage figures now go through adminHelpers' binary formatter.
    expect(storageReadout()).toContain('2 KB')
    expect(storageReadout()).toContain('4 KB')

    try {
      await act(() => changeLanguage('ar'))
      const format = new Intl.NumberFormat('ar')
      const fiveHourLabel = `آخر ${format.format(5)} ساعات`
      const weeklyLabel = `آخر ${format.format(7)} أيام`
      expect(container.querySelector<HTMLInputElement>(`input[aria-label="${fiveHourLabel}"]`)?.value).toBe('300')
      expect(container.querySelector<HTMLInputElement>(`input[aria-label="${weeklyLabel}"]`)?.value).toBe('900')
      const fiveHourProgress = container.querySelector(`progress[aria-label*="${fiveHourLabel}"]`)
      expect(fiveHourProgress?.getAttribute('aria-valuetext')).toContain(format.format(120))
      expect(fiveHourProgress?.getAttribute('aria-valuetext')).toContain(format.format(300))
      expect(container.textContent).toContain(`عدد أحداث الاستخدام المحفوظة: ${format.format(1)}.`)
      expect(container.textContent).toContain(`أحداث الاستخدام خلال آخر ${format.format(7)} أيام فقط`)

      await act(() => changeLanguage('pt-PT'))
      expect(container.querySelector('section[aria-label="Utilização de tokens de IA"]')).not.toBeNull()
      expect(container.textContent).toContain('120 tokens de 300 tokens')
      expect(container.textContent).toContain('1 evento de utilização registado.')
      expect(container.textContent).toContain(new Date('2026-08-13T11:00:00.000Z').toLocaleString('pt-PT'))
      expect(container.textContent).toContain('Recalcular quota de armazenamento')
      expect(buttonWithText('Corrigir quota')).toBeDefined()
      expect(application.legacyApi.adminGetUserUsage).toHaveBeenCalledTimes(1)
    } finally {
      await act(() => changeLanguage('en-US'))
    }
  })
})

/**
 * Per-user SERVER storage reporting: absent, zero and failed-to-read must be
 * three visibly different things.
 *
 * FILE_UPLOAD_BYTES_USED is a SUBSCRIPTION setting the auth worker writes only
 * when a FILE_UPLOADED event arrives, so an account whose uploads have never
 * succeeded has no row at all and the admin endpoint answers `null` for it. The
 * limit half has the same shape: `null` means no per-user row, and the plan
 * default that then applies is itself 0 bytes for a plan whose role grants no
 * file-storage permission.
 *
 * The old pane turned four unknowns into one measurement: `storage: null`, a
 * failed read and a never-attempted read were all the value `null`, and `null`
 * printed the limit as the definite allowance 'Unlimited'.
 *
 * The pair that carries the whole point is "absent does NOT render a zero" plus
 * "a genuine zero DOES": either alone passes against a fix that merely relabelled
 * every zero, or against one that merely kept printing zeroes.
 */
describe('AdminUsersTab — per-user storage reporting states', () => {
  it('renders a measured zero AS a zero, and says it was measured', async () => {
    const application = makeApplication()
    application.legacyApi.adminGetUserFeatureFlags.mockResolvedValueOnce({
      data: { flags: {}, storage: { hasSubscription: true, uploadBytesUsed: 0, uploadBytesLimit: 4_096 } },
    })

    await renderTab(application)

    // Precondition: the read really was attempted for this user.
    expect(application.legacyApi.adminGetUserFeatureFlags).toHaveBeenCalledWith(TARGET_UUID)
    expect(storageReadoutElement()).not.toBeNull()
    expect(storageReadout()).toContain('0 B')
    expect(storageReadout()).not.toContain('Not reported')
    expect(storageEvidence()).toContain('a measured zero, not a missing figure')
  })

  it('does NOT render an unreported usage as a zero', async () => {
    const application = makeApplication()
    application.legacyApi.adminGetUserFeatureFlags.mockResolvedValueOnce({
      data: { flags: {}, storage: { hasSubscription: true, uploadBytesUsed: null, uploadBytesLimit: 4_096 } },
    })

    await renderTab(application)

    // Preconditions: the read happened, and it is the ABSENT case that rendered
    // (a reported storage object whose usage figure is null), not a failed one.
    expect(application.legacyApi.adminGetUserFeatureFlags).toHaveBeenCalledWith(TARGET_UUID)
    expect(storageReadoutElement()).not.toBeNull()
    expect(storageReadout()).toContain('4 KB')
    expect(storageReadout()).not.toContain('could not be read')

    // The defect: this used to be reported as the measurement '0 B'.
    expect(storageReadout()).toContain('Not reported')
    expect(storageReadout()).not.toContain('0 B')
    expect(storageEvidence()).toContain('The server holds no FILE_UPLOAD_BYTES_USED figure for this user')
    expect(storageEvidence()).toContain('NOT a measured zero')
  })

  it('does NOT render an unset limit as an unlimited allowance', async () => {
    const application = makeApplication()
    application.legacyApi.adminGetUserFeatureFlags.mockResolvedValueOnce({
      data: { flags: {}, storage: { hasSubscription: true, uploadBytesUsed: 2_048, uploadBytesLimit: null } },
    })

    await renderTab(application)

    expect(storageReadoutElement()).not.toBeNull()
    expect(storageReadout()).toContain('2 KB')
    expect(storageReadout()).toContain('Not set')
    expect(storageReadout()).not.toContain('Unlimited')
    expect(storageEvidence()).toContain('No per-user limit is stored')
  })

  it('reports a FAILED read as a failure with a retry, never as a figure', async () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined)
    const application = makeApplication()
    application.legacyApi.adminGetUserFeatureFlags
      .mockRejectedValueOnce(new Error('Network request failed'))
      .mockResolvedValueOnce({
        data: { flags: {}, storage: { hasSubscription: true, uploadBytesUsed: 1_024, uploadBytesLimit: -1 } },
      })

    await renderTab(application)

    // Precondition: a read was attempted and it is the failed state that rendered.
    expect(application.legacyApi.adminGetUserFeatureFlags).toHaveBeenCalledTimes(1)
    expect(storageReadoutElement()).not.toBeNull()
    expect(storageReadout()).toContain('could not be read')
    // A failure is not a measurement of any size, and not an allowance either.
    expect(storageReadout()).not.toContain('0 B')
    expect(storageReadout()).not.toContain('Unlimited')
    expect(storageEvidence()).toContain('neither figure above is a measurement')
    expect(consoleError).toHaveBeenCalled()
    // Nothing may be written from an editor that never read the current value.
    expect(buttonWithText('Save storage limit')?.disabled).toBe(true)

    const retry = buttonWithText('Retry storage read')
    expect(retry).toBeDefined()
    await act(async () => {
      retry?.click()
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(application.legacyApi.adminGetUserFeatureFlags).toHaveBeenCalledTimes(2)
    expect(storageReadout()).toContain('1 KB')
    expect(storageReadout()).toContain('Unlimited')
    expect(buttonWithText('Retry storage read')).toBeUndefined()
    expect(buttonWithText('Save storage limit')?.disabled).toBe(false)
    consoleError.mockRestore()
  })

  it('localizes a feature settings load refusal without displaying the server message', async () => {
    const application = makeApplication()
    application.legacyApi.adminGetUserFeatureFlags.mockResolvedValueOnce({
      status: 503,
      error: { message: 'Internal server detail' },
    })

    await renderTab(application)
    const notification = toastStore.get().at(-1)
    expect(notification?.message).toBe('Could not load this user’s feature settings.')
    expect(storageEvidence()).toContain('HTTP 503')
    try {
      await act(() => changeLanguage('ru'))
      expect(toastStore.get().at(-1)).toMatchObject({
        id: notification?.id,
        message: 'Не удалось загрузить настройки функций этого пользователя.',
      })
      expect(container.textContent).not.toContain('Internal server detail')
      expect(application.legacyApi.adminGetUserFeatureFlags).toHaveBeenCalledTimes(1)
    } finally {
      await act(() => changeLanguage('en-US'))
    }
  })

  it('reports a server that sent no storage object as reporting nothing, not as unlimited', async () => {
    const application = makeApplication()
    // This is the default stub shape: a 200 whose payload carries storage: null.
    await renderTab(application)

    expect(application.legacyApi.adminGetUserFeatureFlags).toHaveBeenCalledWith(TARGET_UUID)
    expect(storageReadoutElement()).not.toBeNull()
    expect(storageReadout()).toContain('not reported by this server')
    expect(storageReadout()).not.toContain('Unlimited')
    expect(storageReadout()).not.toContain('0 B')
    expect(storageEvidence()).toContain('This server answered without any storage figures for this user')
    expect(buttonWithText('Save storage limit')?.disabled).toBe(true)
  })

  it('separates a stored limit of zero from an absent one', async () => {
    const application = makeApplication()
    application.legacyApi.adminGetUserFeatureFlags.mockResolvedValueOnce({
      data: { flags: {}, storage: { hasSubscription: true, uploadBytesUsed: null, uploadBytesLimit: 0 } },
    })

    await renderTab(application)

    expect(storageReadoutElement()).not.toBeNull()
    expect(storageReadout()).toContain('Not reported')
    expect(storageReadout()).toContain('No allowance (0 B)')
    expect(storageReadout()).not.toContain('Not set')
    expect(storageEvidence()).toContain('refuses every upload')
    try {
      await act(() => changeLanguage('fr'))
      expect(storageReadout()).toContain(`Quota nul (${storageBytes(0, 'fr')})`)
    } finally {
      await act(() => changeLanguage('en-US'))
    }
  })

  it('does not leave one user’s storage figures standing for the next user', async () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined)
    const application = makeApplication()
    application.legacyApi.adminGetUserFeatureFlags
      .mockResolvedValueOnce({
        data: {
          flags: {},
          storage: { hasSubscription: true, uploadBytesUsed: 5_242_880, uploadBytesLimit: 2_097_152 },
        },
      })
      .mockRejectedValueOnce(new Error('Network request failed'))

    const renderUser = async (uuid: string, userEmail: string) => {
      await act(async () => {
        root.render(
          createElement(AdminUsersTab, {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            application: application as any,
            noteIfForbidden: jest.fn(),
            email: userEmail,
            setEmail: jest.fn(),
            user: { uuid, email: userEmail },
            setUser: jest.fn(),
          }),
        )
        await Promise.resolve()
        await Promise.resolve()
      })
    }

    await renderUser('first-user-uuid', 'first@example.com')
    // Preconditions: the first user's measured figure rendered, and its limit
    // seeded the editor.
    expect(storageReadout()).toContain('5 MB')
    expect(storageLimitInput()?.value).toBe('2')

    // The second user's read FAILS. The old pane kept the previous reading, so
    // one user's measured 5 MB stood as the next user's usage.
    await renderUser('second-user-uuid', 'second@example.com')

    expect(application.legacyApi.adminGetUserFeatureFlags).toHaveBeenCalledTimes(2)
    expect(storageReadoutElement()).not.toBeNull()
    expect(storageReadout()).toContain('could not be read')
    expect(container.textContent).not.toContain('5 MB')
    // Nor may the first user's limit sit in the second user's editor.
    expect(storageLimitInput()?.value).toBe('')
    consoleError.mockRestore()
  })

  it('keeps storage breakdowns in the selected user management section instead of list rows', async () => {
    const application = makeApplication()
    application.legacyApi.adminListUsers.mockResolvedValue({
      data: {
        users: [
          {
            uuid: 'row-zero',
            email: 'zero@example.com',
            roles: [],
            subscription: null,
            banned: false,
            suspended: false,
            mfaEnabled: false,
          },
          {
            uuid: 'row-missing',
            email: 'missing@example.com',
            roles: [],
            subscription: null,
            banned: false,
            suspended: false,
            mfaEnabled: false,
          },
        ],
        total: 2,
      },
    })
    application.legacyApi.adminGetUserStorageUsage.mockImplementation(async (uuid: string) => ({
      data: {
        itemBytesUsed: 0,
        itemsMeasured: 0,
        itemsUnmeasured: 0,
        totalBytesUsed: uuid === 'row-missing' ? null : 0,
        complete: uuid !== 'row-missing',
        components: {
          items: { bytes: 0, count: 0, complete: true },
          files: { bytes: uuid === 'row-missing' ? null : 0, count: 0, complete: uuid !== 'row-missing' },
          revisions: { bytes: 0, count: 0, complete: true },
        },
      },
    }))
    await renderTab(application, false)
    const table = container.querySelector('table')!
    expect(table.textContent).not.toContain('Space used')
    expect(table.textContent).not.toContain('Total:')
    expect(table.textContent).not.toContain('Uploaded files')
    await renderTab(application)
    const spaceReadout = container.querySelector('[data-test-id="admin-space-readout"]')
    expect(spaceReadout?.querySelector('[data-test-id="storage-total"] strong')?.textContent).toBe(
      storageBytes(0, 'en-US'),
    )
    expect(spaceReadout?.textContent).toContain('Total measured storage')
    expect(spaceReadout?.parentElement?.querySelector('h2')?.textContent).toBe('Storage')
    expect(spaceReadout?.querySelector('details summary')?.textContent).toBe('What counts toward storage')
    expect(spaceReadout?.querySelector('details')?.open).toBe(false)
    expect(spaceReadout?.textContent).not.toContain(ADMIN_USER_STORAGE_SCOPE)
    const allowanceDetails = Array.from(container.querySelectorAll('details')).find(
      (element) => element.querySelector('summary')?.textContent === 'About the upload allowance',
    )
    expect(allowanceDetails).toBeDefined()
    expect(allowanceDetails?.open).toBe(false)
    expect(container.querySelector('[data-test-id="admin-storage-readout"]')?.closest('details')).toBeNull()
    expect(application.legacyApi.adminGetUserStorageUsage).toHaveBeenCalledWith(TARGET_UUID)
    expect(application.legacyApi.adminGetUserStorageUsage).not.toHaveBeenCalledWith('row-zero')
    expect(application.legacyApi.adminGetUserStorageUsage).not.toHaveBeenCalledWith('row-missing')
  })

  // -------------------------------------------------------------------------
  // `hasSubscription: false` — ANSWERED AND DROPPED.
  //
  // Every one of the cases above passes `hasSubscription: true`, and that is
  // exactly why this survived. On the default STANDARD_RED_ENTITLEMENT_MODE=included
  // registration creates no `user_subscriptions` row, so `false` is EVERY account
  // on the deployment this project ships by default. The server answers from the
  // row-less quota scope (the account's own uuid) and the pane threw the figure
  // away: proved live against a single container built from HEAD, where an
  // account with 3 MB uploaded answered {hasSubscription: false,
  // uploadBytesUsed: 3145728} and the panel printed 'not tracked'.
  // -------------------------------------------------------------------------

  it('renders a figure the server reported for an account with NO subscription row', async () => {
    const application = makeApplication()
    application.legacyApi.adminGetUserFeatureFlags.mockResolvedValueOnce({
      data: { flags: {}, storage: { hasSubscription: false, uploadBytesUsed: 3_145_728, uploadBytesLimit: null } },
    })

    await renderTab(application)

    // Precondition: the read really was attempted and the panel rendered.
    expect(application.legacyApi.adminGetUserFeatureFlags).toHaveBeenCalledWith(TARGET_UUID)
    expect(storageReadoutElement()).not.toBeNull()
    // The figure arrives and is PRINTED, not replaced by a verdict about scope.
    expect(storageReadout()).toContain('3 MB')
    expect(storageReadout()).not.toContain('not tracked')
    // ...and the evidence says where it came from rather than claiming there is
    // nowhere for the server to record it.
    expect(storageEvidence()).toContain('under the account’s own uuid')
    expect(storageEvidence()).not.toContain('nowhere for the server to record')
  })

  it('still refuses to invent a zero for a row-less account with no figure', async () => {
    // The companion to the case above: the fix must not have turned the absent
    // figure into a measurement on its way to being reported.
    const application = makeApplication()
    application.legacyApi.adminGetUserFeatureFlags.mockResolvedValueOnce({
      data: { flags: {}, storage: { hasSubscription: false, uploadBytesUsed: null, uploadBytesLimit: null } },
    })

    await renderTab(application)

    expect(storageReadout()).toContain('Not reported')
    expect(storageReadout()).not.toContain('0 B')
    expect(storageEvidence()).toContain('NOT a measured zero')
  })

  it('reports a row-less account’s EXPLICIT limit instead of overwriting it with Unlimited', async () => {
    const application = makeApplication()
    application.legacyApi.adminGetUserFeatureFlags.mockResolvedValueOnce({
      data: { flags: {}, storage: { hasSubscription: false, uploadBytesUsed: 1_024, uploadBytesLimit: 4_096 } },
    })

    await renderTab(application)

    // A stored limit binds for a row-less account too — setUserStorageLimit
    // writes it to the same scope and CreateValetToken's free branch reads it.
    expect(storageReadout()).toContain('4 KB')
    expect(storageReadout()).not.toContain('Unlimited')
  })

  it('falls back to Unlimited for a row-less account ONLY when no limit is stored', async () => {
    const application = makeApplication()
    application.legacyApi.adminGetUserFeatureFlags.mockResolvedValueOnce({
      data: { flags: {}, storage: { hasSubscription: false, uploadBytesUsed: 1_024, uploadBytesLimit: null } },
    })

    await renderTab(application)

    expect(storageReadout()).toContain('Unlimited')
    // ...and the note must not quote the PLAN default, which never applies here.
    expect(storageEvidence()).toContain('minted with an unlimited allowance')
    expect(storageEvidence()).not.toContain('That default is 0 bytes')
  })

  it('still quotes the PLAN default for a SUBSCRIBED account with no stored limit', async () => {
    // The discriminator for the branch above: the two fallbacks are different
    // allowances and must not share a sentence.
    const application = makeApplication()
    application.legacyApi.adminGetUserFeatureFlags.mockResolvedValueOnce({
      data: { flags: {}, storage: { hasSubscription: true, uploadBytesUsed: 1_024, uploadBytesLimit: null } },
    })

    await renderTab(application)

    expect(storageEvidence()).toContain('That default is 0 bytes')
    expect(storageEvidence()).not.toContain('minted with an unlimited allowance')
  })

  it('keeps the storage-limit editor usable for an account with NO subscription row', async () => {
    // It used to be replaced by "the limit cannot be changed here", which was
    // true until `setUserStorageLimit` learned to write to the row-less quota
    // scope. On the default entitlement mode that refusal covered every account,
    // so the pane hid the one control that works.
    const application = makeApplication()
    application.legacyApi.adminGetUserFeatureFlags.mockResolvedValueOnce({
      data: { flags: {}, storage: { hasSubscription: false, uploadBytesUsed: 1_024, uploadBytesLimit: null } },
    })

    await renderTab(application)

    const saveButton = Array.from(container.querySelectorAll('button')).find(
      (candidate) => candidate.textContent?.trim() === 'Save storage limit',
    )
    expect(saveButton).toBeDefined()
    expect(saveButton?.disabled).toBe(false)
    // *** PRESENT AND ENABLED IS NOT ENOUGH. *** `Button` spreads its props onto
    // the real `<button>`, so a single `hidden` (or `aria-hidden`) takes the
    // control off the screen while leaving it in the DOM, enabled — and a
    // mutation doing exactly that survived a check that stopped at `disabled`.
    expect(saveButton?.hidden).toBe(false)
    expect(saveButton?.getAttribute('aria-hidden')).toBeNull()
    expect(container.textContent).not.toContain('cannot be changed here')
    // ...and the note that replaces it must state where the limit lives rather
    // than claiming nothing can be done.
    expect(container.textContent).toContain('stored under the account’s own uuid')
  })

  it('states that full storage covers current items, uploaded files and saved revisions', () => {
    expect(ADMIN_USER_STORAGE_SCOPE).toContain('encrypted items')
    expect(ADMIN_USER_STORAGE_SCOPE).toContain('uploaded file data')
    expect(ADMIN_USER_STORAGE_SCOPE).toContain('saved revisions')
    expect(ADMIN_USER_STORAGE_SCOPE).toContain('all components')
    expect(ADMIN_USER_STORAGE_SCOPE).toContain('quota applies only to files')
  })
})
