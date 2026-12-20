import { afterEach, expect, test, vi } from "vitest";
await import("../src/polyfill.js");
const { SnjsBackedClient } = await import("../src/snjs/SnjsBackedClient.js");
const { signInWithMcpToken, unwrapGrant } =
  await import("../src/snjs/tokenAuth.js");
const keys = [{ uuid: "key", itemsKey: "secret", version: "004" }];
const v2 = {
  v: 2,
  folderItemsKeys: keys,
  folderUuids: ["a", "b"],
  tools: ["notes.read"],
};
const material = {
  wrappedKeys: '{"nonce":"n","ciphertext":"c"}',
  kdfParams: "{}",
  kdfSalt: "salt",
};
vi.mock("@standardnotes/sncrypto-web", () => ({
  SNWebCrypto: class {
    async initialize() {}
    deinit() {}
    argon2() {
      return "key";
    }
    xchacha20Decrypt() {
      return JSON.stringify(v2);
    }
  },
}));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test("only unambiguous grants unwrap, with v1 compatibility", () => {
  const unwrap = (data: unknown) =>
    unwrapGrant(material, "wrap", {
      argon2: () => "",
      xchacha20Decrypt: () => JSON.stringify(data),
    });
  expect(unwrap({ v: 1, itemsKeys: keys }).itemsKeys).toEqual(keys);
  expect(unwrap(v2)).toEqual({
    itemsKeys: keys,
    tools: v2.tools,
    folderUuids: v2.folderUuids,
  });
  for (const invalid of [
    { ...v2, v: 3 },
    { ...v2, itemsKeys: keys },
    { ...v2, v: 1, itemsKeys: keys },
    { ...v2, folderItemsKeys: [] },
    { ...v2, tools: [1] },
    ...[undefined, [], [" "], [null], "a"].map((folderUuids) => ({
      ...v2,
      folderUuids,
    })),
  ]) {
    expect(() => unwrap(invalid)).toThrow();
  }
});

test("sign-in binds encrypted folders, tools, read-only session and server expiry", async () => {
  const now = Date.now();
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
  };
  const login = (expiresAt: unknown) => {
    vi.stubGlobal("fetch", async () => ({
      status: 200,
      json: async () => ({
        data: {
          session: {
            access_token: "access",
            refresh_token: "refresh",
            access_expiration: now + 60000,
            refresh_expiration: now + 120000,
          },
          user: { uuid: "u" },
          mcp_key_material: material,
          mcp_scope: { access: "write", expiresAt },
        },
      }),
    }));
    return signInWithMcpToken(app, "https://localhost", "id.auth.wrap");
  };
  for (const invalid of [now, "tomorrow", undefined])
    await expect(login(invalid)).rejects.toThrow(/expir/);
  expect(app.sessions.setSession).not.toHaveBeenCalled();
  await expect(login(now + 60000)).resolves.toMatchObject({
    readOnly: true,
    scope: {
      access: "read",
      folderUuids: v2.folderUuids,
      tools: v2.tools,
      expiresAt: now + 60000,
    },
  });
  await expect(login(null)).resolves.toMatchObject({ readOnly: true });
});

