import 'reflect-metadata'
import type { Request, Response } from 'express'
import type { ServiceProxyInterface } from '../../Service/Proxy/ServiceProxyInterface'
import type { EndpointResolverInterface } from '../../Service/Resolver/EndpointResolverInterface'
import { ActionsController } from './ActionsController'

describe('unsubscribe email forwarding', () => {
  it.each([
    ['a93d45fb-184a-42a0-8462-0a9bed800450', 'a93d45fb-184a-42a0-8462-0a9bed800450'],
    ['account_7.v2-token', 'account_7.v2-token'],
    ['ab+/cd==', 'ab%2B%2Fcd%3D%3D'],
  ])('forwards the opaque token %s as one URL segment', async (token, encoded) => {
    const callEmailServer = jest.fn().mockResolvedValue(undefined)
    const controller = new ActionsController(
      { callEmailServer } as unknown as ServiceProxyInterface,
      {} as EndpointResolverInterface,
      '',
    )
    const request = { params: { token } } as unknown as Request
    const response = {} as Response
    await controller.emailUnsubscribe(request, response)
    expect(callEmailServer).toHaveBeenCalledTimes(1)
    expect(callEmailServer).toHaveBeenCalledWith(
      request,
      response,
      `subscriptions/actions/unsubscribe/${encoded}`,
      request.body,
    )
  })
})
