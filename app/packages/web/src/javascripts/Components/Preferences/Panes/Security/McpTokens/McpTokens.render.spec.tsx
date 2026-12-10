/** @jest-environment jsdom */
import { toastStore } from '@standardnotes/toast'
import type { WebApplication } from '@/Application/WebApplication'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import McpTokens from './McpTokens'

jest.mock('@standardnotes/sncrypto-web', () => ({
  SNWebCrypto: class {
    initialize = jest.fn()
    deinit = jest.fn()
  },
}))

jest.mock('./wrapKeys', () => ({
  wrapItemsKeys: async () => ({
    wrappedKeys: 'test-encrypted-keys',
    kdfSalt: 'test-salt',
    kdfParams: { algorithm: 'test' },
    wrapSecret: 'client-side-secret',
  }),
}))

jest.mock('@standardnotes/toast', () => jest.requireActual('@standardnotes/toast/src/index'))

jest.mock('@/Achievements', () => ({
  achievements: { markEvent: jest.fn() },
  METRICS: { mcpTokenAdded: 'mcp-token-added' },
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

beforeAll(() => {
  initializeI18n()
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
    legacyApi: { createMcpToken, listMcpTokens },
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
    expect(permission.checked).toBe(true)
    expect(topic.checked).toBe(true)
    expect(label.value).toBe('Integration fixture')

    const create = [...container.querySelectorAll('button')].find((button) => button.textContent?.trim() === 'Criar')!
    await act(async () => create.click())
    expect(createMcpToken).toHaveBeenCalledWith({
      label: 'Integration fixture',
      scope: 'read-write',
      scopeTagUuids: ['opaque-topic-id'],
      wrappedKeys: 'test-encrypted-keys',
      kdfSalt: 'test-salt',
      kdfParams: { algorithm: 'test' },
    })
    expect(container.textContent).toContain('Copie agora o novo token MCP')
    await act(async () => changeLanguage('ru'))
    expect(container.textContent).toContain('Скопируйте новый токен MCP')
    expect([...container.querySelectorAll('code')].map((node) => node.textContent)).toEqual([
      'STANDARD_RED_NOTES_MCP_TOKEN',
      'test-server-token.client-side-secret',
    ])
    expect(listMcpTokens).toHaveBeenCalledTimes(2)
  } finally {
    await act(async () => root.unmount())
    container.remove()
    toastStore.set([])
  }
})
