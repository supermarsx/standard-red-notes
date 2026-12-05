const adminIntegrationDetails = {
  adminIntegrationLoading: 'Loading integration settings…',
  adminIntegrationUnavailable:
    'Integration settings (OCR, Workflows) are unavailable until this server reports editable settings.',
  adminIntegrationOcrTitle: 'OCR (text extraction)',
  adminIntegrationOcrOverview:
    '<server>Server-side OCR</server> sends decrypted PDF page images to this server for recognition. As with the AI assistant, those images <boundary>leave end-to-end encryption</boundary>. Server-side OCR is off by default and requires permission for each user in the Users tab. <browser>Browser OCR</browser> runs entirely on the device. Server changes apply immediately. Browser changes apply the next time the page loads.',
  adminIntegrationServerHelp:
    'Controls <endpoint/> (<flag/>). Enable server-side OCR for each user in the Users tab as well.',
  adminIntegrationServerLanguage: 'Server OCR default language',
  adminIntegrationLanguageHelp:
    'Tesseract language code used when a request does not specify one, for example <single/> or <multiple/>. Save an empty field to clear the override.',
  adminIntegrationMaxPages: 'Max pages / request',
  adminIntegrationMaxBytes: 'Max image bytes / page',
  adminIntegrationBrowser: 'Browser (on-device) OCR',
  adminIntegrationBrowserHelp:
    'Offers the browser action “{{action}}” (<flag/>). Nothing leaves the device. Applies the next time the page loads.',
  adminIntegrationBrowserLanguage: 'Browser OCR default language',
  adminIntegrationWorkflowsTitle: 'Workflows (external n8n service)',
  adminIntegrationWorkflowsOverview:
    'Standard Red Notes publishes a link. n8n runs on a separate hostname and manages authentication, authorization, project isolation, and credentials. Enabling this setting neither creates an n8n account nor grants access to n8n.',
  adminIntegrationWorkflowsEnabled: 'Workflows enabled',
  adminIntegrationWorkflowsHelp:
    'Controls whether the link appears (<flag/>). Enable it for each user in the Users tab as well. n8n manages its own access permissions.',
  adminIntegrationPublicUrl: 'Public n8n URL',
  adminIntegrationPublicUrlHelp:
    'Set <workflowsUrl/> to a separate HTTPS hostname with n8n’s own login and TLS. Use a hostname distinct from the app and API even if the ports differ. If <cookies/> covers subdomains, choose a hostname outside that cookie scope. Explicit loopback HTTP is for development only. <publicUrl/> must also identify this Standard Red Notes deployment. Save an empty field to clear the override.',
  adminIntegrationLegacyTitle: 'Legacy proxy configuration detected',
  adminIntegrationLegacyHelp:
    'The server loaded the legacy <legacyUrl/>, editor path, or editor cookie settings for compatibility and ignores them. Saving the public URL removes the stored values. Remove the obsolete environment variables <n8nUrl/>, <basePath/>, <tokenTtl/>, and <dataPath/>.',
  adminIntegrationCredentialsTitle: 'Credential permissions',
  adminIntegrationCredentialsHelp:
    'n8n workflows can read or modify everything their stored credentials allow. Use a separate, revocable MCP credential with only the permissions the workflow needs. Keep it out of URLs, workflow source, expressions, and logs.',
  adminIntegrationMaxPagesError: 'Max pages must be a whole number.',
  adminIntegrationMaxBytesError: 'Max image size must be a whole number of bytes.',
  adminIntegrationPublicUrlError:
    'Use a distinct HTTPS hostname without credentials, a query, or a fragment. HTTP is allowed only on a different explicit loopback hostname for development.',
  adminIntegrationWorkflowService: 'Workflows (n8n)',
}

export default adminIntegrationDetails
