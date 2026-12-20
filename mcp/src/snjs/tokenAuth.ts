import snjs from "@standardnotes/snjs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { SNWebCrypto } from "@standardnotes/sncrypto-web";
import { installVaultWrites } from "./vaultWrites.js";
import type { NotificationEvents } from "./notificationEvents.js";
import {
  createNoteRelay,
  decodeRelayKey,
  type NoteRelay,
} from "./noteRelay.js";
import { validate as isUuid } from "uuid";

/**
 * Standard Red Notes: MCP scoped-token sign-in for the headless bridge.
 *
 * Instead of email + password + MFA (SRP -> root key -> decrypt items keys),
 * the bridge boots from a single revocable, scoped token. The token transports
 * the account's items keys, wrapped client-side under a secret the server never
 * sees. This module:
 *   1. POSTs the auth half of the token to `/v1/mcp-tokens/authenticate` to get
 *      a real session (minted server-side, bypassing SRP) plus the wrapped key
 *      material.
 *   2. Unwraps the items keys with the wrap half of the token, mirroring the web
 *      client's wrap algorithm byte-for-byte (see wrapKeys.ts).
 *   3. Injects the session + decrypted items keys into snjs WITHOUT a root key,
 *      so sync is authorized and incoming encrypted notes decrypt locally.
 */

const {
  // Session value objects (construct a Session from the raw `/authenticate` body).
  Session,
  SessionToken,
  // Payload/item primitives used to inject decrypted items keys.
  DecryptedPayload,
  PayloadEmitSource,
  ContentType,
  PayloadTimestampDefaults,
} = snjs as unknown as Record<string, any>;

// Key-UNWRAP constants — MUST match app/.../McpTokens/wrapKeys.ts exactly.
const ITERATIONS = 5;
const MEMORY_BYTES = 67108864;
const KEY_LENGTH = 32;

export interface VaultScope {
  primaryKeyUuid?: string;
  sharedVaultUuid?: string;
  uuid: string;
  systemIdentifier: string;
  name: string;
  shared: boolean;
}

export interface McpScope {
  expiresAt?: number;
  folderUuids?: string[];
  tools?: string[];
  vault?: VaultScope;
  access: "read" | "write";
  tagUuids?: string[];
}

export interface McpTokenSignInResult {
  scope: McpScope;
  /** SNJS sync remains read-only even when the web client may apply edits. */
  readOnly: boolean;
  relay?: NoteRelay;
  user: { uuid: string; email: string };
}

interface AuthenticateResponse {
  session: {
    access_token: string;
    refresh_token: string;
    access_expiration: number;
    refresh_expiration: number;
    readonly_access?: boolean;
  };
  key_params: Record<string, unknown>;
  user: { uuid: string; email: string };
  mcp_scope: Pick<McpScope, "access" | "tagUuids"> & {
    relayTokenUuid?: string;
    vaultUuid?: string;
    vaultSystemIdentifier?: string;
    sharedVaultUuid?: string;
    folderScoped?: boolean;
    expiresAt?: number | null;
  };
  mcp_key_material: {
    wrappedKeys: string;
    kdfSalt: string;
    kdfParams: string;
  } | null;
}

interface UnwrappedItemsKey {
  vault?: VaultScope;
  uuid: string;
  itemsKey: string;
  version: string;
}

/** SNJS restores its keychain and pending writes at launch, before token authentication. */
export function tokenDataDir(
  base: string,
  serverUrl: string,
  token: string,
): string {
  const id = createHash("sha256")
    .update(JSON.stringify([serverUrl, token]))
    .digest("hex");
  return join(base, "token-" + id);
}

/** Split `<tokenUuid>.<authSecret>.<wrapSecret>` into its parts. */
export function parseFullToken(fullToken: string): {
  tokenUuid: string;
  authSecret: string;
  wrapSecret: string;
  authToken: string;
} {
  const parts = fullToken.split(".");
  if (parts.length !== 3) {
    throw new Error(
      `Invalid MCP token format: expected <tokenUuid>.<authSecret>.<wrapSecret>, got ${parts.length} parts.`,
    );
  }
  const [tokenUuid, authSecret, wrapSecret] = parts;
  if (!tokenUuid || !authSecret || !wrapSecret) {
    throw new Error("Invalid MCP token: one or more segments are empty.");
  }
  return {
    tokenUuid,
    authSecret,
    wrapSecret,
    authToken: `${tokenUuid}.${authSecret}`,
  };
}

