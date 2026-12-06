const autoVaultRules = {
  autoVaultRulesTitle: 'Automatic vault assignments',
  autoVaultRulesDescription:
    'Choose a vault in a topic or folder’s options to assign its existing and future notes. Conflicting destinations keep notes in their current vault until you resolve the rules.',
  autoVaultRulesEmpty: 'No automatic vault rules.',
  autoVaultRulesUnavailableTopic: 'Unavailable topic',
  autoVaultRulesUnavailableFolder: 'Unavailable folder',
  autoVaultRulesUnavailableVault: 'Unavailable vault',
  autoVaultRulesProblems: 'Assignments that need attention: {{count, number}}',
  autoVaultRulesRetry: 'Retry assignments',
  autoVaultRulesRetrying: 'Retrying assignments…',
  autoVaultRulesRetryFailed: 'Could not apply rules. Try again.',
  autoVaultRulesRemoveFailed: 'Could not remove rule. Try again.',
  autoVaultRulesReviewSync: 'Review sync',
  autoVaultRulesSaving: 'Saving rule…',
  autoVaultRulesProblem_conflict:
    'A note matches rules for different vaults. Its vault was kept unchanged. Remove or align the conflicting rules.',
  autoVaultRulesProblem_locked: 'Unlock the source and destination vaults, then retry.',
  autoVaultRulesProblem_permission: 'A source or destination vault is read-only for your account.',
  'autoVaultRulesProblem_linked-items':
    'Related topics, notes or files are outside the target vault. Move those related items explicitly, then retry.',
  autoVaultRulesProblem_saving: 'Waiting for a safe, authoritative note saver. The note will be retried automatically.',
  autoVaultRulesProblem_unavailable: 'The selected vault is unavailable. Update or remove the rule.',
  'autoVaultRulesProblem_move-failed': 'An assignment could not finish. Check sync and vault access, then retry.',
}

export default autoVaultRules
