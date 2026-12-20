/** @jest-environment jsdom */
import { confirmDialog } from '@standardrednotes/ui-services'
import { FolderContentType } from '@standardrednotes/snjs'
import { toastStore } from '@standardrednotes/toast'
import type { WebApplication } from '@/Application/WebApplication'
import { forgetRelayGrant, saveRelayGrant } from '@/Services/McpRelay'
import { productivityTools } from '@/Services/McpProductivity'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { wrapItemsKeys } from './wrapKeys'
import McpTokens from './McpTokens'

jest.mock('@standardrednotes/ui-services', () => ({
  ...jest.requireActual('@standardrednotes/ui-services'),
  confirmDialog: jest.fn(),
}))

jest.mock('@standardrednotes/sncrypto-web', () => ({
  SNWebCrypto: class {
    initialize = jest.fn()
    deinit = jest.fn()
  },
}))

jest.mock('./wrapKeys', () => ({
  wrapItemsKeys: jest.fn(),
}))

jest.mock('@/Services/McpRelay', () => ({
  saveRelayGrant: jest.fn(),
  forgetRelayGrant: jest.fn(),
}))

beforeEach(() => {
  jest.mocked(saveRelayGrant).mockResolvedValue(undefined)
  jest.mocked(forgetRelayGrant).mockResolvedValue(undefined)
  jest.mocked(wrapItemsKeys).mockResolvedValue({
    wrappedKeys: 'test-encrypted-keys',
    kdfSalt: 'test-salt',
    kdfParams: 'test-params',
    wrapSecret: 'client-side-secret',
    relayKey: 'local-only-relay-key',
  })
})

jest.mock('@standardrednotes/toast', () => jest.requireActual('@standardrednotes/toast/src/index'))

