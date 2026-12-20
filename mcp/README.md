# Scoped tokens in the MCP bridge

The encrypted v1 grant carries `{v:1,itemsKeys,tools}`. Folder grants use
`{v:2,folderItemsKeys,folderUuids,tools}` with at least one folder and no
`itemsKeys` field. This keeps older bridges from accepting the keys while
ignoring the folder restriction. The tool list is optional. An empty list
grants no operations that require tool permission.

Only direct Note references on the selected decrypted Folder items contribute
to the union. Child folders do not expand it. Tag and vault restrictions
further narrow the result. Missing or deleted folders contribute nothing.
Version 2 folder grants disable writes. All folder grants disable account exports. Lists, counts and links
use visible notes, and tag and vault listings include only related metadata.
Reads that normally use cached data refresh folder membership before answering.

## Private vault writes

Enable `STANDARD_RED_NOTES_ALLOW_WRITES=1` and grant write access to a private
vault. Each wrapped vault key must identify the same `vault.primaryKeyUuid`
and key system. Reissue older grants to enable writes. A missing or mismatched
primary key never falls back to another vault key or the account default.

The bridge supports note creation, title and body edits, rename, pin, archive,
and in-note formatting, spreadsheet, workbook and chart edits. Creation targets
the granted vault automatically. Omit tags. A tag restriction also blocks
creation. The bridge rejects deletion, tag changes, file attachments, exports
and vault creation. Shared vaults and folders require delegation for writes.

## Delegated writes

Version 3 grants contain `{v:3,relayKey,itemsKeys,folderUuids?,tools}`.
Enable `STANDARD_RED_NOTES_ALLOW_WRITES=1` and keep the signed-in web client
that issued the grant online. Sync stays read-only. The bridge checks the
authenticated relay token UUID, encrypts each edit for the web client and
refreshes after the web client applies it. The bridge submits once. It polls
status for 45 seconds and allows up to two more seconds for one final receipt
read, always within token expiry. A timeout does not prove a write failed.
Refresh with `charts.inspect` and `notes.read` before deciding whether another
edit is needed. A dirty local edit can still sync later. Wait until inspection
returns a clean revision and use that revision for any new edit.

Delegated edits support plain note creation without tags, title and body
changes, pin, archive, formatting, spreadsheet and chart edits, and granted
productivity operations. Template sources must be visible in the same vault.
Deleting notes and changing tags are unavailable.

Token sessions use a separate cache per server and token under the configured
data directory. The first launch resyncs without importing an earlier account's
keychain or pending writes. Existing cache files are left untouched.

## Trust limits

Run the bridge only on a trusted host. A folder grant still supplies the
underlying account or vault items keys. Anyone controlling the process or
holding the full token could use a different client to bypass the filter.
The bridge can decrypt data outside the selected folders. Anyone able to
edit folder membership can change which notes become visible after sync.
Visible note bodies are returned intact and may mention other notes or
contain embedded data. Every caller sharing a bridge uses its credentials.

The bridge trusts the authentication server and local clock. The server
returns `mcp_scope.expiresAt` in epoch milliseconds or explicit `null` for
no deadline. Only legacy v1 accepts an omitted deadline. The bridge checks
the deadline at sign-in and before and after operations, including cached
reads. Background polling stops at its next check. Expiry cannot erase
previously disclosed data or undo work already in flight. Earlier revocation
depends on the server rejecting the session and the bridge observing that
rejection. Sync reflects the latest state the server supplied.
