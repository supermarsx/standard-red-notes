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
  mcpTokenToolHelp:
    'The bridge enforces tool and topic filters. Private vaults support note edits. Shared vaults and folders are read-only.',
  mcpTokenScope: 'Access permissions',
  mcpTokenLimitTopics: 'Limit to topics (optional)',
  mcpSharedReadOnly: 'Shared vaults require your account signature for edits. MCP tokens can only read them.',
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
