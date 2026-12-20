import { AppGroupManagedApplication, DeinitSource, DeinitMode } from '@standardrednotes/services'

export type DeinitCallback = (application: AppGroupManagedApplication, mode: DeinitMode, source: DeinitSource) => void
