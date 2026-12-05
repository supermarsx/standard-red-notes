export default {
  adminSecurityIntro:
    'This instance’s security posture and the runtime anti-abuse controls, grouped into subtabs. The Overview is a read-only summary; each item links to where its control actually lives.',
  adminSecurityOverviewHelp:
    'An at-a-glance view of this instance’s security posture, pulled together from settings that already live across the other Admin tabs. This is a read-only summary — each item links to where its control actually lives.',
  adminSecurityAdminAccessHelp:
    'Admin access is the persisted <role/> role. Bootstrap it locally after registration with <command/>, then manage it directly or through a group on the Groups & roles tab. Every admin action is re-verified against this server-controlled role, so revoking the role takes effect on the next session refresh.',
  adminSecurityEventsHelp:
    'The latest security-relevant entries from the audit log: sign-ins and sessions, changes to sensitive settings (credentials, 2FA, admin feature gates), and privilege attributions (roles, group membership, invites, approvals) — including failed attempts. Newest first; the full, paginated record lives on the Logs tab.',
  adminSecurityTwoFactorHelp:
    '2FA is opt-in per user and enforced by the auth server at sign-in. There is no instance-wide 2FA toggle to surface here. An admin can reset a locked-out user’s 2FA from the Users tab — this clears their authenticator secret, so verify such requests out-of-band first. Each reset is written to the audit log.',
  adminSecurityPrivacyHelp:
    'Operator-level switches (set in the server environment) that affect whether note content leaves the end-to-end-encrypted boundary for a server-side feature. Read-only here; each is configured on the tab noted.',
  adminSecurityOcrHelp:
    'When on, images are decrypted on the server to extract text — they leave the E2E boundary. Off is the privacy-safe state. (Server tab)',
  adminSecurityWorkflowsHelp:
    'When on, entitled users can discover the external n8n link. It does not send note data or grant n8n access; separately configured workflow credentials define any data exposure. (Server tab)',
  adminSecurityAiHelp:
    'When configured, prompts and selected content are sent to the AI provider. Manage on the AI tab.',
  adminSecurityAiConfiguredHelp:
    'Configured ({{providers}}). Prompts/content sent to AI go to the provider. Manage on the AI tab.',
  adminSecuritySessionsHelp:
    'Sessions are backed by refreshable access/refresh tokens issued by the auth server. Token lifetimes are fixed in the server configuration and are not exposed to this panel. The session/token cache state (Redis) is shown below when the server reports it.',
  adminSecurityEnvironmentHelp:
    'Several security-relevant settings are intentionally not runtime-editable and are changed only by editing the server environment and redeploying: <registrationFlag/> (hard signup block), token lifetimes, and the OCR / Workflows / AI-provider master switches shown above. This tab reflects their live values but does not change them. Administrator roles are persisted server-side and managed separately.',
  adminSecurityTrafficHelp:
    'Per-IP rate limiting on the unauthenticated auth surfaces (login, registration, magic-link, recovery), an admin-managed IP allow/block list, and live throttle counters. Tiers are tunable at runtime; a Redis outage fails <em>open</em> (limits and the block list are best-effort, so a cache blip never locks users out).',
  adminSecurityNoRedisTraffic:
    'This deployment has no Redis cache configured, so the rate-limit tiers, IP lists and telemetry are inactive.',
  adminSecurityWebsocketLimitsHelp:
    'Per-socket JSON message rates, burst capacity and waiting queue limits. Normal traffic continues immediately; excess traffic is recorded as THROTTLED, separately from blocked IPs. Binary file-transfer limits are separate.',
  adminSecurityWebsocketCapacityHelp:
    '1 MiB = 1,048,576 bytes. Burst capacity allows short peaks; sustained rates refill it over time. Queue limits bound pending messages, not saved notes.',
  adminSecurityWebsocketUnavailableHelp:
    'WebSocket traffic settings were not reported by this server. Refresh after updating the server.',
  adminSecurityBlockListHelp:
    'A blocklisted client IP is rejected (403) before any rate-limit tier. Accepts an IP, an IPv4 CIDR (a.b.c.d/24) or an IPv6 literal.',
  adminSecurityAllowListHelp:
    'An allowlisted IP bypasses the rate-limit tiers. Allow wins over block, so you cannot lock yourself out.',
  adminSecurityAccountLockoutHelp:
    'Accounts currently rate-limited by the failed-login lockout, and the container CLI equivalents.',
  adminSecurityLockedAccountsHelp:
    'Accounts currently rate-limited by the failed-login lockout. Unlocking clears the attempt counters so the user can sign in again. The identifier is whatever the failed attempts were keyed on (a user id or email).',
  adminSecurityCliHelp:
    'The same tiers, IP lists and lockout config are viewable/manageable from the container CLI: <limitsCommand/>, <listCommand/>, <blockCommand/>.',
  adminSecurityIpExample: 'e.g. {{example}}',
  adminSecurityIpExamples: 'e.g. {{host}} or {{range}}',
}
