import { randomBytes, randomUUID, webcrypto } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test, vi } from "vitest";

await import("../src/polyfill.js");
const { bootstrapHeadlessApp } = await import("../src/snjs/bootstrap.js");
const { SnjsBackedClient } = await import("../src/snjs/SnjsBackedClient.js");
const { signInWithMcpToken } = await import("../src/snjs/tokenAuth.js");
const { createNoteRelay } = await import("../src/snjs/noteRelay.js");
const { SNWebCrypto } = await import("@standardnotes/sncrypto-web");
const { default: snjs } = await import("@standardnotes/snjs");

const serverUrl = "https://notes.invalid";
const tokenUuid = randomUUID();
const token = tokenUuid + ".auth.wrap";
const secret = randomBytes(32);
const folder = randomUUID();
const uuid = randomUUID();
const key = {
  uuid: randomUUID(),
  itemsKey: randomBytes(32).toString("hex"),
  version: "004",
};
const grant = {
  v: 3,
  itemsKeys: [key],
  relayKey: secret.toString("base64"),
  folderUuids: [folder],
  tools: ["notes.update"],
};
const material = {
  wrappedKeys: JSON.stringify({
    nonce: "n",
    ciphertext: "c",
    relay: true,
    folderScoped: true,
  }),
  kdfParams: "{}",
  kdfSalt: "salt",
};
const access = {
  access: "read",
  relayTokenUuid: tokenUuid,
  folderScoped: true,
  expiresAt: null,
};
function auth(
  payload: unknown = grant,
  scope: unknown = access,
  readonly = true,
  keys = material,
) {
  vi.spyOn(SNWebCrypto.prototype, "argon2").mockReturnValueOnce("wrap");
  vi.spyOn(SNWebCrypto.prototype, "xchacha20Decrypt").mockReturnValueOnce(
    JSON.stringify(payload),
  );
  return Response.json({
    data: {
      session: {
        access_token: "access",
        refresh_token: "refresh",
        access_expiration: Date.now() + 60_000,
        refresh_expiration: Date.now() + 120_000,
        readonly_access: readonly,
      },
      user: { uuid: randomUUID() },
      mcp_key_material: keys,
      mcp_scope: scope,
    },
  });
}
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

async function open(ciphertext: string) {
  const data = Buffer.from(ciphertext, "base64");
  expect(data.toString("base64")).toBe(ciphertext);
  const aes = await webcrypto.subtle.importKey(
    "raw",
    secret,
    "AES-GCM",
    false,
    ["decrypt"],
  );
  const decoded = await webcrypto.subtle.decrypt(
    { name: "AES-GCM", iv: data.subarray(0, 12) },
    aes,
    data.subarray(12),
  );
  return JSON.parse(new TextDecoder().decode(decoded));
}

