import { randomUUID } from "node:crypto";
import { expect, test, vi } from "vitest";
await import("../src/polyfill.js");
const { SnjsBackedClient } = await import("../src/snjs/SnjsBackedClient.js");

function note(title: string, attributes: Record<string, unknown> = {}) {
  return {
    uuid: randomUUID(),
    title,
    text: "",
    noteType: "plain-text",
    getAppDomainValue: (key: string) => key === "isTemplate",
    ...attributes,
  };
}

function fixture(
  notes: ReturnType<typeof note>[],
  options: Record<string, unknown> = {},
) {
  const setAppDataItem = vi.fn();
  const mutator = { setAppDataItem, text: "" };
  const changeItem = vi.fn(async (_, change) => change(mutator));
  const sync = vi.fn(async () => {});
  const app = {
    items: { getDisplayableNotes: () => notes, findItem: vi.fn() },
    mutator: { changeItem },
  };
  const client = new SnjsBackedClient({ app, sync } as any, {
    allowWrites: true,
    baseUrl: "https://notes.invalid",
    ...options,
  });
  return { client, sync, mutator, changeItem, app };
}

test("lists only usable notes, paginates rows and returns builtins once even without notes", async () => {
  const second = note("Second");
  const { client } = fixture([
    note("First"),
    note("Locked", { locked: true }),
    note("Protected", { protected: true }),
    note("Trash", { trashed: true }),
    second,
  ]);
  const result = await client.productivityOperation("templates.list", {
    offset: 1,
    limit: 1,
  });
  expect(result).toMatchObject({
    total: 2,
    rows: [
      {
        noteUuid: second.uuid,
        noteTitle: second.title,
        templateUuid: second.uuid,
      },
    ],
  });
  const empty = await fixture([]).client.productivityOperation(
    "templates.list",
    {},
  );
  expect(empty.rows).toEqual([]);
  expect(empty.builtins).toContain("experiment");
  expect(result.builtins).toEqual(empty.builtins);
  await expect(
    client.productivityOperation("templates.list", { limit: 201 }),
  ).rejects.toThrow("pagination");
});

test("direct edits use presence, apply only changed app data or text, and log changes", async () => {
  const target = note("Target"),
    source = note("Template", { text: "Content" });
  const { client, mutator, sync } = fixture([target, source]);
  const presence = vi.spyOn(client, "withEditingPresence");
  const input = { uuid: target.uuid, changeTitle: "Mark as template" };
  await client.productivityOperation("templates.set", {
    ...input,
    args: { isTemplate: true },
  });
  expect(mutator.setAppDataItem).toHaveBeenCalledWith("isTemplate", true);
  expect(mutator.setAppDataItem).toHaveBeenCalledWith("mcpChanges:v1", [
    expect.objectContaining({
      tool: "templates.set",
      changeTitle: input.changeTitle,
    }),
  ]);
  await client.productivityOperation("templates.apply", {
    ...input,
    changeTitle: "Apply template",
    args: { templateUuid: source.uuid },
  });
  expect(mutator.text).toBe("Content");
  expect(presence).toHaveBeenCalledTimes(2);
  expect(sync).toHaveBeenCalledTimes(4);
});

test.each([
  { locked: true },
  { protected: true },
  { content: { passcodeProtected: true } },
  { localOnly: true },
  { trashed: true },
  { key_system_identifier: randomUUID() },
  { shared_vault_uuid: randomUUID() },
])("cannot copy an inaccessible template %#", async (attrs) => {
  const target = note("Target"),
    source = note("Template", { text: "private", ...attrs });
  const { client, changeItem } = fixture([target, source]);
  await expect(
    client.productivityOperation("templates.apply", {
      uuid: target.uuid,
      changeTitle: "Apply",
      args: { templateUuid: source.uuid },
    }),
  ).rejects.toThrow(/unlocked|same vault/);
  expect(changeItem).not.toHaveBeenCalled();
});

test("folder delegation denies a template outside direct folder membership", async () => {
  const target = note("Target");
  const source = note("Template", { text: "private" });
  const folder = randomUUID();
  const relay = vi.fn();
  const { client, changeItem, app } = fixture([target, source], {
    relay,
    allowedFolderUuids: [folder],
  });
  app.items.findItem.mockReturnValue({
    uuid: folder,
    content_type: "Folder",
    references: [{ uuid: target.uuid, content_type: "Note" }],
  });
  await expect(
    client.productivityOperation("templates.apply", {
      uuid: target.uuid,
      changeTitle: "Apply",
      args: { templateUuid: source.uuid },
    }),
  ).rejects.toThrow("not found");
  expect(relay).not.toHaveBeenCalled();
  expect(changeItem).not.toHaveBeenCalled();
});

test("delegated template application sends only arguments with the original tool and note base", async () => {
  const target = note("Target"),
    source = note("Template", { text: "private" });
  const relay = vi.fn().mockResolvedValue(target.uuid);
  const { client, changeItem, sync } = fixture([target, source], {
    relay,
    allowedTools: ["templates.apply"],
  });
  const args = { templateUuid: source.uuid };
  const input = { changeTitle: "Apply", uuid: target.uuid, args };
  await expect(
    client.productivityOperation("templates.set", input),
  ).rejects.toThrow("does not allow");
  await expect(
    client.productivityOperation("templates.apply", {
      uuid: target.uuid,
      args,
    }),
  ).rejects.toThrow("changeTitle");
  await client.productivityOperation("templates.apply", input);
  expect(relay).toHaveBeenCalledExactlyOnceWith({
    tool: "templates.apply",
    uuid: target.uuid,
    base: { title: "Target", text: "", pinned: false, archived: false },
    patch: { args },
    changeTitle: "Apply",
  });
  expect(changeItem).not.toHaveBeenCalled();
  expect(sync).toHaveBeenCalledTimes(2);
});
