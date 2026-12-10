import { Request, Response, request as expressRequest } from 'express'

import { ServiceProxyInterface } from '../../Service/Proxy/ServiceProxyInterface'
import { EndpointResolverInterface } from '../../Service/Resolver/EndpointResolverInterface'
import { MagicLinkController } from './MagicLinkController'
import { UsersController } from './UsersController'

const endpointResolver = {
  resolveEndpointOrMethodIdentifier: (_method: string, endpoint: string) => endpoint,
} as unknown as EndpointResolverInterface

const makeRequest = (body: Record<string, unknown>, acceptLanguage: string): Request =>
  ({
    body,
    headers: { 'accept-language': acceptLanguage },
    acceptsLanguages: expressRequest.acceptsLanguages,
  }) as Request

it('preserves signup invitation data while using the selected app language over the browser language', async () => {
  const callAuthServer = jest.fn()
  const controller = new UsersController(
    { callAuthServer } as unknown as ServiceProxyInterface,
    endpointResolver,
    {} as never,
  )
  const body = { email: 'account@example.test', email_locale: 'fr', invite_token: 'invite' }
  const request = makeRequest(body, 'de')
  const response = {} as Response

  await controller.register(request, response)

  expect(callAuthServer).toHaveBeenCalledWith(request, response, 'auth', body)
})

it('forwards a supported browser language with legacy magic-link requests', async () => {
  const callAuthServer = jest.fn()
  const controller = new MagicLinkController({ callAuthServer } as unknown as ServiceProxyInterface, endpointResolver)
  const request = makeRequest({ username: 'account@example.test' }, 'fr-CA')
  const response = {} as Response

  await controller.request(request, response)

  expect(callAuthServer).toHaveBeenCalledWith(request, response, 'mfa/magic-link/request', {
    username: 'account@example.test',
    locale: 'fr',
  })
})

it('forwards the active interface language on confirmation resends', async () => {
  const callAuthServer = jest.fn()
  const controller = new UsersController(
    { callAuthServer } as unknown as ServiceProxyInterface,
    endpointResolver,
    {} as never,
  )
  const body = { email: 'account@example.test', locale: 'pt-PT' }
  const request = makeRequest(body, 'de')
  const response = {} as Response

  await controller.resendEmailConfirmation(request, response)

  expect(callAuthServer).toHaveBeenCalledWith(request, response, 'auth/email-confirmation/resend', body)
})
