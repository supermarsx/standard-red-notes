import { Dates, Uuid } from '@standardrednotes/domain-core'

import { EmergencyAccessInvitationStatus } from './EmergencyAccessInvitationStatus'

export interface EmergencyAccessInvitationProps {
  grantorUuid: Uuid
  granteeUuid: Uuid
  status: EmergencyAccessInvitationStatus
  expiresAt: Date
  dates: Dates
}
