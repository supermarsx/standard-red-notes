/**
 * @jest-environment jsdom
 *
 * Subtab render guard (MEMORY: verify UI render paths). tsc + jest passing is NOT
 * proof a subtab bar actually mounts — a toolbar group has vanished twice in this
 * repo behind a filter, and the t50 IA refactor re-groups the Groups tab into 4
 * subtabs, folds Audit into a 2-subtab Logs container, and drops the top-level
 * `audit` tab. So this drives the REAL components in jsdom and asserts, for every
 * restructured tab bar: each subtab label renders AND, after activating it, the
 * matching panel's own content renders (no orphan Tab without a TabPanel).
 *
 * The repo has no @testing-library, so we drive React directly with
 * react-dom/client's createRoot + act (mirroring AdminUsersTab.spec).
 */
import { act, createElement } from 'react'
import { createRoot, Root } from 'react-dom/client'
import { changeLanguage, initializeI18n, localizeAlertActions } from '@/Internationalization/i18n'
import { toastStore, ToastType } from '@standardrednotes/toast'

jest.mock('@standardrednotes/toast', () => ({
  ...jest.requireActual('@standardrednotes/toast/src/index'),
  ...jest.requireActual('@standardrednotes/styles/src/Alert/Alert'),
}))

// Treat a response as an error only when it carries an explicit error field.
// classNames is re-exported from snjs and used by child components (Dropdown),
// so keep a real implementation — mocking it away breaks the render tree.
jest.mock('@standardrednotes/snjs', () => ({
  isErrorResponse: (response: unknown) => Boolean((response as { error?: unknown })?.error),
  classNames: (...values: unknown[]) => values.filter(Boolean).join(' '),
}))

jest.mock('@standardrednotes/filepicker', () => ({
  formatSizeToReadableString: (bytes: number) => `${bytes} B`,
}))

import Admin from './Admin'
import AdminGroupsTab from './AdminGroupsTab'
import AdminLogsContainer from './AdminLogsContainer'
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

// A wide, permissive legacyApi: every admin call any of these tabs make on mount
// resolves to an empty, non-error payload so the components reach their rendered
// (non-loading) state. Extra methods are harmless.
const makeApplication = () => ({
  addEventObserver: jest.fn().mockReturnValue(() => undefined),
  featuresController: { isAdminUser: () => true },
  sessions: { getUser: () => ({ uuid: 'current-admin-uuid' }) },
  legacyApi: {
    // Groups tab
    adminListRolesWithPermissions: jest.fn().mockResolvedValue({ data: { roles: [], permissions: [] } }),
    adminGetPermissionCatalog: jest.fn().mockResolvedValue({ data: { permissions: [] } }),
    adminGetAvailableRoles: jest.fn().mockResolvedValue({ data: { roleNames: [] } }),
    adminListGroups: jest.fn().mockResolvedValue({ data: { groups: [] } }),
    adminCreateGroup: jest.fn().mockResolvedValue({ data: { group: { uuid: 'readers' } } }),
    adminDeleteGroup: jest.fn().mockResolvedValue({ data: {} }),
    adminGetRoleHolders: jest.fn().mockResolvedValue({ data: { directUserCount: 0, groups: [] } }),
    adminSetRolePermissions: jest.fn(),
    // Logs container
    adminGetLogs: jest.fn().mockResolvedValue({ data: { logs: [] } }),
    adminGetAuditLog: jest.fn().mockResolvedValue({ data: { events: [], total: 0 } }),
    adminListUsers: jest.fn().mockResolvedValue({ data: { users: [], total: 0 } }),
    adminGetServerStatus: jest
      .fn()
      .mockResolvedValue({ error: { message: 'Unavailable in this fixture' }, status: 503 }),
    adminGetRegistrationFlag: jest.fn().mockResolvedValue({ data: {} }),
    adminGetServerSettings: jest.fn().mockResolvedValue({ data: { settings: {} } }),
    adminListServices: jest.fn().mockResolvedValue({ data: { services: [] } }),
    adminListInviteLinks: jest.fn().mockResolvedValue({ data: { invites: [] } }),
    listPendingUsers: jest.fn().mockResolvedValue({ data: { users: [] } }),
  },
  // Diagnostics tab: reads the admin sync-diagnostics endpoint and the live
  // transport directly off the application, not through legacyApi. The pane's
  // own read of that endpoint goes over plain HTTP, so both helpers answer it.
  httpOnlyJsonRequest: jest.fn().mockImplementation(async (_method: string, path: string) => {
    return path === '/v1/admin/sync-diagnostics' ? DIAGNOSTICS_ANSWER : { status: 404, ok: false, data: {} }
  }),
  serverGetJsonRequest: jest.fn().mockImplementation(async (path: string) => {
    return path === '/v1/admin/branding'
      ? { status: 200, ok: true, data: { name: 'Writing Space', shortName: 'Writing' } }
      : DIAGNOSTICS_ANSWER
  }),
  serverJsonRequest: jest
    .fn()
    .mockResolvedValue({ status: 503, ok: false, data: { error: { code: 'SYNC_DISABLED' } } }),
  syncTransportStatus: { state: 'HTTP_ONLY', operations: [] },
})

