import { CrossServiceTokenData, Role } from '@standardrednotes/security'

export interface ResponseLocals {
  authToken: string
  user: {
    uuid: string
    email: string
  }
  roles: Array<Role>
  session?: {
    uuid: string
    api_version: string
    created_at: string
    updated_at: string
    device_info: string
    readonly_access: boolean
    access_expiration: string
    refresh_expiration: string
  }
  readOnlyAccess: boolean
  mcpScope?: CrossServiceTokenData['mcp_scope']
  mcpRelayTokens?: string[]
  isFreeUser: boolean
  belongsToSharedVaults?: Array<{
    shared_vault_uuid: string
    permission: string
  }>
  sharedVaultOwnerContext?: {
    upload_bytes_limit: number
  }
  hasContentLimit: boolean
  collaborationEnabled: boolean
  liveSyncEnabled: boolean
  authTokenVersion?: number
  /**
   * Standard Red Notes: SHADOW-BAN marker carried by the cross-service token. A
   * shadow-banned user is passed THROUGH the gateway (never rejected — hard bans
   * are rejected earlier, at auth's AuthenticateUser, before a token is minted),
   * but the flag is projected here so gateway-side controllers can apply tighter
   * treatment if needed. The concrete, enforced degradation lives in the
   * syncing-server, which reads the same `shadow_banned` field off the token.
   */
  shadowBanned?: boolean
  /**
   * Standard Red Notes: per-user feature settings projected from the cross-service
   * token (e.g. AI_ENABLED / AI_REQUEST_LIMIT / OCR_SERVER_ALLOWED). Populated by
   * AuthMiddleware so feature controllers (AssistantController, OcrController) can
   * enforce per-user gates/limits without a second cross-service round trip.
   */
  settings?: Record<string, unknown>
}
