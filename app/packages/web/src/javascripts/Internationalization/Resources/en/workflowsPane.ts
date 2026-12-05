const workflowsPane = {
  workflowsExplainer:
    'The server can publish a link to an n8n automation service run by its operator. n8n manages its own accounts, sessions, permissions, and stored credentials.',
  workflowsDisabled:
    'Workflows are disabled for this server or account. The server operator controls whether the feature is offered, and an administrator enables it for individual accounts.',
  workflowsExternal: 'External service',
  workflowsNeedsConfig: 'Needs configuration',
  workflowsBadAddress: 'The server did not provide a safe, separate n8n address.',
  workflowsOpenConfirm: 'Open the external n8n service?',
  workflowsOpenConfirmHelp:
    'n8n has its own accounts and permissions. You will need to sign in there separately. Workflows can read or change whatever the credentials you configure in n8n allow, including a Standard Red Notes MCP credential.',
  workflowsOpen: 'Open n8n',
  workflowsSignIn: 'Sign in to a server to use Workflows.',
  workflowsLoading: 'Loading workflow status',
  workflowsLoadFailed:
    'Could not load workflow status. Check your connection and sign-in, or ask your administrator whether the server supports Workflows.',
  workflowsUnsafeTitle: 'The external service link needs a separate hostname',
  workflowsUnsafeHelp:
    'An administrator must configure an HTTPS hostname for n8n that differs from both the app and API hostnames. Changing only the port is insufficient. The hostname must also be outside the domain covered by the Standard Red Notes authentication cookie.',
  workflowsManaged: 'Operator-managed n8n',
  workflowsNewTabHelp:
    'The service opens in a new tab without opener access or a referrer. Sign in to n8n there with your n8n account.',
  workflowsOpenNewTab: 'Open n8n in a new tab',
  workflowsCredentialTitle: 'MCP permissions in n8n',
  workflowsCredentialHelp:
    'Create a revocable MCP credential with only the permissions the workflow needs. Store it in n8n’s credential manager. Keep it out of URLs, workflow source, expressions, and logs. A workflow can use every permission the credential grants, and the n8n operator can inspect workflows and their execution data.',
  workflowsClose: 'Close Workflows',
}

export default workflowsPane
