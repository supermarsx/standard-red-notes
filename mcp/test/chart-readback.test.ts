import { randomUUID } from "node:crypto";
import { afterEach, expect, test, vi } from "vitest";
import { UnknownRelayOutcome, type RelayEdit } from "../src/snjs/noteRelay.js";
import { checkedSync } from "../src/snjs/checkedSync.js";
await import("../src/polyfill.js");
const { SnjsBackedClient } = await import("../src/snjs/SnjsBackedClient.js");

const uuid = randomUUID();
const original = JSON.stringify({
  root: {
    type: "root",
    children: [
      {
        type: "datatable",
        version: 1,
        data: {
          id: "expenses",
          columns: ["Expense", "Amount"],
          rows: [
            ["Rent", "500"],
            ["Travel", "150"],
          ],
          spreadsheet: true,
        },
      },
    ],
  },
});
const createArgs = {
  uuid,
  sheetId: "expenses",
  chartType: "pie",
  label: 0,
  value: 1,
  changeTitle: "Chart expenses",
};

function fixture(relay?: (edit: RelayEdit) => Promise<string>) {
  let history: unknown[] = [];
  const note = {
    uuid,
    noteType: "super",
    text: original,
    title: "Expenses",
    dirty: false,
    created_at: new Date(),
    updated_at: new Date(),
    getAppDomainValue: (key: string) =>
      key === "mcpChanges:v1" ? history : undefined,
  };
  const sync = vi.fn(async () => {});
  const changeItem = vi.fn(async (_item, change) => {
    const mutator = {
      text: note.text,
      setAppDataItem: (key: string, value: unknown[]) => {
        if (key === "mcpChanges:v1") history = value;
      },
    };
    change(mutator);
    note.text = mutator.text;
    note.dirty = true;
  });
  const app = {
    items: {
      getDisplayableNotes: () => [note],
      getSortedTagsForItem: () => [],
    },
    vaults: { getItemVault: () => undefined },
    mutator: { changeItem },
  };
  const client = new SnjsBackedClient({ app, sync } as any, {
    allowWrites: true,
    baseUrl: "https://notes.invalid",
    relay,
  });
  const inspect = () => client.sheetOperation("charts.inspect", { uuid });
  const create = (revision: unknown) =>
    client.sheetOperation("charts.create", { ...createArgs, revision });
  return {
    note,
    client,
    sync,
    changeItem,
    inspect,
    create,
    receipt: (id: string) => {
      history = [{ id, tool: "charts.create" }];
    },
  };
}
afterEach(() => vi.useRealTimers());

test("the bridge previews and persists a grouped Sankey with category column zero", async () => {
  const f = fixture();
  const doc = JSON.parse(original);
  doc.root.children[0].data.columns = ["Group", "From", "To", "Amount"];
  doc.root.children[0].data.rows = [["Home", "Income", "Rent", "500"]];
  f.note.text = JSON.stringify(doc);
  const args = {
    ...createArgs,
    chartType: "sankey",
    categoryColumn: 0,
    label: 1,
    extra: 2,
    value: 3,
  };
  const preview = await f.client.sheetOperation("charts.validate", args);
  expect(preview.source).toBe("sankey-beta\nIncome,Home,500\nHome,Rent,500");
  f.sync.mockImplementation(async () => {
    f.note.dirty = false;
  });
  await f.client.sheetOperation("charts.create", {
    ...args,
    revision: preview.revision,
  });
  expect(await f.inspect()).toMatchObject({
    charts: [{ valid: true, tableLink: { categoryColumn: 0 } }],
  });
});

test("a successful direct expense chart is clean and has the revision returned by both inspect tools", async () => {
  const f = fixture();
  const { revision } = await f.inspect();
  f.sync.mockImplementation(async () => {
    f.note.dirty = false;
  });
  const created = await f.create(revision);
  expect(created.revision).not.toBe(revision);
  expect(await f.inspect()).toMatchObject({
    revision: created.revision,
    charts: [{ chartType: "pie", valid: true, tableLink: { id: "expenses" } }],
  });
  expect(
    await f.client.sheetOperation("spreadsheet.inspect", { uuid }),
  ).toMatchObject({ revision: created.revision });
  expect((await f.client.readNote(uuid)).body).toContain("Rent");
  await expect(f.create(revision)).rejects.toThrow(/Stale revision/);
  expect(f.changeItem).toHaveBeenCalledOnce();
});

test.each(["dirty", "failed", "conflict"])(
  "never reports success or replays a %s direct write",
  async (mode) => {
    const f = fixture();
    const { revision } = await f.inspect();
    f.sync
      .mockImplementationOnce(async () => {})
      .mockImplementationOnce(async () => {
        if (mode === "failed") throw new Error("upload failed");
        if (mode === "conflict") {
          f.note.text = original;
          f.note.dirty = false;
        }
      });
    await expect(f.create(revision)).rejects.toThrow(
      /unsynced|sync failed|conflict/i,
    );
    expect(f.changeItem).toHaveBeenCalledOnce();
    if (mode !== "conflict") {
      await expect(f.inspect()).rejects.toThrow(/unsynced/);
      await expect(f.client.readNote(uuid)).rejects.toThrow(/unsynced/);
      await expect(f.create(revision)).rejects.toThrow(/unsynced/);
      expect(f.changeItem).toHaveBeenCalledOnce();
    }
  },
);

