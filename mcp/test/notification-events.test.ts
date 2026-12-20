import { randomBytes, randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test, vi } from "vitest";

await import("../src/polyfill.js");
const { bootstrapHeadlessApp } = await import("../src/snjs/bootstrap.js");
const { SnjsBackedClient } = await import("../src/snjs/SnjsBackedClient.js");
const { NotificationEvents } =
  await import("../src/snjs/notificationEvents.js");
const { SNWebCrypto } = await import("@standardnotes/sncrypto-web");

const owner = randomUUID();
const serverUrl = "https://notes.invalid";
const tools = ["notifications.events"];
const type = "user_added_to_shared_vault";
const event = () => ({
  uuid: randomUUID(),
  user_uuid: owner,
  type,
  payload: "untrusted secret",
});
const opts = { baseUrl: serverUrl, allowWrites: false, allowedTools: tools };

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test("pinned SNJS emits notification hashes on initial and subsequent sync; teardown forgets them", async () => {
  const dataDir = await mkdtemp(join(tmpdir(), "mcp-events-"));
  const headless = await bootstrapHeadlessApp({
    serverUrl,
    dataDir,
    syncIntervalMs: 50,
  });
  try {
    const key = {
      uuid: randomUUID(),
      itemsKey: randomBytes(32).toString("hex"),
      version: "004",
    };
    vi.spyOn(SNWebCrypto.prototype, "argon2").mockReturnValueOnce("wrap");
    vi.spyOn(SNWebCrypto.prototype, "xchacha20Decrypt").mockReturnValueOnce(
      JSON.stringify({ v: 1, itemsKeys: [key], tools }),
    );
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(
          Response.json({
            data: {
              session: {
                access_token: "access",
                refresh_token: "refresh",
                access_expiration: Date.now() + 60_000,
                refresh_expiration: Date.now() + 120_000,
                readonly_access: true,
              },
              user: { uuid: owner },
              mcp_scope: { access: "read", expiresAt: null },
              mcp_key_material: {
                wrappedKeys: JSON.stringify({ nonce: "n", ciphertext: "c" }),
                kdfParams: "{}",
                kdfSalt: "salt",
              },
            },
          }),
        )
        .mockImplementation(async () =>
          Response.json({ data: { mismatches: [] } }),
        ),
    );
    const first = event(),
      second = event();
    let notifications = [first];
    vi.spyOn(headless.app.sessions.apiService, "sync").mockImplementation(
      async () => ({
        status: 200,
        data: {
          notifications: notifications.splice(0),
          retrieved_items: [],
          saved_items: [],
          conflicts: [],
          sync_token: randomUUID(),
        },
      }),
    );
    const login = await headless.signInWithToken(
      randomUUID() + ".auth.wrap",
      false,
    );
    const client = new SnjsBackedClient(headless, {
      ...opts,
      allowedTools: login.scope.tools,
    });
    // Scoped logins have an authenticated session but no account root key.
    expect(headless.app.hasAccount()).toBe(false);
    expect(headless.app.sessions.isSignedIn()).toBe(true);
    expect(headless.isSignedIn()).toBe(true);
    expect(client.accountStatus().signedIn).toBe(true);
    expect(headless.notificationEvents.snapshot()).toEqual([
      { uuid: first.uuid, type },
    ]);
    notifications = [second];
    headless.startSyncLoop();
    await vi.waitFor(() => {
      expect(headless.notificationEvents.snapshot()[0]?.uuid).toBe(second.uuid);
    });
    await expect(client.notificationEvents()).resolves.toEqual({
      events: [
        { uuid: second.uuid, type },
        { uuid: first.uuid, type },
      ],
    });
    vi.spyOn(headless.app.sessions, "isSignedIn").mockReturnValue(false);
    expect(client.accountStatus().signedIn).toBe(false);
  } finally {
    await headless.deinit();
    await rm(dataDir, { recursive: true, force: true });
  }
  expect(headless.isSignedIn()).toBe(false);
  expect(headless.notificationEvents.snapshot()).toEqual([]);
  expect(headless.notificationEvents.active).toBe(false);
}, 15000);

test("retains only the 100 latest unique, owner-matched events and projects validated IDs", () => {
  const events = new NotificationEvents();
  const remove = vi.fn();
  const addEventObserver = vi.fn(
    (_observer: (name: string, data: unknown) => void) => remove,
  );
  events.observe({ addEventObserver }, owner);
  const receive = addEventObserver.mock.calls[0][0];
  const batch = Array.from({ length: 105 }, event);
  const primaryIdentifier = randomUUID();
  batch[5].payload = JSON.stringify({
    type,
    primaryIdentifier,
    secondaryIdentifier: "secret",
    title: "secret",
  });
  receive("received-user-events", batch);
  receive("received-user-events", [
    batch[5],
    null,
    { ...event(), type: "unknown" },
    { ...event(), uuid: "invalid" },
    { ...event(), user_uuid: randomUUID() },
  ]);
  receive("other", [event()]);
  const rows = events.snapshot();
  expect(rows).toHaveLength(100);
  expect(rows[0]).toEqual({ uuid: batch[5].uuid, type, primaryIdentifier });
  expect(rows[1]).toEqual({ uuid: batch[104].uuid, type });
  expect(rows.at(-1)).toEqual({ uuid: batch[6].uuid, type });
  expect(JSON.stringify(rows)).not.toContain("secret");
  events.clear();
  expect(remove).toHaveBeenCalledOnce();
});

test.each([
  { allowedTools: undefined },
  { allowedTools: ["notifications.list"] },
  { allowedTools: [] },
  { allowedTagUuids: [] },
  { allowedTagUuids: [randomUUID()] },
  { allowedFolderUuids: [randomUUID()] },
  {
    vaultScope: {
      uuid: randomUUID(),
      systemIdentifier: randomUUID(),
      shared: false,
      name: "Private",
    },
  },
  { expiresAt: Date.now() - 1 },
])(
  "rejects missing grants, scoped and expired tokens before syncing %#",
  async (overrides) => {
    const sync = vi.fn();
    const client = new SnjsBackedClient(
      { sync, notificationEvents: { active: true } } as any,
      { ...opts, ...overrides },
    );
    await expect(client.notificationEvents()).rejects.toThrow(
      /grant|allow|expired/,
    );
    expect(sync).not.toHaveBeenCalled();
  },
);

test("email authentication cannot provide the token-only observer", async () => {
  const sync = vi.fn();
  const client = new SnjsBackedClient(
    { sync, notificationEvents: new NotificationEvents() } as any,
    opts,
  );
  await expect(client.notificationEvents()).rejects.toThrow("account-wide");
  expect(sync).not.toHaveBeenCalled();
});
