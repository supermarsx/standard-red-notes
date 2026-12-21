import { Result } from '@standardrednotes/domain-core'
import * as bcrypt from 'bcryptjs'

import { McpToken } from '../../McpToken/McpToken'
import { McpTokenHttpMapper } from '../../../Mapping/McpTokenHttpMapper'
import { McpTokenRepositoryInterface } from '../../McpToken/McpTokenRepositoryInterface'
import { User } from '../../User/User'
import { UserRepositoryInterface } from '../../User/UserRepositoryInterface'

import { CreateMcpToken } from './CreateMcpToken'

describe('CreateMcpToken', () => {
  let mcpTokenRepository: McpTokenRepositoryInterface
  let userRepository: UserRepositoryInterface

  const userUuid = '00000000-0000-0000-0000-000000000000'

  const validDto = {
    userUuid,
    label: 'MCP Bridge',
    scope: 'read',
    wrappedKeys: 'wrapped-cipher-blob',
    kdfSalt: 'salt',
    kdfParams: '{"iterations":100000}',
  }

  const createUseCase = () => new CreateMcpToken(mcpTokenRepository, userRepository)

  beforeEach(() => {
    userRepository = {} as jest.Mocked<UserRepositoryInterface>
    userRepository.findOneByUuid = jest.fn().mockResolvedValue({ uuid: userUuid } as jest.Mocked<User>)

    mcpTokenRepository = {} as jest.Mocked<McpTokenRepositoryInterface>
    mcpTokenRepository.save = jest.fn().mockResolvedValue(undefined)
  })

  it.each([0, -1, 1.5, 3651, '1', null, true])('rejects expiresInDays %p', async (value) => {
    const result = await createUseCase().execute({ ...validDto, expiresInDays: value as number })
    expect(result.isFailed()).toBe(true)
    expect(mcpTokenRepository.save).not.toHaveBeenCalled()
  })

  it.each([1, 3650])('persists an absolute expiry after %i days', async (expiresInDays) => {
    const result = await createUseCase().execute({ ...validDto, expiresInDays })
    const saved = (mcpTokenRepository.save as jest.Mock).mock.calls[0][0] as McpToken
    expect(saved.props.expiresAt?.getTime()).toBe(saved.props.createdAt.getTime() + expiresInDays * 86_400_000)
    expect(result.getValue().expiresAt).toEqual(saved.props.expiresAt)
  })

  it('refuses issuance for a denied user before storing credentials', async () => {
    const create = new CreateMcpToken(mcpTokenRepository, userRepository, undefined, [], async () => false)
    expect((await create.execute(validDto)).isFailed()).toBe(true)
    expect(mcpTokenRepository.save).not.toHaveBeenCalled()
  })

  const vault = {
    vaultUuid: '11111111-1111-4111-8111-111111111111',
    vaultSystemIdentifier: '22222222-2222-4222-8222-222222222222',
  }
  const sharedVaultUuid = '33333333-3333-4333-8333-333333333333'

  it.each([
    [{ folderScoped: true }, 'read'],
    [{ ...vault, folderScoped: true }, 'read'],
    [{ ...vault, sharedVaultUuid }, 'admin'],
    [{ ...vault, sharedVaultUuid, folderScoped: true }, 'write'],
  ] as const)('creates and lists a validated relay writer %#', async (resource, permission) => {
    userRepository.findOneByUuid = jest.fn().mockResolvedValue({ isAccessBlocked: () => false })
    const useCase = new CreateMcpToken(mcpTokenRepository, userRepository, async () => [
      { sharedVaultUuid, permission },
    ])
    const wrappedKeys = JSON.stringify({ ...resource, relay: true, ciphertext: 'encrypted' })
    const created = (await useCase.execute({ ...validDto, scope: 'write', wrappedKeys })).getValue()
    expect(created).toMatchObject({ scope: 'write', relay: true })
    const saved = (mcpTokenRepository.save as jest.Mock).mock.calls[0][0]
    const projection = new McpTokenHttpMapper().toProjection(saved)
    expect(projection).toMatchObject({ scope: 'write', relay: true, uuid: created.uuid })
    expect(projection).not.toHaveProperty('wrappedKeys')
  })

  it.each([
    {},
    vault,
    { ...vault, sharedVaultUuid },
    { ...vault, sharedVaultUuid, folderScoped: true },
    { folderScoped: true, relayTokenUuid: userUuid },
  ])('rejects unauthorized relay issuance %#', async (resource) => {
    userRepository.findOneByUuid = jest.fn().mockResolvedValue({ isAccessBlocked: () => false })
    const useCase = new CreateMcpToken(mcpTokenRepository, userRepository, async () => [
      { sharedVaultUuid, permission: 'read' },
    ])
    const wrappedKeys = JSON.stringify({ ...resource, relay: true })
    expect((await useCase.execute({ ...validDto, scope: 'write', wrappedKeys })).isFailed()).toBe(true)
    expect(mcpTokenRepository.save).not.toHaveBeenCalled()
  })

  it('refuses a relay for a read-only account or a read grant', async () => {
    userRepository.findOneByUuid = jest.fn().mockResolvedValue({ email: 'reader', isAccessBlocked: () => false })
    const useCase = new CreateMcpToken(mcpTokenRepository, userRepository, undefined, ['reader'])
    const wrappedKeys = JSON.stringify({ folderScoped: true, relay: true })
    expect((await useCase.execute({ ...validDto, scope: 'write', wrappedKeys })).isFailed()).toBe(true)
    expect((await createUseCase().execute({ ...validDto, wrappedKeys })).isFailed()).toBe(true)
    expect(mcpTokenRepository.save).not.toHaveBeenCalled()
  })

  it.each([{}, { legacyVaultRead: true }])('never issues listing-only read grants %#', async (changes) => {
    const wrappedKeys = JSON.stringify({ nonce: 'n', ciphertext: 'c', vaultUuid: vault.vaultUuid, ...changes })
    expect((await createUseCase().execute({ ...validDto, wrappedKeys, scope: 'read' })).isFailed()).toBe(true)
    expect(mcpTokenRepository.save).not.toHaveBeenCalled()
  })

  it.each([
    { vaultUuid: vault.vaultUuid },
    { vaultSystemIdentifier: vault.vaultSystemIdentifier },
    { ...vault, sharedVaultUuid },
    { ...vault, sharedVaultUuid: '' },
    { ...vault, folderScoped: true },
    { folderScoped: true },
    { ...vault, vaultSystemIdentifier: 'not-an-identifier' },
  ])('refuses incomplete or read-only write grants %#', async (envelope) => {
    const useCase = new CreateMcpToken(mcpTokenRepository, userRepository, async () => [
      { sharedVaultUuid, permission: 'admin' },
    ])
    const result = await useCase.execute({ ...validDto, scope: 'write', wrappedKeys: JSON.stringify(envelope) })
    expect(result.isFailed()).toBe(true)
    expect(mcpTokenRepository.save).not.toHaveBeenCalled()
  })

  it('issues a private vault writer without changing the wrapped envelope', async () => {
    const wrappedKeys = JSON.stringify({ ...vault, nonce: 'nonce', ciphertext: 'encrypted' })
    const result = await createUseCase().execute({ ...validDto, wrappedKeys, scope: 'write' })
    expect(result.getValue().scope).toBe('write')
    expect(mcpTokenRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({ props: expect.objectContaining({ wrappedKeys }) }),
    )
  })

  it('should fail if the user uuid is invalid', async () => {
    const result = await createUseCase().execute({ ...validDto, userUuid: 'invalid' })

    expect(result.isFailed()).toBe(true)
  })

  it('should fail if the user is not found', async () => {
    userRepository.findOneByUuid = jest.fn().mockResolvedValue(null)

    const result = await createUseCase().execute(validDto)

    expect(result.isFailed()).toBe(true)
    expect(result.getError()).toEqual('Could not create MCP token: user not found.')
  })

  it('should fail if the label is empty', async () => {
    const result = await createUseCase().execute({ ...validDto, label: '   ' })

    expect(result.isFailed()).toBe(true)
    expect(mcpTokenRepository.save).not.toHaveBeenCalled()
  })

  it('should fail if the scope is invalid', async () => {
    const result = await createUseCase().execute({ ...validDto, scope: 'admin' })

    expect(result.isFailed()).toBe(true)
    expect(mcpTokenRepository.save).not.toHaveBeenCalled()
  })

  it('should fail if wrapped key material is missing', async () => {
    const result = await createUseCase().execute({ ...validDto, wrappedKeys: '' })

    expect(result.isFailed()).toBe(true)
    expect(mcpTokenRepository.save).not.toHaveBeenCalled()
  })

  it('should return a uuid-prefixed token whose secret verifies against the stored hash', async () => {
    const result = await createUseCase().execute(validDto)

    expect(result.isFailed()).toBe(false)
    const created = result.getValue()

    expect(mcpTokenRepository.save).toHaveBeenCalledTimes(1)
    const saved = (mcpTokenRepository.save as jest.Mock).mock.calls[0][0] as McpToken

    const [uuidPrefix, secret] = created.token.split('.')
    expect(uuidPrefix).toEqual(saved.id.toString())
    expect(uuidPrefix).toEqual(created.uuid)
    expect(secret.length).toBeGreaterThan(20)

    // The persisted hash must verify against the one-time secret part.
    expect(saved.props.hashedToken).not.toEqual(secret)
    await expect(bcrypt.compare(secret, saved.props.hashedToken)).resolves.toBe(true)
    expect(saved.props.userUuid).toEqual(userUuid)
    expect(saved.props.scope).toEqual('read')
    expect(saved.props.lastUsedAt).toBeNull()
    expect(saved.props.wrappedKeys).toEqual('wrapped-cipher-blob')
  })

  it('should persist scope tag uuids when provided', async () => {
    const result = await createUseCase().execute({
      ...validDto,
      scope: 'write',
      scopeTagUuids: ['tag-1', 'tag-2'],
    })

    expect(result.isFailed()).toBe(false)
    const saved = (mcpTokenRepository.save as jest.Mock).mock.calls[0][0] as McpToken
    expect(saved.props.scopeTagUuids).toEqual(['tag-1', 'tag-2'])
    expect(saved.props.scope).toEqual('write')
  })

  it('should generate distinct secrets on each invocation', async () => {
    const first = (await createUseCase().execute(validDto)).getValue()
    const second = (await createUseCase().execute(validDto)).getValue()

    expect(first.token).not.toEqual(second.token)
  })

  it('should fail if the kdf salt is missing', async () => {
    const result = await createUseCase().execute({ ...validDto, kdfSalt: '' })

    expect(result.isFailed()).toBe(true)
    expect(result.getError()).toContain('kdf salt is required')
    expect(mcpTokenRepository.save).not.toHaveBeenCalled()
  })

  it('should fail if the kdf params are missing', async () => {
    const result = await createUseCase().execute({ ...validDto, kdfParams: '' })

    expect(result.isFailed()).toBe(true)
    expect(result.getError()).toContain('kdf params are required')
    expect(mcpTokenRepository.save).not.toHaveBeenCalled()
  })

  it('fails without persisting when the token entity is rejected', async () => {
    const spy = jest.spyOn(McpToken, 'create').mockReturnValue(Result.fail('bad props'))

    const result = await createUseCase().execute(validDto)

    expect(result.isFailed()).toBe(true)
    expect(result.getError()).toEqual('Could not create MCP token: bad props')
    expect(mcpTokenRepository.save).not.toHaveBeenCalled()
    spy.mockRestore()
  })
})
