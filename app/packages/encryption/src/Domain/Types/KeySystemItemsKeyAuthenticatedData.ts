import { ItemAuthenticatedData } from './ItemAuthenticatedData'
import { KeySystemRootKeyParamsInterface } from '@standardrednotes/models'

/** Authenticated data for key system items key payloads */
export type KeySystemItemsKeyAuthenticatedData = ItemAuthenticatedData & {
  kp: KeySystemRootKeyParamsInterface
}
