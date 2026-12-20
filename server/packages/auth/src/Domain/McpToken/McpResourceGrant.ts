import { mcpResourceScope, McpResourceScope, permitsMcpVault } from '@standardrednotes/security'

export type ReadMemberships = (
  userUuid: string,
) => Promise<ReadonlyArray<{ sharedVaultUuid: string; permission: string }>>

export async function resolveMcpResourceGrant(
  wrappedKeys: string,
  userUuid: string,
  access: 'read' | 'write',
  readMemberships?: ReadMemberships,
  tokenUuid?: string,
): Promise<McpResourceScope | null> {
  // Older unscoped credentials stored opaque key material, without a JSON envelope.
  if (!wrappedKeys.trimStart().startsWith('{')) {
    return null
  }
  const envelope = JSON.parse(wrappedKeys)
  if (
    'legacyVaultRead' in envelope ||
    'relayTokenUuid' in envelope ||
    ('relay' in envelope && envelope.relay !== true)
  ) {
    throw new Error('Reserved MCP session field')
  }
  const relay = envelope.relay === true
  const scope = mcpResourceScope(relay && tokenUuid ? { ...envelope, relayTokenUuid: tokenUuid } : envelope)
  const restricted = scope?.folderScoped || (scope?.vaultUuid && scope.sharedVaultUuid)
  if (relay && (!restricted || access !== 'write' || (scope?.folderScoped && envelope.folderScoped !== true))) {
    throw new Error('Invalid relay grant')
  }
  if (restricted && access !== 'read' && !relay) {
    throw new Error('Folder and shared vault grants are read-only')
  }
  if (scope?.vaultUuid && scope.sharedVaultUuid) {
    const memberships = await readMemberships?.(userUuid)
    const member = memberships?.find((row) => row.sharedVaultUuid === scope.sharedVaultUuid)
    if (relay ? !['admin', 'write'].includes(member?.permission ?? '') : !permitsMcpVault(member?.permission, access)) {
      throw new Error('Vault access denied')
    }
  }
  return scope
}
