const adminFactorAndUsage = {
  adminFactorRegion: 'User sign-in factors',
  adminFactorHeading: 'Two-factor authentication and sign-in factors',
  adminFactorRefresh: 'Refresh factors',
  adminFactorLoading: 'Loading sign-in factors…',
  adminFactorStatusFailed: 'Sign-in factors could not be loaded.',
  adminFactorResetFailed: 'The reset could not be confirmed. Refresh the status before trying again.',
  adminFactorSecurityKeys: 'Security keys',
  adminFactorRecoveryCodes: 'Recovery codes',
  adminFactorRecoveryAvailable: 'Available',
  adminFactorRecoveryNone: 'None',
  adminFactorMagicLink: 'Magic-link sign-in',
  adminFactorMagicLinkEnabled: 'Enabled',
  adminFactorMagicLinkDisabled: 'Disabled',
  adminFactorOpenSessions: 'Open sessions',
  adminFactorReset: 'Reset all sign-in factors',
  adminFactorResetConfirm:
    'Reset all sign-in factors for {{email}}? This removes their authenticator, recovery codes and security keys, disables magic-link sign-in, revokes trusted devices and app passwords, and signs out every open session. They must sign in with their account password and enroll their factors again.',
  adminFactorResetAndSignOut: 'Reset factors and sign out',
  adminSubscriptionUsageTitle: 'Subscription usage',
  adminSubscriptionUsageIntro:
    'Standard Red Notes records token usage for Codex and ChatGPT requests sent through the proxy using a subscription. These figures cover usage within the current rolling windows. <strong>Standard Red Notes measures this usage. OpenAI manages its official quota separately.</strong>',
  adminSubscriptionUsageUnavailable: 'Usage unavailable',
  adminSubscriptionUsageTokenCount: 'Tokens recorded: {{tokens}}',
  adminSubscriptionUsageResetIn: 'oldest usage leaves the window in {{duration}}',
  adminSubscriptionUsageStatusError: 'Could not load usage. The server returned status {{status}}.',
  adminSubscriptionUsageLoadError: 'Could not load usage. Try again.',
  adminSubscriptionUsageAggregate: 'All subscriptions combined',
  adminSubscriptionUsageFiveHours: 'Last {{hours, number}} hours',
  adminSubscriptionUsageSevenDays: 'Last {{days, number}} days',
  adminSubscriptionUsagePerSubscription: 'Per paired subscription',
  adminSubscriptionUsageUnknownReferencesConfirm:
    'The server could not check which profiles use this pairing and will refuse to remove it.',
  adminSubscriptionUsageReferencesConfirm:
    'Affected assistant or backend profiles: {{count, number}}. They will lose access to the credential until you pair the same ID again or update those profiles.',
  adminSubscriptionUsageLegacyConfirm:
    'This legacy ID is blocked from use. Its stored credential will be removed permanently. Other pairings will keep their credentials.',
  adminSubscriptionUsageUnpairConfirm:
    'The stored credential and pending attempts for this ID will be removed. Other pairings will keep their credentials.',
  adminSubscriptionUsageLegacyTitle: 'Remove legacy pairing “{{id}}”?',
  adminSubscriptionUsageLegacyRemove: 'Remove legacy pairing',
  adminSubscriptionUsageUnpaired: 'Subscription “{{id}}” unpaired.',
  adminSubscriptionUsageLegacyStatus: 'Legacy ID. Remove it or pair again to use the subscription.',
  adminSubscriptionUsageNeedsRepair: 'Pair again to restore access',
  adminSubscriptionUsageRefreshRetry: 'Another refresh is scheduled',
  adminSubscriptionUsageUnknownReferences:
    'The server could not check which profiles use this pairing. It will refuse to remove it.',
  adminSubscriptionUsageUsedBy: 'Used by {{profiles}}',
}

export default adminFactorAndUsage