jest.mock('@/Achievements', () => ({
  achievements: { markEvent: jest.fn() },
  METRICS: { mcpTokenAdded: 'mcp-token-added' },
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

beforeAll(() => {
  initializeI18n()
})

const clickButton = async (container: HTMLElement, label: string) => {
  const button = [...container.querySelectorAll('button')].find(
    (item) => item.textContent?.replace('←', '').trim() === label,
  )
  expect(button).toBeDefined()
  await act(async () => button!.click())
}

it.each(['read', 'write', 'shared'])('wraps only the chosen vault keys and requests %s access', async (access) => {
  await changeLanguage('en-US')
  const shared = access === 'shared'
  const vault = {
    uuid: 'vault',
    systemIdentifier: 'chosen',
    name: 'Team',
    sharing: shared ? { sharedVaultUuid: 'shared' } : undefined,
    isSharedVaultListing: () => shared,
  }
  const createMcpToken = jest.fn().mockResolvedValue({ status: 200, data: { token: 'test-server-token' } })
  const application = {
    vaults: { getVaults: () => [vault] },
    vaultLocks: { isVaultLocked: () => false },
    primaryVaultItemsKeyUuid: () => 'one',
    legacyApi: {
      getHost: () => 'https://api.example',
      createMcpToken,
      listMcpTokens: async () => ({ data: { mcpTokens: [] } }),
    },
    items: {
      getDisplayableTags: () => [],
      getItems: (type: string) =>
        type === FolderContentType
          ? []
          : [
              { uuid: 'one', key_system_identifier: 'chosen', itemsKey: 'key', keyVersion: '004' },
              { uuid: 'two', key_system_identifier: 'other', itemsKey: 'excluded', keyVersion: '004' },
            ],
    },
  } as unknown as WebApplication
  const container = document.createElement('div')
  const root = createRoot(container)
  try {
    await act(async () => root.render(<McpTokens application={application} />))
    await clickButton(container, 'Create an MCP token')
    const label = container.querySelector<HTMLInputElement>('input[type="text"]')!
    const select = container.querySelector<HTMLInputElement>('[name="mcp-vault"][value="vault"]')!
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(label, 'Integration')
      label.dispatchEvent(new Event('input', { bubbles: true }))
      select.click()
    })
    const write = container.querySelector<HTMLInputElement>('[value="read-write"]')!
    expect(write.disabled).toBe(false)
    expect(write.checked).toBe(false)
    for (const tool of productivityTools) {
      const checkbox = container.querySelector(`[name="mcp-${tool.name}"]`)
      expect(Boolean(checkbox)).toBe(!tool.mutating)
      if (!tool.mutating) {
        expect(checkbox?.closest('fieldset')?.textContent).toContain(tool.description)
      }
    }
    if (access === 'write') {
      await act(async () => write.click())
      expect(container.querySelector('[name="mcp-notes.update"]')).not.toBeNull()
      expect(container.querySelector('[name="mcp-notes.delete"]')).toBeNull()
      expect(container.querySelector('[name="mcp-vaults.create"]')).toBeNull()
      expect(container.querySelector('[name="mcp-export.create"]')).toBeNull()
    }
    const range = container.querySelector<HTMLInputElement>('[name="mcp-notes.range"]')!
    const section = range.closest('details')!
    await act(async () => section.querySelector('summary')!.click())
    expect(section.open).toBe(true)
    const search = section.querySelector<HTMLInputElement>('input[type="search"]')!
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(search, 'RANGE')
      search.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(section.querySelectorAll('input[type="checkbox"]').length).toBeGreaterThanOrEqual(2)
    expect(section.querySelector('[name="mcp-spreadsheet.readRange"]')).not.toBeNull()
    await act(async () => range.click())
    await act(async () =>
      [...container.querySelectorAll('button')].find((button) => button.textContent?.trim() === 'Create')!.click(),
    )
    expect(wrapItemsKeys).toHaveBeenLastCalledWith(
      [
        {
          uuid: 'one',
          itemsKey: 'key',
          version: '004',
          vault: {
            uuid: 'vault',
            name: 'Team',
            systemIdentifier: 'chosen',
            shared,
            sharedVaultUuid: shared ? 'shared' : undefined,
            primaryKeyUuid: access === 'write' ? 'one' : undefined,
          },
        },
      ],
      expect.anything(),
      expect.arrayContaining(['notes.read']),
      [],
      false,
    )
    expect(saveRelayGrant).not.toHaveBeenCalled()
    expect(jest.mocked(wrapItemsKeys).mock.calls.at(-1)?.[2]).not.toContain('notes.range')
    const grantedTools = jest.mocked(wrapItemsKeys).mock.calls.at(-1)![2]!
    for (const tool of productivityTools) {
      expect(grantedTools.includes(tool.name)).toBe(!tool.mutating || access === 'write')
    }
    expect(createMcpToken).toHaveBeenCalledWith(expect.objectContaining({ scope: shared ? 'read' : access }))
  } finally {
    await act(async () => root.unmount())
  }
})

it('preserves topic IDs, raw access permissions and the full token across language changes', async () => {
  await changeLanguage('en-US')
  const createdAt = '2026-07-14T20:00:00Z'
  const createMcpToken = jest.fn().mockResolvedValue({ status: 200, data: { token: 'test-server-token' } })
  const listMcpTokens = jest.fn().mockResolvedValue({
    status: 200,
    data: {
      mcpTokens: [
        {
          uuid: 'existing-id',
          label: 'Original label',
          scope: 'read-only',
          scopeTagUuids: ['opaque-topic-id'],
          createdAt,
          lastUsedAt: null,
          expiresAt: null,
        },
      ],
    },
  })
  const application = {
    vaults: { getVaults: () => [] },
    legacyApi: { getHost: () => 'https://api.example', createMcpToken, listMcpTokens },
    items: {
      getItems: () => [],
      getDisplayableTags: () => [{ uuid: 'opaque-topic-id', title: 'Topic title' }],
      getDisplayableItemsKeys: () => [{ uuid: 'test-key-id', itemsKey: 'fixture-key', keyVersion: '004' }],
    },
  } as unknown as WebApplication
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)

  try {
    await act(async () => root.render(<McpTokens application={application} />))
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    const tokenFilter = [...container.querySelectorAll<HTMLInputElement>('input[type="search"]')].at(-1)!
    await act(async () => {
      setValue.call(tokenFilter, 'missing')
      tokenFilter.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(container.textContent).not.toContain('Original label')
    await act(async () => {
      setValue.call(tokenFilter, 'ORIGINAL')
      tokenFilter.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(container.textContent).toContain('Original label')
    await clickButton(container, 'Create an MCP token')
    const label = container.querySelector<HTMLInputElement>('input[type="text"]')!
    const topic = container.querySelector<HTMLInputElement>('[name="mcp-token-tag-opaque-topic-id"]')!
    const permission = container.querySelector<HTMLInputElement>('[value="read-write"]')!
    await act(async () => permission.click())
    // McpTokenHttpMapper omits the entire list if any entry exceeds these bounds.
    const catalog = [...container.querySelectorAll<HTMLInputElement>('input[name^="mcp-"][name*="."]')].map((item) =>
      item.name.slice(4),
    )
    expect(catalog).toEqual(expect.arrayContaining(productivityTools.map((tool) => tool.name)))
    expect(new Set(catalog).size).toBe(catalog.length)
    expect(catalog.length).toBeLessThanOrEqual(64)
    for (const name of catalog) {
      expect(name).toMatch(/^[a-z]{1,16}\.[a-zA-Z]{1,16}$/)
    }
    await act(async () => {
      setValue.call(label, 'Integration fixture')
      label.dispatchEvent(new Event('input', { bubbles: true }))
      topic.click()
    })

    await act(async () => changeLanguage('pt-PT'))
    expect(container.textContent).toContain('Permissões de acesso')
    expect(container.textContent).not.toContain('Original label')
    expect(listMcpTokens).toHaveBeenCalledTimes(1)
    expect(permission.checked).toBe(true)
    expect(topic.checked).toBe(true)
    expect(label.value).toBe('Integration fixture')

    const create = [...container.querySelectorAll('button')].find((button) => button.textContent?.trim() === 'Criar')!
    await act(async () => create.click())
    expect(createMcpToken).toHaveBeenCalledWith({
      label: 'Integration fixture',
      scope: 'write',
      scopeTagUuids: ['opaque-topic-id'],
      wrappedKeys: 'test-encrypted-keys',
      kdfSalt: 'test-salt',
      kdfParams: 'test-params',
    })
    expect(createMcpToken.mock.calls[0][0]).not.toHaveProperty('expiresInDays')
    expect(container.textContent).toContain('Copie agora o novo token MCP')
    await act(async () => changeLanguage('ru'))
    expect(container.textContent).toContain('Скопируйте новый токен MCP')
    const setup = container.querySelector('input[type="checkbox"]:not([name])')!.closest('details')!
    expect(setup.textContent).toContain('https://api.example')
    expect(setup.textContent).not.toContain('test-server-token.client-side-secret')
    await act(async () => setup.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click())
    expect(setup.textContent).toContain('test-server-token.client-side-secret')
    const client = [...setup.querySelectorAll('pre')].find((item) => item.textContent?.includes('Authorization'))
    expect(client?.textContent).toContain('Bearer')
    expect(client?.textContent).not.toContain('test-server-token.client-side-secret')
    expect([...container.querySelectorAll('code')].map((node) => node.textContent)).toEqual(
      expect.arrayContaining(['STANDARD_RED_NOTES_MCP_TOKEN', 'test-server-token.client-side-secret']),
    )
    expect(listMcpTokens).toHaveBeenCalledTimes(2)
    await act(async () => changeLanguage('en-US'))
    await clickButton(container, 'Done')
    expect(container.textContent).not.toContain('test-server-token')
    expect(container.textContent).not.toContain('client-side-secret')
    expect(container.querySelector<HTMLInputElement>('input[type="search"]')!.value).toBe('ORIGINAL')
    await clickButton(container, 'Manage')
    await act(async () => changeLanguage('pt-PT'))
    expect(container.textContent).toContain(new Date(createdAt).toLocaleString('pt-PT'))
    expect(container.textContent).not.toContain('client-side-secret')
  } finally {
    await act(async () => root.unmount())
    container.remove()
    toastStore.set([])
  }
})

it('searches vaults and folders, intersects topics and uses server expiry', async () => {
  await changeLanguage('en-US')
  const vault = { uuid: 'team', name: 'Team', systemIdentifier: 'chosen', isSharedVaultListing: () => false }
  const deleteMcpToken = jest.fn()
  const expiresAt = '2099-01-03T00:00:00Z'
  const createMcpToken = jest.fn().mockResolvedValue({ data: { token: 'issued', mcpToken: { expiresAt } } })
  const application = {
    vaults: {
      getVaults: () => [vault, { uuid: 'locked', name: 'Private' }],
      getItemVault: (item: { uuid: string }) => (item.uuid === 'outside' ? undefined : vault),
    },
    vaultLocks: { isVaultLocked: (item: { uuid: string }) => item.uuid === 'locked' },
    items: {
      getDisplayableTags: () => [{ uuid: 'tag', title: 'Work' }],
      getItems: (type: string) =>
        type === FolderContentType
          ? [
              { uuid: 'outside', title: 'Other' },
              { uuid: 'chosen-folder', title: 'Invoices' },
              { uuid: 'child', title: 'Receipts', parentId: 'chosen-folder' },
            ]
          : [{ uuid: 'one', key_system_identifier: 'chosen', itemsKey: 'key', keyVersion: '004' }],
    },
    legacyApi: {
      getHost: () => 'https://api.example',
      createMcpToken,
      deleteMcpToken,
      listMcpTokens: async () => ({ data: { mcpTokens: [] } }),
    },
  } as unknown as WebApplication
  const container = document.createElement('div')
  const root = createRoot(container)
  const input = (selector: string) => container.querySelector<HTMLInputElement>(selector)!
  const fill = async (field: HTMLInputElement, value: string) =>
    act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, value)
      field.dispatchEvent(new Event('input', { bubbles: true }))
    })
  try {
    await act(async () => root.render(<McpTokens application={application} />))
    await clickButton(container, 'Create an MCP token')
    await fill(input('[type="text"]'), 'Integration')
    const expiry = container.querySelector('select')!
    expect([...expiry.options].map((option) => option.value)).toEqual(['', '7', '30', '90'])
    await act(async () => {
      expiry.value = '30'
      expiry.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await act(async () => input('[value="read-write"]').click())
    await act(async () => input('[name="mcp-export.create"]').click())
    const folder = '[name="mcp-token-folder-chosen-folder"]'
    expect(input(folder)).toBeNull()
    await act(async () => input('[name="mcp-token-folder-outside"]').click())
    expect(input('[value="read-write"]').disabled).toBe(false)
    expect(input('[value="read-write"]').checked).toBe(true)
    expect(input('[name="mcp-export.create"]')).toBeNull()
    expect(input('[name="mcp-notes.update"]')).not.toBeNull()
    expect(input('[value="locked"]').disabled).toBe(true)
    await fill(input('[name="mcp-vault"]').closest('details')!.querySelector('input[type="search"]')!, 'TEAM')
    expect(input('[value="locked"]')).toBeNull()
    await act(async () => input('[value="team"]').click())
    expect(input(folder).checked).toBe(false)
    expect(input('[name="mcp-token-folder-outside"]')).toBeNull()
    await fill(input(folder).closest('details')!.querySelector('input[type="search"]')!, 'INV')
    expect(input('[name="mcp-token-folder-child"]')).toBeNull()
    await act(async () => input(folder).click())
    await act(async () => input('[name="mcp-token-tag-tag"]').click())
    createMcpToken.mockResolvedValueOnce({
      data: { token: 'unbounded', mcpToken: { uuid: 'old-server', expiresAt: null } },
    })
    await act(async () =>
      [...container.querySelectorAll('button')].find((button) => button.textContent?.trim() === 'Create')!.click(),
    )
    expect(deleteMcpToken).toHaveBeenCalledWith('old-server')
    expect(container.textContent).not.toContain('unbounded.client-side-secret')
    expect(expiry.value).toBe('30')
    await act(async () =>
      [...container.querySelectorAll('button')].find((button) => button.textContent?.trim() === 'Create')!.click(),
    )
    expect(createMcpToken).toHaveBeenCalledWith(
      expect.objectContaining({ expiresInDays: 30, scope: 'read', scopeTagUuids: ['tag'] }),
    )
    expect(JSON.stringify(createMcpToken.mock.calls)).not.toContain('chosen-folder')
    const [keys, , tools, folders] = jest.mocked(wrapItemsKeys).mock.calls.at(-1)!
    expect(keys[0].vault?.uuid).toBe('team')
    expect(folders).toEqual(['chosen-folder'])
    expect(tools).not.toContain('export.create')
    expect(tools).not.toContain('notes.update')
    expect(container.textContent).toContain(new Date(expiresAt).toLocaleString('en-US'))
    expect(container.querySelector('select')).toBeNull()
    await clickButton(container, 'Back')
    expect(container.textContent).not.toContain('issued.client-side-secret')
    await clickButton(container, 'Create an MCP token')
    expect(container.querySelector('select')!.value).toBe('')
    expect(input('[value="team"]').checked).toBe(false)
  } finally {
    await act(async () => root.unmount())
  }
})

it.each([
  'folder',
  'private-folder',
  'shared',
  'shared-folder',
  'old-server',
  'invalid-confirmation',
  'storage-failure',
])('delegates only confirmed note writes and waits for local persistence (%s)', async (scenario) => {
  await changeLanguage('en-US')
  const shared = scenario.startsWith('shared')
  const scopedVault = shared || scenario === 'private-folder'
  const folder = scenario !== 'shared'
  const expiresAt = '2099-01-03T00:00:00Z'
  const vault = {
    uuid: 'listing',
    name: 'Team',
    systemIdentifier: 'chosen',
    sharing: shared ? { sharedVaultUuid: 'shared-id' } : undefined,
    isSharedVaultListing: () => shared,
  }
  const key = { uuid: 'key', key_system_identifier: 'chosen', itemsKey: 'key-material', keyVersion: '004' }
  const createMcpToken = jest.fn().mockResolvedValue({
    status: 200,
    data: {
      token: 'server-secret',
      mcpToken: {
        uuid: 'issued-id',
        expiresAt,
        ...(scenario === 'old-server' ? {} : { relay: scenario === 'invalid-confirmation' ? 'true' : true }),
      },
    },
  })
  const deleteMcpToken = jest.fn().mockResolvedValue({ status: 200 })
  if (scenario === 'invalid-confirmation') {
    deleteMcpToken.mockRejectedValueOnce(new Error('private cleanup detail'))
  }
  const application = {
    vaults: { getVaults: () => [vault], getItemVault: () => (scopedVault ? vault : undefined) },
    vaultLocks: { isVaultLocked: () => false },
    items: {
      getDisplayableTags: () => [{ uuid: 'tag', title: 'Topic' }],
      getDisplayableItemsKeys: () => [key],
      getItems: (type: string) => (type === FolderContentType ? [{ uuid: 'folder-id', title: 'Folder' }] : [key]),
    },
    legacyApi: {
      getHost: () => 'https://api.example',
      listMcpTokens: async () => ({ data: { mcpTokens: [] } }),
      createMcpToken,
      deleteMcpToken,
    },
  } as unknown as WebApplication
  let finish!: () => void
  const pending = new Promise<void>((resolve) => {
    finish = resolve
  })
  if (scenario === 'storage-failure') {
    jest.mocked(saveRelayGrant).mockRejectedValueOnce(new Error('private storage detail'))
  } else {
    jest.mocked(saveRelayGrant).mockReturnValueOnce(pending)
  }
  const container = document.createElement('div')
  const root = createRoot(container)
  const input = (selector: string) => container.querySelector<HTMLInputElement>(selector)!
  try {
    await act(async () => root.render(<McpTokens application={application} />))
    await clickButton(container, 'Create an MCP token')
    await act(async () => {
      const label = input('input[type="text"]')
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(label, 'Integration')
      label.dispatchEvent(new Event('input', { bubbles: true }))
    })
    if (scopedVault) await act(async () => input('[value="listing"]').click())
    if (folder) await act(async () => input('[name="mcp-token-folder-folder-id"]').click())
    await act(async () => input('[value="read-write"]').click())
    expect(container.textContent).toContain('open, online, signed in and unlocked')
    expect(input('[name="mcp-notes.create"]')).not.toBeNull()
    if (folder) await act(async () => input('[name="mcp-token-tag-tag"]').click())
    expect(!!input('[name="mcp-notes.create"]')).toBe(!folder)
    for (const tool of productivityTools) {
      const checkbox = input(`[name="mcp-${tool.name}"]`)
      expect(checkbox.checked).toBe(true)
      expect(checkbox.closest('fieldset')?.textContent).toContain(tool.description)
    }
    await act(async () => input('[name="mcp-research.set"]').click())
    for (const name of ['notes.delete', 'tags.apply', 'files.attach', 'export.create', 'vaults.create']) {
      expect(input(`[name="mcp-${name}"]`)).toBeNull()
    }
    await clickButton(container, 'Create')
    const [keys, , tools, folders, relay] = jest.mocked(wrapItemsKeys).mock.calls[0]
    expect(relay).toBe(true)
    expect(keys[0].vault?.primaryKeyUuid).toBeUndefined()
    expect(folders).toEqual(folder ? ['folder-id'] : [])
    expect(tools).toEqual(
      expect.arrayContaining(['notes.update', 'notes.rename', 'notes.pin', 'notes.archive', 'workbook.format']),
    )
    expect(tools).toEqual(expect.arrayContaining(['research.list', 'todos.update', 'bookmarks.update']))
    expect(tools).not.toContain('research.set')
    expect(createMcpToken).toHaveBeenCalledWith(expect.objectContaining({ scope: 'write' }))
    expect(JSON.stringify(createMcpToken.mock.calls)).not.toMatch(/local-only-relay-key|folder-id|client-side-secret/)
    expect(container.innerHTML).not.toContain('server-secret')
    if (scenario === 'old-server' || scenario === 'invalid-confirmation' || scenario === 'storage-failure') {
      expect(deleteMcpToken).toHaveBeenCalledWith('issued-id')
      expect(saveRelayGrant).toHaveBeenCalledTimes(scenario === 'storage-failure' ? 1 : 0)
      expect(toastStore.get().at(-1)?.message).toContain(
        scenario === 'invalid-confirmation' ? 'Check the token list' : 'The token was revoked',
      )
      if (scenario === 'storage-failure') expect(forgetRelayGrant).toHaveBeenCalledWith(application, 'issued-id')
      return
    }
    expect(saveRelayGrant).toHaveBeenCalledWith(application, {
      tokenUuid: 'issued-id',
      key: 'local-only-relay-key',
      vaultUuid: scopedVault ? 'listing' : undefined,
      sharedVaultUuid: shared ? 'shared-id' : undefined,
      folderUuids: folders,
      tagUuids: folder ? ['tag'] : [],
      tools,
      expiresAt,
    })
    await act(async () => finish())
    expect(container.textContent).toContain('server-secret.client-side-secret')
    expect(container.textContent).toContain('issue a new token there')
    expect(container.textContent).not.toContain('local-only-relay-key')
    expect(deleteMcpToken).not.toHaveBeenCalled()
  } finally {
    await act(async () => root.unmount())
    toastStore.set([])
  }
})

it('manages and revokes only the chosen token and keeps the table filter', async () => {
  await changeLanguage('en-US')
  const first = { uuid: 'one', label: 'Personal', scope: 'write', tools: ['notes.update'], token: 'unexpected-secret' }
  const second = { uuid: 'two', label: 'Team', scope: 'read', tools: ['notes.list'] }
  const listMcpTokens = jest
    .fn()
    .mockResolvedValueOnce({ data: { mcpTokens: [first, second] } })
    .mockResolvedValue({ data: { mcpTokens: [second] } })
  const deleteMcpToken = jest.fn().mockResolvedValue({ status: 200 })
  const application = {
    vaults: { getVaults: () => [] },
    legacyApi: { getHost: () => 'https://api.example', listMcpTokens, deleteMcpToken },
  } as unknown as WebApplication
  const container = document.createElement('div')
  const root = createRoot(container)
  try {
    await act(async () => root.render(<McpTokens application={application} />))
    expect(container.querySelectorAll('tbody tr')).toHaveLength(2)
    expect(container.innerHTML).not.toContain('unexpected-secret')
    const search = container.querySelector<HTMLInputElement>('input[type="search"]')!
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(search, 'notes.update')
      search.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(container.querySelectorAll('tbody tr')).toHaveLength(1)
    await clickButton(container, 'Manage')
    expect(container.querySelector('table')).toBeNull()
    expect(container.textContent).toContain('Personal')
    expect(container.textContent).not.toContain('Team')
    expect(container.innerHTML).not.toContain('unexpected-secret')
    jest.mocked(confirmDialog).mockResolvedValueOnce(false).mockResolvedValue(true)
    await clickButton(container, 'Revoke')
    expect(deleteMcpToken).not.toHaveBeenCalled()
    expect(forgetRelayGrant).not.toHaveBeenCalled()
    deleteMcpToken.mockRejectedValueOnce(new Error('network error'))
    await clickButton(container, 'Revoke')
    expect(forgetRelayGrant).not.toHaveBeenCalled()
    expect(container.textContent).toContain('Personal')
    jest.mocked(forgetRelayGrant).mockRejectedValueOnce(new Error('private storage detail'))
    await clickButton(container, 'Revoke')
    expect(deleteMcpToken).toHaveBeenCalledWith('one')
    expect(forgetRelayGrant).toHaveBeenCalledWith(application, 'one')
    expect(toastStore.get().at(-1)?.message).toContain('could not remove its local grant')
    expect(listMcpTokens).toHaveBeenCalledTimes(2)
    expect(container.querySelector<HTMLInputElement>('input[type="search"]')!.value).toBe('notes.update')
    expect(container.textContent).not.toContain('Personal')
  } finally {
    await act(async () => root.unmount())
    toastStore.set([])
  }
})
