type Replacement = { pane: 'appearance' | 'general'; action: string; description: string }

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
      action: 'Open Appearance',
      description: 'Redundant with built-in appearance controls. Choose a theme and customize colors in Appearance.',
    }
  }
  if (editors.has(id)) {
    return {
      pane: 'general',
      action: 'Use built-in editors',
      description:
        'Redundant with built-in editors: Markdown, rich text, code and checklists are available from the note editor selector. Set your default editor in General.',
    }
  }
  if (id === 'org.standardnotes.folders') {
    return {
      pane: 'general',
      action: 'Open General',
      description:
        'Redundant with built-in navigation. Organize notes with folders, nested topics and vaults in the sidebar.',
    }
  }
  if (id === 'org.standardnotes.file-safe' || id === 'org.standardnotes.legacy.file-safe') {
    return {
      pane: 'general',
      action: 'Open General',
      description:
        'Redundant with built-in file attachments. Attach files directly to notes; existing FileSafe data is kept.',
    }
  }
  return undefined
}
