const adminRevisionPolicy = {
  adminRevisionPolicyTitle: 'Revision history limits',
  adminRevisionPolicyUserLabel: 'User revision history limits',
  adminRevisionPolicyServerLabel: 'Server revision history limits',
  adminRevisionPolicyDefaults:
    'Keep the newest revisions within the age limit. Both limits apply. Defaults are {{revisions, number}} revisions per note and {{days, number}} days.',
  adminRevisionPolicySemantics:
    'Oldest saved revisions are permanently removed when limits are exceeded. Current notes are kept. Zero means no additional limit. A blank field inherits the server or environment setting. User settings cannot exceed server caps.',
  adminRevisionPolicyLoading: 'Loading revision limits…',
  adminRevisionPolicyUnavailable: 'Revision policy is unavailable. Update the server and try again.',
  adminRevisionPolicyReadFailed: 'Could not read revision limits.',
  adminRevisionPolicySaveFailed: 'Could not save revision limits.',
  adminRevisionPolicyInvalid: '{{field}} must be a non-negative whole count or byte amount.',
  adminRevisionPolicySaved: 'Revision history limits saved.',
  adminRevisionPolicyInheritPlaceholder: 'Inherit server limit',
  adminRevisionPolicyDefaultPlaceholder: 'Use environment/default',
  adminRevisionPolicySaving: 'Saving…',
  adminRevisionPolicySave: 'Save revision limits',
  adminRevisionPolicyReset: 'Use server limits',
  adminRevisionPolicyRetry: 'Retry revision limits',
  adminRevisionPolicyField_maxCountPerItem: 'Revisions per note',
  adminRevisionPolicyField_retentionDays: 'Maximum age (days)',
  adminRevisionPolicyField_maxCountPerUser: 'Total revisions per user',
  adminRevisionPolicyField_maxBytesPerUser: 'Revision storage per user (MiB)',
  adminRevisionPolicyField_maxCountTotal: 'Total revisions on this server',
  adminRevisionPolicyField_maxBytesTotal: 'Total revision storage (MiB)',
  adminRevisionPolicyField_debounceSeconds: 'Combine autosaves within (seconds)',
  adminRevisionPolicyField_checkpointSeconds: 'Maximum checkpoint interval (seconds)',
  adminRevisionPolicyField_maxCount: 'Total revisions for this user',
  adminRevisionPolicyField_maxBytes: 'Revision storage for this user (MiB)',
}

export default adminRevisionPolicy
