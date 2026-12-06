type Replacement = {
  pane: 'appearance' | 'general'
  action: 'commandTitle_global-open-appearance' | 'commandTitle_global-open-pref-general' | 'pluginsUseEditors'
  description:
    'pluginsReplacementTheme' | 'pluginsReplacementEditor' | 'pluginsReplacementFolders' | 'pluginsReplacementFiles'
}

const editors = new Set([
  'org.standardnotes.simple-markdown-editor',
  'org.standardnotes.fancy-markdown-editor',
  'org.standardnotes.minimal-markdown-editor',
  'org.standardnotes.advanced-markdown-editor',
  'org.standardnotes.markdown-visual-editor',
  'org.standardnotes.bold-editor',
  'org.standardnotes.code-editor',
  'org.standardnotes.plus-editor',
  'org.standardnotes.simple-task-editor',
])

/** Match official identities, never a third-party plugin merely using a familiar name. */
export function builtInReplacement(plugin: { identifier?: string; content_type: string }): Replacement | undefined {
  const id = plugin.identifier ?? ''
  if (plugin.content_type === 'SN|Theme' && /^(org|com)\.standardnotes\.theme-/.test(id)) {
    return {
      pane: 'appearance',
      action: 'commandTitle_global-open-appearance',
      description: 'pluginsReplacementTheme',
    }
  }
  if (editors.has(id)) {
    return {
      pane: 'general',
      action: 'pluginsUseEditors',
      description: 'pluginsReplacementEditor',
    }
  }
  if (id === 'org.standardnotes.folders') {
    return {
      pane: 'general',
      action: 'commandTitle_global-open-pref-general',
      description: 'pluginsReplacementFolders',
    }
  }
  if (id === 'org.standardnotes.file-safe' || id === 'org.standardnotes.legacy.file-safe') {
    return {
      pane: 'general',
      action: 'commandTitle_global-open-pref-general',
      description: 'pluginsReplacementFiles',
    }
  }
  return undefined
}
