# Scoped tokens in the MCP bridge

The encrypted v1 grant carries `{v:1,itemsKeys,tools}`. Folder grants use
`{v:2,folderItemsKeys,folderUuids,tools}` with at least one folder and no
`itemsKeys` field. This keeps older bridges from accepting the keys while
ignoring the folder restriction. The tool list is optional. An empty list
grants no operations that require tool permission.

Only direct Note references on the selected decrypted Folder items contribute
to the union. Child folders do not expand it. Tag and vault restrictions
further narrow the result. Missing or deleted folders contribute nothing.
Folder grants disable writes and account exports. Lists, counts and links
use visible notes, and tag and vault listings include only related metadata.
Reads that normally use cached data refresh folder membership before answering.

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
