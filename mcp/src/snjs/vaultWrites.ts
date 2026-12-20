import snjs from "@standardnotes/snjs";
import type { VaultScope } from "./tokenAuth.js";

const { ContentType, CreateEncryptedServerSyncPushPayload } =
  snjs as unknown as Record<string, any>;

type GrantedKey = { uuid: string; itemsKey: string; version: string };

// Scope the adapter to this headless application, never the SNJS prototype.
const adapters = new WeakMap<
  object,
  { scope: VaultScope; check: () => void }
>();

function assertVaultNote(item: any, scope: VaultScope) {
  if (
    item?.content_type !== ContentType.TYPES.Note ||
    item.deleted ||
    item.key_system_identifier !== scope.systemIdentifier ||
    (item.shared_vault_uuid ?? undefined) !== scope.sharedVaultUuid
  ) {
    throw new Error("Cannot write an item outside the granted vault.");
  }
}

export function assertVaultWrite(app: any, scope: VaultScope, note?: any) {
  const adapter = adapters.get(app);
  if (!adapter || adapter.scope !== scope)
    throw new Error("No matching vault write grant.");
  adapter.check();
  if (note !== undefined) {
    assertVaultNote(note, scope);
    if (note.locked || note.protected)
      throw new Error("Cannot edit a locked or protected vault note.");
  }
}

/**
 * SNJS normally selects a vault items key via the vault root key, which a
 * scoped token deliberately never has. Use the explicit-key encryption API
 * at the sync boundary, including background retries. This boundary also
 * sees tombstones, which otherwise bypass encryption entirely.
 */
export function installVaultWrites(
  app: any,
  scope: VaultScope,
  grantedKey: GrantedKey,
  assertActive: () => void,
) {
  const sync = app.sync;
  if (
    scope.shared ||
    scope.sharedVaultUuid !== undefined ||
    !scope.systemIdentifier ||
    grantedKey.uuid !== scope.primaryKeyUuid ||
    grantedKey.version !== "004" ||
    !/^[0-9a-f]{64}$/i.test(grantedKey.itemsKey) ||
    typeof sync.payloadsByPreparingForServer !== "function" ||
    typeof app.encryption?.encryptSplit !== "function" ||
    typeof CreateEncryptedServerSyncPushPayload !== "function" ||
    adapters.has(app)
  )
    throw new Error("Vault encryption is unavailable in this SNJS session.");

  const getKey = () => {
    assertActive();
    const key = app.items.findItem(grantedKey.uuid);
    if (
      !key ||
      key.deleted ||
      key.content_type !== ContentType.TYPES.KeySystemItemsKey ||
      key.uuid !== scope.primaryKeyUuid ||
      key.key_system_identifier !== scope.systemIdentifier ||
      key.itemsKey !== grantedKey.itemsKey ||
      key.keyVersion !== grantedKey.version
    )
      throw new Error("The granted primary vault key is unavailable.");
    return key;
  };

  const prepare = async (items: any[]) => {
    if (!items.length) return [];
    for (const item of items) assertVaultNote(item, scope);
    const key = getKey();
    const encrypted = await app.encryption.encryptSplit({
      usesItemsKey: { items, key },
    });
    const pending = new Set(items.map((item) => item.uuid));
    const output = encrypted.map((payload: any) => {
      const wire = CreateEncryptedServerSyncPushPayload(payload);
      assertVaultNote(wire, scope);
      if (
        !pending.delete(wire.uuid) ||
        wire.items_key_id !== key.uuid ||
        typeof wire.content !== "string" ||
        !wire.content.startsWith("004:") ||
        typeof wire.enc_item_key !== "string" ||
        !wire.enc_item_key.startsWith("004:")
      )
        throw new Error("Invalid encrypted vault note.");
      return wire;
    });
    if (pending.size || output.length !== items.length)
      throw new Error("Incomplete vault encryption.");
    getKey();
    return output;
  };
  sync.payloadsByPreparingForServer = prepare;
  adapters.set(app, {
    scope,
    check() {
      if (app.sync !== sync || sync.payloadsByPreparingForServer !== prepare)
        throw new Error("Vault encryption adapter is unavailable.");
      getKey();
    },
  });
}