async function authenticate(
  serverUrl: string,
  authToken: string,
): Promise<AuthenticateResponse> {
  const url = `${serverUrl.replace(/\/$/, "")}/v1/mcp-tokens/authenticate`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ token: authToken }),
  });
  const body = (await res.json().catch(() => ({}))) as {
    data?: AuthenticateResponse;
    error?: { message?: string };
  };
  if (res.status !== 200) {
    const message =
      (body as any)?.data?.error?.message ??
      body?.error?.message ??
      `HTTP ${res.status}`;
    throw new Error(`MCP token authentication failed: ${message}`);
  }
  // The gateway wraps the auth server's HttpResponse `data` payload in a top-level
  // `data` envelope ({ meta, data: { session, key_params, ... } }).
  const data = body.data;
  if (!data || !data.session) {
    throw new Error("MCP token authentication returned no session.");
  }
  return data;
}

/**
 * Unwrap the account's items keys from the wrapped key material using the
 * wrap-half of the token. Mirrors wrapItemsKeys()/unwrapItemsKeys() in the web
 * client; any deviation makes decryption fail.
 */
export function unwrapItemsKeys(
  keyMaterial: { wrappedKeys: string; kdfSalt: string; kdfParams: string },
  wrapSecret: string,
  crypto: any,
): UnwrappedItemsKey[] {
  const grant = unwrapGrant(keyMaterial, wrapSecret, crypto);
  if (grant.folderUuids || grant.relayKey) {
    throw new Error(
      "Cannot discard MCP folder or delegated scope when unwrapping keys.",
    );
  }
  return grant.itemsKeys;
}

