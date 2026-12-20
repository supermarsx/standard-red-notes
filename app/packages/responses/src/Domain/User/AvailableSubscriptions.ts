import { AnyFeatureDescription } from '@standardrednotes/features'
import { SubscriptionName } from '@standardnotes/common'

export type AvailableSubscriptions = {
  [_key in SubscriptionName]: {
    name: string
    pricing: {
      price: number
      period: string
    }[]
    features: AnyFeatureDescription[]
  }
}
