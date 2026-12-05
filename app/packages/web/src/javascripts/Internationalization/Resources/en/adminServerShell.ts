export default {
  adminServerSettingsTitle: 'Server settings',
  adminServerSettingsHelp:
    'Saved values override the environment until cleared. The label next to each setting shows its active source.',
  adminServerSettingsUnavailable:
    'This server does not provide {{endpoint}}. Update the server to edit these settings.',
  adminServerUpdateCheckUrl: 'Update check URL',
  adminServerUpdateCheckUrlHelp:
    'The source the server checks for new releases. Settings → General → Updates uses this source. To remove the override, leave the field empty and save.',
  adminServerPluginsRepo: 'Plugins repository URL',
  adminServerPluginsRepoHelp:
    'The base URL for browsing plugins in Settings → Plugins. The server fetches {{file}} and serves it from its own origin so the browser’s content security policy allows it. Clear the override to use the Standard Notes repository.',
  adminServerPluginSameOrigin: 'Same-origin plugin rendering',
  adminServerPluginSameOriginHelp:
    'Serves files from the configured repository at {{endpoint}}, so the sandboxed iframe can load under {{directive}} without changing the content security policy. The server restricts requests to the configured repository and checks for SSRF. Enable this only for repositories you trust. Plugins can communicate through their message API and cannot access the notes origin. When disabled, external plugins remain blocked by the security policy.',
  adminServerNextcloudHelp:
    'This switch enables scheduled Nextcloud backups for the instance. Backups run for each user only if they also opt in. Manage individual access in Users.',
  adminServerEnterUrl: 'Enter a full HTTP or HTTPS URL. Leave the field empty to clear the override.',
  adminServerSettingSaved: 'Saved “{{setting}}”.',
  adminServerSettingCleared: 'Cleared the override for “{{setting}}”.',
  adminServerSettingEnabled: 'Enabled “{{setting}}”.',
  adminServerSettingDisabled: 'Disabled “{{setting}}”.',
  adminServerMasterSwitches: 'Feature master switches',
  adminServerMasterSwitchesHelp:
    'These read-only switches come from the server environment. A feature is available to a user only when its master switch and that user’s flag are both on. Manage user flags in Users. To change these switches, edit the environment and redeploy.',
  adminServerUpdateCheck: 'Update check',
  adminServerCurrentVersion: 'Current version {{version}}',
  adminServerNextcloudBackups: 'Nextcloud backups',
  adminServerClientIp: 'Client IP resolution',
  adminServerClientIpHelp:
    'The server uses the resolved client IP for rate limits, allow and block lists, and session records. Trust forwarded headers only behind a proxy that sets them and strips incoming copies. To change these read-only boot settings, edit the server environment and redeploy.',
  adminServerTrustedProxy: 'Trusted proxy',
  adminServerTrustedProxyHelp: 'The upstream hops Express trusts for {{header}} headers.',
  adminServerProxyDefault: 'Default (loopback/private)',
  adminServerClientIpHeader: 'Trusted client-IP header',
  adminServerClientIpHeaderHelp: 'The named header that supplies the client IP when a trusted proxy sets it.',
  adminServerIpHeaderDisabled: 'Off ({{property}} only)',
  adminServerSettingsLoadFailed: 'Could not load the editable server settings.',
  adminServerSettingsSaveFailed: 'Failed to save the server setting.',
  adminLoggingSaved: 'Server log level set to “{{level}}”.',
  adminLoggingHelp:
    'The log level controls what the server writes. A change takes effect within about 30 seconds without restarting or redeploying. The filter on the Logs tab only changes which existing entries are shown.',
  adminLoggingUnavailable: 'This server does not provide {{endpoint}}, so the log level cannot be changed here.',
  adminLoggingLevel: 'Log level',
  adminLoggingLevelHelp: 'From least to most verbose: {{levels}}. The default is {{defaultLevel}}.',
  adminLoggingLevelLabel: 'Server log level',
  adminLoggingScope:
    'This updates {{gateway}} (including its in-process WebSocket gateway) and {{services}}, including their worker processes. The all-in-one deployment also updates {{home}}. Processes read {{path}} at startup and every 30 seconds. The web client, MCP, n8n, database, cache and supervisord keep their own settings. In custom deployments, only processes sharing that settings file are updated.',
  adminServerHealthHelp:
    'The server checks whether its core dependencies are reachable when you request it. This page was loaded through the API gateway.',
  adminServerReportHelp:
    'Copy report includes server health, this client’s sync transport and the deployment marker. It shows whether settings are configured and omits URLs, hosts, ports, tokens and keys.',
  adminServerStatusEndpointError: 'Could not load server status. The endpoint may not be available on this server.',
  adminServerStatusLoadError: 'Could not load server status.',
  adminServerHealthy: 'OK',
  adminServerUnavailable: 'Down',
  adminServerHealthTitle: 'Server health',
  adminServerRefresh: 'Refresh',
  adminServerAuth: 'Auth server',
  adminServerAuthDetails: 'Accounts, sessions, settings',
  adminServerDatabase: 'Database',
  adminServerRedisCache: 'Cache (Redis)',
  adminServerGatewayRedisCache: 'Gateway cache (Redis)',
  adminServerReachable: 'Reachable',
  adminServerUnreachable: 'Unreachable',
  adminServerConfigured: 'Configured',
  adminSettingSourceEnvironment: 'From environment',
  adminSettingSourceOverride: 'Saved override',
  adminSettingSourceDefault: 'Default',
  adminSettingSourceHelp:
    'A saved override takes precedence over the server environment. Default applies when neither supplies a value.',
  adminServerIntroduction:
    'Manage instance configuration, health and integrations. Saved settings override the matching environment variables until cleared.',
  adminRegistrationTab: 'Registration & signups',
  adminServerHealthTab: 'Health & services',
  adminServerIntegrationsTab: 'Integrations',
  adminServerLoggingTab: 'Logging',
  adminRegistrationTitle: 'Registration',
  adminRegistrationDisable: 'Disable new signups',
  adminRegistrationDisableHelp:
    'Block new accounts from signing up on this instance. Enforcement also depends on the {{variable}} environment setting.',
  adminRegistrationEnvironmentBlocked: 'The environment setting is enabled and blocks signups.',
  adminRegistrationEnvironmentUnset: 'The environment setting is not set.',
  adminRegistrationUpdateFailed: 'Failed to update the registration setting.',
}
