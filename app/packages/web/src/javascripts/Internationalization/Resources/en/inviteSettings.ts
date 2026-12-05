const inviteSettings = {
  inviteUnavailable: 'Self-serve invites are not currently available on this server.',
  inviteDescription:
    'Create invite links to let people sign up on this server. Each link can allow multiple signups and optionally expire.',
  inviteQuota: 'Your invite quota',
  inviteActiveCount: 'Active invite links: {{activeCount, number}}',
  inviteQuotaCount: 'Active invite links: {{activeCount, number}} of {{quota, number}}',
  inviteQuotaReached: 'You’ve reached your invite limit. Revoke a link to create another.',
  invitePeopleCount: 'People invited: {{total, number}}',
  inviteCreateHelp: 'Choose the maximum number of signups and optionally add an expiry and a label.',
  inviteMaxUsesHelp: 'Use 1 for a single-use link. The maximum is {{maxUses, number}}.',
  inviteExpiryHelp: 'Leave blank for no expiry. The limit is {{maxHours, number}} hours (one year).',
  inviteLabelExample: 'e.g. For my study group',
  inviteCopyOnceHelp: 'If you lose the link, revoke it and create a new one.',
  inviteList: 'Your invite links',
  inviteLinkDefaultLabel: 'Invite link',
  inviteLinkDetails: 'Uses: {{uses}} · Created: {{created}} · Expires: {{expires}}',
  inviteMaxUsesInvalid: 'Enter a whole number from 1 to {{maxUses, number}} for max uses.',
  inviteExpiryInvalid: 'Enter a whole number from 1 to {{maxHours, number}} hours, or leave expiry blank.',
}

export default inviteSettings