function fixture(options = {}) {
  const ref = (uuid: string, content_type = "Note") => ({ uuid, content_type });
  const folders: any = {
    a: {
      uuid: "a",
      references: [
        ref("one"),
        ref("child", "Folder"),
        ref("wrongTag"),
        ref("otherVault"),
      ],
    },
    b: { uuid: "b", references: [ref("two"), ref("one")] },
    child: { uuid: "child", references: [ref("hidden")] },
  };
  for (const folder of Object.values(folders))
    Object.assign(folder as object, {
      content_type: "Folder",
      key_system_identifier: "sys",
    });
  const notes = ["one", "two", "hidden", "wrongTag", "otherVault"].map(
    (uuid) => ({
      uuid,
      title: uuid,
      text: uuid,
      created_at: new Date(),
      updated_at: new Date(),
      references: [ref("hidden")],
      key_system_identifier: uuid === "otherVault" ? "else" : "sys",
    }),
  );
  const tags = ["linked", "secret"].map((uuid) => ({
    uuid,
    title: uuid,
    key_system_identifier: "sys",
  }));
  const vaults = ["shown", "secret"].map((uuid) => ({ uuid, name: uuid }));
  const sync = vi.fn(async () => {});
  const items = {
    findItem: (id: string) => folders[id],
    getDisplayableNotes: () => notes,
    getDisplayableTags: () => tags,
    getSortedTagsForItem: ({ uuid }: any) =>
      uuid === "wrongTag" ? [] : [tags[Number(uuid === "hidden")]],
  };
  const app = {
    items,
    vaults: {
      getVaults: () => vaults,
      getItemVault: ({ uuid }: any) => vaults[Number(uuid === "hidden")],
    },
  };
  const client = new SnjsBackedClient(
    { app, sync, isSignedIn: () => true } as any,
    {
      allowWrites: true,
      baseUrl: "http://localhost",
      allowedFolderUuids: ["a", "b"],
      ...options,
    },
  );
  return { client, folders, sync };
}

test("direct union intersects tags and key system before counts, pagination, links and reads", async () => {
  const { client, folders } = fixture({
    allowedTagUuids: ["linked", "secret"],
    vaultScope: {
      uuid: "v",
      name: "vault",
      systemIdentifier: "sys",
      shared: false,
    },
  });
  expect(client.accountStatus()).toMatchObject({
    writes: false,
    noteCount: 2,
    tagCount: 1,
    vaultCount: 1,
  });
  expect(JSON.stringify(client.accountStatus())).not.toContain("secret");
  expect((await client.listNotes(2)).cursor).toBeUndefined();
  expect(
    (await client.filterNotes({ limit: 10 })).notes.map((n) => n.uuid).sort(),
  ).toEqual(["one", "two"]);
  expect((await client.searchNotes("hidden", 10)).hits).toEqual([]);
  expect(client.noteLinks("one", "outgoing", 10).total).toBe(0);
  for (const id of ["hidden", "wrongTag", "otherVault"]) {
    await expect(client.readNote(id)).rejects.toThrow("not found");
    expect(() => client.noteMetadata(id)).toThrow("not found");
    await expect(client.readRange(id, 0, 1)).rejects.toThrow("not found");
  }
  folders.a.deleted = true;
  folders.b.content_type = "Tag";
  expect(client.accountStatus()).toMatchObject({
    noteCount: 0,
    tagCount: 0,
    vaultCount: 0,
  });
});

test("folder-only scope hides unrelated metadata and refuses writes and export", async () => {
  const { client, folders, sync } = fixture();
  expect((await client.listTags()).map((t) => t.uuid)).toEqual(["linked"]);
  expect((await client.searchTags("secret", 10)).total).toBe(0);
  expect((await client.listVaults()).map((v) => v.uuid)).toEqual(["shown"]);
  await expect(client.deleteNote("one")).rejects.toThrow("Writes are disabled");
  await expect(
    client.createEncryptedExport({ outputPath: "x", overwrite: false }),
  ).rejects.toThrow("folder-scoped");
  sync.mockImplementationOnce(async () => {
    delete folders.a;
    delete folders.b;
  });
  await client.refreshFolderScope();
  await expect(client.readNote("one")).rejects.toThrow("not found");
  expect(
    fixture({ allowedFolderUuids: [] }).client.accountStatus().noteCount,
  ).toBe(0);
});

test("expiry during sync blocks results and all subsequent warm reads", async () => {
  const clock = vi.spyOn(Date, "now").mockReturnValue(100);
  const { client, sync } = fixture({ expiresAt: 101 });
  expect((await client.readNote("one")).title).toBe("one");
  sync.mockImplementationOnce(async () => {
    clock.mockReturnValue(101);
  });
  await expect(client.listNotes(10)).rejects.toThrow("expired");
  expect(() => client.accountStatus()).toThrow("expired");
  await expect(client.readNote("one")).rejects.toThrow("expired");
  await expect(client.listTags()).rejects.toThrow("expired");
  expect(sync).toHaveBeenCalledTimes(2);
});
