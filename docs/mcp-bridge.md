---
title: MCP Bridge
description: Run and secure the Standard Red Notes MCP bridge over stdio or authenticated HTTP.
---

# MCP Bridge

The MCP bridge is a real headless Standard Red Notes client. It signs in, keeps a
local client database, decrypts notes locally, and synchronizes changes back as
encrypted payloads. It is not a thin plaintext REST proxy.

This page documents the implemented runtime in
[`mcp/src/index.ts`](../mcp/src/index.ts). Its supported transports, tools, and
security boundaries are capabilities you can use now, subject to the explicit
configuration gates below.

{% include mermaid.html %}

## Available tools

| Tool | Access | Purpose |
| --- | --- | --- |
| `standard_red_notes_status` | Always callable | Report configuration, sign-in, transport, write mode, and background-sync health |
| `workbook.inspect`, `workbook.format` | Read, write respectively | Inspect standalone Spreadsheet notes and style a rectangular range without changing formulas or values |
| `format.inspect` | Read | Inspect Super note paths, text runs, settings and supported formatting options |
| `format.apply`, `format.insert`, `format.move`, `format.delete` | Write | Style selections, insert blocks, reorder or remove individual blocks |
| `spreadsheet.inspect`, `spreadsheet.readRange`, `spreadsheet.evaluate` | Read | Discover sheet IDs and revisions, read raw and calculated cells, preview formulas |
| `spreadsheet.create`, `spreadsheet.updateRange`, `spreadsheet.setFormula` | Write | Append a sheet, replace a rectangle or set one formula |
| `charts.inspect`, `charts.validate` | Read | Check Mermaid bindings and preview generated source |
| `charts.create`, `charts.linkData`, `charts.update`, `charts.unlink` | Write | Create, bind, reconfigure or detach a numeric Mermaid chart |
| `notes.list` | Read | List note IDs, titles, and update times with pagination |
| `notes.search` | Read | Search decrypted title/body text locally |
| `notes.read` | Read | Read one decrypted note, tags, vault, and timestamps |
| `notes.filter` | Read | Combine title, topic, vault, date, pin and archive filters |
| `notes.metadata` | Read | Inspect dates, flags, visible topics and vault without the note body |
| `notes.range` | Read | Page through a long note using UTF-16 offsets |
| `notes.links` | Read | Follow stored outgoing references or incoming backlinks |
| `notes.rename` | Write | Change the title only |
| `notes.pin`, `notes.archive` | Write | Set or clear the pin or archive flag |
| `notes.create` | Write | Create a note, optionally in a vault |
| `notes.update` | Write | Change title, body, or tags |
| `notes.delete` | Write | Delete a note |
| `tags.list` | Read | List account tags |
| `tags.search` | Read | Find topic IDs by name |
| `tags.apply`, `tags.add`, `tags.remove` | Write | Change topic links by UUID under the same grant |
| `files.attach` | Write | Attach a file from a configured directory |
| `export.create` | Read | Write an encrypted account backup in an approved directory |
| `account.status`, `server.status` | Read | Inspect visible counts and server availability |
| `vaults.list` | Read | List vaults and shared status |
| `vaults.create` | Write | Create a vault |
| `research.list`, `templates.list` | Read | Inspect reference metadata and available templates |
| `research.set`, `research.remove`, `templates.set`, `templates.apply` | Write | Manage references, designate templates or apply one to an empty note |
| `todos.list`, `bookmarks.list`, `reminders.list` | Read | Inspect tasks, bookmarks and reminders |
| `todos.add`, `todos.update`, `todos.remove` | Write | Manage checklist items |
| `bookmarks.add`, `bookmarks.update`, `bookmarks.remove` | Write | Manage note bookmarks |
| `reminders.set`, `reminders.snooze`, `reminders.remove` | Write | Schedule, defer or remove reminders |
| `notifications.list`, `notifications.events` | Read | Check reminder notifications or recent sync events. Events require explicit account-wide access |

## Connect a client

Open **Security → MCP tokens → Connect an MCP client**. Each key has its own setup panel.
The panel uses your account’s API base URL. Save the full three-part key when it is issued.
Reopening setup later shows a placeholder because the server only holds part of the key.
Use a fresh private data directory for each bridge. Each process runs under one account and scope.

- For local agents, build the bridge with Node 24+ and `yarn install` followed by `yarn build:mcp` at the repository root.
  Enter the absolute path to `mcp/dist/index.cjs` and your private data directory. Copy the stdio entry for
  your client’s configuration format. Substitute the saved key through the client’s secret store.
