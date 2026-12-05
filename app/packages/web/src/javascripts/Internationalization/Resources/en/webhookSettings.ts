const webhookSettings = {
  webhookTitle: 'Webhooks',
  webhookDescription:
    'Connect Standard Red Notes to tools such as n8n, Zapier, and Typeform, or to your own service. For each subscribed event, the server sends an HTTP POST with identifiers, timestamps, and metadata. Decrypted note content stays in the app.',
  webhookSignatureHelp:
    'Each delivery has an HMAC-SHA256 signature in the <headerName /> header, formatted as <signatureFormat />. Verify it with the signing secret shown when you create the webhook.',
  webhookCreate: 'Create a webhook',
  webhookTargetUrl: 'Target URL',
  webhookEvents: 'Events',
  webhookEventsHelp: 'Choose which events to send to this webhook.',
  webhookGlobal: 'Global (all users)',
  webhookGlobalHelp: 'A global webhook receives matching events from all accounts on this server.',
  webhookCopySecret: 'Copy your webhook signing secret now',
  webhookCopySecretHelp:
    'Store this secret and use it to verify the <headerName /> header. The secret is shown only once. If you lose it, delete the webhook and create a new one.',
  webhookList: 'Your webhooks',
  webhookEmpty: 'You have no webhooks.',
  webhookNoEvents: 'No events',
  webhookCreatedOn: 'Created {{date}}',
  webhookInvalidUrl: 'Enter a valid HTTP or HTTPS URL for the webhook target.',
  webhookMissingEvents: 'Select at least one event.',
  webhookCreateInvalid: 'The server rejected the webhook. Check the target URL and selected events.',
  webhookCreateFailed: 'Could not create the webhook.',
  webhookMissingSecret: 'The server did not return a signing secret.',
  webhookDeleteTitle: 'Delete webhook',
  webhookDeletePrompt: 'Delete this webhook? Event delivery to this target will stop immediately.',
  webhookDeleteFailed: 'Could not delete the webhook.',
  webhookLoadFailed: 'Could not load your webhooks.',
  webhookItemCreated: 'A note or other item was created',
  webhookItemUpdated: 'A note or other item was updated',
  webhookItemDeleted: 'A note or other item was deleted',
  webhookUserLogin: 'A user signed in',
  webhookSessionRevoked: 'A session was revoked or signed out',
  webhookAdminAction: 'An administrator performed an action',
  webhookEventLabel: '{{event}} — {{description}}',
}

export default webhookSettings
