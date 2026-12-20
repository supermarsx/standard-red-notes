export type RelayGrant = {
  tokenUuid: string
  key: string
  vaultUuid?: string
  sharedVaultUuid?: string
  folderUuids: string[]
  tagUuids: string[]
  tools: string[]
  expiresAt?: string
}

export type RelayEdit = {
  id: string
  tokenUuid: string
  issuedAt: number
  tool: string
  changeTitle: string
  uuid?: string
  base?: { title: string; text: string; pinned: boolean; archived: boolean }
  patch: { args?: Record<string, unknown>; title?: string; text?: string; pinned?: boolean; archived?: boolean }
}