const DIAGNOSTICS_ANSWER = {
  status: 200,
  ok: true,
  data: {
    gate: {
      recorded: true,
      gatewayAttached: true,
      syncLaneEnabled: false,
      unmetPreconditions: [{ code: 'REDIS_UNBOUND', remedy: 'configure REDIS_URL' }],
      unmetCodes: ['REDIS_UNBOUND'],
      files: {
        advertised: false,
        unmetCondition: 'FILES_INTERNAL_URL',
        remedy: 'no INTERNAL files service URL is configured.',
      },
    },
    live: { capabilities: [], unavailabilityReasons: ['sync-not-configured'], ticketAvailable: false },
    protocol: { version: 1, serverOperations: ['SYNC_ITEMS', 'FILES_V1'] },
  },
}

let container: HTMLElement
let root: Root

beforeAll(async () => {
  await initializeI18n().changeLanguage('en')
  localizeAlertActions()
})

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => {
    root.unmount()
  })
  container.remove()
  toastStore.set([])
})

const flush = async () => {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
  })
}

const render = async (element: ReturnType<typeof createElement>) => {
  await act(async () => {
    root.render(element)
  })
  await flush()
}

// Find a subtab <button role="tab"> by its (icon + text) label and click it.
const clickTab = async (label: string) => {
  const tab = Array.from(container.querySelectorAll('button[role="tab"]')).find((b) =>
    (b.textContent ?? '').includes(label),
  )
  expect(tab).toBeDefined()
  await act(async () => {
    ;(tab as HTMLButtonElement).click()
  })
  await flush()
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const asApp = (application: ReturnType<typeof makeApplication>) => application as any

describe('AdminGroupsTab — 4 subtabs each mount their panel', () => {
  it('relabels a role permission rejection while keeping the permission editor open', async () => {
    const application = makeApplication()
    const permission = 'server:content-limit'
    application.legacyApi.adminListRolesWithPermissions.mockResolvedValue({
      data: { roles: [{ uuid: 'readers', name: 'READERS', permissionNames: [] }], permissions: [permission] },
    })
    application.legacyApi.adminSetRolePermissions.mockResolvedValue({
      status: 400,
      error: true,
      data: {
        error: {
          message: `Could not set role permissions: unknown permission(s): ${permission}. Only permissions from the existing catalog can be assigned.`,
        },
      },
    })
    await render(createElement(AdminGroupsTab, { application: asApp(application), noteIfForbidden: jest.fn() }))
    const button = (label: string) =>
      [...container.querySelectorAll('button')].find((item) => item.textContent?.trim() === label)!
    await act(async () => button('Edit permissions').click())
    await act(async () => button(permission).click())
    await act(async () => button('Save').click())
    const notice = toastStore.get().at(-1)
    expect(notice?.message).toBe(
      'Some selected permissions are missing from the server catalog. Reload the page and try again.',
    )

    try {
      await act(() => changeLanguage('pt-PT'))
      expect(toastStore.get().at(-1)).toMatchObject({
        id: notice?.id,
        message:
          'Algumas permissões selecionadas não constam do catálogo do servidor. Recarregue a página e tente novamente.',
      })
      expect(button(permission).getAttribute('aria-pressed')).toBe('true')
      expect(application.legacyApi.adminSetRolePermissions).toHaveBeenCalledTimes(1)
      expect(application.legacyApi.adminSetRolePermissions).toHaveBeenCalledWith('readers', [permission])
    } finally {
      await act(() => changeLanguage('en-US'))
    }
  })

  it('shows all four subtab labels and each panel renders its own content', async () => {
    const application = makeApplication()
    await render(createElement(AdminGroupsTab, { application: asApp(application), noteIfForbidden: jest.fn() }))

    // Every subtab label is present in the bar.
    for (const label of ['Roles', 'Permission catalog', 'Effective permissions', 'Groups']) {
      expect(container.textContent).toContain(label)
    }

    // Default (roles) panel content.
    expect(container.textContent).toContain('This server reports no assignable roles.')

    // Permission-catalog panel content (distinct from its subtab label).
    await clickTab('Permission catalog')
    expect(container.textContent).toContain('This server reports no permission catalog.')

    // Effective-permissions panel content (panel title differs from the label).
    await clickTab('Effective permissions')
    expect(container.textContent).toContain('Effective permissions simulator')

    // Groups panel content.
    await clickTab('Groups')
    expect(container.textContent).toContain('Create group')
  })

  it('relabels the group creation result without sending another request', async () => {
    const application = makeApplication()
    await render(createElement(AdminGroupsTab, { application: asApp(application), noteIfForbidden: jest.fn() }))
    await clickTab('Groups')

    const input = container.querySelector<HTMLInputElement>('input[placeholder="Group name"]')!
    const create = [...container.querySelectorAll('button')].find((button) => button.textContent === 'Create group')!
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, 'Readers')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => create.click())
    const [notice] = toastStore.get()
    expect(notice).toMatchObject({ type: ToastType.Success, message: 'Group created.' })

    try {
      await act(() => changeLanguage('fr'))
      expect(toastStore.get()).toEqual([expect.objectContaining({ id: notice.id, message: 'Groupe créé.' })])
      expect(application.legacyApi.adminCreateGroup).toHaveBeenCalledTimes(1)
      expect(application.legacyApi.adminCreateGroup).toHaveBeenCalledWith('Readers', null, [])
    } finally {
      await act(() => changeLanguage('en-US'))
    }
  })

  it('updates role labels, field names and an open delete confirmation during language switches', async () => {
    const application = makeApplication()
    application.legacyApi.adminListRolesWithPermissions.mockResolvedValue({
      data: {
        roles: [
          {
            uuid: 'role',
            name: 'ADMIN_USER',
            label: 'Admin user',
            description:
              'Full administrative access — manage users, roles, groups, server settings, and every admin panel.',
            permissionNames: ['server:content-limit'],
          },
          {
            uuid: 'full-role',
            name: 'PRO_USER',
            label: 'Pro user',
            description: 'Every end-user feature unlocked, with premium editors at the highest tier.',
            isBuiltIn: true,
            permissionNames: [],
          },
        ],
        permissions: ['server:content-limit'],
      },
    })
    const groupName = 'Ops <Team> & Support'
    application.legacyApi.adminListGroups.mockResolvedValue({
      data: {
        groups: [
          { uuid: 'group', name: groupName, description: 'Operator-authored details', roleNames: ['ADMIN_USER'] },
        ],
      },
    })
    await render(createElement(AdminGroupsTab, { application: asApp(application), noteIfForbidden: jest.fn() }))
    expect(container.textContent).toContain('Admin user')
    expect(container.textContent).toContain('Full user')
    expect(container.textContent).toContain('FULL_USER')
    expect(container.textContent).not.toContain('PRO_USER')
    expect(container.textContent).toContain('shared vaults, and built-in editors')
    expect(container.textContent).not.toContain('premium editors')

    try {
      await act(() => changeLanguage('pt-PT'))
      expect(container.textContent).toContain('Administrador')
      expect(container.textContent).toContain('ADMIN_USER')
      expect(container.textContent).toContain('Acesso administrativo total')
      expect(container.textContent).toContain('Utilizador completo')
      expect(container.textContent).toContain('cofres partilhados e editores integrados')
      expect(application.legacyApi.adminListRolesWithPermissions).toHaveBeenCalledTimes(1)

      await clickTab('Grupos')
      expect(container.textContent).toContain('Operator-authored details')
      const name = container.querySelector<HTMLInputElement>('input[placeholder="Nome do grupo"]')
      expect(name?.labels?.[0]?.textContent).toBe('Nome do grupo')
      const deleteButton = [...container.querySelectorAll('button')].find((button) => button.textContent === 'Eliminar')
      expect(deleteButton).toBeDefined()
      await act(async () => deleteButton?.click())
      const dialog = document.querySelector('.sk-modal')!
      const cancel = dialog.querySelector<HTMLButtonElement>('#button-0')!
      const confirm = dialog.querySelector<HTMLButtonElement>('#button-1')!
      expect(dialog.textContent).toContain(`Eliminar «${groupName}»? Os membros perderão as funções`)
      expect(confirm.textContent?.trim()).toBe('Eliminar grupo')
      await act(() => changeLanguage('en-US'))
      expect(document.querySelector('.sk-modal')).toBe(dialog)
      expect(dialog.textContent).toContain(groupName)
      expect(confirm.textContent?.trim()).toBe('Delete group')
      expect(cancel.textContent?.trim()).toBe('Cancel')
      expect(confirm.classList.contains('bg-danger')).toBe(true)
      await act(() => cancel.click())
      expect(application.legacyApi.adminDeleteGroup).not.toHaveBeenCalled()
      expect(container.textContent).toContain(groupName)
    } finally {
      await act(() => document.querySelector<HTMLButtonElement>('.sk-modal #button-0')?.click())
      await act(() => changeLanguage('en-US'))
    }
  })
})

