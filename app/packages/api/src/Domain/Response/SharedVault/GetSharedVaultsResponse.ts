import { SharedVaultServerHash } from '@standardrednotes/responses'

export type GetSharedVaultsResponse = {
  sharedVaults: SharedVaultServerHash[]
  designatedSurvivors: Array<{
    userUuid: string
    sharedVaultUuid: string
  }>
}
