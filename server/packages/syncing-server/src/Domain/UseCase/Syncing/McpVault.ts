import type { McpVaultScope } from '@standardrednotes/security'
import type { Item } from '../../Item/Item'

export function belongsToMcpVault(item: Item, userUuid: string, scope: McpVaultScope): boolean {
  return (
    item.isAssociatedWithKeySystem(scope.vaultSystemIdentifier) &&
    item.sharedVaultUuid?.value === scope.sharedVaultUuid &&
    (scope.sharedVaultUuid !== undefined || item.props.userUuid.value === userUuid)
  )
}

export function writableVaultType(type: string | null): boolean {
  // Never allow a note writer to replace a vault's key material or account configuration.
  return type === 'Note'
}
