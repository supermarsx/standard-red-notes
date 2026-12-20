import { ValetTokenOperation } from '@standardrednotes/security'

export type CreateValetTokenDTO = {
  operation: ValetTokenOperation
  resources: Array<{
    remoteIdentifier: string
    unencryptedFileSize?: number
  }>
  userUuid: string
}
