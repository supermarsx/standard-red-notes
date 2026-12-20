import { CheckIntegrityResponse, IntegrityPayload, HttpResponse } from '@standardrednotes/responses'

export interface IntegrityApiInterface {
  checkIntegrity(integrityPayloads: IntegrityPayload[]): Promise<HttpResponse<CheckIntegrityResponse>>
}
