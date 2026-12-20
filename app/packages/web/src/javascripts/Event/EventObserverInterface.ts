import { ApplicationEvent } from '@standardrednotes/snjs'

export interface EventObserverInterface {
  handle(event: ApplicationEvent): Promise<void>
}
