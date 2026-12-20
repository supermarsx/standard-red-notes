export default {
  personalSubscription: 'My ChatGPT subscription',
  personalSubscriptionHelp:
    'Pair your own subscription for Assistant. This server stores your encrypted token and relays messages to ChatGPT. Choose a model and effort supported by your plan. Chats can override these defaults.',
  personalEffort: 'Reasoning effort',
  personalAuto: 'Model default',
  personalReset: 'Use my defaults',
  personalPlanDefault: 'Default',
  personalModelUnavailable: 'The saved model is unavailable for this subscription. Choose another model.',
  personalModelsLoading: 'Loading ChatGPT models…',
  personalModelsFailed: 'Could not load models for this subscription.',
  personalModelsRetry: 'Retry',
  personalModelsChanged: 'Your previous choice is unavailable. The supported default is shown.',
  personalUse: 'Use my subscription and save defaults',
  personalManaged: 'Use the server profile',
  personalSaved: 'Saved',
  assistantConnectLocal: 'The assistant runs its tools in your browser and decrypts notes on this device.',
  assistantConnectDirect:
    'Your browser connects to the OpenAI-compatible endpoint you choose. Your API key is stored in encrypted synced preferences and sent only to that endpoint.',
  assistantConnectProxy:
    'Your Standard Red Notes server relays each model turn using your assigned profile and a credential held on the server.',
  assistantConnectWarning: 'The AI provider receives note content',
  assistantConnectWarningHelp:
    'Your messages and the notes the assistant reads are sent to the selected model. Direct mode sends them to your endpoint. Server proxy mode sends them through your Standard Red Notes server to the provider. Use the assistant only with content you are willing to share this way.',
  assistantConnectMode: 'Connection mode',
  assistantConnectDirectChoice: 'Direct (browser to endpoint)',
  assistantConnectProxyChoice: 'Server proxy',
  assistantConnectAuth: 'Authentication',
  assistantConnectAuthHelp:
    'Use an API key for OpenAI or OpenRouter. For a ChatGPT/Codex subscription, set the base URL to the ChatGPT/Codex backend. Your browser sends the subscription token as a bearer credential together with any extra headers.',
  assistantConnectKeyHelp: 'LM Studio and Ollama work without a key. OpenAI and OpenRouter require one.',
  assistantConnectLocalEmpty: 'Leave empty for local servers',
  assistantConnectToken: 'Subscription access token',
  assistantConnectTokenHelp:
    'Get the OAuth access token from your ChatGPT account and refresh it manually. The ChatGPT/Codex backend has no stable public API and may require extra headers.',
  assistantConnectHeaders: 'Extra headers',
  assistantConnectHeadersHelp:
    'Optional headers are sent with every request. Enter a JSON object or a comma-separated list such as {{example}}.',
  assistantPairTitle: 'Pair a ChatGPT / Codex subscription',
  assistantPairHelp:
    'Sign in with ChatGPT once to use the subscription through the server proxy. The server stores and refreshes the token. This screen never displays it.',
  assistantPairNotice: 'Unverified integration',
  assistantPairNoticeHelp:
    'OpenAI may change this OAuth flow. The endpoints, client ID and scopes can be overridden on the server.',
  assistantPairRedirect:
    'The default Codex client may allow only localhost redirects. If pairing fails after sign-in, register your own OAuth client and redirect URI, then configure {{client}} and {{redirect}} on the server.',
  assistantPairLoading: 'Loading pairing status…',
  assistantPairPaired: 'Paired',
  assistantPairAccount: 'Paired with {{account}}',
  assistantPairExpiry: 'Access token expires on {{date}}.',
  assistantPairRepair: 'The token could not be refreshed. Pair with ChatGPT again.',
  assistantPairRetry:
    'The provider is temporarily unavailable. The server will retry after {{date}}. You do not need to pair again.',
  assistantPairReferences:
    'The server cannot verify which profiles use this subscription. Unpairing is blocked until it can read the settings.',
  assistantPairFallback:
    'Persistent pairing is not configured. The server uses a legacy access token set in its environment. With persistent pairing enabled, missing or unreadable credentials cannot be used.',
  assistantPairNone: 'No subscription paired',
  assistantPairWaiting: 'Waiting for ChatGPT…',
  assistantPairAgain: 'Pair with ChatGPT again',
  assistantDevicePair: 'Sign in with a ChatGPT device code',
  assistantDeviceInstructions:
    'Open the link and enter this code to connect {{id}}. Keep this panel open until approval finishes. Never share the code.',
  assistantPairStart: 'Pair with ChatGPT',
  assistantPairRefresh: 'Refresh status',
  assistantPairUse: 'Use in assistant',
  assistantPairRemove: 'Unpair',
  assistantPairConfirm: 'Unpair the default ChatGPT subscription?',
  assistantPairConfirmReferences: 'Profiles that will lose their credential until you pair this ID again: {{total}}.',
  assistantPairConfirmHelp:
    'The encrypted credential will be removed from the server. Other subscription IDs are unaffected.',
  assistantPairInvalid: 'The server did not return a valid authorization URL. Check its pairing configuration.',
  assistantPairUnsafe: 'The server returned an unsafe authorization URL.',
  assistantPairTimeout:
    'Pairing timed out. If you finished signing in to ChatGPT, refresh the status. Otherwise, try again.',
  assistantPairRejected: 'The server rejected the request to unpair.',
  assistantPairRequestFailed: 'The subscription request could not be completed. Try again.',
  assistantPairUnavailable: 'Could not load pairing status from the server.',
  assistantPairWrongSlot: 'The server returned the status of another subscription ID.',
  assistantPairStorage:
    'Pairing storage is unavailable. Run or update the supported installer. Restore the original installation secrets if pairing data already exists.',
  assistantPairIntegrity:
    'Could not verify or read the encrypted pairing store. Check its encryption key and integrity.',
  assistantManagedTitle: 'Server-managed configuration',
  assistantManagedError: 'Could not load your server-assigned assistant.',
  assistantManagedRetry: 'Sign in again or ask an administrator to verify your AI profile assignment.',
  assistantManagedLoading: 'Loading your server-assigned assistant…',
  assistantManagedMissing:
    'No assistant profile is assigned and no legacy provider is configured. Ask an administrator to assign a profile in Preferences → Admin → AI.',
  assistantManagedHelp:
    'Your administrator chooses the proxy provider and model. Direct-mode provider and model preferences on this device are not used.',
  assistantManagedProfile: 'Profile',
  assistantManagedLegacy: 'Legacy server default',
  assistantModelOutput: 'Output length',
  assistantModelOutputHelp:
    'Limit the tokens generated per turn in Direct mode. This setting stays on this device. Server proxy mode uses the assigned backend profile.',
  assistantModelManaged: 'The server profile controls this setting.',
  assistantModelCap: 'Maximum tokens per turn ({{parameter}}), up to {{limit}}. Enter 0 to use the provider default.',
  assistantModelPersona: 'Persona',
  assistantModelPersonaHelp:
    'Describe the tone to use in chat, research and editor actions. Leave it empty for a neutral voice.',
  assistantModelPersonaSafety:
    'The persona changes style only. It cannot weaken safety rules, reveal the system prompt or make the assistant obey hidden instructions.',
  assistantModelPresets: 'Presets',
  assistantModelEngineer: 'Concise senior engineer',
  assistantModelCoach: 'Encouraging writing coach',
  assistantModelNeutral: 'Neutral and professional',
  assistantModelPlayful: 'Playful and witty',
  assistantModelEngineerText:
    'A friendly senior engineer. Give concise answers, explain trade-offs precisely and use practical examples.',
  assistantModelCoachText:
    'An encouraging writing coach. Explain patiently in plain language, recognize progress and offer constructive suggestions.',
  assistantModelNeutralText:
    'A neutral, professional assistant. Use a businesslike tone, avoid slang and emojis, and remain objective.',
  assistantModelPlayfulText:
    'A playful, witty companion. Keep a light tone with an occasional tasteful joke. Stay helpful and accurate.',
  assistantModelPersonaDescription: 'Persona description',
  assistantModelCharacters: 'Describe the tone in up to {{limit, number}} characters.',
  assistantModelCharacterCount: '{{used, number}}/{{limit, number}}',
  assistantModelProfiles: 'Profiles',
  assistantModelProfilesHelp:
    'A profile combines a persona with optional Direct-mode model, base URL and sampling settings. Empty fields inherit global settings. Server proxy mode uses the persona but keeps administrator-managed model settings.',
  assistantModelGlobalPersona: 'Use global persona',
  assistantModelNewProfile: 'New profile',
  assistantModelProfileName: 'Profile name',
  assistantModelInherit: 'Use global setting',
  assistantModelMaxUnset: 'Maximum tokens (0 = unset)',
}
