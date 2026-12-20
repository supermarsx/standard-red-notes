const mcpTokenSettings = {
  mcpTokenTitle: 'MCP tokens',
  mcpTokenDescription:
    'MCP tokens let the MCP bridge access your notes without your account credentials. Your browser encrypts your account’s encryption keys with a secret when it makes a token. The secret is appended to the full token and stays on the client.',
  mcpTokenOneTimeHelp:
    'The full token is shown only when you create it. Revoking the token immediately stops the bridge from using it.',
  mcpTokenWarningTitle: 'Protect the full token',
  mcpTokenWarning:
    'Anyone with the full token can decrypt and read notes within its scope. A read/write token can also change those notes. Keep the token private and revoke it immediately if it is exposed or no longer needed.',
  mcpTokenCreate: 'Create an MCP token',
  mcpTokenTools: 'MCP tools',
  mcpScopedToolHelp:
    'Choose the tools the bridge can use. Selecting topics disables note creation. Folder and shared vault edits use the web app.',
  mcpTokenScope: 'Access permissions',
  mcpTokenLimitTopics: 'Limit to topics (optional)',
  mcpRelayHelp:
    'To edit notes, keep the web app that created this token open, online, signed in and unlocked. Only this browser stores the local grant. To enable writes on another device, issue a new token there. Your signing key never goes to the bridge.',
  mcpTokenFolderHelp:
    'Only notes directly in selected folders qualify. Subfolders and export are excluded. Topic and vault restrictions also apply.',
  mcpRelayUnsupported:
    'The server did not confirm delegated writes. The token was revoked. Update the server and try again.',
  mcpRelaySaveFailed:
    'This browser could not save the local grant. The token was revoked. Check browser storage and try again.',
  mcpRelayCleanupFailed:
    'Delegated writes could not be set up. Check the token list and revoke the new token if it appears.',
  mcpRelayForgetFailed: 'The token was revoked, but this browser could not remove its local grant.',
  mcpTokenLimitTopicsHelp: 'Leave all topics unchecked to grant access to all notes.',
  mcpTokenNoTopics: 'You have no topics.',
  mcpTokenCopy: 'Copy your new MCP token now',
  mcpTokenCopyHelp:
    'This token grants access to decrypted notes and is shown only once. Set it as <tokenVariable /> in the MCP bridge.',
  mcpTokenList: 'Your MCP tokens',
  mcpTokenEmpty: 'You have no MCP tokens.',
  mcpTokenTopicCount: 'Selected topics: {{total, number}}',
  mcpTokenDates: 'Created: {{created}} · Last used: {{lastUsed}}',
  mcpTokenMissingLabel: 'Enter a label for the MCP token.',
  mcpTokenLabelTooLong: 'Use no more than {{limit}} characters for the label.',
  mcpTokenKeysUnavailable: 'This account has no encryption keys available to create an MCP token.',
  mcpTokenCreateFailed: 'Could not create the MCP token.',
  mcpTokenMissingSecret: 'The server did not return a token.',
  mcpTokenRevokeTitle: 'Revoke MCP token',
  mcpTokenRevokePrompt: 'Revoke this MCP token? The MCP bridge using it will immediately lose access.',
  mcpTokenRevokeFailed: 'Could not revoke the MCP token.',
  mcpTokenLoadFailed: 'Could not load your MCP tokens.',
}

export default mcpTokenSettings
