import { Timestamps, Uuid } from '@standardrednotes/domain-core'

export interface ConnectionProps {
  userUuid: Uuid
  sessionUuid: Uuid
  connectionId: string
  timestamps: Timestamps
}