- For a hosted chat, run the bridge on a trusted host. The setup panel can generate a second random
  key for `MCP_HTTP_TOKEN`. Set the displayed environment variables and start `node mcp/dist/index.cjs`.
  Publish the loopback listener through an HTTPS proxy that supports streaming and forwards Authorization
  and MCP session headers. Supply the public URL ending in `/mcp` and the separate bearer header to your client.
  Never send the three-part Red Notes key to the remote chat. Clients requiring OAuth need an additional gateway.
- Check `standard_red_notes_status` and try an allowed read operation. If an older tool allowlist excludes
  the new sheet or chart operations, issue a replacement key with the needed tools selected.

## Formatting Super notes

Call `format.inspect` with a note UUID. It returns paths, a revision and a catalog of settings. Use
`offset` to page through 50 nodes at a time or `path` to inspect one subtree. Each index counts from zero.
For example, `[0, 0]` selects the first child of the first top-level block. Check the returned type before editing.

A `format.apply` request can contain up to 64 ordered edits. The entire batch is rejected on a validation
error. Edits resolve against the result of earlier edits. When splitting multiple runs, start at the end.
The following example assumes the first paragraph has a text run containing one occurrence of March.

```json
{
  "uuid": "<note UUID>",
  "revision": "<revision from format.inspect>",
  "changeTitle": "Center the heading and highlight March",
  "edits": [
    {"path":[0],"settings":{"level":2,"alignment":"center","styles":{"line-height":"1.5"}}},
    {"path":[0,0],"expectedText":"March","settings":{"addMarks":["bold","highlight"],"styles":{"color":"#24387a"}}}
  ]
}
```

Use `textRuns: true` alongside a block path and settings to style every text run in a paragraph,
list or table. Use `marker` to change list numbering or bullet presets.
Use `marks` to replace the full set, or `addMarks` and `removeMarks` to preserve other marks.
Set one style property to null to remove it. Supply `replacement` together with `expectedText` to
change text. For hyperlinks set `link` on a text run or `unlink: true` on a link node.

Use `format.insert` with `blockType`, optional top-level `position`, and the appropriate
`text`, `items`, `values` or `settings`. For example, a table takes a rectangular array of string
values. Use `format.move` with a top-level path and final position. `format.delete` requires
the exact block type and a separate tool grant, disabled by default.

The catalog describes supported serialized note fields. Local preferences, credentials,
file payloads, remote embed permissions and arbitrary executable content are outside the formatting API.
Grant broad note editing tools only to trusted clients. In particular, `notes.update` can replace
a complete note body even if a targeted formatting tool is disabled.

## Standalone workbook formatting

For a standalone Spreadsheet note, use `workbook.inspect` with the note UUID. Pass a zero-based
`sheetIndex` and an A1 `range` to inspect values, formulas and formatting. Use `workbook.format` with
the same arguments, a revision, a change title and settings such as
`{"bold":true,"background":"#dceafa","textAlign":"center","format":"0.00"}`.
Set individual fields to null to reset them. The 1,000-cell limit also applies to workbooks.
These tools leave formulas and cell data intact. Live Mermaid bindings use tables in the same Super note.

## Linked charts and spreadsheets

In a Super note, drag across spreadsheet cells and choose **Link** in a numeric Mermaid block.
Use **Highlight source** to trace the columns or **Trace data point** to find a row.
In split or graphical mode, edit a chart’s linked data grid to change the source table directly. The formula bar previews A1 references, addition and SUM. Select a range and choose **Σ SUM ↓**
to preview a total in the cell below. Check the target before applying it.

For the assistant or MCP, start with an existing Super note UUID. MCP can also create a new one
with `notes.create` and `superNote: true`. Each write requires a descriptive `changeTitle` and the current
`revision` returned by inspection or the previous write. After a conflict, inspect again and review
the target before retrying.

1. Call `spreadsheet.inspect` with the note UUID. To append a sheet, call `spreadsheet.create` with
   the following arguments, substituting your UUID and revision.

   ```json
   {
     "uuid": "<note UUID>",
     "revision": "<revision>",
     "changeTitle": "Record March sales",
     "sheetId": "march",
     "columns": ["Product", "Units"],
     "values": [["Paper", "5"], ["Ink", "=B1+B1"], ["Total", "=SUM(B1:B2)"]]
   }
   ```

2. Use `spreadsheet.readRange` with the UUID, `sheetId` and `range` of `A1:B3`. Headers are separate.
   Range operations are limited to 1,000 cells. Updates require a matching rectangle of strings.
   Use `spreadsheet.evaluate` with a single cell and a `formula` to preview a change.
3. Call `charts.validate` with the same UUID and sheet ID, `chartType` of `pie`, `label` 0, `value` 1
   and `endRow` 2 to exclude the total. Send the same arguments plus revision and title to `charts.create`.
   Data rows start at 1. Column indexes and the `chartIndex` from `charts.inspect` start at 0.
