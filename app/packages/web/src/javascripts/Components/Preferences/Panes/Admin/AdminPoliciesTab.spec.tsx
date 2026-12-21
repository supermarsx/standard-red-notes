/** @jest-environment jsdom */
import { addLocalizedToast } from '@/Utils/addLocalizedToast'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { confirmDialog } from '@standardrednotes/ui-services'
import type { WebApplication } from '@/Application/WebApplication'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import AdminPoliciesTab from './AdminPoliciesTab'
import AdminGroupsTab from './AdminGroupsTab'
import { validAccessPolicies, resolveAccessPolicies, type AccessPolicy } from './adminAccessPolicies'

jest.mock('@/Utils/addLocalizedToast', () => ({ addLocalizedToast: jest.fn() }))
jest.mock('@standardrednotes/ui-services', () => ({ confirmDialog: jest.fn() }))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const path = '/v1/admin/access-policies'
const id = (n: number) => 'abcd0000-0000-4000-8000-' + String(n).padStart(12, '0')
const policy: AccessPolicy = {
  id: id(1),
  name: 'Team',
  enabled: true,
  everyone: false,
  users: [],
  groups: [id(2)],
  roles: [],
  domains: [],
  deny: ['workflows'],
  limits: { aiRequests: 20 },
}
const user = { uuid: id(3), email: 'alex@example.org' }
const subject = { userUuid: user.uuid, email: user.email, groups: [id(2)], roles: ['PRO_USER'] }

it('checks selector and effect boundaries, exact domains, UUIDs, list uniqueness and integer limits', () => {
  expect(validAccessPolicies([policy])).toBe(true)
  for (const override of [
    { name: ' ' },
    { name: ' leading' },
    { name: 'a'.repeat(81) },
    { id: id(1).toUpperCase() },
    { enabled: 1 },
    { everyone: true },
    { groups: [] },
    { users: [id(3).toUpperCase()] },
    { roles: ['ROLE', 'ROLE'] },
    { domains: ['*.example.org'] },
    { domains: ['Example.org'] },
    { domains: ['é.org'] },
    { domains: ['-bad.org'] },
    { deny: ['admin'] },
    { deny: [], limits: {} },
    { limits: { unknown: 1 } },
    { limits: { aiRequests: 0 } },
    { limits: { aiWeeklyTokens: 2147483648 } },
    { limits: { aiFiveHourTokens: 1.5 } },
    { grant: ['ai'] },
    { users: Array.from({ length: 101 }, (_, i) => id(i)) },
  ]) {
    expect(validAccessPolicies([{ ...policy, ...override }])).toBe(false)
  }
  expect(validAccessPolicies([policy, policy])).toBe(false)
  const full = Array.from({ length: 100 }, (_, i) => ({ ...policy, id: id(i), limits: { aiWeeklyTokens: 2147483647 } }))
  expect(validAccessPolicies(full)).toBe(true)
  expect(validAccessPolicies([...full, { ...policy, id: id(101) }])).toBe(false)
})

it('unions denials across ANY match, excludes disabled, subdomain and wrong-case role matches and uses the lowest cap', () => {
  const other = { ...policy, groups: [] }
  expect(
    resolveAccessPolicies(
      [
        policy,
        { ...other, id: id(4), everyone: true, deny: ['ai', 'workflows'], limits: { aiRequests: 5 } },
        { ...other, id: id(5), roles: ['PRO_USER'], deny: ['ocr'] },
        { ...other, id: id(6), domains: ['example.org'], deny: ['mcp'] },
        { ...other, id: id(7), users: [user.uuid], roles: ['wrong'], deny: ['liveSync'] },
        { ...other, id: id(8), roles: ['pro_user'], deny: ['caldav'] },
        { ...other, id: id(9), domains: ['org'], deny: ['caldav'] },
        { ...policy, id: id(10), enabled: false, deny: ['davBridge'] },
      ],
      { ...subject, email: 'Alex@EXAMPLE.ORG' },
    ),
  ).toEqual({
    matched: [1, 4, 5, 6, 7].map(id),
    deny: ['workflows', 'ai', 'ocr', 'mcp', 'liveSync'],
    limits: { aiRequests: 5 },
  })
})

