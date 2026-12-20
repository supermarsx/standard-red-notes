import { mcpResourceScope, McpResourceScope, permitsMcpVault } from '@standardrednotes/security'

export type ReadMemberships = (
  userUuid: string,
) => Promise<ReadonlyArray<{ sharedVaultUuid: string; permission: string }>>

export async function resolveMcpResourceGrant(
  wrappedKeys: string,
  userUuid: string,
  access: 'read' | 'write',
  readMemberships?: ReadMemberships,
): Promise<McpResourceScope | null> {
  // Older unscoped credentials stored opaque key material, without a JSON envelope.
  if (!wrappedKeys.trimStart().startsWith('{')) {
    return null
  }
  const envelope = JSON.parse(wrappedKeys)
  if ('legacyVaultRead' in envelope) {
    throw new Error('Reserved MCP session field')
  }
  const scope = mcpResourceScope(envelope)
  if ((scope?.folderScoped || (scope?.vaultUuid && scope.sharedVaultUuid)) && access !== 'read') {
    throw new Error('Folder and shared vault grants are read-only')
  }
  if (scope?.vaultUuid && scope.sharedVaultUuid) {
    const memberships = await readMemberships?.(userUuid)
    const member = memberships?.find((row) => row.sharedVaultUuid === scope.sharedVaultUuid)
    if (!permitsMcpVault(member?.permission, access)) {
      throw new Error('Vault access denied')
    }
  }
  return scope
}
