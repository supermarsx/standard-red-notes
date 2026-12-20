import { randomUUID, randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, vi } from "vitest";

await import("../src/polyfill.js");
const { bootstrapHeadlessApp } = await import("../src/snjs/bootstrap.js");
const { SnjsBackedClient } = await import("../src/snjs/SnjsBackedClient.js");
const { signInWithMcpToken, unwrapGrant, tokenDataDir } =
  await import("../src/snjs/tokenAuth.js");
const { SNWebCrypto } = await import("@standardnotes/sncrypto-web");
const { default: snjs } = await import("@standardnotes/snjs");

const serverUrl = "http://localhost:9999";

test("isolates pending writes and keychains by token and server before launch", () => {
  const dir = tokenDataDir("cache", serverUrl, "private-token");
  expect(dir).not.toContain("private-token");
  expect(dir).not.toBe("cache");
  expect(dir).toBe(tokenDataDir("cache", serverUrl, "private-token"));
  expect(dir).not.toBe(tokenDataDir("cache", serverUrl, "another"));
  expect(dir).not.toBe(
    tokenDataDir("cache", "https://other.invalid", "private-token"),
  );
});

const material = {
  wrappedKeys: '{"nonce":"n","ciphertext":"c"}',
  kdfParams: "{}",
  kdfSalt: "salt",
};
function mockLogin(grant: unknown, access = "write", readonly = false) {
  vi.spyOn(SNWebCrypto.prototype, "argon2").mockReturnValueOnce("wrap");
  vi.spyOn(SNWebCrypto.prototype, "xchacha20Decrypt").mockReturnValueOnce(
    JSON.stringify(grant),
  );
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValueOnce(
      Response.json({
        data: {
          session: {
            access_token: "access",
            refresh_token: "refresh",
            access_expiration: Date.now() + 60_000,
            refresh_expiration: Date.now() + 120_000,
            readonly_access: readonly,
          },
          user: { uuid: randomUUID() },
          mcp_key_material: material,
          mcp_scope: { access, expiresAt: null },
        },
      }),
    ),
  );
}

test.each([
  "shared",
  "folder",
  "legacy",
  "read",
  "session",
  "disabled",
  "unsupported",
])("keeps %s grants read-only", async (mode) => {
  const uuid = randomUUID();
  const vault = {
    uuid: randomUUID(),
    systemIdentifier: randomUUID(),
    name: "Scoped",
    shared: mode === "shared",
    sharedVaultUuid: mode === "shared" ? randomUUID() : undefined,
    primaryKeyUuid: mode === "legacy" ? undefined : uuid,
  };
  const itemsKeys = [
    {
      uuid,
      itemsKey: randomBytes(32).toString("hex"),
      version: mode === "unsupported" ? "003" : "004",
      vault,
    },
  ];
  const app = {
    sessions: {
      apiService: { setHost: vi.fn() },
      httpService: { setHost: vi.fn() },
      memoizeUser: vi.fn(),
      storage: { setValue: vi.fn() },
      setSession: vi.fn(),
    },
    mutator: { emitItemsFromPayloads: vi.fn(), createItem: vi.fn() },
    sync: { sync: vi.fn(async () => {}) },
  };
  try {
    mockLogin(
      mode === "folder"
        ? { v: 2, folderItemsKeys: itemsKeys, folderUuids: [randomUUID()] }
        : { v: 1, itemsKeys },
      mode === "read" ? "read" : "write",
      mode === "session",
    );
    const login = await signInWithMcpToken(
      app,
      serverUrl,
      "id.auth.wrap",
      mode !== "disabled",
    );
    expect(login.readOnly).toBe(true);
    expect(login.scope.access).toBe("read");
    const client = new SnjsBackedClient({ app } as any, {
      allowWrites: !login.readOnly,
      baseUrl: serverUrl,
      vaultScope: login.scope.vault,
      allowedFolderUuids: login.scope.folderUuids,
    });
    await expect(
      client.createNote({ title: "x", body: "x", tags: [] }),
    ).rejects.toThrow("disabled");
    expect(app.mutator.createItem).not.toHaveBeenCalled();
  } finally {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  }
});