describe('admin access policies', () => {
  const get = jest.fn()
  const directory = jest.fn()
  const put = jest.fn()
  const list = jest.fn()
  const permissions = jest.fn()
  const forbidden = jest.fn()
  const app = {
    httpOnlyJsonRequest: directory,
    serverGetJsonRequest: get,
    serverJsonRequestWithMethod: put,
    legacyApi: { adminListUsers: list, adminGetUserEffectivePermissions: permissions },
  } as unknown as WebApplication
  let root: Root
  let host: HTMLElement
  const mount = async (policies = [policy], configured = true) => {
    get.mockResolvedValue({ ok: true, status: 200, data: { policies, configured } })
    await act(async () =>
      root.render(
        <AdminPoliciesTab
          application={app}
          noteIfForbidden={forbidden}
          groups={[{ uuid: id(2), name: 'Finance' }]}
          roles={['PRO_USER']}
        />,
      ),
    )
  }
  const button = (text: string) =>
    [...host.querySelectorAll('button')].find((item) => item.textContent?.startsWith(text))!
  const click = async (text: string) => {
    await act(async () => button(text).click())
  }
  const edit = (selector: string, value: string) => {
    const input = host.querySelector<HTMLInputElement>(selector)!
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value)
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
  }
  const pickUser = async () => {
    edit('input[aria-label="Search users by email"]', 'alex')
    await act(async () => jest.advanceTimersByTimeAsync(300))
    await click(user.email)
  }
  beforeAll(() => initializeI18n())
  beforeEach(async () => {
    await changeLanguage('en-US')
    jest.useFakeTimers()
    host = document.createElement('div')
    document.body.appendChild(host)
    root = createRoot(host)
    list.mockResolvedValue({ data: { users: [user], total: 1 } })
    directory.mockResolvedValue({ ok: true, data: { enforced: false, groups: [] } })
    permissions.mockResolvedValue({ data: { policySubject: subject } })
    put.mockImplementation(async (_path, _method, { policies }) => ({ ok: true, data: { policies, configured: true } }))
  })
  afterEach(() => {
    act(() => root.unmount())
    host.remove()
    jest.useRealTimers()
  })

  it('loads Policies only when selected in Groups and roles and reports forbidden access', async () => {
    const application = {
      serverGetJsonRequest: get.mockResolvedValue({ ok: false, status: 403 }),
      httpOnlyJsonRequest: directory,
      legacyApi: {
        adminListRolesWithPermissions: async () => ({ data: { roles: [] } }),
        adminGetPermissionCatalog: async () => ({ data: { permissions: [] } }),
        adminGetAvailableRoles: async () => ({ data: { roleNames: ['PRO_USER'] } }),
        adminListGroups: async () => ({ data: { groups: [] } }),
      },
    } as unknown as WebApplication
    await act(async () => root.render(<AdminGroupsTab application={application} noteIfForbidden={forbidden} />))
    expect(get).not.toHaveBeenCalled()
    const tab = host.querySelector<HTMLButtonElement>('#tab-control-access-policies')!
    expect(tab.textContent).toContain('Policies')
    await act(async () => tab.click())
    expect(tab.getAttribute('aria-selected')).toBe('true')
    expect(forbidden).toHaveBeenCalledWith(expect.objectContaining({ status: 403 }))
    expect(host.querySelector('[role=alert]')?.textContent).toContain('Could not load')
    expect(button('New policy')).toBeUndefined()
  })

  it('searches and localizes the read-only view without reloading server state', async () => {
    await mount([policy], false)
    expect(get).toHaveBeenCalledWith(path, expect.any(AbortSignal))
    for (const label of ['New policy', 'Delete policy', 'Edit policy']) {
      expect(button(label).disabled).toBe(true)
    }
    edit('input[type=search]', 'missing')
    expect(host.querySelector('tbody')?.children).toHaveLength(0)
    edit('input[type=search]', 'finance')
    expect(host.querySelector('tbody')?.children).toHaveLength(1)
    await act(() => changeLanguage('pt-PT'))
    expect(button('Nova política').disabled).toBe(true)
    expect(get).toHaveBeenCalledTimes(1)
    expect(put).not.toHaveBeenCalled()
  })

  it('labels enforced Authentik groups in the picker, selection and searchable saved policy', async () => {
    directory.mockResolvedValueOnce({
      ok: true,
      data: {
        enforced: true,
        groups: [
          { uuid: id(3), name: 'Finance' },
          { uuid: id(2), name: 'Collision' },
          { uuid: 'invalid', name: 'Invalid' },
        ],
      },
    })
    await mount()
    expect(directory).toHaveBeenCalledWith('GET', '/v1/authentik/groups', undefined, expect.any(AbortSignal))
    await click('Edit policy')
    const select = host.querySelector('select')!
    expect([...select.options].slice(1).map((option) => option.textContent)).toEqual(['Authentik · Finance'])
    act(() => {
      select.value = id(3)
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(host.textContent).toContain('Authentik · Finance')
    await click('Save policy')
    expect(put.mock.calls[0][2].policies[0].groups).toEqual([id(2), id(3)])
    edit('input[type=search]', 'authentik')
    expect(host.querySelector('tbody')?.textContent).toContain('Authentik · Finance')
  })

  it.each([false, 'true', undefined])('keeps local choices and saved IDs when enforcement is %s', async (enforced) => {
    directory.mockResolvedValueOnce({ ok: true, data: { enforced, groups: [{ uuid: id(4), name: 'Hidden' }] } })
    await mount([{ ...policy, groups: [id(3)] }])
    await click('Edit policy')
    expect(host.querySelector('select')?.textContent).toContain('Finance')
    expect(host.textContent).not.toContain('Hidden')
    expect(host.textContent).toContain(id(3))
  })

  it('creates a normalized policy with all four pickers and sends the unchanged prior snapshot', async () => {
    await mount()
    await click('New policy')
    expect(button('Save policy').disabled).toBe(true)
    edit('[name=name]', '  Budget  ')
    await pickUser()
    expect(list).toHaveBeenCalledWith({ email: 'alex', limit: 10, offset: 0 })
    for (const select of host.querySelectorAll('select')) {
      act(() => {
        select.selectedIndex = 1
        select.dispatchEvent(new Event('change', { bubbles: true }))
      })
    }
    act(() => host.querySelector<HTMLInputElement>('[name=caldav]')!.click())
    edit('[name=domains]', 'A.COM, a.com')
    expect(button('Save policy').disabled).toBe(true)
    edit('[name=domains]', 'A.COM, b.com')
    edit('[name=aiFiveHourTokens]', '-1')
    expect(button('Save policy').disabled).toBe(true)
    edit('[name=aiFiveHourTokens]', '250')
    await click('Save policy')
    expect(put).toHaveBeenCalledWith(path, 'PUT', {
      previous: [policy],
      policies: [
        policy,
        {
          id: expect.any(String),
          enabled: true,
          everyone: false,
          name: 'Budget',
          roles: ['PRO_USER'],
          groups: [id(2)],
          users: [user.uuid],
          domains: ['a.com', 'b.com'],
          deny: ['caldav'],
          limits: { aiFiveHourTokens: 250 },
        },
      ],
    })
    expect(validAccessPolicies(put.mock.calls[0][2].policies)).toBe(true)
    expect(jest.mocked(addLocalizedToast).mock.calls.at(-1)?.[1]().message).toBe('Policies saved.')
    expect(host.querySelector('tbody')?.children).toHaveLength(2)
  })

  it('clears selectors for everyone, preserves a conflicted draft, and reloads explicitly', async () => {
    await mount()
    await click('Edit policy')
    edit('[name=name]', 'All staff')
    act(() => host.querySelectorAll<HTMLInputElement>('[name=audience]')[1].click())
    put.mockResolvedValueOnce({ ok: false, status: 409 })
    await click('Save policy')
    expect(put.mock.calls[0][2]).toEqual({
      policies: [{ ...policy, name: 'All staff', everyone: true, groups: [] }],
      previous: [policy],
    })
    expect(host.querySelector<HTMLInputElement>('[name=name]')?.value).toBe('All staff')
    expect(button('Save policy').disabled).toBe(true)
    await click('Discard draft and reload')
    expect(get).toHaveBeenCalledTimes(2)
    expect(host.querySelector('tbody')?.textContent).toContain('Team')
  })

  it('requires confirmation before deleting', async () => {
    await mount()
    jest.mocked(confirmDialog).mockResolvedValueOnce(false).mockResolvedValueOnce(true)
    await click('Delete policy')
    expect(put).not.toHaveBeenCalled()
    await click('Delete policy')
    expect(put).toHaveBeenCalledWith(path, 'PUT', { policies: [], previous: [policy] })
  })

  it('previews the authoritative policy subject, including implicit roles, and refuses partial data', async () => {
    await mount([
      policy,
      {
        ...policy,
        id: id(4),
        name: 'Implicit',
        roles: ['PRO_USER'],
        groups: [],
        deny: ['ocr'],
        limits: { aiRequests: 3 },
      },
    ])
    permissions.mockResolvedValueOnce({ data: { effectiveRoleNames: ['PRO_USER'] } })
    await pickUser()
    expect(button('Preview unavailable')).toBeDefined()
    await click('Preview unavailable')
    expect(permissions).toHaveBeenCalledWith(user.uuid)
    const preview = host.querySelector('[aria-live]')!.textContent
    expect(preview).toContain('Team')
    expect(preview).toContain('Implicit')
    expect(preview).toContain('AI requests ≤ 3')
    expect(preview).toContain('Text recognition')
  })
})
