import { Result } from '@standardnotes/domain-core'
import { AsymmetricMessageServerHash } from '@standardrednotes/responses'

export interface AsymmetricMessageServiceInterface {
  getOutboundMessages(): Promise<Result<AsymmetricMessageServerHash[]>>
  getInboundMessages(): Promise<Result<AsymmetricMessageServerHash[]>>
  downloadAndProcessInboundMessages(): Promise<void>
}
