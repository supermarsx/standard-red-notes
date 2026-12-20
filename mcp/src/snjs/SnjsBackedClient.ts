import { assertUnexpired, type VaultScope } from "./tokenAuth.js";
import { assertVaultWrite } from "./vaultWrites.js";
import {
  UnknownRelayOutcome,
  type NotePatch,
  type NoteRelay,
} from "./noteRelay.js";
import snjs from "@standardnotes/snjs";
import { sheetTools, runSheetTool } from "../sheetTools.js";
import {
  productivityTools,
  runProductivityTool,
  productivityNote,
} from "../productivity.js";
import { createHash, randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import type { HeadlessApp } from "./bootstrap.js";
import {
  compareNotePosition,
  decodeNoteCursor,
  encodeNoteCursor,
  isAfterNoteCursor,
} from "../pagination.js";
import {
  resolveAllowedInputFile,
  resolveAllowedOutputFile,
  writePrivateOutputFile,
} from "../security/filesystem.js";

const { ContentType } = snjs as unknown as Record<string, any>;

export interface NoteSummary {
  uuid: string;
  title: string;
  updatedAt: string;
}
export interface NoteSearchHit {
  uuid: string;
  title: string;
  snippet: string;
}
export interface FullNote {
  uuid: string;
  title: string;
  body: string;
  tags: string[];
  vault?: string;
  createdAt: string;
  updatedAt: string;
}
export interface TagSummary {
  uuid: string;
  title: string;
}
export interface VaultSummary {
  uuid: string;
  name: string;
  shared: boolean;
}
export interface SnjsBackedClientOptions {
  relay?: NoteRelay;
  expiresAt?: number;
  allowedFolderUuids?: readonly string[];
  allowedTools?: readonly string[];
  vaultScope?: VaultScope;
  allowWrites: boolean;
  baseUrl: string;
  /**
   * Exact tag UUIDs granted by an MCP token. This is deliberately only an
   * advisory client-side view filter: scoped tokens carry account items keys,
   * so the bridge still receives and decrypts the account before filtering.
   * It is NOT a cryptographic isolation boundary.
   */
  allowedTagUuids?: readonly string[];
  fileRoots?: readonly string[];
  exportRoots?: readonly string[];
  maxAttachmentBytes?: number;
  maxExportBytes?: number;
}

function iso(d: unknown): string {
  return new Date(validTime(d) ?? 0).toISOString();
}

function validTime(value: unknown): number | undefined {
  const time =
    value instanceof Date
      ? value.getTime()
      : typeof value === "string" || typeof value === "number"
        ? new Date(value).getTime()
        : Number.NaN;
  return Number.isFinite(time) ? time : undefined;
}

// A just-created item that hasn't round-tripped a server-assigned update stamp
// reports `updated_at` as epoch 0; fall back to `created_at` so callers get a
// meaningful timestamp.
function updatedAtIso(note: {
  updated_at?: unknown;
  created_at?: unknown;
}): string {
  return new Date(updatedAtMs(note)).toISOString();
}

function updatedAtMs(note: {
  updated_at?: unknown;
  created_at?: unknown;
}): number {
  const updated = validTime(note.updated_at);
  if (updated !== undefined && updated > 0) {
    return updated;
  }
  return validTime(note.created_at) ?? 0;
}

function isAccessibleItem(item: any): boolean {
  return (
    !item.deleted &&
    !item.trashed &&
    !item.locked &&
    !item.protected &&
    !item.content?.passcodeProtected &&
    !item.localOnly
  );
}

function assertSyncedNote(note: any) {
  if (
    note.dirty ||
    note.payload?.dirty ||
    note.syncError ||
    note.errorDecrypting
  )
    throw new Error(
      "The note has unsynced or failed changes. Wait for sync and inspect the note before retrying.",
    );
}

function clientErrorMessage(value: unknown, fallback: string): string {
  if (value && typeof value === "object") {
    const candidate = value as {
      message?: unknown;
      error?: { message?: unknown };
    };
    if (typeof candidate.message === "string") {
      return candidate.message;
    }
    if (typeof candidate.error?.message === "string") {
      return candidate.error.message;
    }
  }
  return fallback;
}

/**
 * Backs the MCP tool handlers with a real, decrypted snjs account. Mirrors the
 * method surface the handlers previously expected from the HTTP ServerClient,
 * but operates on locally-decrypted items and persists via E2E-encrypted sync.
 */
export class SnjsBackedClient {
  readonly allowWrites: boolean;
  readonly baseUrl: string;
  private readonly expiresAt?: number;
  private readonly allowedFolderUuids?: ReadonlySet<string>;
  private readonly allowedTools?: ReadonlySet<string>;
  private readonly vaultScope?: SnjsBackedClientOptions["vaultScope"];
  private readonly relay?: NoteRelay;
  private readonly allowedTagUuids?: ReadonlySet<string>;
  private readonly fileRoots: readonly string[];
  private readonly exportRoots: readonly string[];
  private readonly maxAttachmentBytes: number;
  private readonly maxExportBytes: number;

  constructor(
    private readonly headless: HeadlessApp,
    opts: SnjsBackedClientOptions,
  ) {
    this.allowedTools = opts.allowedTools && new Set(opts.allowedTools);
    this.vaultScope = opts.vaultScope;
    this.relay = opts.relay;
    this.expiresAt = opts.expiresAt;
    this.allowedFolderUuids =
      opts.allowedFolderUuids === undefined
        ? undefined
        : new Set(opts.allowedFolderUuids);
    this.allowWrites =
      opts.allowWrites &&
      (!!this.relay ||
        (!this.allowedFolderUuids &&
          (!this.vaultScope ||
            (!this.vaultScope.shared && !!this.vaultScope.primaryKeyUuid))));
    this.baseUrl = opts.baseUrl;
    this.allowedTagUuids =
      opts.allowedTagUuids === undefined
        ? undefined
        : new Set(opts.allowedTagUuids);
    this.fileRoots = opts.fileRoots ?? [];
    this.exportRoots = opts.exportRoots ?? [];
    this.maxAttachmentBytes = opts.maxAttachmentBytes ?? 16 * 1024 * 1024;
    this.maxExportBytes = opts.maxExportBytes ?? 128 * 1024 * 1024;
  }

  private get app(): any {
    return this.headless.app;
  }

  private notes(): any[] {
    this.assertActive();
    let notes = this.rawNotes();
    if (this.allowedFolderUuids) {
      // Only decrypted Folder -> Note edges count. Never follow child folders.
      const members = new Set<string>();
      for (const uuid of this.allowedFolderUuids) {
        const folder = this.app.items.findItem(uuid);
        if (
          folder?.content_type !== "Folder" ||
          folder.uuid !== uuid ||
          !isAccessibleItem(folder) ||
          !this.inVault(folder) ||
          !Array.isArray(folder.references)
        )
          continue;
        for (const ref of folder.references) {
          if (ref?.content_type === "Note" && typeof ref.uuid === "string")
            members.add(ref.uuid);
        }
      }
      notes = notes.filter((note) => members.has(note.uuid));
    }
    if (this.allowedTagUuids === undefined) {
      return notes;
    }
    return notes.filter((note: any) =>
      this.tagItemsForNote(note).some((tag) =>
        this.allowedTagUuids?.has(tag.uuid),
      ),
    );
  }

  private rawNotes(): any[] {
    return this.app.items
      .getDisplayableNotes()
      .filter((note: any) => this.inVault(note));
  }

  private inVault(item: {
    key_system_identifier?: string;
    shared_vault_uuid?: string;
  }): boolean {
    if (this.relay && !this.vaultScope)
      return (
        item.key_system_identifier == null && item.shared_vault_uuid == null
      );
    return (
      !this.vaultScope ||
      (item.key_system_identifier === this.vaultScope.systemIdentifier &&
        ((this.vaultScope.shared && !this.vaultScope.sharedVaultUuid) ||
          (item.shared_vault_uuid ?? undefined) ===
            this.vaultScope.sharedVaultUuid))
    );
  }

  private visibleTags(): any[] {
    const linked =
      this.allowedFolderUuids &&
      new Set(
        this.notes().flatMap((note) =>
          this.tagItemsForNote(note).map((tag) => tag.uuid),
        ),
      );
    return this.app.items
      .getDisplayableTags()
      .filter(
        (tag: any) =>
          this.inVault(tag) &&
          (!linked || linked.has(tag.uuid)) &&
          (!this.allowedTagUuids || this.allowedTagUuids.has(tag.uuid)),
      );
  }

  private noteByUuid(uuid: string): any {
    const note = this.notes().find((n) => n.uuid === uuid);
    if (!note) {
      throw new Error(`note not found: ${uuid}`);
    }
    return note;
  }

  private rawNoteByUuid(uuid: string): any {
    const note = this.rawNotes().find((candidate) => candidate.uuid === uuid);
    if (!note) {
      throw new Error(`note not found: ${uuid}`);
    }
    return note;
  }

  private tagsForNote(note: any): string[] {
    return this.tagItemsForNote(note).map((t: any) => t.title);
  }

  private tagItemsForNote(note: any): any[] {
    const tags = (this.app.items.getSortedTagsForItem(note) ?? []).filter(
      (tag: any) => this.inVault(tag),
    );
    if (this.allowedTagUuids === undefined) {
      return tags;
    }
    return tags.filter((tag: any) => this.allowedTagUuids?.has(tag.uuid));
  }

  private allTagItemsForNote(note: any): any[] {
    return this.app.items.getSortedTagsForItem(note) ?? [];
  }

  private ensureTagAllowed(tag: any): void {
    if (
      this.allowedTagUuids !== undefined &&
      !this.allowedTagUuids.has(tag.uuid)
    ) {
      throw new Error(`tag is outside the advisory token scope: ${tag.uuid}`);
    }
  }

  private ensureRetainsScopedTag(tags: readonly any[]): void {
    if (
      this.allowedTagUuids !== undefined &&
      !tags.some((tag) => this.allowedTagUuids?.has(tag.uuid))
    ) {
      throw new Error(
        "operation would leave the note outside the advisory token tag scope",
      );
    }
  }

  async refreshFolderScope(): Promise<void> {
    this.assertActive();
    if (this.allowedFolderUuids) await this.headless.sync();
    this.assertActive();
  }

  assertActive(): void {
    assertUnexpired(this.expiresAt);
  }

  private requireTool(tool: string): void {
    this.assertActive();
    if (this.allowedTools && !this.allowedTools.has(tool)) {
      throw new Error("MCP token does not allow " + tool);
    }
  }

  private requireWrites(tool: string): void {
    this.requireTool(tool);
    if (!this.allowWrites) {
      throw new Error(
        `Writes are disabled. Set STANDARD_RED_NOTES_ALLOW_WRITES=1 to enable ${tool}.`,
      );
    }
    if (this.vaultScope || this.relay) {
      if (
        ![
          "notes.create",
          "notes.update",
          "notes.rename",
          "notes.pin",
          "notes.archive",
        ].includes(tool) &&
        !sheetTools.some((spec) => spec.name === tool && spec.mutating) &&
        !productivityTools.some((spec) => spec.name === tool && spec.mutating)
      )
        throw new Error("Unavailable to a scoped MCP token: " + tool);
      if (!this.relay && this.vaultScope)
        assertVaultWrite(this.app, this.vaultScope);
    }
  }

  private async delegate(
    tool: string,
    changeTitle: string,
    patch: NotePatch,
    note?: any,
  ) {
    this.requireWrites(tool);
    if (!this.relay) throw new Error("No MCP relay grant.");
    if (note && !isAccessibleItem(note))
      throw new Error(
        "Cannot relay changes to a locked, protected, trashed, deleted or local-only note.",
      );
    if (note) assertSyncedNote(note);
    const before = note?.text;
    const expected = note && "text" in patch ? patch.text : undefined;
    let uncertain: UnknownRelayOutcome | undefined;
    const uuid = await this.relay({
      tool,
      changeTitle,
      patch,
      ...(note
        ? {
            uuid: note.uuid,
            base: {
              title: note.title ?? "",
              text: note.text ?? "",
              pinned: !!note.pinned,
              archived: !!note.archived,
            },
          }
        : {}),
    }).catch((error: unknown) => {
      if (!(error instanceof UnknownRelayOutcome) || expected === undefined)
        throw error;
      uncertain = error;
      return note.uuid;
    });
    // Delivery and encrypted sync are independent. Refresh only the read-only
    // replica; never replay a mutation or return the locally computed body.
    for (const delay of [0, 250, 750]) {
      this.assertActive();
      if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
      this.assertActive();
      try {
        await this.headless.sync();
      } catch {
        throw (
          uncertain ??
          new Error(
            "The web client applied the edit but sync failed. Check the note before retrying.",
          )
        );
      }
      this.assertActive();
      const current = this.notes().find((item) => item.uuid === uuid);
      if (
        !current ||
        !isAccessibleItem(current) ||
        (note && uuid !== note.uuid)
      )
        throw new Error(
          "Relay note is not visible after sync. Check before retrying.",
        );
      assertSyncedNote(current);
      if (expected === undefined) return current;
      if (current.text === expected) {
        if (uncertain) {
          const history = current.getAppDomainValue?.("mcpChanges:v1");
          if (
            !Array.isArray(history) ||
            !history.some(
              (row) => row?.id === uncertain?.editId && row?.tool === tool,
            )
          )
            throw uncertain;
        }
        return current;
      }
      if (current.text !== before) break;
    }
    throw (
      uncertain ??
      new Error(
        "Relay applied the edit but the synced body differs. Inspect the note before retrying.",
      )
    );
  }

  private checkVaultEdit(note: any) {
    if (!this.vaultScope) return;
    if (this.noteByUuid(note.uuid) !== note)
      throw new Error("Vault note changed during edit.");
    assertVaultWrite(this.app, this.vaultScope, note);
  }

  async withEditingPresence<T>(
    uuid: string,
    tool: string,
    action: () => Promise<T>,
  ): Promise<T> {
    this.requireWrites(tool);
    // The delegated path refreshes scope before submitting. Only the web
    // client edits the note, so the bridge must not announce local presence.
    if (this.relay) return action();
    this.checkVaultEdit(this.noteByUuid(uuid));
    const pulse = async () => {
      try {
        this.assertActive();
        const token = this.app.sessions?.getSession()?.accessToken?.value;
        if (!token) return;
        const response = await fetch(
          this.baseUrl.replace(/\/$/, "") + "/v1/mcp-tokens/presence",
          {
            method: "POST",
            redirect: "error",
            signal: AbortSignal.timeout(1500),
            headers: {
              "Content-Type": "application/json",
              Authorization: "Bearer " + token,
            },
            body: JSON.stringify({ noteUuid: uuid, editing: true }),
          },
        );
        await response.body?.cancel();
      } catch {
        // Older gateways and offline edits still get an encrypted change log.
      }
    };
    void pulse();
    const timer = setInterval(() => void pulse(), 4000);
    try {
      return await action();
    } finally {
      clearInterval(timer);
    }
  }

  private async confirmDirectBody(uuid: string, expected: string) {
    try {
      await this.headless.sync();
    } catch {
      throw new Error(
        "Local edit made but sync failed. It may still upload. Inspect the note before retrying.",
      );
    }
    const current = this.noteByUuid(uuid);
    assertSyncedNote(current);
    if (current.text !== expected)
      throw new Error("Sync conflict. Inspect the note again.");
    return current;
  }

  private setDirectBody(note: any, mutator: any, text: string) {
    // Pinned SNJS only assigns mutableContent.text. A direct edit has no
    // corresponding Yjs state vector, even if its predecessor had one.
    if ((mutator.immutableItem ?? note).text !== text) {
      mutator.setAppDataItem("collaborationRevision", undefined);
    }
    mutator.text = text;
  }

  private logChange(
    note: any,
    mutator: any,
    tool: string,
    changeTitle: string,
  ) {
    const key = "mcpChanges:v1";
    const previous = note.getAppDomainValue(key);
    const now = Date.now();
    const entry = {
      id: randomUUID(),
      tool,
      changeTitle,
      createdAt: new Date(now).toISOString(),
    };
    const history = Array.isArray(previous)
      ? previous
          .filter(
            (row) =>
              row &&
              typeof row.changeTitle === "string" &&
              row.changeTitle.length <= 120 &&
              Date.parse(row.createdAt) > now - 90 * 86400000,
          )
          .slice(0, 49)
      : [];
    mutator.setAppDataItem(key, [entry, ...history]);
  }

  private async logRelatedChange(
    uuid: string,
    tool: string,
    changeTitle: string,
  ) {
    const note = this.rawNoteByUuid(uuid);
    await this.app.mutator.changeItem(note, (mutator: any) => {
      this.checkVaultEdit(note);
      this.logChange(note, mutator, tool, changeTitle);
    });
  }

  async listNotes(
    limit: number,
    cursorValue?: string,
  ): Promise<{ notes: NoteSummary[]; cursor?: string }> {
    this.requireTool("notes.list");
    await this.headless.sync();
    if (!Number.isInteger(limit) || limit < 1 || limit > 200) {
      throw new Error("notes limit must be an integer between 1 and 200");
    }
    const cursor = cursorValue ? decodeNoteCursor(cursorValue) : undefined;
    const positioned = this.notes()
      .map((note) => ({
        note,
        uuid: String(note.uuid),
        updatedAtMs: updatedAtMs(note),
      }))
      .sort(compareNotePosition)
      .filter((note) => !cursor || isAfterNoteCursor(note, cursor));
    const page = positioned.slice(0, limit);
    const notes = page.map(({ note: n }) => ({
      uuid: n.uuid,
      title: n.title ?? "",
      updatedAt: updatedAtIso(n),
    }));
    const last = page.at(-1);
    return {
      notes,
      ...(positioned.length > limit && last
        ? {
            cursor: encodeNoteCursor({
              updatedAtMs: last.updatedAtMs,
              uuid: last.uuid,
            }),
          }
        : {}),
    };
  }

  async searchNotes(
    query: string,
    limit: number,
  ): Promise<{ hits: NoteSearchHit[] }> {
    this.requireTool("notes.search");
    await this.headless.sync();
    const q = query.toLowerCase();
    const hits: NoteSearchHit[] = [];
    const ordered = this.notes()
      .map((note) => ({
        note,
        uuid: String(note.uuid),
        updatedAtMs: updatedAtMs(note),
      }))
      .sort(compareNotePosition)
      .map(({ note }) => note);
    for (const n of ordered) {
      const title = String(n.title ?? "");
      const text = String(n.text ?? "");
      const idx = `${title}\n${text}`.toLowerCase().indexOf(q);
      if (idx === -1) {
        continue;
      }
      const start = Math.max(0, idx - 30);
      const snippet = `${title}\n${text}`
        .slice(start, start + 160)
        .replace(/\s+/g, " ")
        .trim();
      hits.push({ uuid: n.uuid, title, snippet });
      if (hits.length >= limit) {
        break;
      }
    }
    return { hits };
  }

  async filterNotes(filter: {
    title?: string;
    tagUuid?: string;
    vaultUuid?: string;
    pinned?: boolean;
    archived?: boolean;
    updatedSince?: string;
    limit: number;
  }) {
    this.requireTool("notes.filter");
    await this.headless.sync();
    const since = filter.updatedSince
      ? Date.parse(filter.updatedSince)
      : undefined;
    const title = filter.title?.toLowerCase();
    const matching = this.notes().filter((note) => {
      if (filter.pinned !== undefined && Boolean(note.pinned) !== filter.pinned)
        return false;
      if (
        filter.archived !== undefined &&
        Boolean(note.archived) !== filter.archived
      )
        return false;
      if (since !== undefined && updatedAtMs(note) < since) return false;
      if (
        title &&
        !String(note.title ?? "")
          .toLowerCase()
          .includes(title)
      )
        return false;
      if (
        filter.tagUuid &&
        !this.tagItemsForNote(note).some((tag) => tag.uuid === filter.tagUuid)
      )
        return false;
      if (
        filter.vaultUuid &&
        (this.vaultScope ?? this.app.vaults.getItemVault(note))?.uuid !==
          filter.vaultUuid
      )
        return false;
      return true;
    });
    const notes = matching
      .map((note) => ({
        uuid: String(note.uuid),
        title: String(note.title ?? ""),
        updatedAtMs: updatedAtMs(note),
      }))
      .sort(compareNotePosition)
      .slice(0, filter.limit)
      .map(({ uuid, title, updatedAtMs }) => ({
        uuid,
        title,
        updatedAt: new Date(updatedAtMs).toISOString(),
      }));
    return { notes, total: matching.length };
  }

  noteMetadata(uuid: string) {
    this.requireTool("notes.metadata");
    const note = this.noteByUuid(uuid);
    return {
      uuid,
      title: String(note.title ?? ""),
      pinned: Boolean(note.pinned),
      archived: Boolean(note.archived),
      createdAt: iso(note.created_at),
      updatedAt: updatedAtIso(note),
      tags: this.tagItemsForNote(note).map((tag) => ({
        uuid: tag.uuid,
        title: tag.title ?? "",
      })),
      vaultUuid: (this.vaultScope ?? this.app.vaults.getItemVault(note))?.uuid,
    };
  }

  async readRange(uuid: string, offset: number, length: number) {
    this.requireTool("notes.range");
    await this.headless.sync();
    const note = this.noteByUuid(uuid);
    assertSyncedNote(note);
    const text = String(note.text ?? "");
    const body = text.slice(offset, offset + length);
    return {
      uuid,
      body,
      offset,
      total: text.length,
      nextOffset:
        offset + body.length < text.length ? offset + body.length : undefined,
    };
  }

  noteLinks(uuid: string, direction: "incoming" | "outgoing", limit: number) {
    this.requireTool("notes.links");
    const note = this.noteByUuid(uuid);
    const outgoing = new Set(
      (note.references ?? []).map(
        (reference: { uuid: string }) => reference.uuid,
      ),
    );
    const links = this.notes().filter((candidate) =>
      direction === "incoming"
        ? candidate.references?.some(
            (reference: { uuid: string }) => reference.uuid === uuid,
          )
        : outgoing.has(candidate.uuid),
    );
    return {
      total: links.length,
      notes: links
        .slice(0, limit)
        .map((item) => ({ uuid: item.uuid, title: item.title ?? "" })),
    };
  }

  async searchTags(query: string, limit: number) {
    this.requireTool("tags.search");
    await this.headless.sync();
    const term = query.toLowerCase();
    const matching = this.visibleTags().filter((tag) =>
      String(tag.title ?? "")
        .toLowerCase()
        .includes(term),
    );
    return {
      total: matching.length,
      tags: matching
        .slice(0, limit)
        .map((tag) => ({ uuid: tag.uuid, title: tag.title })),
    };
  }

  async setNoteProperty(
    uuid: string,
    changeTitle: string,
    change:
      | { tool: "notes.rename"; title: string }
      | { tool: "notes.pin" | "notes.archive"; value: boolean },
  ) {
    this.requireWrites(change.tool);
    await this.headless.sync();
    const note = this.noteByUuid(uuid);
    if (this.relay) {
      const patch =
        change.tool === "notes.rename"
          ? { title: change.title }
          : change.tool === "notes.pin"
            ? { pinned: change.value }
            : { archived: change.value };
      const updated = await this.delegate(
        change.tool,
        changeTitle,
        patch,
        note,
      );
      return { uuid, updatedAt: updatedAtIso(updated) };
    }
    await this.app.mutator.changeItem(note, (mutator: any) => {
      this.checkVaultEdit(note);
      if (change.tool === "notes.rename") mutator.title = change.title;
      else if (change.tool === "notes.pin") mutator.pinned = change.value;
      else mutator.archived = change.value;
      this.logChange(note, mutator, change.tool, changeTitle);
    });
    await this.headless.sync();
    return { uuid, updatedAt: updatedAtIso(this.noteByUuid(uuid)) };
  }

  async readNote(uuid: string): Promise<FullNote> {
    this.requireTool("notes.read");
    await this.headless.sync();
    const note = this.noteByUuid(uuid);
    assertSyncedNote(note);
    const vault = this.vaultScope ?? this.app.vaults.getItemVault(note);
    return {
      uuid: note.uuid,
      title: note.title ?? "",
      body: note.text ?? "",
      tags: this.tagsForNote(note),
      vault: vault?.name,
      createdAt: iso(note.created_at),
      updatedAt: updatedAtIso(note),
    };
  }

  // --- vaults ------------------------------------------------------------

  async listVaults(): Promise<VaultSummary[]> {
    this.requireTool("vaults.list");
    await this.headless.sync();
    return this.visibleVaults().map((v: any) => ({
      uuid: v.uuid,
      name: v.name ?? "",
      shared: v.isSharedVaultListing?.() ?? false,
    }));
  }

  private visibleVaults(): any[] {
    if (this.vaultScope) {
      if (this.allowedFolderUuids && !this.notes().length) return [];
      const { uuid, name, shared } = this.vaultScope;
      return [{ uuid, name, isSharedVaultListing: () => shared }];
    }
    let vaults = this.app.vaults.getVaults();
    if (this.allowedTagUuids !== undefined || this.allowedFolderUuids) {
      const visibleVaultUuids = new Set(
        this.notes()
          .map((note) => this.app.vaults.getItemVault(note)?.uuid)
          .filter(Boolean),
      );
      vaults = vaults.filter((vault: any) => visibleVaultUuids.has(vault.uuid));
    }
    return vaults;
  }

  async createVault(name: string, description?: string): Promise<VaultSummary> {
    this.requireWrites("vaults.create");
    if (this.allowedTagUuids !== undefined) {
      throw new Error(
        "vault creation is unavailable to a tag-scoped MCP token",
      );
    }
    const vault = await this.app.vaults.createRandomizedVault({
      name,
      description,
      iconString: "🔒",
    });
    await this.headless.sync();
    return {
      uuid: vault.uuid,
      name: vault.name ?? name,
      shared: vault.isSharedVaultListing?.() ?? false,
    };
  }

  private vaultByUuid(uuid: string): any {
    const vault = this.app.vaults.getVaults().find((v: any) => v.uuid === uuid);
    if (!vault) {
      throw new Error(`vault not found: ${uuid}`);
    }
    return vault;
  }

  private async resolveTag(title: string, vault?: any): Promise<any> {
    const matches = this.app.items
      .getDisplayableTags()
      .filter((tag: any) => tag.title === title)
      .filter((tag: any) => {
        const tagVault = this.app.vaults.getItemVault(tag);
        return vault ? tagVault?.uuid === vault.uuid : !tagVault;
      });
    if (this.allowedTagUuids !== undefined) {
      const allowed = matches.filter((tag: any) =>
        this.allowedTagUuids?.has(tag.uuid),
      );
      if (allowed.length !== 1) {
        throw new Error(
          allowed.length === 0
            ? `tag title is outside the advisory token scope: ${title}`
            : `tag title is ambiguous inside the advisory token scope: ${title}`,
        );
      }
      return allowed[0];
    }
    if (matches[0]) {
      return matches[0];
    }
    return this.app.mutator.createTagOrSmartView(title, vault);
  }

  private tagByUuid(uuid: string): any {
    const tag = this.app.items
      .getDisplayableTags()
      .find((candidate: any) => candidate.uuid === uuid);
    if (!tag) {
      throw new Error(`tag not found: ${uuid}`);
    }
    this.ensureTagAllowed(tag);
    return tag;
  }

  async createNote(input: {
    superNote?: boolean;
    changeTitle?: string;
    title: string;
    body: string;
    tags: string[];
    vault?: string;
  }): Promise<{ uuid: string; title: string }> {
    this.requireWrites("notes.create");
    const scope = this.vaultScope;
    if (this.relay) {
      if (
        input.tags.length ||
        this.allowedTagUuids ||
        input.superNote ||
        (input.vault !== undefined && input.vault !== scope?.uuid)
      )
        throw new Error(
          "Delegated creation supports plain notes without tags in the granted scope only.",
        );
      await this.headless.sync();
      const created = await this.delegate(
        "notes.create",
        input.changeTitle ?? "Created note",
        { title: input.title, text: input.body },
      );
      return { uuid: created.uuid, title: created.title };
    }
    if (
      scope &&
      (input.tags.length ||
        this.allowedTagUuids ||
        (input.vault !== undefined && input.vault !== scope.uuid))
    )
      throw new Error(
        "Vault-scoped note creation requires the granted vault and no tags.",
      );
    if (this.allowedTagUuids !== undefined && input.tags.length === 0) {
      throw new Error(
        "a tag-scoped token must create notes with at least one allowed tag",
      );
    }
    const vault =
      !scope && input.vault ? this.vaultByUuid(input.vault) : undefined;
    const resolvedTags = await Promise.all(
      [...new Set(input.tags)].map((title) => this.resolveTag(title, vault)),
    );
    // needsSync MUST be true so the note is marked dirty and actually uploaded
    // on sync; otherwise it stays local-only (never persisted server-side, and
    // never triggers the items-changed realtime event).
    if (scope) assertVaultWrite(this.app, scope);
    const note = await this.app.mutator.createItem(
      ContentType.TYPES.Note,
      {
        title: input.title,
        text: input.body,
        references: [],
        ...(input.superNote
          ? {
              noteType: "super",
              editorIdentifier: "com.standardnotes.super-editor",
              text: JSON.stringify({
                root: {
                  type: "root",
                  version: 1,
                  direction: null,
                  format: "",
                  indent: 0,
                  children: [
                    {
                      type: "paragraph",
                      version: 1,
                      format: "",
                      indent: 0,
                      direction: null,
                      children: input.body
                        ? [
                            {
                              type: "text",
                              version: 1,
                              text: input.body,
                              detail: 0,
                              format: 0,
                              mode: "normal",
                              style: "",
                            },
                          ]
                        : [],
                    },
                  ],
                },
              }),
            }
          : {}),
      },
      true,
      // SNJS applies these overrides before the first dirty payload is emitted.
      scope && {
        systemIdentifier: scope.systemIdentifier,
        isSharedVaultListing: () => scope.shared,
        sharing: { sharedVaultUuid: scope.sharedVaultUuid },
      },
    );
    if (scope) this.checkVaultEdit(note);

    // A vault item may only link to items in the same vault, so move the note
    // into the vault BEFORE linking tags, and co-locate each tag in that vault.
    if (vault) {
      const moved = await this.app.vaults.moveItemToVault(
        vault,
        this.rawNoteByUuid(note.uuid),
      );
      if (moved?.isFailed?.()) {
        throw new Error(
          `failed to move note into vault: ${moved.getError?.() ?? "unknown"}`,
        );
      }
    }

    for (const resolvedTag of resolvedTags) {
      const linked = await this.app.mutator.addTagToNote(
        this.rawNoteByUuid(note.uuid),
        resolvedTag,
        false,
      );
      if (!linked) {
        throw new Error(
          `failed to add tag to note (vault mismatch): ${resolvedTag.uuid}`,
        );
      }
    }

    this.ensureRetainsScopedTag(
      this.allTagItemsForNote(this.rawNoteByUuid(note.uuid)),
    );
    await this.logRelatedChange(
      note.uuid,
      "notes.create",
      input.changeTitle ?? "Created note",
    );
    await this.headless.sync();
    return { uuid: note.uuid, title: input.title };
  }

  async updateNote(
    uuid: string,
    patch: {
      changeTitle?: string;
      title?: string;
      body?: string;
      tags?: string[];
    },
  ): Promise<{ uuid: string; updatedAt: string }> {
    this.requireWrites("notes.update");
    if (this.relay) {
      if (
        patch.tags !== undefined ||
        (patch.title === undefined && patch.body === undefined)
      )
        throw new Error(
          "Delegated updates require a title or body and cannot change tags.",
        );
      await this.headless.sync();
      const updated = await this.delegate(
        "notes.update",
        patch.changeTitle ?? "Updated note",
        {
          ...(patch.title !== undefined && { title: patch.title }),
          ...(patch.body !== undefined && { text: patch.body }),
        },
        this.noteByUuid(uuid),
      );
      return { uuid, updatedAt: updatedAtIso(updated) };
    }
    if (this.vaultScope && patch.tags !== undefined)
      throw new Error("Vault-scoped updates cannot change tags.");
    if (patch.body !== undefined) await this.headless.sync();
    const note = this.noteByUuid(uuid);
    if (patch.body !== undefined) assertSyncedNote(note);
    this.checkVaultEdit(note);
    let desired: any[] | undefined;
    let current: any[] | undefined;
    let mutableCurrent: any[] | undefined;
    if (patch.tags !== undefined) {
      const vault = this.app.vaults.getItemVault(note);
      desired = await Promise.all(
        [...new Set(patch.tags)].map((title) => this.resolveTag(title, vault)),
      );
      current = this.allTagItemsForNote(note);
      mutableCurrent =
        this.allowedTagUuids === undefined
          ? current
          : current.filter((tag) => this.allowedTagUuids?.has(tag.uuid));
      const desiredIds = new Set(desired.map((tag) => tag.uuid));
      const retained = current
        .filter(
          (tag) =>
            !mutableCurrent?.some((mutable) => mutable.uuid === tag.uuid) ||
            desiredIds.has(tag.uuid),
        )
        .concat(
          desired.filter(
            (tag) => !current?.some((existing) => existing.uuid === tag.uuid),
          ),
        );
      this.ensureRetainsScopedTag(retained);
    }
    await this.app.mutator.changeItem(note, (mutator: any) => {
      this.checkVaultEdit(note);
      if (patch.title !== undefined) {
        mutator.title = patch.title;
      }
      if (patch.body !== undefined) {
        this.setDirectBody(note, mutator, patch.body);
      }
      if (patch.title !== undefined || patch.body !== undefined)
        this.logChange(
          note,
          mutator,
          "notes.update",
          patch.changeTitle ?? "Updated note",
        );
    });
    if (desired && current && mutableCurrent) {
      const fresh = this.noteByUuid(uuid);
      const desiredIds = new Set(desired.map((tag) => tag.uuid));
      for (const tag of mutableCurrent) {
        if (!desiredIds.has(tag.uuid)) {
          await this.app.mutator.unlinkItems(tag, fresh);
        }
      }
      const currentIds = new Set(current.map((tag) => tag.uuid));
      for (const tag of desired) {
        if (!currentIds.has(tag.uuid)) {
          const linked = await this.app.mutator.addTagToNote(fresh, tag, false);
          if (!linked) {
            throw new Error(
              `failed to add tag to note (vault mismatch): ${tag.uuid}`,
            );
          }
        }
      }
    }
    if (patch.title === undefined && patch.body === undefined && desired)
      await this.logRelatedChange(
        uuid,
        "notes.update",
        patch.changeTitle ?? "Updated tags",
      );
    if (patch.body !== undefined) {
      const updated = await this.confirmDirectBody(uuid, patch.body);
      return { uuid, updatedAt: updatedAtIso(updated) };
    }
    await this.headless.sync();
    const updated = this.noteByUuid(uuid);
    return { uuid, updatedAt: updatedAtIso(updated) };
  }

  async notificationEvents() {
    const tool = "notifications.events";
    this.requireTool(tool);
    const events = this.headless.notificationEvents;
    if (
      !this.allowedTools?.has(tool) ||
      this.allowedFolderUuids ||
      this.allowedTagUuids ||
      this.vaultScope ||
      !events?.active
    ) {
      throw new Error(
        "notifications.events requires an explicit account-wide MCP token grant.",
      );
    }
    await this.headless.sync();
    this.assertActive();
    return { events: events.snapshot() };
  }

  async productivityOperation(
    name: string,
    input: {
      uuid?: string;
      changeTitle?: string;
      args?: Record<string, unknown>;
      limit?: number;
      offset?: number;
    },
  ): Promise<Record<string, unknown>> {
    const spec = productivityTools.find((tool) => tool.name === name);
    if (!spec) throw new Error("Unknown productivity operation");
    this.requireTool(name);
    const { uuid, args = {} } = input;
    const resolve = (id: string) => {
      const note = this.noteByUuid(id);
      if (!isAccessibleItem(note))
        throw new Error(
          "Expected an unlocked, unprotected note outside the trash.",
        );
      return note;
    };
    if (!spec.mutating) {
      const { limit = 50, offset = 0 } = input;
      if (
        !Number.isSafeInteger(limit) ||
        limit < 1 ||
        limit > 200 ||
        !Number.isSafeInteger(offset) ||
        offset < 0
      )
        throw new Error(
          "Invalid pagination. Use a limit of 1 to 200 and a nonnegative offset.",
        );
      await this.headless.sync();
      const notes =
        uuid === undefined
          ? this.notes().filter(isAccessibleItem)
          : [resolve(uuid)];
      const rows: Record<string, unknown>[] = [];
      const builtins = new Set<string>();
      if (name === "templates.list" && !notes.length) {
        const empty = {
          uuid: "",
          title: "",
          text: "",
          noteType: "plain-text",
          data: {},
        };
        for (const row of runProductivityTool(name, empty, args).rows ?? [])
          if (typeof row.builtin === "string") builtins.add(row.builtin);
      }
      let total = 0;
      for (const note of notes) {
        const result = runProductivityTool(name, productivityNote(note), args);
        for (const row of result.rows ?? []) {
          if (name === "templates.list" && typeof row.builtin === "string") {
            builtins.add(row.builtin);
            continue;
          }
          if (total++ >= offset && rows.length < limit)
            rows.push({ ...row, noteUuid: note.uuid, noteTitle: note.title });
        }
      }
      return {
        rows,
        total,
        ...(offset + rows.length < total && {
          nextOffset: offset + rows.length,
        }),
        ...(name === "templates.list" && { builtins: [...builtins] }),
      };
    }

    this.requireWrites(name);
    const changeTitle = input.changeTitle?.trim();
    if (
      !uuid ||
      !changeTitle ||
      changeTitle.length > 120 ||
      /\p{Cc}/u.test(changeTitle)
    )
      throw new Error("Editing requires a note uuid and a short changeTitle.");
    await this.headless.sync();
    const note = resolve(uuid);
    const template =
      name === "templates.apply" && typeof args.templateUuid === "string"
        ? resolve(args.templateUuid)
        : undefined;
    if (
      template &&
      ((template.key_system_identifier ?? null) !==
        (note.key_system_identifier ?? null) ||
        (template.shared_vault_uuid ?? null) !==
          (note.shared_vault_uuid ?? null))
    )
      throw new Error("Select a template in the same vault.");
    const result = runProductivityTool(
      name,
      productivityNote(note),
      args,
      template && productivityNote(template),
    );
    return this.withEditingPresence(uuid, name, async () => {
      if (this.relay) {
        // The web client regenerates identifiers and timestamps when applying.
        const current = await this.delegate(name, changeTitle, { args }, note);
        return { uuid, updatedAt: updatedAtIso(current) };
      }
      await this.app.mutator.changeItem(note, (mutator: any) => {
        this.checkVaultEdit(note);
        if (
          resolve(uuid) !== note ||
          (template && resolve(template.uuid) !== template)
        )
          throw new Error("Note or template changed during edit.");
        if (result.text !== undefined)
          this.setDirectBody(note, mutator, result.text);
        for (const [key, value] of Object.entries(result.data ?? {}))
          mutator.setAppDataItem(key, value);
        this.logChange(note, mutator, name, changeTitle);
      });
      await this.headless.sync();
      return {
        uuid,
        updatedAt: updatedAtIso(resolve(uuid)),
        ...(result.rows && { rows: result.rows }),
      };
    });
  }

  async sheetOperation(name: string, args: Record<string, unknown>) {
    const spec = sheetTools.find((tool) => tool.name === name);
    if (!spec) throw new Error("Unknown spreadsheet operation");
    this.requireTool(name);
    const uuid = String(args.uuid);
    const revision = (text: string) =>
      "sha256:" + createHash("sha256").update(text).digest("hex");
    const run = async () => {
      await this.headless.sync();
      const note = this.noteByUuid(uuid);
      const workbook = name.startsWith("workbook.");
      assertSyncedNote(note);
      if (note.noteType !== (workbook ? "spreadsheet" : "super"))
        throw new Error(
          workbook
            ? "Select a standalone spreadsheet."
            : "Select a Super note.",
        );
      if (spec.mutating && note.locked)
        throw new Error("Unlock the note before editing its data.");
      const { result, nextText } = runSheetTool(
        name,
        note.text,
        args,
        revision(note.text),
      );
      if (!nextText) return result;
      this.requireWrites(name);
      if (this.relay) {
        const current = await this.delegate(
          name,
          String(args.changeTitle),
          { text: nextText },
          note,
        );
        return { ...result, revision: revision(current.text) };
      }
      await this.app.mutator.changeItem(note, (mutator: any) => {
        this.checkVaultEdit(note);
        if (this.noteByUuid(uuid).text !== note.text)
          throw new Error("Note changed during edit.");
        this.setDirectBody(note, mutator, nextText);
        this.logChange(note, mutator, name, String(args.changeTitle));
      });
      const current = await this.confirmDirectBody(uuid, nextText);
      return { ...result, revision: revision(current.text) };
    };
    return spec.mutating ? this.withEditingPresence(uuid, name, run) : run();
  }

  async deleteNote(uuid: string): Promise<void> {
    this.requireWrites("notes.delete");
    const note = this.noteByUuid(uuid);
    await this.app.mutator.setItemToBeDeleted(note);
    await this.headless.sync();
  }

  async listTags(): Promise<TagSummary[]> {
    this.requireTool("tags.list");
    await this.headless.sync();
    return this.visibleTags().map((t: any) => ({
      uuid: t.uuid,
      title: t.title ?? "",
    }));
  }

  async applyTags(
    noteUuid: string,
    change: {
      changeTitle?: string;
      add: readonly string[];
      remove: readonly string[];
    },
  ): Promise<{ uuid: string; tags: TagSummary[] }> {
    this.requireWrites("tags.apply");
    const note = this.noteByUuid(noteUuid);
    const addIds = new Set(change.add);
    const removeIds = new Set(change.remove);
    for (const uuid of addIds) {
      if (removeIds.has(uuid)) {
        throw new Error(`tag cannot be added and removed together: ${uuid}`);
      }
    }

    const additions = [...addIds].map((uuid) => this.tagByUuid(uuid));
    const removals = [...removeIds].map((uuid) => this.tagByUuid(uuid));
    const current = this.allTagItemsForNote(note);
    const finalByUuid = new Map(current.map((tag) => [tag.uuid, tag]));
    for (const tag of removals) {
      finalByUuid.delete(tag.uuid);
    }
    for (const tag of additions) {
      finalByUuid.set(tag.uuid, tag);
    }
    this.ensureRetainsScopedTag([...finalByUuid.values()]);

    for (const tag of removals) {
      if (current.some((candidate) => candidate.uuid === tag.uuid)) {
        await this.app.mutator.unlinkItems(tag, note);
      }
    }
    for (const tag of additions) {
      if (!current.some((candidate) => candidate.uuid === tag.uuid)) {
        const linked = await this.app.mutator.addTagToNote(note, tag, false);
        if (!linked) {
          throw new Error(
            `failed to add tag to note (vault mismatch): ${tag.uuid}`,
          );
        }
      }
    }
    if (
      finalByUuid.size !== current.length ||
      current.some((tag) => !finalByUuid.has(tag.uuid))
    )
      await this.logRelatedChange(
        noteUuid,
        "tags.apply",
        change.changeTitle ?? "Changed tags",
      );
    await this.headless.sync();
    return {
      uuid: noteUuid,
      tags: this.tagItemsForNote(this.noteByUuid(noteUuid)).map((tag) => ({
        uuid: tag.uuid,
        title: tag.title ?? "",
      })),
    };
  }

  async attachFile(input: {
    changeTitle?: string;
    noteUuid: string;
    path: string;
    name?: string;
    mimeType: string;
  }): Promise<{
    uuid: string;
    noteUuid: string;
    name: string;
    mimeType: string;
    size: number;
  }> {
    this.requireWrites("files.attach");
    const note = this.noteByUuid(input.noteUuid);
    const allowed = await resolveAllowedInputFile(input.path, this.fileRoots);
    if (allowed.size < 1 || allowed.size > this.maxAttachmentBytes) {
      throw new Error(
        `attachment size must be between 1 and ${this.maxAttachmentBytes} bytes`,
      );
    }
    const handle = await fs.open(allowed.path, "r");
    let bytes: Uint8Array;
    try {
      const stat = await handle.stat();
      if (!stat.isFile() || stat.size !== allowed.size) {
        throw new Error("attachment changed while it was being opened");
      }
      bytes = new Uint8Array(await handle.readFile());
    } finally {
      await handle.close();
    }
    if (bytes.byteLength !== allowed.size) {
      throw new Error("attachment changed while it was being read");
    }

    const fileName = input.name?.trim() || path.basename(allowed.path);
    if (
      fileName.length > 255 ||
      fileName !== path.basename(fileName) ||
      fileName === "." ||
      fileName === ".."
    ) {
      throw new Error("attachment name must be a safe basename");
    }
    if (
      input.mimeType.length > 255 ||
      !/^[a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*$/i.test(
        input.mimeType,
      )
    ) {
      throw new Error("invalid attachment MIME type");
    }

    const files = this.app.files;
    const operation = await files.beginNewFileUpload(
      bytes.byteLength,
      this.app.vaults.getItemVault(note),
    );
    if (!operation || typeof operation.getProgress !== "function") {
      throw new Error(
        clientErrorMessage(operation, "failed to begin attachment upload"),
      );
    }
    const chunkSize = files.minimumChunkSize();
    let chunkId = 1;
    for (let offset = 0; offset < bytes.length; offset += chunkSize) {
      const final = offset + chunkSize >= bytes.length;
      const error = await files.pushBytesForUpload(
        operation,
        bytes.subarray(offset, Math.min(offset + chunkSize, bytes.length)),
        chunkId++,
        final,
      );
      if (error) {
        throw new Error(
          clientErrorMessage(error, "failed to upload attachment bytes"),
        );
      }
    }
    const uuid = randomUUID();
    const file = await files.finishUpload(
      operation,
      { name: fileName, mimeType: input.mimeType },
      uuid,
    );
    if (!file || typeof file !== "object" || !("uuid" in file)) {
      throw new Error(
        clientErrorMessage(file, "failed to finalize attachment upload"),
      );
    }
    const associated = await this.app.mutator.associateFileWithNote(file, note);
    if (!associated) {
      await files.deleteFile(file).catch(() => undefined);
      throw new Error("failed to associate attachment with note");
    }
    await this.logRelatedChange(
      input.noteUuid,
      "files.attach",
      input.changeTitle ?? "Attached file",
    );
    await this.headless.sync();
    return {
      uuid,
      noteUuid: input.noteUuid,
      name: fileName,
      mimeType: input.mimeType,
      size: bytes.byteLength,
    };
  }

  async createEncryptedExport(input: {
    outputPath: string;
    overwrite: boolean;
  }): Promise<{ path: string; bytes: number; encrypted: true }> {
    this.requireTool("export.create");
    if (this.allowedFolderUuids)
      throw new Error(
        "Account exports are unavailable to a folder-scoped MCP token.",
      );
    if (this.vaultScope) {
      throw new Error(
        "account exports are unavailable to a vault-scoped MCP token",
      );
    }
    if (this.allowedTagUuids !== undefined) {
      throw new Error(
        "account exports are unavailable to a tag-scoped MCP token because tag filtering is not a cryptographic boundary",
      );
    }
    const outputPath = await resolveAllowedOutputFile(
      input.outputPath,
      this.exportRoots,
    );
    const result = await this.app.createEncryptedBackupFile.execute({
      skipAuthorization: true,
    });
    if (result?.isFailed?.()) {
      throw new Error(
        `failed to create encrypted export: ${String(result.getError?.() ?? "unknown error")}`,
      );
    }
    const backup = result?.getValue?.() ?? result;
    const serialized = JSON.stringify(backup);
    const bytes = Buffer.byteLength(serialized);
    if (bytes > this.maxExportBytes) {
      throw new Error(
        `encrypted export exceeds ${this.maxExportBytes} byte limit`,
      );
    }
    await writePrivateOutputFile(outputPath, serialized, input.overwrite);
    return { path: outputPath, bytes, encrypted: true };
  }

  async serverStatus(): Promise<{
    reachable: boolean;
    statusCode?: number;
    latencyMs: number;
  }> {
    this.assertActive();
    const started = Date.now();
    try {
      const response = await fetch(
        `${this.baseUrl.replace(/\/$/, "")}/healthcheck`,
        { signal: AbortSignal.timeout(5_000) },
      );
      return {
        reachable: response.ok,
        statusCode: response.status,
        latencyMs: Date.now() - started,
      };
    } catch {
      return { reachable: false, latencyMs: Date.now() - started };
    }
  }

  accountStatus(): {
    signedIn: boolean;
    writes: boolean;
    noteCount: number;
    tagCount: number;
    vaultCount: number;
    tagScope: {
      restricted: boolean;
      enforcement: "client-side-advisory";
      cryptographic: false;
      tagUuids?: string[];
    };
  } {
    return {
      signedIn: this.headless.isSignedIn(),
      writes: this.allowWrites,
      noteCount: this.notes().length,
      tagCount: this.visibleTags().length,
      vaultCount: this.visibleVaults().length,
      tagScope: {
        restricted: this.allowedTagUuids !== undefined,
        enforcement: "client-side-advisory",
        cryptographic: false,
        ...(this.allowedTagUuids === undefined || this.allowedFolderUuids
          ? {}
          : { tagUuids: [...this.allowedTagUuids].sort() }),
      },
    };
  }
}