test("delegated readback waits for the replica and never resubmits", async () => {
  vi.useFakeTimers();
  let next = "";
  const relay = vi.fn(async (edit: RelayEdit) => {
    next = (edit.patch as { text: string }).text;
    return uuid;
  });
  const f = fixture(relay);
  const { revision } = await f.inspect();
  f.sync
    .mockImplementationOnce(async () => {})
    .mockImplementationOnce(async () => {})
    .mockImplementationOnce(async () => {
      f.note.text = next;
    });
  const writing = f.create(revision);
  await vi.advanceTimersByTimeAsync(250);
  const updated = await writing;
  expect(await f.inspect()).toMatchObject({
    revision: updated.revision,
    charts: [{ valid: true }],
  });
  expect(relay).toHaveBeenCalledOnce();
  expect(f.changeItem).not.toHaveBeenCalled();
});

test.each([true, false])(
  "timeout recovery requires exact text and the matching edit receipt (%s)",
  async (matches) => {
    const id = randomUUID();
    let next = "";
    const relay = vi.fn(async (edit: RelayEdit) => {
      next = (edit.patch as { text: string }).text;
      throw new UnknownRelayOutcome(id);
    });
    const f = fixture(relay);
    const { revision } = await f.inspect();
    f.sync
      .mockImplementationOnce(async () => {})
      .mockImplementationOnce(async () => {
        f.note.text = next;
        f.receipt(matches ? id : randomUUID());
      });
    if (matches)
      await expect(f.create(revision)).resolves.toMatchObject({
        chartIndex: 0,
      });
    else await expect(f.create(revision)).rejects.toThrow(/timed out/);
    expect(relay).toHaveBeenCalledOnce();
    expect(f.changeItem).not.toHaveBeenCalled();
  },
);

test("after a timeout, subsequent reads fetch late changes without manufacturing a chart", async () => {
  vi.useFakeTimers();
  let next = "";
  const relay = vi.fn(async (edit: RelayEdit) => {
    next = (edit.patch as { text: string }).text;
    throw new UnknownRelayOutcome(randomUUID());
  });
  const f = fixture(relay);
  const { revision } = await f.inspect();
  const rejected = expect(f.create(revision)).rejects.toThrow(/timed out/);
  await vi.advanceTimersByTimeAsync(1000);
  await rejected;
  expect(f.note.text).toBe(original);
  f.sync.mockImplementationOnce(async () => {
    f.note.text = next;
  });
  expect((await f.client.readNote(uuid)).body).toBe(next);
  expect(await f.inspect()).toMatchObject({ charts: [{ valid: true }] });
  expect(relay).toHaveBeenCalledOnce();
});

test("range reads refresh first, and raw body edits also require a clean upload", async () => {
  const f = fixture();
  f.sync.mockImplementationOnce(async () => {
    f.note.text = "synced";
  });
  expect(await f.client.readRange(uuid, 0, 6)).toMatchObject({
    body: "synced",
  });
  await expect(f.client.updateNote(uuid, { body: original })).rejects.toThrow(
    /unsynced/,
  );
  await expect(f.client.readRange(uuid, 0, 6)).rejects.toThrow(/unsynced/);
  expect(f.changeItem).toHaveBeenCalledOnce();
});

test("a failed refresh cannot confirm an applied receipt or serve a cached inspection", async () => {
  const relay = vi.fn().mockResolvedValue(uuid);
  const f = fixture(relay);
  const { revision } = await f.inspect();
  f.sync
    .mockResolvedValueOnce(undefined)
    .mockRejectedValue(new Error("offline"));
  await expect(f.create(revision)).rejects.toThrow(/applied.*sync failed/);
  await expect(f.inspect()).rejects.toThrow(/offline/);
  await expect(f.client.readNote(uuid)).rejects.toThrow(/offline/);
  expect(relay).toHaveBeenCalledOnce();
  expect(f.changeItem).not.toHaveBeenCalled();
});

test("a resolved SNJS operation can still report a sync error", async () => {
  const engine = {
    sync: vi.fn().mockResolvedValue(undefined),
    getSyncStatus: () => ({ hasError: () => true, error: { status: 503 } }),
  };
  await expect(checkedSync(engine, "test")).rejects.toThrow(/sync failed/);
  expect(engine.sync).toHaveBeenCalledOnce();
  await expect(
    checkedSync(
      {
        ...engine,
        syncFrequencyGuard: {
          isSyncCallsThresholdReachedThisMinute: () => true,
        },
      },
      "test",
    ),
  ).rejects.toThrow(/rate limit/);
  expect(engine.sync).toHaveBeenCalledOnce();
});