test("pinned SNJS sync loads encrypted unknown Folder references and delegates only visible notes", async () => {
  const dataDir = await mkdtemp(join(tmpdir(), "mcp-relay-"));
  const headless = await bootstrapHeadlessApp({
    serverUrl,
    dataDir,
    syncIntervalMs: 0,
  });
  const { app } = headless;
  const outside = randomUUID();
  const references = [{ content_type: "Note", uuid }];
  const base = {
    title: "Personal",
    text: "secret text",
    pinned: false,
    archived: false,
  };
  let applied = false;
  let initial = true;
  let edit: any;
  try {
    const sync = vi
      .spyOn(app.sessions.apiService, "sync")
      .mockImplementation(async () => {
        const incoming = initial
          ? [
              {
                uuid: folder,
                content_type: "Folder",
                content: { title: "folder", references },
              },
              {
                uuid: outside,
                content_type: "Note",
                content: { title: "outside", references: [] },
              },
              {
                uuid,
                content_type: "Note",
                content: { ...base, references: [] },
              },
            ]
          : applied
            ? [
                {
                  uuid,
                  content_type: "Note",
                  content: { ...base, text: "new text", references: [] },
                },
              ]
            : [];
        initial = false;
        const items = incoming.map(
          (raw) =>
            new snjs.DecryptedPayload({
              ...snjs.PayloadTimestampDefaults(),
              ...raw,
              dirty: false,
            }),
        );
        const encrypted = await app.encryption.encryptSplit({
          usesItemsKey: { items, key: app.items.findItem(key.uuid) },
        });
        const retrieved_items = encrypted.map((item: any) => ({
          ...snjs.CreateEncryptedServerSyncPushPayload(item),
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          updated_at_timestamp: Date.now() * 1000,
        }));
        return {
          status: 200,
          data: {
            retrieved_items,
            saved_items: [],
            conflicts: [],
            sync_token: randomUUID(),
          },
        };
      });
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(auth())
      .mockImplementation(async (url, init) => {
        if (
          url instanceof Request &&
          url.url === serverUrl + "/v1/items/check-integrity"
        )
          return Response.json({ data: { mismatches: [] } });
        expect(url).toBe(serverUrl + "/v1/mcp-tokens/relay");
        expect(init.headers.Authorization).toBe("Bearer access");
        expect(init.redirect).toBe("error");
        const body = JSON.parse(init.body);
        if (body.action === "submit") {
          expect(Object.keys(body).sort()).toEqual([
            "action",
            "ciphertext",
            "id",
          ]);
          edit = await open(body.ciphertext);
          expect(edit).toEqual({
            id: body.id,
            issuedAt: expect.any(Number),
            tokenUuid,
            tool: "notes.update",
            changeTitle: "Edit",
            uuid,
            base,
            patch: { text: "new text" },
          });
          return Response.json({ data: { status: "pending" } });
        }
        expect(body).toEqual({ action: "status", id: edit.id });
        applied = true;
        return Response.json({ status: "applied", noteUuid: uuid });
      });
    vi.stubGlobal("fetch", fetchMock);
    const login = await headless.signInWithToken(token, true);
    expect(login.readOnly).toBe(true);
    expect(login.scope.access).toBe("read");
    expect(app.sessions.isCurrentSessionReadOnly()).toBe(true);
    expect(login.relay).toBeTypeOf("function");
    expect(app.items.findItem(folder)?.references).toEqual(references);
    expect(app.items.findItem(outside)?.title).toBe("outside");
    const change = vi.spyOn(app.mutator, "changeItem");
    const client = new SnjsBackedClient(headless, {
      baseUrl: serverUrl,
      allowWrites: true,
      relay: login.relay,
      allowedFolderUuids: login.scope.folderUuids,
      allowedTools: login.scope.tools,
    });
    await expect(client.updateNote(outside, { title: "no" })).rejects.toThrow(
      "not found",
    );
    await expect(
      client.updateNote(uuid, { body: "new text", changeTitle: "Edit" }),
    ).resolves.toMatchObject({ uuid });
    expect(app.items.findItem(uuid).text).toBe("new text");
    expect(change).not.toHaveBeenCalled();
    expect(
      fetchMock.mock.calls.filter(([url]) => typeof url === "string"),
    ).toHaveLength(3);
    for (const [uploads] of sync.mock.calls) expect(uploads).toEqual([]);
  } finally {
    await headless.deinit();
    await rm(dataDir, { recursive: true, force: true });
  }
}, 15000);

test.each([
  [grant, { ...access, relayTokenUuid: randomUUID() }, true],
  [grant, { ...access, relayTokenUuid: undefined }, true],
  [grant, { ...access, access: "write" }, true],
  [grant, { ...access, folderScoped: false }, true],
  [grant, access, false],
  [{ ...grant, v: 1 }, access, true],
  [{ ...grant, relayKey: randomBytes(31).toString("base64") }, access, true],
] as const)(
  "rejects invalid relay binding before session injection %#",
  async (payload, scope, readonly) => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(auth(payload, scope, readonly)),
    );
    await expect(
      signInWithMcpToken({}, serverUrl, token, true),
    ).rejects.toThrow(/relay/);
  },
);

