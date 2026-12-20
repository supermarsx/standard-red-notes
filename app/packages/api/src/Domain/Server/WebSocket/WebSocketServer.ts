import { HttpServiceInterface } from '../../Http/HttpServiceInterface'
import { WebSocketConnectionTokenRequestParams } from '../../Request/WebSocket/WebSocketConnectionTokenRequestParams'
import { HttpResponse } from '@standardrednotes/responses'
import { WebSocketConnectionTokenResponseBody } from '../../Response/WebSocket/WebSocketConnectionTokenResponseBody'
import { CollaborationAuthorizationResponseBody } from '../../Response/WebSocket/CollaborationAuthorizationResponseBody'
import { Paths } from './Paths'
import { CollaborationAuthorizationRequestParams, WebSocketServerInterface } from './WebSocketServerInterface'

export class WebSocketServer implements WebSocketServerInterface {
  constructor(private httpService: HttpServiceInterface) {}

  async createConnectionToken(
    params: WebSocketConnectionTokenRequestParams,
  ): Promise<HttpResponse<WebSocketConnectionTokenResponseBody>> {
    return this.httpService.post(Paths.v1.createConnectionToken, params)
  }

  async authorizeCollaboration(
    params: CollaborationAuthorizationRequestParams,
  ): Promise<HttpResponse<CollaborationAuthorizationResponseBody>> {
    return this.httpService.post(Paths.v1.authorizeCollaboration, params)
  }
}
