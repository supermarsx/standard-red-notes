import type { TrustedDeviceDetails } from '../../../Domain/TrustedDevice/TrustedDeviceProps'

export interface TrustedDeviceHttpProjection {
  uuid: string
  label: string
  deviceDetails?: TrustedDeviceDetails
  createdAt: number
  lastUsedAt: number | null
  expiresAt: number
}