describe('AdminLogsContainer — 2 subtabs each mount their panel', () => {
  it('shows both subtab labels and each panel renders its own content', async () => {
    const application = makeApplication()
    await render(createElement(AdminLogsContainer, { application: asApp(application), noteIfForbidden: jest.fn() }))

    for (const label of ['Logs', 'Audit logs']) {
      expect(container.textContent).toContain(label)
    }

    // Default (logs) panel is the server-logs tail.
    expect(container.textContent).toContain('Server logs')

    // Audit-logs panel folds in the former top-level audit tab.
    await clickTab('Audit logs')
    expect(container.textContent).toContain('Audit log')
    expect(application.legacyApi.adminGetAuditLog).toHaveBeenCalled()
  })
})

describe('Admin shell — top-level tab set after folding Audit into Logs', () => {
  it('renders the top-level tabs and no standalone "Audit log" tab', async () => {
    const application = makeApplication()
    await render(createElement(Admin, { application: asApp(application) }))

    const tabLabels = Array.from(container.querySelectorAll('button[role="tab"]')).map((b) =>
      (b.textContent ?? '').trim(),
    )
    for (const label of ['Users', 'Groups & roles', 'Server', 'AI', 'Logs', 'Security', 'Diagnostics']) {
      expect(tabLabels.some((t) => t.includes(label))).toBe(true)
    }
    // The old standalone Audit-log tab is gone (folded into Logs).
    expect(tabLabels.some((t) => t.includes('Audit log'))).toBe(false)
  })

  it('opens the Branding panel from the Server tab', async () => {
    const application = makeApplication()
    await render(createElement(Admin, { application: asApp(application) }))
    await clickTab('Server')
    await clickTab('Branding')
    const panel = container.querySelector('#tab-panel-branding')
    expect(panel?.querySelector('input')?.value).toBe('Writing Space')
    expect(panel?.textContent).toContain('Installed web app icon URL')
  })

  // A tab in the bar whose panel does not mount is the exact failure this file
  // was written for, so the Diagnostics tab is activated and its own content
  // asserted — not just its label.
  it('mounts the Diagnostics panel and names the unmet condition', async () => {
    const application = makeApplication()
    await render(createElement(Admin, { application: asApp(application) }))

    await clickTab('Diagnostics')

    expect(container.textContent).toContain('Capability diagnostics')
    expect(container.textContent).toContain('REDIS_UNBOUND')
    expect(container.textContent).toContain('REDIS_URL')
    // Over plain HTTP: a read on the socket lane carries no origin, so the
    // gateway could not say whether this client's origin is admitted.
    expect(application.httpOnlyJsonRequest).toHaveBeenCalledWith(
      'GET',
      '/v1/admin/sync-diagnostics',
      undefined,
      expect.objectContaining({ aborted: false }),
    )
  })
})
