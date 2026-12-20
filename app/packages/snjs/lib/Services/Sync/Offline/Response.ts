import { OfflineSyncSavedContextualPayload } from '@standardrednotes/models'

export class OfflineSyncResponse {
  constructor(public readonly savedPayloads: OfflineSyncSavedContextualPayload[]) {}
}
