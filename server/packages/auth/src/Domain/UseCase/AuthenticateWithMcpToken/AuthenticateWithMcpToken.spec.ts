import * as bcrypt from 'bcryptjs'

import { McpToken } from '../../McpToken/McpToken'
import { McpTokenRepositoryInterface } from '../../McpToken/McpTokenRepositoryInterface'

import { AuthenticateWithMcpToken } from './AuthenticateWithMcpToken'

describe('AuthenticateWithMcpToken', () => {
  let mcpTokenRepository: McpTokenRepositoryInterface

  const userUuid = '00000000-0000-0000-0000-000000000000'
  const tokenUuid = '11111111-1111-1111-1111-111111111111'
  const secret = 'super-secret-value'

  const createUseCase = () => new AuthenticateWithMcpToken(mcpTokenRepository)

  const buildToken = async (overrides: Partial<McpToken['props']> = {}): Promise<McpToken> => {
    const hashedToken = await bcrypt.hash(secret, 4)
    return McpToken.create(
      {
        userUuid,
        label: 'MCP',
        hashedToken,
        scope: 'read',
        scopeTagUuids: null,
        wrappedKeys: 'blob',
        kdfSalt: 'salt',
        kdfParams: '{}',
        createdAt: new Date(),
        lastUsedAt: null,
        expiresAt: null,
        ...overrides,
      },
      { toString: () => tokenUuid } as never,
    ).getValue()
  }

  beforeEach(() => {
    mcpTokenRepository = {} as jest.Mocked<McpTokenRepositoryInterface>
    mcpTokenRepository.updateLastUsedAt = jest.fn().mockResolvedValue(undefined)
  })

  it('rejects a valid credential before recording use when MCP is denied', async () => {
    mcpTokenRepository.findById = jest.fn().mockResolvedValue(await buildToken())
    const allowed = jest.fn().mockResolvedValue(false)
    const auth = new AuthenticateWithMcpToken(mcpTokenRepository, undefined, allowed)
    expect((await auth.execute({ token: `${tokenUuid}.${secret}` })).getError()).toBe('Invalid MCP token')
    expect(allowed).toHaveBeenCalledWith(userUuid, undefined, { createdAt: expect.any(Date) })
    expect(mcpTokenRepository.updateLastUsedAt).not.toHaveBeenCalled()
  })

  const vault = {
    vaultUuid: '11111111-1111-4111-8111-111111111111',
    vaultSystemIdentifier: '22222222-2222-4222-8222-222222222222',
  }
  const sharedVaultUuid = '33333333-3333-4333-8333-333333333333'

  it('derives relay identity from the token row, grants only reads and rechecks write permission', async () => {
    const resource = { ...vault, sharedVaultUuid, folderScoped: true }
    const wrappedKeys = JSON.stringify({ ...resource, relay: true })
    mcpTokenRepository.findById = jest.fn().mockResolvedValue(await buildToken({ wrappedKeys, scope: 'write' }))
    const memberships = jest
      .fn()
      .mockResolvedValueOnce([{ sharedVaultUuid, permission: 'write' }])
      .mockResolvedValueOnce([{ sharedVaultUuid, permission: 'read' }])
      .mockResolvedValue([])
    const auth = new AuthenticateWithMcpToken(mcpTokenRepository, memberships)
    const dto = { token: `${tokenUuid}.${secret}` }
    expect((await auth.execute(dto)).getValue()).toMatchObject({
      scope: 'read',
      resource: { ...resource, relayTokenUuid: tokenUuid },
    })
    expect((await auth.execute(dto)).isFailed()).toBe(true)
    expect((await auth.execute(dto)).isFailed()).toBe(true)
  })

  it('accepts a stored listing-only vault envelope solely for legacy read sync', async () => {
    const wrappedKeys = JSON.stringify({
      nonce: 'n',
      ciphertext: 'c',
      tools: ['list_notes'],
      vaultUuid: vault.vaultUuid,
    })
    const dto = { token: `${tokenUuid}.${secret}` }
    mcpTokenRepository.findById = jest
      .fn()
      .mockResolvedValueOnce(await buildToken({ wrappedKeys }))
      .mockResolvedValueOnce(await buildToken({ wrappedKeys, scope: 'write' }))
    expect((await createUseCase().execute(dto)).getValue()).toMatchObject({
      scope: 'read',
      resource: { legacyVaultRead: true, vaultUuid: vault.vaultUuid },
    })
    expect((await createUseCase().execute(dto)).isFailed()).toBe(true)
    expect(mcpTokenRepository.updateLastUsedAt).toHaveBeenCalledTimes(1)
  })

  it.each([{ sharedVaultUuid }, { vaultSystemIdentifier: null }, { legacyVaultRead: true }, { vaultUuid: '' }])(
    'does not treat a damaged grant as a legacy read %#',
    async (changes) => {
      const wrappedKeys = JSON.stringify({ vaultUuid: vault.vaultUuid, ...changes })
      mcpTokenRepository.findById = jest.fn().mockResolvedValue(await buildToken({ wrappedKeys }))
      expect((await createUseCase().execute({ token: `${tokenUuid}.${secret}` })).isFailed()).toBe(true)
    },
  )

  it.each(['read', 'write', 'admin'])('refuses persisted shared writers even for %s members', async (permission) => {
    const wrappedKeys = JSON.stringify({ ...vault, sharedVaultUuid })
    mcpTokenRepository.findById = jest.fn().mockResolvedValue(await buildToken({ scope: 'write', wrappedKeys }))
    const auth = new AuthenticateWithMcpToken(mcpTokenRepository, async () => [{ sharedVaultUuid, permission }])
    expect((await auth.execute({ token: `${tokenUuid}.${secret}` })).isFailed()).toBe(true)
    expect(mcpTokenRepository.updateLastUsedAt).not.toHaveBeenCalled()
  })

  it('allows shared reads only while membership remains current', async () => {
    const resource = { ...vault, sharedVaultUuid }
    mcpTokenRepository.findById = jest
      .fn()
      .mockResolvedValue(await buildToken({ wrappedKeys: JSON.stringify(resource) }))
    const memberships = jest
      .fn()
      .mockResolvedValueOnce([{ sharedVaultUuid, permission: 'read' }])
      .mockResolvedValue([])
    const auth = new AuthenticateWithMcpToken(mcpTokenRepository, memberships)
    const dto = { token: `${tokenUuid}.${secret}` }
    expect((await auth.execute(dto)).getValue()).toMatchObject({ resource, scope: 'read' })
    expect((await auth.execute(dto)).isFailed()).toBe(true)
  })

  it('should fail for an empty token', async () => {
    mcpTokenRepository.findById = jest.fn()
    const result = await createUseCase().execute({ token: '' })
    expect(result.isFailed()).toBe(true)
  })

  it('should fail for a token without a separator', async () => {
    mcpTokenRepository.findById = jest.fn()
    const result = await createUseCase().execute({ token: 'no-separator-here' })
    expect(result.isFailed()).toBe(true)
  })

  it('should fail when the row is not found', async () => {
    mcpTokenRepository.findById = jest.fn().mockResolvedValue(null)
    const result = await createUseCase().execute({ token: `${tokenUuid}.${secret}` })
    expect(result.isFailed()).toBe(true)
  })

  it('should fail when the secret does not match', async () => {
    mcpTokenRepository.findById = jest.fn().mockResolvedValue(await buildToken())
    const result = await createUseCase().execute({ token: `${tokenUuid}.wrong-secret` })
    expect(result.isFailed()).toBe(true)
  })

  it('should fail when the token is expired', async () => {
    mcpTokenRepository.findById = jest
      .fn()
      .mockResolvedValue(await buildToken({ expiresAt: new Date(Date.now() - 1000) }))
    const result = await createUseCase().execute({ token: `${tokenUuid}.${secret}` })
    expect(result.isFailed()).toBe(true)
  })

  it('should succeed and return scope info on a valid token', async () => {
    mcpTokenRepository.findById = jest
      .fn()
      .mockResolvedValue(await buildToken({ scope: 'write', scopeTagUuids: ['tag-1'] }))
    const result = await createUseCase().execute({ token: `${tokenUuid}.${secret}` })

    expect(result.isFailed()).toBe(false)
    const value = result.getValue()
    expect(value.userUuid).toEqual(userUuid)
    expect(value.scope).toEqual('write')
    expect(value.scopeTagUuids).toEqual(['tag-1'])
    expect(mcpTokenRepository.updateLastUsedAt).toHaveBeenCalledTimes(1)
  })
})
