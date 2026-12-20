# Client health

Open **Preferences → Admin → Client health** on a server with Redis. The pane polls once a minute while Admin is visible. The banner on the other Admin tabs opens the same view. No email, webhook or background alert job is configured.

## Reporting

Reporting is on by default. A signed-in user can disable **Preferences → Sync → Share client health with this server** for the current account and workspace on this device. The choice is stored locally. Clearing local storage restores the default. The web client, desktop renderer and mobile web view collect counts only while running. They cannot detect a native process kill or report a failure before the reporter starts. An empty dashboard means there is no evidence about client health.

Reports use the authenticated session. The gateway accepts only a platform, numeric version, short build revision and predefined counters. No note IDs, note content, stack traces, error messages, URLs or keys are included in the report body. Normal server authentication and access logging still apply. Administrators receive aggregates. Small cohorts can reveal the activity of one session.

A visible client sends a heartbeat every 15 minutes. Counters are batched in memory for up to a minute while online, with an earlier attempt for errors. Failed requests back off for five minutes. Closing the workspace, signing out or disabling reporting discards unsent counters. Counts can be incomplete or repeated if delivery fails after the server records a report.

## Reading the dashboard

- Each row covers a UTC day. Redis estimates distinct reporting and affected sign-in sessions with HyperLogLog. A session is affected when any issue counter is present. A session can appear under multiple builds. Daily totals deduplicate across builds.
- The sync failure rate uses failed syncs divided by completed plus failed syncs. HTTP failures are counted separately. Conflict items may repeat across retries. Conflict copies count newly created notes.
- Error groups identify a UI area and exception category. They count events, so repeated errors or multiple handlers can produce more than one event per incident.
- Today's alerts trigger at five errors, five conflict copies, 10% failed syncs with at least 20 attempts, or 20% affected with at least ten sessions.
- Possible regressions compare a build today to other builds of the same or earlier version on the same platform over the preceding six days. The thresholds are a five percentage point increase in sync failures or a ten point increase in affected sessions. Each sample needs 20 attempts or sessions respectively. Historical sessions are counted per build per day. Use these signals to investigate before attributing a problem to a release.

The gateway accepts up to 12 batches per account per minute, 1,000 per counter per batch and 64 distinct releases per day. Daily keys expire seven days after the last update. A Redis outage returns HTTP 503. Old data stays marked stale. The optional endpoint does not change the app's normal server availability indicator.
