import type { McpResourceScope } from '@standardrednotes/security'

export interface AuthenticateWithMcpTokenResult {
  resource?: McpResourceScope
  userUuid: string
  scope: 'read' | 'write'
  expiresAt: Date | null
  scopeTagUuids: string[] | null
}
