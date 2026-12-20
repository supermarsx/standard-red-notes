import { GetSingleItemResponse, HttpResponse } from '@standardrednotes/responses'

export interface ItemsServerInterface {
  getSingleItem(itemUuid: string): Promise<HttpResponse<GetSingleItemResponse>>
}
