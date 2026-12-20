import 'reflect-metadata'

import { TimerInterface } from '@standardrednotes/time'

import { User } from '../../User/User'
import { UserRepositoryInterface } from '../../User/UserRepositoryInterface'
import { SetUserBanStatus } from './SetUserBanStatus'

describe('SetUserBanStatus', () => {
  let user: User
  let userRepository: UserRepositoryInterface
  let timer: TimerInterface

  const validUuid = '00000000-0000-0000-0000-000000000001'

  const createUseCase = () => new SetUserBanStatus(userRepository, timer)

  beforeEach(() => {
    user = {
      uuid: validUuid,
      email: 'test@test.com',
      banned: false,
      bannedAt: null,
      banReason: null,
      banType: null,
      bannedUntil: null,
    } as unknown as User
    user.isBanned = function (this: User) {
      return this.banned === true
    }

    userRepository = {} as jest.Mocked<UserRepositoryInterface>
    userRepository.findOneByUuid = jest.fn().mockResolvedValue(user)
    userRepository.save = jest.fn().mockImplementation((u: User) => Promise.resolve(u))

    timer = {} as jest.Mocked<TimerInterface>
    timer.getUTCDate = jest.fn().mockReturnValue(new Date('2026-06-20T00:00:00.000Z'))
  })

  it('should fail for an invalid uuid', async () => {
    const result = await createUseCase().execute({ userUuid: 'not-a-uuid', banned: true })

    expect(result.isFailed()).toBeTruthy()
    expect(userRepository.save).not.toHaveBeenCalled()
  })

  it('should fail when the user does not exist', async () => {
    userRepository.findOneByUuid = jest.fn().mockResolvedValue(null)

    const result = await createUseCase().execute({ userUuid: validUuid, banned: true })

    expect(result.isFailed()).toBeTruthy()
    expect(userRepository.save).not.toHaveBeenCalled()
  })

  it('should ban a user and record the timestamp and reason', async () => {
    const result = await createUseCase().execute({ userUuid: validUuid, banned: true, banReason: 'spam' })

    expect(result.isFailed()).toBeFalsy()
    const saved = result.getValue()
    expect(saved.banned).toBe(true)
    expect(saved.isBanned()).toBe(true)
    expect(saved.bannedAt).toEqual(new Date('2026-06-20T00:00:00.000Z'))
    expect(saved.banReason).toEqual('spam')
    expect(userRepository.save).toHaveBeenCalledWith(user)
  })

  it('should default an unqualified ban to permanent', async () => {
    const result = await createUseCase().execute({ userUuid: validUuid, banned: true })

    expect(result.isFailed()).toBeFalsy()
    const saved = result.getValue()
    expect(saved.banType).toBe('permanent')
    expect(saved.bannedUntil).toBeNull()
  })

  it('should shadow-ban a user', async () => {
    const result = await createUseCase().execute({
      userUuid: validUuid,
      banned: true,
      banType: 'shadow',
      banReason: 'suspicious',
    })

    expect(result.isFailed()).toBeFalsy()
    const saved = result.getValue()
    expect(saved.banned).toBe(true)
    expect(saved.banType).toBe('shadow')
    expect(saved.bannedUntil).toBeNull()
    expect(saved.banReason).toBe('suspicious')
  })

  it('should set a temporary ban with a future expiry', async () => {
    const until = new Date('2026-07-10T00:00:00.000Z')

    const result = await createUseCase().execute({
      userUuid: validUuid,
      banned: true,
      banType: 'temporary',
      bannedUntil: until,
    })

    expect(result.isFailed()).toBeFalsy()
    const saved = result.getValue()
    expect(saved.banType).toBe('temporary')
    expect(saved.bannedUntil).toEqual(until)
  })

  it('should reject a temporary ban without an expiry', async () => {
    const result = await createUseCase().execute({ userUuid: validUuid, banned: true, banType: 'temporary' })

    expect(result.isFailed()).toBeTruthy()
    expect(userRepository.save).not.toHaveBeenCalled()
  })

  it('should reject a temporary ban whose expiry is in the past', async () => {
    const past = new Date('2026-06-01T00:00:00.000Z')

    const result = await createUseCase().execute({
      userUuid: validUuid,
      banned: true,
      banType: 'temporary',
      bannedUntil: past,
    })

    expect(result.isFailed()).toBeTruthy()
    expect(userRepository.save).not.toHaveBeenCalled()
  })

  it('should reject an invalid ban type', async () => {
    const result = await createUseCase().execute({
      userUuid: validUuid,
      banned: true,
      banType: 'nonsense' as unknown as 'permanent',
    })

    expect(result.isFailed()).toBeTruthy()
    expect(userRepository.save).not.toHaveBeenCalled()
  })

  it('should unban a user and clear ban metadata', async () => {
    user.banned = true
    user.bannedAt = new Date('2026-01-01T00:00:00.000Z')
    user.banReason = 'spam'
    user.banType = 'temporary'
    user.bannedUntil = new Date('2026-08-01T00:00:00.000Z')

    const result = await createUseCase().execute({ userUuid: validUuid, banned: false })

    expect(result.isFailed()).toBeFalsy()
    const saved = result.getValue()
    expect(saved.banned).toBe(false)
    expect(saved.isBanned()).toBe(false)
    expect(saved.bannedAt).toBeNull()
    expect(saved.banReason).toBeNull()
    expect(saved.banType).toBeNull()
    expect(saved.bannedUntil).toBeNull()
  })

  it('should reject a temporary ban whose expiry is not a parseable date', async () => {
    const result = await createUseCase().execute({
      userUuid: validUuid,
      banned: true,
      banType: 'temporary',
      bannedUntil: 'the day after tomorrow' as unknown as Date,
    })

    expect(result.isFailed()).toBeTruthy()
    expect(result.getError()).toContain('not a valid date')
    expect(userRepository.save).not.toHaveBeenCalled()
  })
})