4. Supported types are `pie`, `xychart`, `treemap`, `radar`, `venn`, `journey`, `quadrantChart` and `sankey`.
   The optional `extra` column supplies a second XY series. It is required for quadrant Y coordinates
   and Sankey destinations. Unlinking restores the stored Mermaid source. Newly generated charts
   keep their initial generated source as the fallback.

## Note activity

Supply `changeTitle` on note creation, updates, renames, pin and archive changes,
topic edits, and attachments. Use a short description of the specific change,
such as "Recalculate March expenses". The limit is 120 characters. This field
is separate from `title`, which changes the note's name.

The encrypted note holds up to 50 MCP history entries for 90 days. The AI
changes panel shows the time, tool and title. These entries do not contain
undo snapshots. Deleting the note also deletes its history.

While editing an existing note, the bridge sends the note ID and an activity
flag to the gateway. A signed-in viewer on the same account checks for that
activity while the note is visible. The viewer relays the MCP participant via
existing collaboration awareness. The gateway needs Redis and expires the
activity ten seconds after the last signal. No change title or note body is
sent with presence. Older gateways can still sync the encrypted log.

Write tools require `STANDARD_RED_NOTES_ALLOW_WRITES=1`. A read-only MCP token
forcibly disables writes even if that environment variable is set.

{% include safety-alert.html
  level="danger"
  title="Agent note deletion has no per-call prompt"
  body="notes.delete tombstones and synchronizes the note without a per-call confirmation. Keep the bridge read-only unless deletion is intentionally required. Before enabling it, export or back up the vault and make the agent verify the exact note UUID with notes.read."
%}

## Authentication choices

In **Security → MCP tokens**, select a private vault, shared vault or folder, choose **Read/write**,
and select the note tools to grant. The default is read-only. Enable writes
on the bridge as well. Existing read-only tokens need to be replaced.
For shared vault and folder writes, update the server, web app and bridge together.
Revoke old MCP sessions and issue a new key. Keep the issuing app online, unlocked
and signed in. Redis carries short-lived encrypted requests. The app checks the
grant and your current permissions before applying each edit with your local
keys. The bridge never receives your signing key. If the device is unavailable,
check the note before retrying a timed-out write.

Folder access covers direct members. The bridge enforces folder boundaries
within the keys it can decrypt, so run it only on a trusted host.
A vault token contains only
that vault’s items keys. The bridge can sync encrypted account data but can
decrypt only items covered by those keys. Reissue the token after a key rotation
to include new keys. Vault and topic restrictions disable account exports.

Expand **MCP tools** to search and select individual operations. The updated
bridge enforces these choices. Existing tokens retain their previous permissions.
Tool filters govern bridge calls. For example, `notes.update` can still edit a
title when the dedicated `notes.rename` tool is disabled.

Prefer a dedicated MCP token in read-only mode:

```text
STANDARD_RED_NOTES_MCP_TOKEN=<revocable-token>
STANDARD_RED_NOTES_SERVER_URL=https://notes.example.test
STANDARD_RED_NOTES_ALLOW_WRITES=0
```

Alternatively, the bridge can use:

```text
STANDARD_RED_NOTES_EMAIL=automation@example.test
STANDARD_RED_NOTES_PASSWORD=<account-password>
STANDARD_RED_NOTES_MFA_CODE=<current-code>
```

Do not place credentials in a checked-in MCP client configuration. Use the
client’s secret mechanism, a protected environment file, or an OS secret store.

{% include safety-alert.html
  level="danger"
  title="A full MCP token grants decrypting access"
  body="The three-part token contains the client-only secret needed to unwrap account items keys, so the bridge does not need the account password and anyone who steals the full token can read synchronized notes. Read-only mode prevents mutation, not disclosure."
  link_url="/security-and-account.html#authentication-controls"
  link_text="Compare credential boundaries"
%}

Creating a dedicated automation account limits which notes the bridge can ever
sync. Selecting tags while creating a token does **not** currently provide that
isolation.

## Scope and revocation limits

Writing requires all applicable permissions.

- Token authentication must grant `write` access.
- The bridge must have `STANDARD_RED_NOTES_ALLOW_WRITES=1`.
- When the token contains a tool list, it must include the requested operation.

The bridge filters visible notes and tags by selected topic UUIDs after sync.
Topic filters are advisory because they share the underlying items keys.

Deleting a token prevents it from authenticating again. It does **not**
invalidate a session already minted from that token, stop a running bridge,
erase its local database, or retract plaintext already returned to an agent.
After a token leak:

1. Delete the token so it cannot create another session.
2. Stop every bridge process that used it.
3. Revoke the corresponding account session or all unknown sessions.
4. Rotate any exposed MCP HTTP bearer token and hosted-model credential.
5. Securely remove the exact `STANDARD_RED_NOTES_DATA_DIR` only after confirming
   it is the intended bridge profile and no recovery evidence is needed.
6. Treat notes already returned to the agent or model as disclosed.

## Local stdio transport

Stdio is the default and is the safest choice for a desktop agent that can spawn
the bridge:

```text
MCP_TRANSPORT=stdio
STANDARD_RED_NOTES_SERVER_URL=http://127.0.0.1:3001
STANDARD_RED_NOTES_MCP_TOKEN=<token>
STANDARD_RED_NOTES_ALLOW_WRITES=0
STANDARD_RED_NOTES_DATA_DIR=/private/path/srn-mcp
```

Build and start from the repository root:

```bash
yarn build:mcp
yarn start:mcp
```

The MCP client should launch the built command directly and communicate only
over its standard input/output. Keep ordinary diagnostic logging off stdout so
it cannot corrupt the protocol stream.

## Authenticated HTTP transport

HTTP mode is intended for a long-lived sidecar:

```text
MCP_TRANSPORT=http
MCP_HTTP_PORT=3010
MCP_HTTP_TOKEN=<long-random-bearer-token>
```

The server refuses to start HTTP mode without `MCP_HTTP_TOKEN`. Clients connect
to `/mcp` and send:

```http
Authorization: Bearer <MCP_HTTP_TOKEN>
```

The bearer comparison is constant-time. This protects the MCP transport, while
`STANDARD_RED_NOTES_MCP_TOKEN` or the account credentials authenticate the
bridge to Standard Red Notes. They are separate credentials and should be
rotated independently.

{% include safety-alert.html
  level="danger"
  title="HTTP mode listens on every IPv4 interface"
  body="HTTP mode currently binds to 0.0.0.0 and has no bind-host setting. Do not publish that port directly: restrict it with the host firewall or container port mapping, and place any non-local access behind a TLS-authenticated reverse proxy. The bearer token does not make plaintext public-internet transport safe."
  link_url="/operations-hardening.html#docker-image-and-runtime-hardening"
  link_text="Harden the exposed runtime"
%}

## Runtime settings

| Variable | Default | Meaning |
| --- | --- | --- |
| `STANDARD_RED_NOTES_SERVER_URL` | `http://localhost:3001` | Standard Red Notes front door |
| `STANDARD_RED_NOTES_DATA_DIR` | `/var/lib/standard-red-notes-mcp` | Persistent headless-client state |
| `STANDARD_RED_NOTES_SYNC_INTERVAL_MS` | `10000` | Background sync interval |
| `STANDARD_RED_NOTES_ALLOW_REGISTER` | Off | Register the configured email rather than sign in |
| `STANDARD_RED_NOTES_ALLOW_WRITES` | Off | Enable write tools, subject to token scope |
| `MCP_TRANSPORT` | `stdio` | `stdio` or `http` |
| `MCP_HTTP_PORT` | `3010` | HTTP listener port |

Registration is an exceptional bootstrap action. Disable
`STANDARD_RED_NOTES_ALLOW_REGISTER` immediately after account creation.

## Data path

```mermaid
sequenceDiagram
  participant Agent
  participant MCP as MCP bridge
  participant Local as Local client state
  participant Server as SRN server
  Agent->>MCP: notes.search
  MCP->>Local: Search decrypted notes
  MCP-->>Agent: Matching title/snippet
  MCP->>Server: Background encrypted sync
  Server-->>MCP: Encrypted changes
  MCP->>Local: Decrypt and persist
```

An AI agent receives the tool results returned to it. If the agent uses a hosted
model, that provider may receive note content. A read-only MCP token prevents
mutation; it does not prevent disclosure through successful reads.

## Health and troubleshooting

Call `standard_red_notes_status` first. Check:

- `accountConfigured`;
- `signedIn`;
- `syncHealthy`;
- `consecutiveSyncFailures`; and
- `lastSyncError`.

A signed-in bridge with repeated background-sync failures is unhealthy even if
the MCP protocol still responds. Confirm the server URL, whether new token
authentication is allowed, local data-directory permissions, current session
state, and server health. The initialization path deliberately retries after
transient failures rather than caching a failed sign-in forever.

The MCP E2E suite covers protocol behavior, read-only token behavior, rejection
of revoked-token reauthentication, account lifecycle, encryption on the wire,
offline recovery, conflicts, collaboration, files, server restart, MFA, and
backup round trips.
