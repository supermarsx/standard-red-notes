/** Assistant run outcomes and refusal reasons shown to the user (tool results sent to the model stay in English). */
const assistantRunNotices = {
  assistantSourcesSummary: 'Sources · {{number}}',
  assistantContextScopeTitle: 'Context: {{scope}}',
  assistantRunRawToolMarkup:
    'The model returned tool-call markup as ordinary text instead of a supported tool call. No tools from that response were executed. Check the model/provider tool-calling configuration and retry.',
  assistantRunNoCompletionReason: 'The assistant provider ended before reporting a completion reason.',
  assistantRunToolUseWithoutCall:
    'The assistant provider completed a tool-use turn without returning a tool call. No tools were run.',
  assistantRunToolCallsWithoutToolUse:
    'The assistant provider returned tool calls without completing a tool-use turn. No tools were run.',
  assistantRunProviderError: 'The assistant provider ended with an error.',
  assistantRunRepeatedFailures:
    'The assistant stopped after repeated failed changes. Check the failed activity, re-read the current note, and retry with a corrected request. No further tools were run; earlier successful changes may still be present.',
  assistantRunTimeLimit: 'The assistant stopped after reaching the run-time limit.',
  assistantActionNotAllowedReason: 'Action not allowed: {{reason}}',
  assistantActionNotAllowedStopped: 'The requested action was not allowed. The assistant stopped.',
  assistantActionDeclined: 'You declined the action.',
  assistantQuestionDismissed: 'You dismissed the question.',
  assistantDenyInternetDisabled: 'Internet access is disabled in Assistant settings.',
  assistantDenyActionUnavailable: 'The action {{action}} is not allowed in this mode or context.',
  assistantDenyWebDeniedForChat: 'This web action is denied for this chat.',
  assistantDenyWebNotAllowed: 'This web action was not allowed.',
  assistantDenyInternetUnavailable: 'Internet access became unavailable.',
  assistantDenyQuestionsUnavailable: 'Questions are unavailable in this view.',
  assistantDenyReadOnlySession: 'The current session is read-only, so the assistant cannot make changes.',
  assistantDenyNoteLocked: 'This note is locked, incomplete, or no longer authorized for assistant changes.',
  assistantDenyNoteReadOnlyVault:
    'You have read-only access to this shared vault, so the assistant cannot change this note.',
  assistantDenyTagLocked: 'This tag is locked, incomplete, or no longer authorized for assistant changes.',
  assistantDenyTagReadOnlyVault:
    'You have read-only access to this shared vault, so the assistant cannot change this tag.',
  assistantDenyNoteOutsideContext: 'That note is outside the context selected for this assistant request.',
  assistantDenyNoteUnauthorized: 'The assistant is not authorized to access that note.',
  assistantDenyTagUnauthorized: 'The assistant is not authorized to access that tag.',
  assistantDenyCommentsSignIn: 'Sign in before changing comments.',
  assistantDenyCommentAuthorOnly: 'Only the verified comment author can edit its text.',
  assistantDenyCommentManage: 'Only the comment author or note owner can manage this comment.',
  assistantDenyCommentPurgeAll: 'Only the note or shared-vault owner can purge everyone’s shared comments.',
  assistantDenyPreference: 'Preference "{{key}}" is not allowed to be set by the assistant',
  assistantTranscriptionNoBaseUrl: 'No base URL configured for the transcription endpoint.',
}

export default assistantRunNotices
