import { AppGroupManagedApplication, DeviceInterface } from '@standardrednotes/services'
import { ApplicationDescriptor } from './ApplicationDescriptor'

export type AppGroupCallback<D extends DeviceInterface = DeviceInterface> = {
  applicationCreator: (descriptor: ApplicationDescriptor, deviceInterface: D) => Promise<AppGroupManagedApplication>
}
