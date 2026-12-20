import { HttpRequest, HttpResponse } from '@standardrednotes/responses'

export interface RequestHandlerInterface {
  handleRequest<T>(httpRequest: HttpRequest): Promise<HttpResponse<T>>
}
