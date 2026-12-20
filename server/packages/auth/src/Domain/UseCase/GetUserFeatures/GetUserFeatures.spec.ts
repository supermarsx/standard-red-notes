import 'reflect-metadata'
import { AnyFeatureDescription } from '@standardnotes/features'
import { RoleName } from '@standardrednotes/domain-core'

import { GetUserFeatures } from './GetUserFeatures'
import { UserRepositoryInterface } from '../../User/UserRepositoryInterface'
import { User } from '../../User/User'
import { FeatureServiceInterface } from '../../Feature/FeatureServiceInterface'

describe('GetUserFeatures', () => {
  let user: User
  let userRepository: UserRepositoryInterface
  let feature1: AnyFeatureDescription
  let featureService: FeatureServiceInterface

  const createUseCase = () => new GetUserFeatures(userRepository, featureService)

  beforeEach(() => {
    user = {} as jest.Mocked<User>
    userRepository = {} as jest.Mocked<UserRepositoryInterface>
    userRepository.findOneByUuid = jest.fn().mockReturnValue(user)

    feature1 = { name: 'foobar' } as jest.Mocked<AnyFeatureDescription>
    featureService = {} as jest.Mocked<FeatureServiceInterface>
    featureService.getFeaturesForUser = jest.fn().mockReturnValue([feature1])
    featureService.getFeaturesForOfflineUser = jest
      .fn()
      .mockReturnValue({ features: [feature1], roles: [RoleName.NAMES.FullUser] })
  })

  it('should fail if a user is not found', async () => {
    userRepository.findOneByUuid = jest.fn().mockReturnValue(null)

    expect(await createUseCase().execute({ userUuid: '00000000-0000-0000-0000-000000000000', offline: false })).toEqual(
      {
        success: false,
        error: {
          message: 'User 00000000-0000-0000-0000-000000000000 not found.',
        },
      },
    )
  })

  it('should return user features', async () => {
    expect(await createUseCase().execute({ userUuid: '00000000-0000-0000-0000-000000000000', offline: false })).toEqual(
      {
        success: true,
        userUuid: '00000000-0000-0000-0000-000000000000',
        features: [
          {
            name: 'foobar',
          },
        ],
      },
    )
  })

  it('should fail if a user uuid is invalid', async () => {
    expect(await createUseCase().execute({ userUuid: 'invalid', offline: false })).toEqual({
      success: false,
      error: {
        message: 'Given value is not a valid uuid: invalid',
      },
    })
  })

  it('should return offline user features', async () => {
    expect(await createUseCase().execute({ email: 'test@test.com', offline: true })).toEqual({
      success: true,
      features: [{ name: 'foobar' }],
      roles: [RoleName.NAMES.FullUser],
    })
  })
})
