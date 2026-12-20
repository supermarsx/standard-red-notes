export type McpVaultScope = {
  vaultUuid: string
  vaultSystemIdentifier: string
  sharedVaultUuid?: string
}

export type McpResourceScope = { relayTokenUuid?: string } & (
  | (McpVaultScope & { folderScoped?: true })
  | { folderScoped: true; vaultUuid?: never; vaultSystemIdentifier?: never }
  | {
      legacyVaultRead: true
      vaultUuid: string
      vaultSystemIdentifier?: never
      sharedVaultUuid?: never
      folderScoped?: never
    }
)

const uuid = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value)

/** Null means unrestricted by resource. A partial or malformed restriction must never become null. */
export function mcpResourceScope(value: unknown): McpResourceScope | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Invalid MCP scope')
  }
  const data = value as Record<string, unknown>
  const { vaultUuid, vaultSystemIdentifier, sharedVaultUuid, folderScoped } = data
  if (folderScoped !== undefined && typeof folderScoped !== 'boolean') {
    throw new Error('Invalid MCP folder scope')
  }
  const folder = folderScoped === true || 'folderUuids' in data || 'folderItemsKeys' in data
  const { relayTokenUuid } = data
  if (
    relayTokenUuid !== undefined &&
    (!uuid(relayTokenUuid) || (!folder && !sharedVaultUuid) || 'legacyVaultRead' in data)
  ) {
    throw new Error('Invalid MCP relay scope')
  }
  const relay = relayTokenUuid === undefined ? {} : { relayTokenUuid }
  if ('legacyVaultRead' in data) {
    if (
      data.legacyVaultRead !== true ||
      !uuid(vaultUuid) ||
      vaultSystemIdentifier !== undefined ||
      sharedVaultUuid !== undefined ||
      folderScoped !== undefined ||
      folder
    ) {
      throw new Error('Invalid legacy MCP scope')
    }
    return { legacyVaultRead: true, vaultUuid }
  }
  if (vaultUuid === undefined && vaultSystemIdentifier === undefined && sharedVaultUuid === undefined) {
    return folder ? { folderScoped: true, ...relay } : null
  }
  if (!uuid(vaultUuid) || !uuid(vaultSystemIdentifier) || (sharedVaultUuid !== undefined && !uuid(sharedVaultUuid))) {
    throw new Error('Invalid MCP vault scope')
  }
  return {
    ...relay,
    vaultUuid,
    vaultSystemIdentifier,
    ...(sharedVaultUuid !== undefined && { sharedVaultUuid }),
    ...(folder && { folderScoped: true }),
  }
}

export function permitsMcpVault(permission: string | undefined, access: 'read' | 'write'): boolean {
  // Shared changes require the account signing key, never delegated to MCP.
  return access === 'read' && (permission === 'admin' || permission === 'write' || permission === 'read')
}
