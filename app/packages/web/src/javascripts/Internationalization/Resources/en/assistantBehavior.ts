import assistantProviderIssues from './assistantProviderIssues'

export default {
  ...assistantProviderIssues,
  assistantTabConnection: 'Connection',
  assistantTabBehavior: 'Behavior',
  assistantTabVoice: 'Voice',
  assistantPermissionsTitle: 'Assistant action permissions',
  assistantPermissionsHelp:
    'Choose which tools may run automatically. Actions that need approval pause in the chat, even if you hide the assistant. Reopen it to approve or deny them, or stop the run.',
  assistantPermissionsMode: 'Assistant action permission mode',
  assistantPermissionAsk: 'Ask before every action',
  assistantPermissionAskHelp: 'Every read, search, navigation, and change waits for your decision in the chat.',
  assistantPermissionRead: 'Allow read actions',
  assistantPermissionReadHelp:
    'Reading and searching can run automatically. Creating, editing, and deleting still require approval.',
  assistantPermissionSafe: 'Allow safe read and write actions',
  assistantPermissionSafeHelp:
    'Reads and low-risk, reversible changes can run automatically. Sensitive or destructive actions require approval.',
  assistantPermissionAll: 'Allow all with safety review',
  assistantPermissionAllHelp:
    'Eligible actions get a limited AI safety check. Destructive, uncertain, or flagged actions still require approval.',
  assistantPermissionBypass: 'Bypass confirmations',
  assistantPermissionBypassHelp:
    'Tools run without approval prompts or an AI safety check. Account, selected-note context, read-only vault, and tool validation rules still apply.',
  assistantBehaviorLocalSearch: 'AI-powered search',
  assistantBehaviorLocalSearchHelp:
    'Rank note-list results by relevance with BM25. This runs entirely in your browser on decrypted notes and sends no data. Off by default.',
  assistantBehaviorContextSearch: 'AI contextual search (provider re-ranking)',
  assistantBehaviorContextSearchHelp:
    'Adds “{{action}}” to the search bar. When you select it, your AI provider re-ranks the top search results by meaning. Off by default.',
  assistantBehaviorContextWarning: 'AI contextual search sends note content to your AI provider',
  assistantBehaviorContextWarningHelp:
    '“{{action}}” sends your query and the titles and short excerpts of about 20 top matches to the provider. Cloud providers receive that content. Use a local model such as LM Studio or Ollama in Direct mode to keep it on this device. Full notes and your entire library are never sent.',
  assistantBehaviorContextScope:
    'The provider re-ranks this small set of results. It does not create a semantic index of all your notes.',
  assistantBehaviorContextDisabled: 'The action stays disabled until the provider is available.',
  assistantBehaviorResearch: 'Research tools',
  assistantBehaviorResearchHelp:
    'Deep Research and Research Mode are available in the assistant header. They run only when you open a mode and start it.',
  assistantBehaviorResearchWarning: 'Research can send more content to your AI provider',
  assistantBehaviorResearchWarningHelp:
    'Deep Research searches your notes, reads a limited set, and sends excerpts in several model calls with limits to produce a report with citations. Research Mode writes a structured note that may be outdated or incorrect. Check its claims and sources. Use a trusted local provider for sensitive material.',
}
