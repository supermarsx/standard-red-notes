import { Request, Response, request as expressRequest } from 'express'

import { ServiceProxyInterface } from '../../Service/Proxy/ServiceProxyInterface'
import { EndpointResolverInterface } from '../../Service/Resolver/EndpointResolverInterface'
import { OfflineController } from './OfflineController'

it.each([
  ['pt-BR;q=0.9, es;q=0.5', undefined, 'pt-BR'],
  ['fr-CA, en;q=0.5', undefined, 'fr'],
  ['fr', 'ja', 'ja'],
  ['zz;q=1, ar;q=0', undefined, undefined],
])('passes the supported offline email language through the auth proxy (%s, %s)', async (header, requested, locale) => {
  const callAuthServer = jest.fn().mockResolvedValue(undefined)
  const endpoint = 'offline/subscription-tokens'
  const controller = new OfflineController(
    { callAuthServer } as unknown as ServiceProxyInterface,
    { resolveEndpointOrMethodIdentifier: () => endpoint } as unknown as EndpointResolverInterface,
  )
  const email = 'person@example.test'
  const request = {
    headers: { 'accept-language': header },
    body: { email, ...(requested ? { locale: requested } : {}) },
    acceptsLanguages: expressRequest.acceptsLanguages,
  } as Request
  const response = {} as Response

  await controller.createOfflineSubscriptionToken(request, response)

  expect(callAuthServer).toHaveBeenCalledWith(request, response, endpoint, {
    email,
    ...(locale ? { locale } : {}),
  })
})
