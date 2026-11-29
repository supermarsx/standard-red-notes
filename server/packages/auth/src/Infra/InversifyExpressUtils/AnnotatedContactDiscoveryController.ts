import { Request, Response } from 'express'
import { inject } from 'inversify'
import { controller, httpPost, results } from 'inversify-express-utils'
import TYPES from '../../Bootstrap/Types'
import { BaseContactDiscoveryController } from './Base/BaseContactDiscoveryController'

@controller('/users/me/contact-discovery')
export class AnnotatedContactDiscoveryController {
  constructor(
    @inject(TYPES.Auth_ContactDiscoveryController) private readonly handler: BaseContactDiscoveryController,
  ) {}

  @httpPost('/', TYPES.Auth_RequiredCrossServiceTokenMiddleware)
  contactDiscovery(request: Request, response: Response): Promise<results.JsonResult> {
    return this.handler.contactDiscovery(request, response)
  }
}
