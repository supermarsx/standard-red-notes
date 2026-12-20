import { HttpResponse } from '@standardrednotes/responses'
import { WebSocketConnectionTokenResponseBody, CollaborationAuthorizationResponseBody } from '../../Response'

export interface WebSocketApiServiceInterface {
  createConnectionToken(): Promise<HttpResponse<WebSocketConnectionTokenResponseBody>>
  authorizeCollaboration(
    noteUuid: string,
    leaseRequestId?: string,
    bootstrapChallenge?: string,
    expectedRoomEpoch?: string,
  ): Promise<HttpResponse<CollaborationAuthorizationResponseBody>>
  discoverCollaborationRoomEpoch(noteUuid: string): Promise<HttpResponse<CollaborationAuthorizationResponseBody>>
}
