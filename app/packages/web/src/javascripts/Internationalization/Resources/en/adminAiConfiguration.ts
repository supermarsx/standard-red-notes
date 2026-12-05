export const adminAiConfiguration = {
  adminAiConfigTitle: 'AI configuration',
  adminAiConfigIntro:
    'Configure AI providers for the assistant on this server. API keys are write-only. Saved settings override the corresponding environment values. Clear a saved setting to restore the value from the environment.',
  adminAiConfigUnavailable:
    'This server does not support AI provider settings here. Update to a server version that provides the {{endpoint}} endpoint.',
  adminAiConfigLoadError: 'Could not load the AI server settings.',
  adminAiConfigSaveFailed: 'Could not save the setting on the server.',
  adminAiConfigProfilesSaved: 'Assistant profiles saved.',
  adminAiConfigBackendsSaved: 'Backend profiles saved.',
  adminAiConfigAssignmentsSaved: 'Profile assignments saved.',
  adminAiConfigKeyRequired: 'Enter an API key first.',
  adminAiConfigKeySaved: 'API key saved.',
  adminAiConfigKeyCleared: 'Saved API key cleared.',
  adminAiConfigClearKeyFor: 'Clear the saved API key for {{provider}}?',
  adminAiConfigClearKeyHelp:
    'This removes the saved key from the server. If an environment key is configured, it becomes active again. Otherwise the provider has no key configured.',
  adminAiConfigClearKey: 'Clear key',
  adminAiConfigInvalidUrl: 'Enter a full URL beginning with http:// or https://, or leave it empty to clear.',
  adminAiConfigUrlCleared: 'Saved URL cleared.',
  adminAiConfigUrlSaved: 'URL saved.',
  adminAiConfigInvalidDailyLimit:
    'Enter a whole number of daily requests. Enter 0 or leave the field empty for unlimited requests.',
  adminAiConfigInvalidTokenLimit:
    'Enter a whole number of tokens. Enter 0 or leave the field empty for unlimited tokens.',
  adminAiConfigLimitCleared: 'Limit removed. Usage is now unlimited.',
  adminAiConfigLimitSaved: 'Limit saved.',
  adminAiConfigSingleProvider: 'Single-provider settings',
  adminAiConfigSingleProviderHelp:
    'These fields supply the default profile if there are no named profiles. Use named profiles above to configure multiple providers.',
  adminAiConfigAnthropicHelp:
    'Set or replace the API key for Anthropic Claude models. The current key is never displayed.',
  adminAiConfigProviderKey: 'API key for {{provider}}',
  adminAiConfigKeyPlaceholder: 'Set API key (write-only)',
  adminAiConfigSaveKey: 'Save key',
  adminAiConfigOpenaiCompatible: 'OpenAI-compatible',
  adminAiConfigOpenaiHelp:
    'Use OpenAI, OpenRouter, LM Studio, or any OpenAI-compatible provider. Enter the provider’s base URL and its API key. Local providers often accept any key.',
  adminAiConfigBaseUrl: 'Base URL',
  adminAiConfigBaseUrlHelp: 'Leave the base URL empty and save to clear the override.',
  adminAiConfigSaveUrl: 'Save URL',
  adminAiConfigOllama: 'Ollama (native API)',
  adminAiConfigOllamaHelp:
    'Enter the URL for Ollama’s native API. It does not require an API key. For its OpenAI-compatible API, use the section above. Leave this field empty to disable the native connection.',
  adminAiConfigInternetTitle: 'Internet access',
  adminAiConfigInternetHelp:
    'Allow assistant web searches and page retrieval for all users and modes. The usual approvals still apply, and searches require a configured search provider.',
  adminAiConfigInternetUnavailable: 'Internet access policy is not reported by this server.',
  adminAiConfigInternetAllow: 'Allow internet access',
  adminAiConfigInternetSaved: 'Internet access policy saved.',
  adminAiConfigInternetReset: 'Internet access policy reset.',
  adminAiConfigLimits: 'Limits',
  adminAiConfigDailyHelp:
    'Daily AI request limit per user on this server. Enter 0 or leave it empty for unlimited requests. Use the Users tab for individual AI permissions and request limits.',
  adminAiConfigDailyLimit: 'Daily request limit per user',
  adminAiConfigSaveLimit: 'Save limit',
  adminAiConfigTokenLimits: 'Token limits per user',
  adminAiConfigTokensHelp:
    'These token limits apply over rolling windows. The server refuses new requests at either limit and lets active requests finish. Enter 0 or leave a field empty for unlimited tokens. The server counts provider-reported tokens when available and otherwise estimates usage from message length.',
  adminAiConfigFiveHours: '5-hour window (tokens)',
  adminAiConfigWeek: 'Weekly window (tokens)',
}
