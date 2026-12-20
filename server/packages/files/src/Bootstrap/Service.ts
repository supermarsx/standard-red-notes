import {
  ServiceConfiguration,
  ServiceContainerInterface,
  ServiceIdentifier,
  ServiceInterface,
} from '@standardrednotes/domain-core'
import { DirectCallDomainEventPublisher } from '@standardrednotes/domain-events-infra'

import { ContainerConfigLoader } from './Container'

export class Service implements ServiceInterface {
  constructor(
    private serviceContainer: ServiceContainerInterface,
    private directCallDomainEventPublisher: DirectCallDomainEventPublisher,
  ) {
    this.serviceContainer.register(this.getId(), this)
  }

  async handleRequest(_request: never, _response: never, _endpointOrMethodIdentifier: string): Promise<unknown> {
    throw new Error('Requests are handled via inversify-express at ApiGateway level')
  }

  async getContainer(configuration?: ServiceConfiguration): Promise<unknown> {
    const config = new ContainerConfigLoader()

    return config.load({
      directCallDomainEventPublisher: this.directCallDomainEventPublisher,
      logger: configuration?.logger,
      environmentOverrides: configuration?.environmentOverrides,
      container: configuration?.container as import('inversify').Container | undefined,
    })
  }

  getId(): ServiceIdentifier {
    return ServiceIdentifier.create(ServiceIdentifier.NAMES.Files).getValue()
  }
}
