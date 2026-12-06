export default {
  assistantInternetTitle: 'Assistant internet access',
  assistantInternetHelp:
    'Let Agent, Research and Deep Research search the web and read pages through your server. An administrator can disable internet access for everyone.',
  assistantInternetOffHelp:
    'Turning this off removes web tools from existing and new chats. Note search still works. Queries and page addresses are sent to the server only when internet access is enabled.',
  assistantWebApprovals: 'Web approvals',
  assistantWebAllow: 'Allow (default)',
  assistantWebSafe: 'Safe',
  assistantWebStrict: 'Strict',
  assistantWebAllowHelp: 'Searches and page reads proceed without individual approvals.',
  assistantWebSafeHelp:
    'Approve each search query. The assistant may read pages returned by that search automatically; other URLs need approval.',
  assistantWebStrictHelp: 'Approve every search query and every page read.',
  assistantWebSaveError: 'Could not save web approvals. Try again.',
  assistantIndexHelp:
    'The browser indexes your decrypted notes to speed up searches in large collections. No note data is sent. With the index off, search matches substrings.',
  assistantIndexDefault: 'Server search index: {{status}}. Your setting takes precedence.',
  assistantIndexToggle: 'Use search index',
  assistantIndexToggleHelp: 'Use the fast local index with a substring fallback. On by default.',
  assistantIndexMin: 'Minimum query length',
  assistantIndexMinHelp: 'Shorter queries use substring matching. Default: 2.',
  assistantIndexCache: 'Query cache size',
  assistantIndexCacheHelp:
    'Number of recent results to keep. The least recently used result is removed first. Default: 50.',
  assistantTelegramTitle: 'Telegram bridge',
  assistantTelegramHelp:
    'Connect your private bot chat so the assistant can read its inbox. Outgoing replies require approval. Telegram and this server can read the messages. Notes are never sent automatically.',
  assistantTelegramPair: 'Pair bot',
  assistantTelegramDisconnect: 'Disconnect',
  assistantTelegramClear: 'Clear inbox',
  assistantTelegramClearTitle: 'Clear the Telegram inbox?',
  assistantTelegramClearHelp:
    'This removes pending messages from this app. They remain in Telegram. Check any replies with an uncertain delivery status in Telegram first.',
  assistantTelegramCommandHelp: 'Send this command to your server’s bot within ten minutes.',
  assistantTelegramCommand: 'Telegram pairing command',
  assistantTelegramUnpaired: 'Not paired',
  assistantTelegramConfigure: 'Ask your administrator to configure the Telegram bot and webhook.',
  assistantTelegramDisabled: 'Internet access is disabled in Assistant settings.',
  assistantTelegramServerDisabled: 'This server has disabled internet access.',
  assistantTelegramUncertain:
    'This reply may already have been sent. Check Telegram. It will not be sent again automatically.',
  assistantTelegramFull: 'The Telegram inbox is full. Review and acknowledge older messages to receive more.',
  assistantTelegramGone: 'That message is no longer pending, or the Telegram chat is disconnected.',
  assistantTelegramUnavailable: 'The Telegram bridge is unavailable.',
  assistantTelegramNetwork:
    'Could not reach the Telegram bridge. An interrupted reply may have been sent. Check Telegram before retrying.',
  assistantActionsTitle: 'AI actions for selected text',
  assistantActionsHelp:
    'These actions appear in the editor’s AI ribbon and selection toolbar. They use the selected text, or the current note if nothing is selected. Enable actions, edit their instructions or add your own.',
  assistantActionLabel: 'Action name',
  assistantActionInstruction: 'Instruction for {{action}}',
  assistantActionLanguage:
    'Insert {{token}} where the target language belongs. You can enter any language each time you translate.',
  assistantActionAdd: 'Add custom action',
  assistantActionNew: 'New action',
  assistantActionCustomHelp:
    'Custom actions use the assistant’s usual permissions and review controls. Include {{token}} to ask for a target language each time.',
  assistantActionRefine: 'Refine text',
  assistantActionExpandText: 'Expand text',
  assistantActionTranslate: 'Translate…',
  assistantActionOrganizeChecklist: 'Organize checklist',
  assistantActionCategorizeTasks: 'Categorize items',
  assistantActionImproveTasks: 'Improve tasks',
  assistantActionSplitTasks: 'Split tasks',
  assistantPromptRefine:
    'Improve the clarity, grammar, and flow of the following text while preserving its meaning and tone.',
  assistantPromptExpand: 'Expand on the following text, adding helpful detail while keeping the same voice and intent.',
  assistantPromptSummarize: 'Summarize the following text concisely.',
  assistantPromptTranslate:
    'Translate the following text into {{token}}. Preserve meaning, tone, formatting, and any names or code. Reply with ONLY the translation.',
  assistantPromptOrganize:
    'Organize the following text for clarity using a logical structure. Preserve every fact and, for checklist content, preserve the original row order.',
  assistantPromptExplain:
    'Explain this selection in depth, including its meaning, important details, and relevant implications.',
  assistantPromptOrganizeChecklist:
    'Suggest a clearer order for these checklist items. Preserve completion state, dates, recurrence, priorities, pins, per-person ticks, comments, and task identities. Explain the proposed organization and show changes for review before applying anything.',
  assistantPromptCategorizeTasks:
    'Suggest useful categories for these checklist items, grouping related work without dropping tasks or changing their completion state or metadata. Show the proposed categories for review before making changes.',
  assistantPromptImproveTasks:
    'Suggest clearer, actionable wording for these checklist items, preserving their meaning, identities, completion state and all task metadata. Show the proposed improvements for review before applying changes.',
  assistantPromptSplitTasks:
    'Identify checklist items that are too broad and propose smaller actionable subtasks. Preserve the original tasks and their completion state and metadata until changes are reviewed. Do not invent deadlines or mark new subtasks complete.',
}
