import { TimerInterface } from '@standardrednotes/time'
import { Result, RoleName } from '@standardrednotes/domain-core'

import { SharedVaultRepositoryInterface } from '../../../SharedVault/SharedVaultRepositoryInterface'
import { AddUserToSharedVault } from '../AddUserToSharedVault/AddUserToSharedVault'
import { CreateSharedVault } from './CreateSharedVault'
import { SharedVault } from '../../../SharedVault/SharedVault'

describe('CreateSharedVault', () => {
  let addUserToSharedVault: AddUserToSharedVault
  let sharedVaultRepository: SharedVaultRepositoryInterface
  let timer: TimerInterface

  const createUseCase = () => new CreateSharedVault(addUserToSharedVault, sharedVaultRepository, timer)

  beforeEach(() => {
    addUserToSharedVault = {} as jest.Mocked<AddUserToSharedVault>
    addUserToSharedVault.execute = jest.fn().mockResolvedValue(Result.ok())

    sharedVaultRepository = {} as jest.Mocked<SharedVaultRepositoryInterface>
    sharedVaultRepository.save = jest.fn()

    timer = {} as jest.Mocked<TimerInterface>
    timer.getTimestampInMicroseconds = jest.fn().mockReturnValue(123456789)
  })

  it('should return a failure result if the user uuid is invalid', async () => {
    const useCase = createUseCase()

    const result = await useCase.execute({
      userUuid: 'invalid-uuid',
      userRoleNames: [RoleName.NAMES.FullUser],
    })

    expect(result.isFailed()).toBe(true)
    expect(result.getError()).toBe('Given value is not a valid uuid: invalid-uuid')
  })

  it('should return a failure result if the user role names are empty', async () => {
    const useCase = createUseCase()

    const result = await useCase.execute({
      userUuid: '00000000-0000-0000-0000-000000000000',
      userRoleNames: [],
    })

    expect(result.isFailed()).toBe(true)
    expect(result.getError()).toBe('Given value is empty: ')
  })

  it('should return a failure result if the shared vault could not be created', async () => {
    const useCase = createUseCase()

    const mockSharedVault = jest.spyOn(SharedVault, 'create')
    mockSharedVault.mockImplementation(() => {
      return Result.fail('Oops')
    })

    const result = await useCase.execute({
      userUuid: '00000000-0000-0000-0000-000000000000',
      userRoleNames: [RoleName.NAMES.FullUser],
    })

    expect(result.isFailed()).toBe(true)
    expect(result.getError()).toBe('Oops')

    mockSharedVault.mockRestore()
  })

  it('should return a failure result if the user could not be added to the shared vault', async () => {
    const useCase = createUseCase()

    addUserToSharedVault.execute = jest.fn().mockResolvedValue(Result.fail('Oops'))

    const result = await useCase.execute({
      userUuid: '00000000-0000-0000-0000-000000000000',
      userRoleNames: [RoleName.NAMES.FullUser],
    })

    expect(result.isFailed()).toBe(true)
    expect(result.getError()).toBe('Oops')
  })

  it('should create a shared vault', async () => {
    const useCase = createUseCase()

    await useCase.execute({
      userUuid: '00000000-0000-0000-0000-000000000000',
      userRoleNames: [RoleName.NAMES.FullUser],
    })

    expect(addUserToSharedVault.execute).toHaveBeenCalledWith({
      sharedVaultUuid: expect.any(String),
      userUuid: '00000000-0000-0000-0000-000000000000',
      permission: 'admin',
      skipSharedVaultExistenceCheck: true,
    })
    expect(sharedVaultRepository.save).toHaveBeenCalled()
  })

  it('should let a full user create shared vaults without a count limit', async () => {
    const useCase = createUseCase()
    sharedVaultRepository.countByUserUuid = jest.fn()

    const result = await useCase.execute({
      userUuid: '00000000-0000-0000-0000-000000000000',
      userRoleNames: [RoleName.NAMES.FullUser],
    })

    expect(result.isFailed()).toBe(false)
    expect(sharedVaultRepository.countByUserUuid).not.toHaveBeenCalled()
    expect(sharedVaultRepository.save).toHaveBeenCalled()
  })

  it('should let a vaults user create their first shared vault', async () => {
    const useCase = createUseCase()
    sharedVaultRepository.countByUserUuid = jest.fn().mockResolvedValue(0)

    const result = await useCase.execute({
      userUuid: '00000000-0000-0000-0000-000000000000',
      userRoleNames: [RoleName.NAMES.VaultsUser],
    })

    expect(result.isFailed()).toBe(false)
    expect(sharedVaultRepository.save).toHaveBeenCalled()
  })

  it('should return a failure result if a plus user has reached the limit of shared vaults', async () => {
    const useCase = createUseCase()

    sharedVaultRepository.countByUserUuid = jest.fn().mockResolvedValue(3)

    const result = await useCase.execute({
      userUuid: '00000000-0000-0000-0000-000000000000',
      userRoleNames: [RoleName.NAMES.PlusUser],
    })

    expect(result.isFailed()).toBe(true)
    expect(result.getError()).toBe('You have reached the limit of shared vaults for your account.')
  })

  it('should return a failure result if a core user has reached the limit of shared vaults', async () => {
    const useCase = createUseCase()

    sharedVaultRepository.countByUserUuid = jest.fn().mockResolvedValue(1)

    const result = await useCase.execute({
      userUuid: '00000000-0000-0000-0000-000000000000',
      userRoleNames: [RoleName.NAMES.CoreUser],
    })

    expect(result.isFailed()).toBe(true)
    expect(result.getError()).toBe('You have reached the limit of shared vaults for your account.')
  })
})