test("rejects ambiguous key sets and mismatched public and encrypted scope", () => {
  const vault = {
    uuid: "vault",
    systemIdentifier: "system",
    name: "Team",
    shared: false,
    primaryKeyUuid: "primary",
  };
  const key = { uuid: "primary", itemsKey: "secret", version: "004", vault };
  const unwrap = (itemsKeys: unknown[], extra = {}) =>
    unwrapGrant(
      {
        ...material,
        wrappedKeys: JSON.stringify({
          ...JSON.parse(material.wrappedKeys),
          ...extra,
        }),
      },
      "wrap",
      {
        argon2: () => "",
        xchacha20Decrypt: () => JSON.stringify({ v: 1, itemsKeys }),
      },
    );
  expect(() => unwrap([key, key])).toThrow();
  expect(() => unwrap([{ ...key, uuid: "missing" }])).toThrow();
  expect(() =>
    unwrap([
      key,
      { ...key, uuid: "old", vault: { ...vault, primaryKeyUuid: "old" } },
    ]),
  ).toThrow();
  expect(() => unwrap([key], { vaultSystemIdentifier: "other" })).toThrow();
  expect(() =>
    unwrap([{ ...key, vault: undefined }], { vaultUuid: "vault" }),
  ).toThrow();
});

test("SNJS encrypts notes directly in the granted private vault", async () => {
  const dataDir = await mkdtemp(join(tmpdir(), "mcp-vault-"));
  const headless = await bootstrapHeadlessApp({
    serverUrl,
    dataDir,
    syncIntervalMs: 0,
  });
  const { app } = headless;
  const vault = {
    uuid: randomUUID(),
    name: "Team",
    systemIdentifier: randomUUID(),
    shared: false,
    primaryKeyUuid: randomUUID(),
  };
  const key = {
    uuid: vault.primaryKeyUuid,
    itemsKey: randomBytes(32).toString("hex"),
    version: "004",
    vault,
  };
  try {
    const old = {
      ...key,
      uuid: randomUUID(),
      itemsKey: randomBytes(32).toString("hex"),
    };
    mockLogin({ v: 1, itemsKeys: [old, key] });
    vi.spyOn(app.sync, "sync").mockResolvedValue(undefined);
    const login = await headless.signInWithToken("id.auth.wrap", true);
    expect(login.readOnly).toBe(false);
    const scope = login.scope.vault!;
    const uploads: any[] = [];
    headless.sync = async () => {
      const dirty = app.items
        .getDirtyItems()
        .map((item: any) => item.payloadRepresentation());
      uploads.push(...(await app.sync.payloadsByPreparingForServer(dirty)));
      // Simulate the server acknowledging these encrypted uploads. Leaving
      // the items dirty is an unconfirmed write, not a successful sync.
      await app.mutator.emitItemsFromPayloads(
        dirty.map(
          (item: any) =>
            new snjs.DecryptedPayload({ ...item.ejected(), dirty: false }),
        ),
        snjs.PayloadEmitSource.RemoteSaved,
      );
    };
    const client = new SnjsBackedClient(headless, {
      allowWrites: true,
      baseUrl: serverUrl,
      vaultScope: scope,
    });
    const input = { title: "Test", body: "private-vault-body", tags: [] };
    const { uuid } = await client.createNote(input);
    await client.updateNote(uuid, { body: "edited-vault-body" });
    await client.setNoteProperty(uuid, "rename", {
      tool: "notes.rename",
      title: "Renamed",
    });
    await client.setNoteProperty(uuid, "archive", {
      tool: "notes.archive",
      value: true,
    });
    await client.setNoteProperty(uuid, "pin", {
      tool: "notes.pin",
      value: true,
    });
    expect(uploads.length).toBeGreaterThanOrEqual(3);
    for (const upload of uploads) {
      expect(upload).toMatchObject({
        uuid,
        items_key_id: key.uuid,
        key_system_identifier: scope.systemIdentifier,
        shared_vault_uuid: undefined,
        content: expect.stringMatching(/^004:/),
      });
      expect(JSON.stringify(upload)).not.toContain("vault-body");
    }
    const decrypted = await app.encryption.decryptSplitSingle({
      usesItemsKeyWithKeyLookup: {
        items: [new snjs.EncryptedPayload(uploads.at(-1))],
      },
    });
    expect(decrypted.content.text).toBe("edited-vault-body");
    expect(decrypted.content.title).toBe("Renamed");
    expect(decrypted.content.appData[snjs.DefaultAppDomain].archived).toBe(
      true,
    );
    expect(decrypted.content.appData[snjs.DefaultAppDomain].pinned).toBe(true);
    const original = app.items.findItem(uuid).payloadRepresentation();
    for (const override of [
      { deleted: true },
      { content_type: "Tag" },
      { key_system_identifier: undefined },
      { shared_vault_uuid: randomUUID() },
    ]) {
      await expect(
        app.sync.payloadsByPreparingForServer([
          original,
          { ...original, ...override },
        ]),
      ).rejects.toThrow();
    }
    await expect(
      client.createNote({ ...input, vault: "outside" }),
    ).rejects.toThrow();
    await expect(
      client.createNote({ ...input, tags: ["outside"] }),
    ).rejects.toThrow();
    await expect(client.updateNote(uuid, { tags: [] })).rejects.toThrow();
    await expect(client.deleteNote(uuid)).rejects.toThrow();
    await expect(
      client.applyTags(uuid, { add: [], remove: [] }),
    ).rejects.toThrow();
    await expect(client.createVault("other")).rejects.toThrow();
    await expect(
      client.attachFile({
        noteUuid: uuid,
        path: "other",
        mimeType: "text/plain",
      }),
    ).rejects.toThrow();
    const outside = await app.mutator.createItem(
      snjs.ContentType.TYPES.Note,
      { title: "outside", text: "outside", references: [] },
      false,
    );
    await expect(
      client.updateNote(outside.uuid, { title: "changed" }),
    ).rejects.toThrow("not found");
    expect(app.items.findItem(outside.uuid).title).toBe("outside");
    const restricted = new SnjsBackedClient(headless, {
      allowWrites: true,
      baseUrl: serverUrl,
      vaultScope: scope,
      allowedTools: ["notes.read"],
    });
    await expect(
      restricted.updateNote(uuid, { title: "changed" }),
    ).rejects.toThrow("does not allow");
    const superNote = await client.createNote({
      ...input,
      vault: scope.uuid,
      superNote: true,
    });
    const currentSuper = () => app.items.findItem(superNote.uuid);
    const stamp = { epoch: "old", v: 1 };
    const stampBody = () =>
      app.mutator.changeItem(currentSuper(), (mutator: any) => {
        mutator.setAppDataItem("collaborationRevision", stamp);
      });
    await stampBody();
    await client.updateNote(superNote.uuid, { title: "Title only" });
    expect(currentSuper().getAppDomainValue("collaborationRevision")).toEqual(
      stamp,
    );
    const inspection = await client.sheetOperation("spreadsheet.inspect", {
      uuid: superNote.uuid,
    });
    await client.sheetOperation("spreadsheet.create", {
      uuid: superNote.uuid,
      revision: inspection.revision,
      sheetId: "demo",
      columns: ["A"],
      values: [["test"]],
      changeTitle: "Add sheet",
    });
    expect(app.items.findItem(superNote.uuid).text).toContain("demo");
    expect(
      currentSuper().getAppDomainValue("collaborationRevision"),
    ).toBeUndefined();
    await stampBody();
    await client.updateNote(superNote.uuid, {
      body: currentSuper().text.replace("test", "edited"),
    });
    expect(
      currentSuper().getAppDomainValue("collaborationRevision"),
    ).toBeUndefined();
    const [entry] = currentSuper().getAppDomainValue("mcpChanges:v1");
    expect(
      Math.abs(
        currentSuper().userModifiedDate.getTime() - Date.parse(entry.createdAt),
      ),
    ).toBeLessThan(2000);
    await app.mutator.changeItem(
      app.items.findItem(superNote.uuid),
      (mutator: any) => {
        mutator.locked = true;
      },
    );
    await expect(
      client.updateNote(superNote.uuid, { body: "overwrite" }),
    ).rejects.toThrow("locked");
    expect(app.items.findItem(superNote.uuid).text).toContain("demo");
    const prepare = app.sync.payloadsByPreparingForServer;
    app.sync.payloadsByPreparingForServer = vi.fn();
    await expect(client.createNote(input)).rejects.toThrow("adapter");
    expect(app.sync.payloadsByPreparingForServer).not.toHaveBeenCalled();
    app.sync.payloadsByPreparingForServer = prepare;
    vi.spyOn(app.encryption, "encryptSplit").mockResolvedValueOnce([
      { ...uploads[0], items_key_id: old.uuid },
    ]);
    await expect(
      app.sync.payloadsByPreparingForServer([original]),
    ).rejects.toThrow("Invalid encrypted");
    const lookup = app.items.findItem.bind(app.items);
    vi.spyOn(app.items, "findItem").mockImplementation((id) =>
      id === key.uuid ? undefined : lookup(id),
    );
    await expect(client.updateNote(uuid, { body: "fallback" })).rejects.toThrow(
      /key/,
    );
    await expect(
      app.sync.payloadsByPreparingForServer([original]),
    ).rejects.toThrow(/key/);
    expect(lookup(uuid).text).toBe("edited-vault-body");
  } finally {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    await headless.deinit();
    await rm(dataDir, { recursive: true, force: true });
  }
});