test.each([true, false])(
  "shared vault without primary stays read-only and delegates only with explicit opt-in %s",
  async (enabled) => {
    const vault = {
      uuid: randomUUID(),
      systemIdentifier: randomUUID(),
      sharedVaultUuid: randomUUID(),
      shared: true,
    };
    const resource = {
      vaultUuid: vault.uuid,
      vaultSystemIdentifier: vault.systemIdentifier,
      sharedVaultUuid: vault.sharedVaultUuid,
    };
    const keys = {
      ...material,
      wrappedKeys: JSON.stringify({
        nonce: "n",
        ciphertext: "c",
        relay: true,
        ...resource,
      }),
    };
    const payload = {
      ...grant,
      folderUuids: undefined,
      itemsKeys: [{ ...key, vault }],
      tools: ["notes.create", "notes.update", "notes.delete"],
    };
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(
          auth(
            payload,
            { ...access, folderScoped: undefined, ...resource },
            true,
            keys,
          ),
        ),
    );
    const app = {
      sessions: {
        apiService: { setHost: vi.fn() },
        httpService: { setHost: vi.fn() },
        memoizeUser: vi.fn(),
        storage: { setValue: vi.fn() },
        setSession: vi.fn(),
      },
      mutator: { emitItemsFromPayloads: vi.fn() },
      sync: { sync: vi.fn(async () => {}) },
      items: {
        getDisplayableNotes: () => [
          {
            uuid,
            title: "Added",
            key_system_identifier: vault.systemIdentifier,
            shared_vault_uuid: vault.sharedVaultUuid,
          },
          {
            uuid: folder,
            key_system_identifier: vault.systemIdentifier,
            shared_vault_uuid: randomUUID(),
          },
        ],
      },
    };
    const login = await signInWithMcpToken(app, serverUrl, token, enabled);
    expect(login.readOnly).toBe(true);
    expect(!!login.relay).toBe(enabled);
    expect(JSON.stringify(login.scope)).not.toContain(grant.relayKey);
    const relay = vi.fn().mockResolvedValue(uuid);
    const client = new SnjsBackedClient({ app, sync: vi.fn() } as any, {
      allowWrites: true,
      baseUrl: serverUrl,
      vaultScope: login.scope.vault,
      allowedTools: login.scope.tools,
      relay: login.relay && relay,
    });
    expect(client.allowWrites).toBe(enabled);
    if (!enabled) return;
    await expect(client.updateNote(folder, { title: "no" })).rejects.toThrow(
      "not found",
    );
    await expect(client.deleteNote(uuid)).rejects.toThrow("Unavailable");
    const input = {
      title: "Added",
      body: "body",
      tags: [],
      changeTitle: "Add",
    };
    await expect(
      client.createNote({ ...input, tags: ["tag"] }),
    ).rejects.toThrow("without tags");
    await expect(client.createNote(input)).resolves.toEqual({
      uuid,
      title: "Added",
    });
    expect(relay).toHaveBeenCalledExactlyOnceWith({
      tool: "notes.create",
      changeTitle: "Add",
      patch: { title: "Added", text: "body" },
    });
  },
);

test.each(["expired", "rejected", "pending", "invalid", "applied"])(
  "relay handles %s safely",
  async (status) => {
    vi.useFakeTimers();
    const post = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ status: "pending" }))
      .mockImplementation(async () =>
        Response.json({ status, noteUuid: randomUUID() }),
      );
    vi.stubGlobal("fetch", post);
    const relay = createNoteRelay(
      serverUrl,
      tokenUuid,
      secret,
      () => "session",
    );
    const pending = relay({
      tool: "notes.pin",
      changeTitle: "Pin",
      uuid,
      base: { title: "", text: "", pinned: false, archived: false },
      patch: { pinned: true },
    });
    const check = expect(pending).rejects.toThrow(
      status === "pending"
        ? /45 seconds.*online/
        : status === "applied"
          ? /invalid note UUID/
          : new RegExp(status, "i"),
    );
    await vi.advanceTimersByTimeAsync(45000);
    await check;
    expect(post).toHaveBeenCalledTimes(status === "pending" ? 45 : 2);
  },
);
