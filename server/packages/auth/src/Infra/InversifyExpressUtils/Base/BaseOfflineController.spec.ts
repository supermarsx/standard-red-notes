import { Request } from 'express'
import { Logger } from 'winston'

import { AuthenticateOfflineSubscriptionToken } from '../../../Domain/UseCase/AuthenticateOfflineSubscriptionToken/AuthenticateOfflineSubscriptionToken'
import { CreateOfflineSubscriptionToken } from '../../../Domain/UseCase/CreateOfflineSubscriptionToken/CreateOfflineSubscriptionToken'
import { BaseOfflineController } from './BaseOfflineController'

describe('BaseOfflineController subscription token transport', () => {
  let authenticateToken: jest.Mocked<Pick<AuthenticateOfflineSubscriptionToken, 'execute'>>
  let controller: BaseOfflineController
  let createToken: jest.Mocked<Pick<CreateOfflineSubscriptionToken, 'execute'>>

  beforeEach(() => {
    authenticateToken = {
      execute: jest.fn().mockResolvedValue({ success: false }),
    }
    createToken = { execute: jest.fn().mockResolvedValue({ success: true }) }
    controller = new BaseOfflineController(
      {} as never,
      {} as never,
      createToken as unknown as CreateOfflineSubscriptionToken,
      authenticateToken as unknown as AuthenticateOfflineSubscriptionToken,
      {} as never,
      60,
      { debug: jest.fn() } as unknown as Logger,
    )
  })

  it('forwards only a supported language to the token email use case', async () => {
    const email = 'person@example.test'
    await controller.createToken({ body: { email, locale: 'fr' } } as Request)
    await controller.createToken({ body: { email, locale: '__proto__' } } as Request)

    expect(createToken.execute.mock.calls).toEqual([[{ userEmail: email, locale: 'fr' }], [{ userEmail: email }]])
  })

  it('accepts the fixed-route x-subscription-token header', async () => {
    await controller.validate({
      headers: { 'x-subscription-token': 'header-token-sentinel' },
      params: {},
      body: { email: 'person@example.test' },
    } as unknown as Request)

    expect(authenticateToken.execute).toHaveBeenCalledWith({
      token: 'header-token-sentinel',
      userEmail: 'person@example.test',
    })
  })

  it('retains the legacy path token contract for retrocompatibility', async () => {
    await controller.validate({
      headers: {},
      params: { token: 'legacy-path-token' },
      body: { email: 'person@example.test' },
    } as unknown as Request)

    expect(authenticateToken.execute).toHaveBeenCalledWith({
      token: 'legacy-path-token',
      userEmail: 'person@example.test',
    })
  })

  it('rejects a missing credential without invoking authentication', async () => {
    const result = await controller.validate({
      headers: {},
      params: {},
      body: { email: 'person@example.test' },
    } as unknown as Request)

    expect(result.statusCode).toBe(401)
    expect(authenticateToken.execute).not.toHaveBeenCalled()
  })
})
