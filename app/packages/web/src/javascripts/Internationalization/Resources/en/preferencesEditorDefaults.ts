const preferencesEditorDefaults = {
  accountFileQuotaTitle: 'File upload allowance',
  accountFileQuotaDescription:
    'This server-reported upload quota counter may differ from measured uploaded file data. Notes and saved revisions are excluded from this allowance.',
  accountFileQuotaFailed: 'Could not read your file storage usage.',
  accountFileQuotaNoResponse: 'The server did not answer the request.',
  accountFileQuotaUnreported: 'Not reported by the server',
  accountFileQuotaUnreportedDescription:
    'Your server has not reported an upload quota counter for this account. This is not a measured zero.',
  accountFileQuotaUsedUnknownLimit: 'Upload quota counter: {{used}} used. The server did not report a limit.',
  accountFileQuotaUsedOfLimit: 'Upload quota counter: {{used}} of {{limit}} used.',
  noteDefaultsTitle: 'Defaults',
  noteDefaultsAndroidConfirm: 'Always ask before closing app (Android)',
  noteDefaultsAndroidConfirmDescription: 'Show a confirmation dialog before closing the app.',
  noteDefaultsParentTags: 'Add all parent tags when adding a nested tag to a note',
  noteDefaultsParentTagsDescription: 'Adding a nested tag also adds all its parent tags.',
  noteDefaultsAlwaysVisibleToolbar: 'Use always-visible toolbar in Super notes',
  noteDefaultsAlwaysVisibleToolbarDescription:
    'Show the toolbar at the top of the note. Press Cmd/Ctrl+Shift+K to toggle it temporarily. When disabled, a floating toolbar appears only when text is selected.',
  noteDefaultsCollapseToolbar: 'Collapse the toolbar in Super notes',
  noteDefaultsCollapseToolbarDescription:
    'Show only the toolbar tabs. Hover over or click a tab to show its commands. The commands hide again when you return to the note. Use the button at the bottom right to toggle this setting or Cmd/Ctrl+Shift+K to focus the commands.',
  noteDefaultsCollapseToolbarUnavailable:
    'Turn on the always-visible toolbar above to use this. The floating toolbar appears only when text is selected.',
  noteDefaultsImageAlignment: 'Default image alignment in Super notes',
  spellcheckSettingsTitle: 'Spellcheck',
  spellcheckSettingsDefault: 'Spellcheck by default',
  spellcheckSettingsDefaultDescription:
    'Enable spellcheck for new notes. You can change it per note from the note’s context menu. Spellcheck may slow down typing in long notes.',
  spellcheckSettingsLanguages: 'Spellcheck languages',
  spellcheckSettingsBrowser:
    'The web app uses your browser and system spellcheck settings. Use the desktop app to choose multiple languages.',
  spellcheckSettingsMac: 'On macOS, set spellcheck languages in System Settings → Keyboard → Text Input → Spelling.',
  spellcheckSettingsDesktop:
    'Select one or more spellcheck languages. Changes apply immediately and are saved across restarts.',
  spellcheckSettingsNoLanguages: 'No spellcheck languages are available on this system.',
}

export default preferencesEditorDefaults
