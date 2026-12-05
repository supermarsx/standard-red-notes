export default {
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