function nonBlank(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

export function assertUnexpired(expiresAt?: number): void {
  if (expiresAt === undefined) return;
  if (!Number.isSafeInteger(expiresAt))
    throw new Error("Invalid MCP token expiry.");
  if (Date.now() >= expiresAt) throw new Error("MCP token expired.");
}

export function unwrapGrant(
  keyMaterial: { wrappedKeys: string; kdfSalt: string; kdfParams: string },
  wrapSecret: string,
  crypto: any,
): {
  itemsKeys: UnwrappedItemsKey[];
  relayKey?: Buffer;
  tools?: string[];
  folderUuids?: string[];
} {
  const params = JSON.parse(keyMaterial.kdfParams) as {
    iterations: number;
    bytes: number;
    length: number;
  };
  const iterations = params.iterations ?? ITERATIONS;
  const bytes = params.bytes ?? MEMORY_BYTES;
  const length = params.length ?? KEY_LENGTH;

  const wrapKey: string = crypto.argon2(
    wrapSecret,
    keyMaterial.kdfSalt,
    iterations,
    bytes,
    length,
  );

  const envelope = JSON.parse(keyMaterial.wrappedKeys) as {
    nonce: string;
    ciphertext: string;
    vaultUuid?: string;
    vaultSystemIdentifier?: string;
    sharedVaultUuid?: string;
    folderScoped?: boolean;
    relay?: boolean;
  };
  const { nonce, ciphertext } = envelope;
  const plaintext: string | null = crypto.xchacha20Decrypt(
    ciphertext,
    nonce,
    wrapKey,
  );
  if (plaintext === null) {
    throw new Error(
      "Failed to decrypt wrapped items keys (bad wrap secret or corrupt material).",
    );
  }

  const payload = JSON.parse(plaintext);
  let folderUuids: string[] | undefined;
  const delegated = payload?.v === 3;
  if (!delegated && payload?.relayKey !== undefined)
    throw new Error("Invalid MCP relay grant version.");
  if (
    delegated &&
    ("folderItemsKeys" in payload || !Array.isArray(payload.tools))
  )
    throw new Error("Invalid MCP relay grant.");
  if (payload?.v === 2 || (delegated && "folderUuids" in payload)) {
    if (
      (!delegated && "itemsKeys" in payload) ||
      !Array.isArray(payload.folderUuids) ||
      !payload.folderUuids.length ||
      !payload.folderUuids.every(nonBlank)
    ) {
      throw new Error("Invalid MCP folder grant.");
    }
    folderUuids = payload.folderUuids;
  } else if (
    (!delegated && payload?.v !== 1) ||
    "folderUuids" in payload ||
    "folderItemsKeys" in payload
  ) {
    throw new Error("Invalid MCP grant version or scope.");
  }
  const itemsKeys: UnwrappedItemsKey[] =
    payload.v === 2 ? payload.folderItemsKeys : payload.itemsKeys;
  if (
    !Array.isArray(itemsKeys) ||
    !itemsKeys.length ||
    !itemsKeys.every(
      (key) =>
        nonBlank(key?.uuid) && nonBlank(key.itemsKey) && nonBlank(key.version),
    )
  ) {
    throw new Error("Missing or invalid MCP items keys.");
  }
  const vault = itemsKeys[0].vault;
  if (
    (envelope.relay !== undefined && envelope.relay !== delegated) ||
    (envelope.folderScoped === true && !folderUuids) ||
    (envelope.vaultUuid !== undefined && envelope.vaultUuid !== vault?.uuid) ||
    (envelope.vaultSystemIdentifier !== undefined &&
      envelope.vaultSystemIdentifier !== vault?.systemIdentifier) ||
    (envelope.sharedVaultUuid !== undefined &&
      envelope.sharedVaultUuid !== vault?.sharedVaultUuid) ||
    itemsKeys.some(
      (key) =>
        (key.vault === undefined) !== (vault === undefined) ||
        key.vault?.uuid !== vault?.uuid ||
        key.vault?.primaryKeyUuid !== vault?.primaryKeyUuid ||
        key.vault?.shared !== vault?.shared ||
        key.vault?.sharedVaultUuid !== vault?.sharedVaultUuid ||
        key.vault?.systemIdentifier !== vault?.systemIdentifier,
    ) ||
    (vault !== undefined &&
      (!nonBlank(vault?.uuid) ||
        !nonBlank(vault.systemIdentifier) ||
        typeof vault.shared !== "boolean" ||
        (vault.sharedVaultUuid !== undefined &&
          (!vault.shared || !nonBlank(vault.sharedVaultUuid))) ||
        (vault.primaryKeyUuid !== undefined &&
          (!nonBlank(vault.primaryKeyUuid) ||
            !itemsKeys.some((key) => key.uuid === vault.primaryKeyUuid))) ||
        new Set(itemsKeys.map((key) => key.uuid)).size !== itemsKeys.length))
  ) {
    throw new Error("Inconsistent vault scope in MCP key material.");
  }
  if (
    payload.tools !== undefined &&
    (!Array.isArray(payload.tools) || !payload.tools.every(nonBlank))
  ) {
    throw new Error("Invalid MCP tool grant.");
  }
  if (
    delegated &&
    ((!folderUuids && !vault?.shared) ||
      (vault?.shared && !vault.sharedVaultUuid))
  )
    throw new Error("MCP relay grants require a shared vault or folder scope.");
  return {
    itemsKeys,
    folderUuids,
    tools: payload.tools,
    ...(delegated && { relayKey: decodeRelayKey(payload.relayKey) }),
  };
}

/**
 * Inject the decrypted items keys into snjs as ItemsKey items. Once present in
 * the items store, ItemsEncryption resolves them by `items_key_id` and decrypts
 * incoming notes WITHOUT a root key. EncryptionService also observes ItemsKey
 * inserts and re-runs decryptErroredItemPayloads(), so any note that arrived
 * before the keys were injected is decrypted automatically.
 *
 * Only account keys use the first-key default. Vault writes require an
 * explicitly designated key. Injected keys are never dirty or re-uploaded.
 */
async function injectItemsKeys(
  app: any,
  itemsKeys: UnwrappedItemsKey[],
): Promise<void> {
  const payloads = itemsKeys.map(
    (key, index) =>
      new DecryptedPayload({
        uuid: key.uuid,
        content_type: key.vault
          ? ContentType.TYPES.KeySystemItemsKey
          : ContentType.TYPES.ItemsKey,
        key_system_identifier: key.vault?.systemIdentifier,
        content: {
          itemsKey: key.itemsKey,
          version: key.version,
          isDefault: key.vault
            ? key.uuid === key.vault.primaryKeyUuid
            : index === 0,
        },
        // Not dirty: these mirror the server's existing items keys; do not re-upload.
        dirty: false,
        ...PayloadTimestampDefaults(),
      }),
  );
  await app.mutator.emitItemsFromPayloads(
    payloads,
    PayloadEmitSource.LocalInserted,
  );
}

/**
 * Sign the headless app into the account using an MCP scoped token, without a
 * password or root key. Leaves the app authenticated, synced, and able to
 * decrypt notes.
 */
export async function signInWithMcpToken(
  app: any,
  serverUrl: string,
  fullToken: string,
  allowWrites?: boolean,
  notificationEvents?: NotificationEvents,
): Promise<McpTokenSignInResult> {
  notificationEvents?.clear();
  const { authToken, wrapSecret, tokenUuid } = parseFullToken(fullToken);

  // 1. Authenticate the token -> real session + wrapped key material.
  const auth = await authenticate(serverUrl, authToken);

  const scope = auth.mcp_scope;
  const expiresAt = scope?.expiresAt ?? undefined;
  if (
    !scope ||
    !["read", "write"].includes(scope.access) ||
    (scope.tagUuids !== undefined &&
      (!Array.isArray(scope.tagUuids) || !scope.tagUuids.every(nonBlank)))
  ) {
    throw new Error("Invalid MCP token scope.");
  }
  assertUnexpired(expiresAt);

  // 2. Unwrap the account's items keys with the wrap-half of the token.
  const crypto = new SNWebCrypto();
  await crypto.initialize();
  let grant: ReturnType<typeof unwrapGrant>;
  try {
    if (!auth.mcp_key_material) {
      throw new Error(
        "MCP authenticate returned no key material; cannot decrypt notes.",
      );
    }
    grant = unwrapGrant(auth.mcp_key_material, wrapSecret, crypto);
  } finally {
    crypto.deinit();
  }

  assertUnexpired(expiresAt);
  const vault = grant.itemsKeys[0].vault;
  if (grant.relayKey || scope.relayTokenUuid !== undefined) {
    if (
      !grant.relayKey ||
      !isUuid(tokenUuid) ||
      scope.relayTokenUuid !== tokenUuid ||
      scope.vaultUuid !== vault?.uuid ||
      scope.vaultSystemIdentifier !== vault?.systemIdentifier ||
      scope.sharedVaultUuid !== vault?.sharedVaultUuid ||
      (scope.folderScoped ?? false) !== !!grant.folderUuids ||
      scope.access !== "read" ||
      auth.session.readonly_access !== true
    )
      throw new Error("Invalid MCP relay token binding or sync access.");
  }
  if (grant.folderUuids && scope.expiresAt === undefined) {
    throw new Error("Missing MCP folder token expiry.");
  }
  // 3. Build a snjs Session from the raw session body and inject it. This is the
  //    same construction the normal sign-in path uses (SessionManager.createSession
  //    -> populateSession -> setSession). It authorizes all sync API calls.
  const accessTokenOrError = SessionToken.create(
    auth.session.access_token,
    auth.session.access_expiration,
  );
  const refreshTokenOrError = SessionToken.create(
    auth.session.refresh_token,
    auth.session.refresh_expiration,
  );
  if (accessTokenOrError.isFailed() || refreshTokenOrError.isFailed()) {
    throw new Error(
      "Could not construct session tokens from MCP authenticate response.",
    );
  }
  const primary =
    vault && grant.itemsKeys.find((key) => key.uuid === vault.primaryKeyUuid);
  const readOnly =
    allowWrites === false ||
    !!grant.relayKey ||
    auth.session.readonly_access === true ||
    scope.access === "read" ||
    !!grant.folderUuids ||
    // Shared payloads require the account signing key. Never strip the
    // shared-vault UUID or use an account key to make such an upload succeed.
    (!!vault &&
      (vault.shared ||
        !primary ||
        primary.version !== "004" ||
        !/^[0-9a-f]{64}$/i.test(primary.itemsKey)));
  const sessionOrError = Session.create(
    accessTokenOrError.getValue(),
    refreshTokenOrError.getValue(),
    readOnly,
  );
  if (sessionOrError.isFailed()) {
    throw new Error(
      "Could not construct session from MCP authenticate response.",
    );
  }
  const session = sessionOrError.getValue();
  // The pinned SNJS transfer filter checks this registry before decryption.
  // Admit only Folder so the generic item model retains its references.
  if (grant.folderUuids) ContentType.TYPES.Folder ??= "Folder";
  if (readOnly) {
    // The local bootstrap key stays dirty forever in download-only sessions.
    // Exclude it from the pinned sync engine's automatic upload retry queue.
    app.sync.itemsNeedingSync = () => [];
    // No account root/signing key is available to re-encrypt cached items.
    if (grant.relayKey) await app.enableEphemeralPersistencePolicy?.();
  }
  if (!readOnly && vault && primary) {
    Object.freeze(vault);
    installVaultWrites(app, vault, primary, () => assertUnexpired(expiresAt));
  }

  // Point the app at the host and remember the user, then set the session.
  await app.sessions.apiService.setHost(serverUrl);
  app.sessions.httpService.setHost(serverUrl);
  app.sessions.memoizeUser(auth.user);
  app.sessions.storage.setValue("user", auth.user);
  app.sessions.setSession(session, true);

  // The token bridge has NO root key, so it cannot decrypt the server's copies
  // of the account's items keys (they are root-key encrypted). When those arrive
  // during sync they would trigger snjs's KeyRecoveryService, which prompts for
  // the account password and dereferences account key params we never set
  // (crashing on `clientParams.identifier`). We inject the items keys ourselves
  // from the token, so recovery is neither needed nor possible — disable it by
  // detaching its observer. Leave service teardown to the application.
  try {
    const keyRecovery = app.dependencies?.get?.(
      Symbol.for("KeyRecoveryService"),
    );
    if (keyRecovery?.removeItemObserver) {
      keyRecovery.removeItemObserver();
      keyRecovery.removeItemObserver = () => {};
    }
  } catch {
    // If the symbol/service shape ever changes, fall through; the worst case is
    // a harmless recovery attempt that our no-op alert/challenge services reject.
  }

  // 4. Inject the decrypted items keys BEFORE the first sync. Then, when the
  //    server's root-key-encrypted copies of those same items keys arrive, snjs
  //    already has a decrypted copy with that UUID and treats the incoming
  //    (undecryptable) copy as "ignored" instead of overwriting ours. Incoming
  //    encrypted notes resolve their items key by `items_key_id` from the store
  //    and decrypt locally — no root key required.
  const { itemsKeys, tools } = grant;
  // Only an explicit encrypted account grant may collect account-wide events.
  // Check the server's restrictions independently of the unwrapped keys.
  if (
    tools?.includes("notifications.events") &&
    !grant.folderUuids &&
    !vault &&
    scope.tagUuids === undefined &&
    (scope.folderScoped === undefined || scope.folderScoped === false) &&
    scope.vaultUuid === undefined &&
    scope.vaultSystemIdentifier === undefined &&
    scope.sharedVaultUuid === undefined
  ) {
    notificationEvents?.observe(app.sync, auth.user.uuid);
  }
  await injectItemsKeys(app, itemsKeys);
  await app.sync.sync({ sourceDescription: "mcp-token-initial" });
  // The ItemsKey insert observer runs decryptErroredItemPayloads() asynchronously;
  // give it a tick to drain, then sync once more so anything still errored at
  // injection time is re-evaluated and the local store is consistent.
  await new Promise((resolve) => setTimeout(resolve, 50));
  await app.sync
    .sync({ sourceDescription: "mcp-token-post-inject" })
    .catch(() => {});

  assertUnexpired(expiresAt);
  return {
    scope: {
      access: readOnly ? "read" : scope.access,
      folderUuids: grant.folderUuids,
      expiresAt,
      tagUuids: auth.mcp_scope.tagUuids,
      vault: itemsKeys[0].vault,
      tools,
    },
    readOnly,
    user: auth.user,
    ...(allowWrites === true &&
      grant.relayKey && {
        relay: createNoteRelay(
          serverUrl,
          tokenUuid,
          grant.relayKey,
          () => app.sessions.getSession()?.accessToken?.value,
          expiresAt,
        ),
      }),
  };
}
