import { ApplicationEvent, ApplicationServiceInterface } from '@standardrednotes/services'

export interface AbstractUIServiceInterface<
  EventName = string,
  EventData = unknown,
> extends ApplicationServiceInterface<EventName, EventData> {
  onAppStart(): Promise<void>
  onAppEvent(event: ApplicationEvent): Promise<void>
}
