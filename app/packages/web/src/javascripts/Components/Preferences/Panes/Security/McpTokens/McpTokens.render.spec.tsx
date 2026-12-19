/** @jest-environment jsdom */
import { toastStore } from '@standardnotes/toast'
import type { WebApplication } from '@/Application/WebApplication'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { wrapItemsKeys } from './wrapKeys'
import McpTokens from './McpTokens'

jest.mock('@standardnotes/sncrypto-web', () => ({
  SNWebCrypto: class {
    initialize = jest.fn()
    deinit = jest.fn()
  },
}))

jest.mock('./wrapKeys', () => ({
  wrapItemsKeys: jest.fn(),
}))

beforeEach(() => {
  jest.mocked(wrapItemsKeys).mockResolvedValue({
    wrappedKeys: 'test-encrypted-keys',
    kdfSalt: 'test-salt',
    kdfParams: 'test-params',
    wrapSecret: 'client-side-secret',
  })
})

jest.mock('@standardnotes/toast', () => jest.requireActual('@standardnotes/toast/src/index'))

jest.mock('@/Achievements', () => ({
  achievements: { markEvent: jest.fn() },
  METRICS: { mcpTokenAdded: 'mcp-token-added' },
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

beforeAll(() => {
  initializeI18n()
})

it('wraps only the chosen vault keys and requests read access', async () => {
  await changeLanguage('en-US')
  const vault = { uuid: 'vault', systemIdentifier: 'chosen', name: 'Team', isSharedVaultListing: () => true }
  const createMcpToken = jest.fn().mockResolvedValue({ status: 200, data: { token: 'test-server-token' } })
  const application = {
    vaults: { getVaults: () => [vault] },
    vaultLocks: { isVaultLocked: () => false },
    legacyApi: {
      getHost: () => 'https://api.example',
      createMcpToken,
      listMcpTokens: async () => ({ data: { mcpTokens: [] } }),
    },
    items: {
      getDisplayableTags: () => [],
      getItems: () => [
        { uuid: 'one', key_system_identifier: 'chosen', itemsKey: 'key', keyVersion: '004' },
        { uuid: 'two', key_system_identifier: 'other', itemsKey: 'excluded', keyVersion: '004' },
      ],
    },
  } as unknown as WebApplication
  const container = document.createElement('div')
  const root = createRoot(container)
  try {
    await act(async () => root.render(<McpTokens application={application} />))
    const label = container.querySelector<HTMLInputElement>('input[type="text"]')!
    const select = container.querySelector<HTMLSelectElement>('[name="mcp-vault"]')!
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(label, 'Integration')
      label.dispatchEvent(new Event('input', { bubbles: true }))
      select.value = 'vault'
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(container.querySelector<HTMLInputElement>('[value="read-write"]')!.disabled).toBe(true)
    const range = container.querySelector<HTMLInputElement>('[name="mcp-notes.range"]')!
    const section = range.closest('details')!
    await act(async () => section.querySelector('summary')!.click())
    expect(section.open).toBe(true)
    const search = section.querySelector<HTMLInputElement>('input[type="search"]')!
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(search, 'RANGE')
      search.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(section.querySelectorAll('input[type="checkbox"]')).toHaveLength(2)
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
          vault: { uuid: 'vault', name: 'Team', systemIdentifier: 'chosen', shared: true },
        },
      ],
      expect.anything(),
      expect.arrayContaining(['notes.read']),
    )
    expect(jest.mocked(wrapItemsKeys).mock.calls.at(-1)?.[2]).not.toContain('notes.range')
    expect(createMcpToken).toHaveBeenCalledWith(expect.objectContaining({ scope: 'read' }))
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
      getDisplayableTags: () => [{ uuid: 'opaque-topic-id', title: 'Topic title' }],
      getDisplayableItemsKeys: () => [{ uuid: 'test-key-id', itemsKey: 'fixture-key', keyVersion: '004' }],
    },
  } as unknown as WebApplication
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)

  try {
    await act(async () => root.render(<McpTokens application={application} />))
    const label = container.querySelector<HTMLInputElement>('input[type="text"]')!
    const topic = container.querySelector<HTMLInputElement>('[name="mcp-token-tag-opaque-topic-id"]')!
    const permission = container.querySelector<HTMLInputElement>('[value="read-write"]')!
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    await act(async () => {
      setValue.call(label, 'Integration fixture')
      label.dispatchEvent(new Event('input', { bubbles: true }))
      permission.click()
      topic.click()
    })

    await act(async () => changeLanguage('pt-PT'))
    expect(container.textContent).toContain('Permissões de acesso')
    expect(container.textContent).toContain('Original label')
    expect(container.textContent).toContain(new Date(createdAt).toLocaleString('pt-PT'))
    expect(listMcpTokens).toHaveBeenCalledTimes(1)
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
  } finally {
    await act(async () => root.unmount())
    container.remove()
    toastStore.set([])
  }
})
