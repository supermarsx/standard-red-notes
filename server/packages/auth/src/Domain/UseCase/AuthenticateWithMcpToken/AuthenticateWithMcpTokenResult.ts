export interface AuthenticateWithMcpTokenResult {
  userUuid: string
  scope: 'read' | 'write'
  expiresAt: Date | null
  scopeTagUuids: string[] | null
}
